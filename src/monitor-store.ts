import { createHash, randomUUID } from 'node:crypto';
import { realpathSync } from 'node:fs';
import type { ContextUsage } from './tracker';
import type { GMConversationData } from './gm-tracker';
import { slimConversationForPersistence } from './gm-tracker';
import type { DurableState, DurableStateCommitReceipt, StateBucket } from './durable-state';
import { normalizeWorkspaceUri, type NormalizeWorkspaceUriOptions } from './conversation-selector';
import { canonical, object, storageError, type JsonMap } from './core/sharded-json-store';

// ─── Window & Workspace Generation Fencing Helpers ───────────────────────────

export interface WindowWorkspaceStamp {
    readonly windowId: string;
    readonly workspaceGeneration: number;
}

export class IdePollCadence {
    private trajectoryAt = -Infinity;
    private trajectoryReadAt = -Infinity;
    private statusAt = -Infinity;
    private statusBackend = '';

    interval(configuredMs: number, focused: boolean): number {
        return focused ? configuredMs : Math.max(60_000, configuredMs);
    }

    claimTrajectory(focused: boolean, now: number): boolean {
        if (!focused && now - this.trajectoryAt < 60_000) { return false; }
        this.trajectoryAt = now;
        return true;
    }

    claimStatus(backend: string, focused: boolean, now: number): boolean {
        if (this.statusBackend === backend && now - this.statusAt < (focused ? 60_000 : 120_000)) { return false; }
        this.statusBackend = backend;
        this.statusAt = now;
        return true;
    }

    claimTrajectoryRead(focused: boolean, now: number): boolean {
        if (!focused && now - this.trajectoryReadAt < 60_000) { return false; }
        this.trajectoryReadAt = now;
        return true;
    }
}

export function localIsoTimestamp(date: Date): string {
    const offset = -date.getTimezoneOffset();
    const local = new Date(date.getTime() + offset * 60_000).toISOString().slice(0, -1);
    const minutes = Math.abs(offset);
    return `${local}${offset < 0 ? '-' : '+'}${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

export interface WorkspaceBinding extends WindowWorkspaceStamp {
    readonly roots: readonly string[];
    readonly workspaceKey: string | null;
}

export interface BoundWorkspaceBucket extends StateBucket {
    readonly scope: WorkspaceBinding;
    updateWithReceipt(key: string, value: unknown): Promise<DurableStateCommitReceipt>;
}

function safeRoot(value: unknown): value is string {
    return typeof value === 'string' && value.length > 0 && value.length <= 2048 && !/[\u0000-\u001f\u007f?#@<>]/u.test(value);
}

export function canonicalWorkspaceRoots(uris: readonly string[] | undefined, options: NormalizeWorkspaceUriOptions = {}): readonly string[] {
    const roots = new Set<string>();
    if (!Array.isArray(uris)) { return Object.freeze([]); }
    for (const uri of uris) {
        if (!safeRoot(uri)) { return Object.freeze([]); }
        const raw = uri.trim();
        const opaque = /^[a-z][a-z\d+.-]*:/i.test(raw) && !/^(?:file:\/\/|vscode-remote:\/\/|ssh:\/\/|[a-z]:(?:[\\/]|$))/i.test(raw);
        let root = opaque ? raw : normalizeWorkspaceUri(raw, options);
        if (process.platform === 'win32' && (options.platform ?? process.platform) === 'win32' && /^[a-z]:\//i.test(root) && /~\d+(?:[.\/]|$)/.test(root)) {
            try { root = normalizeWorkspaceUri(realpathSync.native(root), options); } catch { return Object.freeze([]); }
        }
        if (!safeRoot(root)) { return Object.freeze([]); }
        roots.add(root);
    }
    return Object.freeze([...roots].sort());
}

export function workspaceKeyForRoots(roots: readonly string[]): string {
    if (!roots.length || roots.some((root, index) => !safeRoot(root) || (index > 0 && roots[index - 1] >= root))) {
        throw storageError('EWORKSPACEIDENTITY');
    }
    return 'v2ws:' + createHash('sha256').update(JSON.stringify(roots)).digest('hex').slice(0, 24);
}

export function attributedWorkspaceIds(
    roots: readonly string[],
    trajectories: readonly { cascadeId: string; workspaceUris?: readonly string[] }[],
    options?: NormalizeWorkspaceUriOptions,
): Set<string> {
    const allowed = new Set(roots), matched = new Set<string>(), excluded = new Set<string>();
    for (const trajectory of trajectories) {
        const actual = canonicalWorkspaceRoots(trajectory.workspaceUris, options);
        if (actual.length && actual.every(root => allowed.has(root))) { matched.add(trajectory.cascadeId); }
        else { excluded.add(trajectory.cascadeId); }
    }
    for (const id of excluded) { matched.delete(id); }
    return matched;
}

export interface WorkspaceIndexEntry {
    roots: readonly string[];
    lastSeenAtMs?: number;
    missingSinceMs?: number;
}

export interface WorkspaceMap {
    workspaceIndex: Record<string, WorkspaceIndexEntry>;
    v2Workspaces: Record<string, JsonMap>;
    prunedWorkspaceTombstones?: Record<string, { deletedAtMs: number; generation: number }>;
}

const allowedWorkspaceIndexFields = new Set(['roots', 'lastSeenAtMs', 'missingSinceMs']);

export function workspaceMap(value: unknown): WorkspaceMap {
    if (value === undefined || value === null) { return { workspaceIndex: {}, v2Workspaces: {} }; }
    if (!object(value)) { throw storageError('EWORKSPACEIDENTITY'); }
    if (value.workspaceIndex === undefined && value.v2Workspaces === undefined) {
        return { workspaceIndex: {}, v2Workspaces: {} };
    }
    if (!object(value.workspaceIndex) || !object(value.v2Workspaces)) { throw storageError('EWORKSPACEIDENTITY'); }
    const { workspaceIndex, v2Workspaces, prunedWorkspaceTombstones } = value;
    if (Object.keys(workspaceIndex).length !== Object.keys(v2Workspaces).length) { throw storageError('EWORKSPACEIDENTITY'); }
    for (const [key, entry] of Object.entries(workspaceIndex)) {
        if (!object(entry)
            || Object.keys(entry).some(field => !allowedWorkspaceIndexFields.has(field))
            || !Array.isArray(entry.roots)
            || workspaceKeyForRoots(entry.roots) !== key
            || (entry.lastSeenAtMs !== undefined && (typeof entry.lastSeenAtMs !== 'number' || !Number.isSafeInteger(entry.lastSeenAtMs) || entry.lastSeenAtMs < 0))
            || (entry.missingSinceMs !== undefined && (typeof entry.missingSinceMs !== 'number' || !Number.isSafeInteger(entry.missingSinceMs) || entry.missingSinceMs < 0))
            || !Object.hasOwn(v2Workspaces, key)
            || !object(v2Workspaces[key])) {
            throw storageError('EWORKSPACEIDENTITY');
        }
    }
    if (prunedWorkspaceTombstones !== undefined) {
        if (!object(prunedWorkspaceTombstones)) { throw storageError('EWORKSPACEIDENTITY'); }
        for (const [key, entry] of Object.entries(prunedWorkspaceTombstones)) {
            if (!/^v2ws:[0-9a-f]{24}$/.test(key)
                || Object.hasOwn(workspaceIndex, key)
                || !object(entry)
                || Object.keys(entry).length !== 2
                || typeof entry.generation !== 'number' || !Number.isSafeInteger(entry.generation) || entry.generation < 0
                || typeof entry.deletedAtMs !== 'number' || !Number.isSafeInteger(entry.deletedAtMs) || entry.deletedAtMs < 1) {
                throw storageError('EWORKSPACEIDENTITY');
            }
        }
    }
    return {
        workspaceIndex: { ...(workspaceIndex as Record<string, WorkspaceIndexEntry>) },
        v2Workspaces: { ...(v2Workspaces as Record<string, JsonMap>) },
        ...(prunedWorkspaceTombstones !== undefined ? { prunedWorkspaceTombstones: { ...(prunedWorkspaceTombstones as Record<string, { deletedAtMs: number; generation: number }>) } } : {}),
    };
}

export function mutableWorkspaceBucket(global: JsonMap, roots: readonly string[], nowMs = Date.now()): JsonMap {
    const key = workspaceKeyForRoots(roots);
    const prevMeta = object(global.v2StorageMeta) ? global.v2StorageMeta : {};
    const map = workspaceMap(global.v2StorageMeta);
    if (map.prunedWorkspaceTombstones && Object.hasOwn(map.prunedWorkspaceTombstones, key)) {
        delete map.prunedWorkspaceTombstones[key];
    }
    if (Object.hasOwn(map.workspaceIndex, key)) {
        if (JSON.stringify(map.workspaceIndex[key].roots) !== JSON.stringify(roots)) { throw storageError('EWORKSPACEIDENTITY'); }
        map.workspaceIndex[key] = { roots, lastSeenAtMs: nowMs };
    } else {
        map.workspaceIndex[key] = { roots, lastSeenAtMs: nowMs };
        map.v2Workspaces[key] = {};
    }
    global.v2StorageMeta = { ...prevMeta, ...map };
    return map.v2Workspaces[key];
}

export function preserveWorkspaceHistories(committed: JsonMap, update: unknown): JsonMap {
    if (!object(update)) { throw storageError('EWORKSPACEHISTORY'); }
    const previous = committed.gmConversations, incoming = update.gmConversations;
    if (!object(previous) || (incoming !== undefined && !object(incoming))) { throw storageError('EWORKSPACEHISTORY'); }
    const histories = { ...previous, ...incoming };
    for (const [id, entry] of Object.entries(previous)) {
        const next = histories[id];
        if (!object(entry) || !object(next) || !Array.isArray(entry.calls) || !Array.isArray(next.calls)) {
            throw storageError('EWORKSPACEHISTORY');
        }
        if (entry === next) { continue; }
        if (next.calls.length < entry.calls.length) { histories[id] = entry; }
    }
    return histories;
}

// ─── MonitorStore ────────────────────────────────────────────────────────────

interface WorkspaceStateLike {
    get<T>(key: string, defaultValue: T): T;
    update(key: string, value: unknown): PromiseLike<void>;
}

interface MonitorStoreState {
    version: 1;
    currentCascadeId: string | null;
    snapshots: Record<string, ContextUsage>;
    gmConversations?: Record<string, GMConversationData>;
}

const STORAGE_KEY = 'monitorSnapshotState';
const MAX_SNAPSHOTS = 200;

function sortByLastModified(usages: ContextUsage[]): ContextUsage[] {
    return [...usages].sort((a, b) =>
        new Date(b.lastModifiedTime).getTime() - new Date(a.lastModifiedTime).getTime(),
    );
}

function sameModelUsage(a: ContextUsage['lastModelUsage'], b: ContextUsage['lastModelUsage']): boolean {
    if (!a && !b) { return true; }
    if (!a || !b) { return false; }
    return a.model === b.model
        && a.inputTokens === b.inputTokens
        && a.outputTokens === b.outputTokens
        && a.responseOutputTokens === b.responseOutputTokens
        && a.cacheReadTokens === b.cacheReadTokens;
}

function sameUsageSnapshot(prev: ContextUsage, next: ContextUsage): boolean {
    return prev.cascadeId === next.cascadeId
        && prev.trajectoryId === next.trajectoryId
        && prev.postCompactionPending === next.postCompactionPending
        && prev.tokenUsageSource === next.tokenUsageSource
        && prev.model === next.model
        && prev.modelDisplayName === next.modelDisplayName
        && prev.contextUsed === next.contextUsed
        && prev.totalOutputTokens === next.totalOutputTokens
        && prev.totalToolCallOutputTokens === next.totalToolCallOutputTokens
        && prev.contextLimit === next.contextLimit
        && prev.usagePercent === next.usagePercent
        && prev.stepCount === next.stepCount
        && prev.lastModifiedTime === next.lastModifiedTime
        && prev.status === next.status
        && prev.isEstimated === next.isEstimated
        && sameModelUsage(prev.lastModelUsage, next.lastModelUsage)
        && prev.estimatedDeltaSinceCheckpoint === next.estimatedDeltaSinceCheckpoint
        && prev.imageGenStepCount === next.imageGenStepCount
        && JSON.stringify(prev.imageGenerationModels || []) === JSON.stringify(next.imageGenerationModels || [])
        && prev.imageGenerationIncomplete === next.imageGenerationIncomplete
        && JSON.stringify(prev.imageWorkflow) === JSON.stringify(next.imageWorkflow)
        && prev.compressionDetected === next.compressionDetected
        && prev.checkpointCompressionDrop === next.checkpointCompressionDrop
        && prev.previousContextUsed === next.previousContextUsed
        && prev.hasGaps === next.hasGaps
        && prev.createdTime === next.createdTime
        && prev.lastUserInputTime === next.lastUserInputTime
        && prev.lastUserInputStepIndex === next.lastUserInputStepIndex
        && prev.repositoryName === next.repositoryName
        && prev.gitOriginUrl === next.gitOriginUrl
        && prev.branchName === next.branchName
        && prev.gitRootUri === next.gitRootUri;
}

function sameGMConversationSnapshot(prev: GMConversationData, next: GMConversationData): boolean {
    const buildSignature = (conversation: GMConversationData): string => {
        const latestCall = conversation.calls[conversation.calls.length - 1];
        const totalCredits = conversation.calls.reduce((sum, call) => sum + call.credits, 0);
        const callIds = conversation.calls
            .map(call => `${call.executionId || `${call.model}:${call.stepIndices.join(',')}`}:${call.createdAt}`)
            .join(',');
        const latestModel = latestCall?.responseModel || latestCall?.modelDisplay || latestCall?.model || '';
        return [
            conversation.cascadeId,
            conversation.trajectoryId,
            conversation.totalSteps,
            conversation.coveredSteps,
            conversation.coverageRate,
            conversation.lifetimeCalls || 0,
            conversation.accountCredits || 0,
            conversation.calls.length,
            totalCredits,
            latestCall?.createdAt || '',
            latestModel,
            callIds,
        ].join('|');
    };
    return buildSignature(prev) === buildSignature(next);
}

export class MonitorStore {
    private _scope: WindowWorkspaceStamp;
    private _workspaceState: WorkspaceStateLike | null = null;
    private _snapshots = new Map<string, ContextUsage>();
    private _gmConversations = new Map<string, GMConversationData>();
    private _currentCascadeId: string | null = null;

    constructor(windowId: string = randomUUID()) {
        this._scope = Object.freeze({ windowId, workspaceGeneration: 0 });
    }

    get scope(): WindowWorkspaceStamp { return this._scope; }

    isCurrent(scope: WindowWorkspaceStamp): boolean { return this._scope === scope; }

    private _canRecord(scope: WindowWorkspaceStamp): boolean {
        return this.isCurrent(scope) && (!('workspaceKey' in scope) || scope.workspaceKey !== null);
    }

    init(workspaceState: WorkspaceStateLike): void {
        this.resetAndInit(workspaceState);
    }

    resetAndInit(workspaceState: WorkspaceStateLike): void {
        this._load(workspaceState, this._nextScope());
    }

    bindWorkspace(state: DurableState, uris: readonly string[], options?: NormalizeWorkspaceUriOptions): BoundWorkspaceBucket {
        const bucket = state.bindWorkspace(uris, this._nextScope(), options);
        this._load(bucket, bucket.scope);
        return bucket;
    }

    private _nextScope(): WindowWorkspaceStamp {
        return Object.freeze({ windowId: this._scope.windowId, workspaceGeneration: this._scope.workspaceGeneration + 1 });
    }

    private _load(workspaceState: WorkspaceStateLike, stamp: WindowWorkspaceStamp): void {
        this._scope = stamp;
        this._snapshots.clear();
        this._gmConversations.clear();
        this._currentCascadeId = null;
        this._workspaceState = workspaceState;
        const saved = workspaceState.get<MonitorStoreState | null>(STORAGE_KEY, null);
        if (!saved || saved.version !== 1 || !saved.snapshots) {
            return;
        }

        for (const [cascadeId, usage] of Object.entries(saved.snapshots)) {
            this._snapshots.set(cascadeId, usage);
        }
        for (const [cascadeId, conversation] of Object.entries(saved.gmConversations || {})) {
            this._gmConversations.set(cascadeId, conversation);
        }
        this._currentCascadeId = saved.currentCascadeId || null;
        this._trim();
    }

    restore(): { currentUsage: ContextUsage | null; allUsages: ContextUsage[]; gmConversations: Record<string, GMConversationData> } {
        return {
            currentUsage: this._currentCascadeId
                ? this._snapshots.get(this._currentCascadeId) || null
                : null,
            allUsages: this.getAll(),
            gmConversations: this.getGMConversations(),
        };
    }

    record(usages: ContextUsage[], currentCascadeId?: string, scope = this._scope): void {
        if (!this._canRecord(scope)) { return; }
        let changed = false;
        for (const usage of usages) {
            const prev = this._snapshots.get(usage.cascadeId);
            const next = { ...usage };
            if (prev && sameUsageSnapshot(prev, next)) {
                // A rename is a live display change only. Never flush telemetry for it.
                if (prev.title !== next.title) { this._snapshots.set(usage.cascadeId, next); }
                continue;
            }
            this._snapshots.set(usage.cascadeId, next);
            changed = true;
        }
        if (currentCascadeId && currentCascadeId !== this._currentCascadeId) {
            this._currentCascadeId = currentCascadeId;
            changed = true;
        }
        changed = this._trim() || changed;
        if (changed) {
            this._persist();
        }
    }

    recordGMConversations(conversations: GMConversationData[], scope = this._scope): void {
        if (!this._canRecord(scope)) { return; }
        let changed = false;
        for (const conversation of conversations) {
            const prev = this._gmConversations.get(conversation.cascadeId);
            if (prev && sameGMConversationSnapshot(prev, conversation)) {
                if (prev.title !== conversation.title) {
                    this._gmConversations.set(conversation.cascadeId, { ...prev, title: conversation.title });
                }
                continue;
            }
            this._gmConversations.set(conversation.cascadeId, conversation);
            changed = true;
        }
        changed = this._trim() || changed;
        if (changed) {
            this._persist();
        }
    }

    clearGMConversations(): void {
        if (!this._canRecord(this._scope)) { return; }
        this._gmConversations.clear();
        this._persist();
    }

    getAll(): ContextUsage[] {
        return sortByLastModified([...this._snapshots.values()]);
    }

    getSnapshot(cascadeId: string): ContextUsage | null {
        return this._snapshots.get(cascadeId) || null;
    }

    getGMConversations(): Record<string, GMConversationData> {
        return Object.fromEntries(this._gmConversations.entries());
    }

    /** The workspace cache establishes membership only. Its restored calls and
     * the tracker's startup baseline are not live telemetry. Only the current
     * UI summary can supply calls here, even when the cascade ID is reused. */
    getLiveGMConversations(active: readonly GMConversationData[] = []): Record<string, GMConversationData> {
        return Object.fromEntries(active.filter(conversation => {
            const stored = this._gmConversations.get(conversation.cascadeId);
            return stored && conversation.calls.length && (!stored.trajectoryId || !conversation.trajectoryId
                || stored.trajectoryId === conversation.trajectoryId);
        }).map(conversation => [conversation.cascadeId, conversation]));
    }

    private _trim(): boolean {
        const sorted = sortByLastModified([...this._snapshots.values()]);
        if (sorted.length <= MAX_SNAPSHOTS) {
            return false;
        }

        let changed = false;
        const keepIds = new Set(sorted.slice(0, MAX_SNAPSHOTS).map(usage => usage.cascadeId));
        for (const cascadeId of [...this._snapshots.keys()]) {
            if (!keepIds.has(cascadeId)) {
                this._snapshots.delete(cascadeId);
                changed = true;
            }
        }
        if (!('workspaceKey' in this._scope)) {
            for (const cascadeId of [...this._gmConversations.keys()]) {
                if (!keepIds.has(cascadeId)) {
                    this._gmConversations.delete(cascadeId);
                    changed = true;
                }
            }
        }
        if (this._currentCascadeId && !this._snapshots.has(this._currentCascadeId)) {
            this._currentCascadeId = sorted[0]?.cascadeId || null;
            changed = true;
        }
        return changed;
    }

    private _persist(): void {
        if (!this._workspaceState) {
            return;
        }

        const snapshots: Record<string, ContextUsage> = {};
        for (const [cascadeId, usage] of this._snapshots) {
            snapshots[cascadeId] = { ...usage, title: '' };
        }
        const gmConversations: Record<string, GMConversationData> = {};
        for (const [cascadeId, conversation] of this._gmConversations) {
            gmConversations[cascadeId] = slimConversationForPersistence(conversation, 'readonly');
        }

        this._workspaceState.update(STORAGE_KEY, {
            version: 1,
            currentCascadeId: this._currentCascadeId,
            snapshots,
            gmConversations,
        } satisfies MonitorStoreState);
    }
}
