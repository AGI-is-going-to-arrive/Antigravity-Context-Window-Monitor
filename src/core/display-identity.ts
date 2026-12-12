// Host-only projection. Browser modules should import the DTOs with "import type".
import { createHmac } from 'node:crypto';
import {
    extractAuthorityFromWorkspaceUri, inPanelScope, isSidecarSubject, projectionWindowId,
    type SidecarSubject,
} from '../app/sidecar-types';
import {
    normalizeWorkspaceKey, UNATTRIBUTED_WORKSPACE_KEY, type LedgerAccountBucket, type LedgerSettledEntry,
} from '../daily-ledger';
import type { DailyStoreState } from '../daily-store';
import type { GMConversationData, GMSummary } from '../gm/types';
import type { Language } from '../i18n-core';
import type { MonitorDocumentBuildParams } from '../webview-document';
import { normalizeWorkspaceUri } from '../conversation-selector';
import { scrubSecretsFromBlock } from './ctxtext-inspector';
import { currentHistory, EMPTY_HISTORY, historicalProjects, type RequestHistory } from './request-history';

export type DisplayPolicy = 'local' | 'strict';

export interface WorkspaceDisplayIdentity {
    readonly workspaceHandle: string;
    readonly workspaceLabel: string;
    /** Attribution is a source fact, independent of the localized or masked display label. */
    readonly workspaceAttributed?: boolean;
}

export interface DisplayIdentity extends WorkspaceDisplayIdentity {
    readonly sessionHandle: string;
    readonly sessionLabel: string;
    readonly isCurrentWorkspace?: boolean;
    readonly isCurrentRepo?: boolean;
}

/** Only the host can supply these values. Never derive trust from WebView state or a query string. */
export interface DisplayScope {
    readonly host: 'ide' | 'sdk' | 'standalone' | 'cdp';
    /** IDE panel nonce, or the SDK's verified projectionWindowId. */
    readonly windowId?: string;
    readonly subject?: SidecarSubject;
    /** Explicit user choice, independent of the default account/path mask. */
    readonly explicitPrivacy?: boolean;
    readonly forceStrict?: boolean;
}

function hasPanelBinding(scope: DisplayScope): boolean {
    if (!scope.windowId?.trim()) { return false; }
    if (scope.host === 'ide') { return true; }
    if (!isSidecarSubject(scope.subject)) { return false; }
    // The SDK also supports session-less calls and an unauthenticated bootstrap
    // shell. Their synthetic subjects isolate polling but never grant local labels.
    return !/^sdk-(?:boot|win|default)-/.test(scope.subject.sessionId)
        && projectionWindowId(scope.subject) === scope.windowId;
}

export function resolveDisplayPolicy(scope?: DisplayScope): DisplayPolicy {
    if (!scope || scope.forceStrict || scope.explicitPrivacy === true || !hasPanelBinding(scope)) { return 'strict'; }
    if (scope.host === 'ide') { return 'local'; }
    if (scope.host !== 'sdk' || !scope.subject) { return 'strict'; }
    const sdkWindow = projectionWindowId(inPanelScope(scope.subject, 'sdk'));
    return sdkWindow === scope.windowId ? 'local' : 'strict';
}

export interface DisplaySessionSource {
    readonly cascadeId: string;
    readonly trajectoryId?: string;
    readonly stepCount?: number;
    readonly calls?: readonly unknown[];
    /** Current trajectory summary, never a prompt, transcript, or an old display label. */
    readonly summary?: string;
    readonly title?: string;
    readonly workspaceUris?: readonly string[];
    readonly gitRootUri?: string;
    readonly gitOriginUrl?: string;
    readonly repositoryName?: string;
    /** Optional history attribution matched by cascadeId within the same scope. */
    readonly workspace?: string;
    readonly authority?: string;
}

export interface DisplayProjectionOptions {
    /** Ephemeral host secret, stable for this panel/runtime only. */
    readonly secret: Uint8Array;
    readonly scope: DisplayScope;
    readonly language: Language;
    readonly fallbackAuthority?: string;
    /** Local account names, addresses and other host-known identifiers. */
    readonly protectedTerms?: readonly string[];
}

function decodedText(value: string): string {
    // Reject oversized/free-form payloads before applying any regular expressions.
    if (typeof value !== 'string' || !value || value.length > 4096) { return ''; }
    let text = value;
    for (let i = 0; i < 2 && /%[a-f0-9]{2}/i.test(text); i++) {
        try { text = decodeURIComponent(text); } catch { return ''; }
    }
    if (/%[a-f0-9]{2}/i.test(text)) { return ''; }
    return text.normalize('NFKC').replace(/\p{Cf}/gu, '').replace(/[\s\p{Cc}]+/gu, ' ').trim();
}

function projectBasename(value: string): string {
    const path = decodedText(value).replace(/\\/g, '/').split(/[?#]/, 1)[0]
        .replace(/^[a-z][\w+.-]*:\/\/[^/]*/i, '').replace(/^\/([a-z]:\/)/i, '$1').replace(/\/+$/, '');
    if (!path || /^\/\/[^/]+$/.test(path)
        || /^(?:[a-z]:|~|\$HOME|\/(?:Users|home)(?:\/[^/]+)?|[a-z]:\/Users\/[^/]+)$/i.test(path)) {
        return '';
    }
    const leaf = path.slice(path.lastIndexOf('/') + 1);
    return /^(?:\.{1,2}|\[.*\]|<.*>)$/.test(leaf) || /[:@]/.test(leaf) ? '' : leaf;
}

function labelSanitizer(protectedTerms: readonly string[]) {
    const terms = new Set<string>();
    for (const term of protectedTerms) {
        const clean = decodedText(term);
        if (!clean) { continue; }
        terms.add(clean);
        if (clean.includes('@')) {
            const [user, domain] = clean.split('@');
            if (user.length >= 3) { terms.add(user); }
            if (domain?.length >= 4) { terms.add(domain); }
        }
    }
    const patterns = [...terms].filter(Boolean).sort((a, b) => b.length - a.length)
        .map(term => new RegExp(term.replace(/[.*+?^$()|[\]{}\\]/g, '\\$&'), 'giu'));
    return (raw: string, limit: number): string => {
        const text = decodedText(raw);
        if (!text || /^(?:untitled|\[(?:masked|redacted.*|已打码)\]|<workspace.*>)$/i.test(text)) { return ''; }
        // Scrub the full string before truncation so a truncated credential cannot bypass detection.
        let clean = scrubSecretsFromBlock(text).text
            .replace(/\[REDACTED(?::[A-Z0-9_]+)?\]/gi, '…')
            // A POSIX path can follow prose directly, including CJK and Markdown delimiters.
            .replace(/(?:[a-z][\w+.-]*:\/\/|[a-z]:[\\/]|\\\\|~[\\/]|(?<![\p{L}\p{N}._<\-])\/|(?<=<)\/(?![a-z][\w.-]*>)|(?<=\p{Script=Han})\/(?=[a-z0-9._-]|[^\s/]+\/)|\/(?:Users|home|private|var|opt|tmp|Volumes|mnt|root|srv|etc)\/).*$/iu, ' …')
            .replace(/[^\s<>()]+@[^\s<>()]+/gu, '…')
            .replace(/\b(?:bearer|basic)\s+\S+|\b(?:password|passwd|token|secret|api[_ -]?key)\s*[:=]\s*\S+/gi, '…')
            .replace(/\b(?:[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}|[a-z0-9_-]{40,})\b/gi, '…');
        for (const pattern of patterns) { clean = clean.replace(pattern, '…'); }
        clean = clean.replace(/(?:…\s*){2,}/gu, '… ').trim();
        if (!/[\p{L}\p{N}]/u.test(clean)) { return ''; }
        const chars = Array.from(clean);
        return chars.length > limit ? chars.slice(0, limit - 1).join('').trimEnd() + '…' : clean;
    };
}

/** Create once per render from current host data. No mutable/global label cache or serialization. */
export function createDisplayIdentityProjection(options: DisplayProjectionOptions) {
    const { scope, secret, language, fallbackAuthority } = options;
    if (secret.byteLength < 16) { throw new Error('Missing display identity secret'); }
    const policy = resolveDisplayPolicy(scope);
    const key = createHmac('sha256', secret).update(JSON.stringify(['display-v1', scope.host, scope.windowId])).digest();
    const handle = (kind: 's' | 'w' | 'r', value: string) =>
        kind + ':' + createHmac('sha256', key).update(kind + ':' + value).digest('hex').slice(0, 24);
    const label = labelSanitizer(policy === 'local' ? options.protectedTerms ?? [] : []);
    const bi = (en: string, zh: string) => language === 'zh' ? zh : language === 'both' ? en + ' / ' + zh : en;
    const alias = (kind: string, id: string) => kind + ' #' + id.slice(2, 8).toUpperCase();
    const workspaces = new Map<string, WorkspaceDisplayIdentity>();

    function workspace(raw = '', authority?: string, repositoryName = ''): WorkspaceDisplayIdentity {
        const repo = repositoryName.trim();
        // Ledger keys may already include an authority. Never put it in the label.
        const split = /^([^/\\]+?)::(.*)$/.exec(raw);
        const uri = split?.[2] ?? raw;
        let remote = split?.[1] || authority;
        if (!remote && uri) {
            try { remote = extractAuthorityFromWorkspaceUri(uri, fallbackAuthority); }
            catch { remote = fallbackAuthority; }
        }
        const canonical = normalizeWorkspaceKey(uri, remote);
        const unknown = canonical === UNATTRIBUTED_WORKSPACE_KEY;
        const identityKey = unknown && repo ? JSON.stringify(['repo', remote, repo]) : canonical;
        const previous = workspaces.get(identityKey);
        if (previous) { return previous; }
        const workspaceHandle = handle('w', identityKey);
        const short = policy === 'local' ? label(projectBasename(unknown ? repo : uri), 48) : '';
        const workspaceAttributed = !unknown || !!repo;
        const workspaceLabel = short || (!workspaceAttributed
            ? bi('Unattributed', '未归属') : alias(bi('Project', '项目'), workspaceHandle));
        const result = Object.freeze({ workspaceHandle, workspaceLabel, workspaceAttributed });
        workspaces.set(identityKey, result);
        return result;
    }

    function session(source: DisplaySessionSource): DisplayIdentity {
        const sessionHandle = handle('s', source.cascadeId);
        const path = source.workspaceUris?.find(uri => uri.trim()) || source.gitRootUri || source.workspace;
        const project = workspace(path, source.authority, source.repositoryName);
        const summary = source.summary?.trim();
        const raw = summary && summary !== source.cascadeId ? summary : source.title?.trim();
        const title = policy === 'local' && raw && raw !== source.cascadeId && raw !== source.cascadeId.slice(0, 8)
            ? label(raw, 90) : '';
        return Object.freeze({
            ...project, sessionHandle,
            sessionLabel: title || alias(bi('Session', '会话'), sessionHandle),
        });
    }

    function requestHandle(sessionHandle: string, fingerprint: string): string {
        return handle('r', JSON.stringify([sessionHandle, fingerprint]));
    }

    return { policy, workspace, session, requestHandle, sessionHandle: (id: string) => handle('s', id) };
}

export type DisplayIdentityProjection = ReturnType<typeof createDisplayIdentityProjection>;

/** Only for the host renderer. Maps are joined before serialization, never sent as raw lookup tables. */
export interface DisplayMetadata {
    readonly displayPolicy: DisplayPolicy;
    readonly displayLocalAvailable: boolean;
    readonly displayIdentities: ReadonlyMap<string, DisplayIdentity>;
    readonly workspaceDisplayIdentities: ReadonlyMap<string, WorkspaceDisplayIdentity>;
    readonly displayRequestHandle: DisplayIdentityProjection['requestHandle'];
}

interface DisplayHistory {
    readonly requestHistory?: RequestHistory;
    readonly workspaceUris?: readonly string[];
    readonly activeCascadeId?: string | null;
    readonly trajectories: readonly DisplaySessionSource[];
    readonly fallbacks: readonly (readonly DisplaySessionSource[])[];
    readonly active: readonly LedgerAccountBucket[];
    readonly settled: readonly LedgerSettledEntry[];
    readonly archive?: DailyStoreState;
    readonly ledgerHandle?: (raw: string) => string;
}

// The same renderer can receive partial or cached parameters. Only use a label
// map with the policy and handle factory under which the host projected it.
const projections = new WeakMap<ReadonlyMap<string, DisplayIdentity>, DisplayMetadata>();
const anonymousPanels = new WeakMap<DisplayMetadata, DisplayIdentityProjection['sessionHandle']>();
const requestHistories = new WeakMap<DisplayMetadata, { source: RequestHistory; visible: RequestHistory }>();

/** Only the exact host projection carries this grant, never a serialized or mixed snapshot. */
export function getRequestHistory(display: DisplayMetadata): RequestHistory {
    const view = requestHistories.get(display);
    return view && currentHistory(view.source) ? view.visible : EMPTY_HISTORY;
}

export function currentDisplayMetadata(fields: Partial<DisplayMetadata>): DisplayMetadata | undefined {
    const display = fields.displayIdentities && projections.get(fields.displayIdentities);
    const grant = display && requestHistories.get(display);
    if (grant && !currentHistory(grant.source)) { return; }
    return display && display.displayPolicy === fields.displayPolicy
        && display.displayLocalAvailable === fields.displayLocalAvailable
        && display.displayRequestHandle === fields.displayRequestHandle ? display : undefined;
}

export function buildDisplayMetadata(options: DisplayProjectionOptions, history: DisplayHistory): DisplayMetadata {
    const projection = createDisplayIdentityProjection(options);
    const sessions = new Map<string, DisplayIdentity>();
    const projects = new Map<string, WorkspaceDisplayIdentity>();
    const attributed = new Map<string, WorkspaceDisplayIdentity | null>();
    const registered = new Map<string, WorkspaceDisplayIdentity>();
    function register(key: string, authority?: string) {
        const cacheKey = (authority || '') + '\u0000' + key;
        const cached = registered.get(cacheKey);
        if (cached) { return cached; }
        const label = projection.workspace(key, authority);
        registered.set(cacheKey, label);
        const outputKey = key === UNATTRIBUTED_WORKSPACE_KEY ? key : history.ledgerHandle?.(key) ?? key;
        projects.set(outputKey, label);
        return label;
    }
    function indexBreakdown(stats?: LedgerAccountBucket['workspaceBreakdown']) {
        if (stats) { for (const [key, value] of Object.entries(stats)) { register(key, value.authority); } }
    }
    function indexCall(call: { workspace?: string; authority?: string; cascadeId?: string }) {
        const { workspace, authority, cascadeId } = call;
        if (!workspace || workspace === UNATTRIBUTED_WORKSPACE_KEY) { return; }
        const candidate = register(workspace, authority);
        if (!cascadeId) { return; }
        const prior = attributed.get(cascadeId);
        // Never assign all calls in a multi-project conversation to an arbitrary folder.
        if (prior === undefined) { attributed.set(cascadeId, candidate); }
        else if (prior && prior.workspaceHandle !== candidate.workspaceHandle) { attributed.set(cascadeId, null); }
    }
    for (const bucket of history.active) {
        indexBreakdown(bucket.workspaceBreakdown);
        bucket.recordedCalls?.forEach(indexCall);
    }
    for (const entry of history.settled) {
        indexBreakdown(entry.workspaceBreakdown);
        entry.settledCalls?.forEach(indexCall);
    }
    const ledgerSessions = new Set(attributed.keys());
    const liveSources = new Set([history.activeCascadeId]);
    for (const record of Object.values(history.archive?.records ?? {})) {
        for (const cycle of record.cycles) {
            indexBreakdown(cycle.workspaceBreakdown);
            if (cycle.lateMergedCalls) { Object.values(cycle.lateMergedCalls).forEach(indexCall); }
        }
    }
    const sources = new Map<string, DisplaySessionSource>();
    for (const group of [history.trajectories, ...history.fallbacks]) {
        for (const source of group) {
            if (!source.cascadeId) { continue; }
            // Empty persisted summaries can accompany a history-only session.
            if (source.calls?.length !== 0 || source.authority || source.workspaceUris?.length
                || source.gitRootUri || source.workspace) { liveSources.add(source.cascadeId); }
            const previous = sources.get(source.cascadeId);
            if (!previous) { sources.set(source.cascadeId, source); continue; }
            if (previous.trajectoryId && previous.trajectoryId !== source.trajectoryId) { continue; }
            // A cold snapshot can lack a title. Never let an older GM fallback
            // replace a live title, or cross a trajectory replacement.
            if ((!previous.summary || previous.summary === previous.cascadeId) && !previous.title && source.title) {
                sources.set(source.cascadeId, { ...previous, title: source.title });
            }
        }
    }
    // Compare host identities before removing paths. Never compare projected names.
    const roots = new Set(history.workspaceUris?.map(uri => normalizeWorkspaceUri(uri)).filter(Boolean));
    const current = history.activeCascadeId && sources.get(history.activeCascadeId);
    const repoRoot = current && current.gitRootUri && normalizeWorkspaceUri(current.gitRootUri);
    for (const [id, source] of sources) {
        const identity = projection.session(source);
        const known = attributed.get(id);
        const hasRoot = source.workspaceUris?.some(uri => uri.trim()) || source.gitRootUri || source.workspace;
        const inWorkspace = (uri: string) => roots.has(normalizeWorkspaceUri(uri));
        const isCurrentWorkspace = roots.size > 0 && (source.workspaceUris?.some(inWorkspace)
            || (!!source.gitRootUri && inWorkspace(source.gitRootUri)));
        const isCurrentRepo = !!current && (current.gitOriginUrl && source.gitOriginUrl
            ? current.gitOriginUrl === source.gitOriginUrl
            : repoRoot && source.gitRootUri ? repoRoot === normalizeWorkspaceUri(source.gitRootUri)
            : !!current.repositoryName && current.repositoryName === source.repositoryName
                && projection.session(current).workspaceHandle === identity.workspaceHandle);
        sessions.set(id, { ...identity, ...(known && !hasRoot ? known : {}), isCurrentWorkspace, isCurrentRepo });
    }
    const display: DisplayMetadata = {
        displayPolicy: projection.policy,
        displayLocalAvailable: resolveDisplayPolicy({ ...options.scope, explicitPrivacy: false }) === 'local',
        displayIdentities: sessions,
        workspaceDisplayIdentities: projects,
        displayRequestHandle: projection.requestHandle,
    };
    if (display.displayLocalAvailable && history.requestHistory?.length && currentHistory(history.requestHistory)
        && (!options.fallbackAuthority || options.fallbackAuthority === 'local')) {
        const live = new Map<string, DisplaySessionSource | null>();
        for (const tr of history.trajectories) {
            live.set(tr.cascadeId, live.has(tr.cascadeId) ? null : tr);
        }
        const localProjects = new Set(history.workspaceUris?.map(uri => projection.workspace(uri).workspaceHandle));
        const remote = (uri: string) => /^(?:vscode-remote:|ssh:|[\\/]{2}|file:\/\/[^/])/i.test(uri.trim());
        const archived = history.archive && !history.workspaceUris?.some(remote)
            ? historicalProjects(history.requestHistory, history.archive) : undefined;
        const visible = history.requestHistory.filter(({ cascadeId, trajectoryId, calls }) => {
            const tr = live.get(cascadeId);
            const known = attributed.get(cascadeId);
            const currentId = sources.get(cascadeId)?.trajectoryId;
            if (!calls.length || tr === null || tr?.stepCount === 0 || known === null
                || (trajectoryId && currentId && trajectoryId !== currentId)) { return false; }
            // Do not borrow a title from a cached GM summary, picker or another host.
            const paths = tr?.workspaceUris?.length ? tr.workspaceUris : tr?.gitRootUri ? [tr.gitRootUri] : [];
            if ((tr?.authority && tr.authority !== 'local') || paths.some(remote)) { return false; }
            const identity = projection.session(tr ?? { cascadeId });
            // A calendar grant is only for history. The identity is shared by
            // both tabs, including live GM calls without a listed trajectory.
            const historical = !liveSources.has(cascadeId) && archived?.get(cascadeId);
            const project = known && (tr || ledgerSessions.has(cascadeId)
                ? localProjects.has(known.workspaceHandle)
                : historical && register(historical, 'local') === known) ? known : undefined;
            if (project && paths.length && project.workspaceHandle !== identity.workspaceHandle) { return false; }
            const last = calls[calls.length - 1];
            const alias = projection.session({ cascadeId }).sessionLabel;
            const sessionLabel = projection.policy === 'local' && identity.sessionLabel === alias
                ? [options.language === 'zh' ? '历史' : 'History', last.modelDisplay || last.responseModel,
                    last.createdAt.slice(0, 10), alias.slice(-7)].filter(Boolean).join(' · ')
                : identity.sessionLabel;
            sessions.set(cascadeId, { ...(tr && sessions.get(cascadeId)), ...identity, ...project, sessionLabel });
            return true;
        });
        requestHistories.set(display, { source: history.requestHistory, visible: Object.freeze(visible) });
    }
    projections.set(sessions, display);
    if (!hasPanelBinding(options.scope)) { anonymousPanels.set(display, projection.sessionHandle); }
    return display;
}

/** Redact the graph in one namespace, including nodes which have no trajectory
 * yet. Preserve coverage, direct costs and inclusive totals without recomputing them. */
function anonymousCollaboration(
    params: MonitorDocumentBuildParams, route: (id: string) => string,
): Pick<MonitorDocumentBuildParams, 'swarmTopology' | 'swarmGroupCost' | 'swarmOverview'> {
    const { swarmTopology: topology, swarmGroupCost: cost, swarmOverview: overview } = params;
    const ids = (values?: Iterable<string>) => Array.from(values ?? [], route);
    const phase = (value?: string) =>
        value && /^(?:WORKING|WAITING|RUNNING|IDLE|DONE|COMPLETED|FAILED|KILLED|STOPPED|UNKNOWN)$/i.test(value) ? value : undefined;
    const alias = (id: string) => '#' + route(id).slice(2, 8).toUpperCase();
    return {
        swarmTopology: topology ? {
            ...topology, lineage: undefined,
            nodesById: new Map([...topology.nodesById].map(([id, n]) => [route(id), {
                cascadeId: route(n.cascadeId), rootId: route(n.rootId),
                directParentId: n.directParentId ? route(n.directParentId) : null,
                subSwarmCoordinatorId: n.subSwarmCoordinatorId ? route(n.subSwarmCoordinatorId) : null,
                memberName: alias(id), relationshipKind: n.relationshipKind, evidenceSource: n.evidenceSource,
                confidence: n.confidence, freshnessMs: n.freshnessMs, phase: phase(n.phase), killed: n.killed,
                lastObservedAt: n.lastObservedAt, contextPct: n.contextPct, isCoordinator: n.isCoordinator,
                hasConflict: n.hasConflict, isOrphan: n.isOrphan, cycleDetected: n.cycleDetected,
                isStaleManifest: n.isStaleManifest, hasUnknownRole: n.hasUnknownRole,
                duplicateNameConflict: n.duplicateNameConflict,
            }])),
            groupsByRootId: new Map([...topology.groupsByRootId].map(([id, group]) => [route(id), {
                rootId: route(group.rootId), title: alias(id), coordinatorIds: ids(group.coordinatorIds),
                memberIds: ids(group.memberIds), activeMemberIds: ids(group.activeMemberIds),
                killedMemberIds: ids(group.killedMemberIds),
                nestedSubSwarmCoordinatorIds: ids(group.nestedSubSwarmCoordinatorIds),
                hasConflict: group.hasConflict, coordinatorDeleted: group.coordinatorDeleted,
                isStaleManifest: group.isStaleManifest,
            }])),
            anomalies: (topology.anomalies ?? []).map(a => ({
                kind: a.kind, detail: a.kind, cascadeId: a.cascadeId ? route(a.cascadeId) : undefined,
                rootId: a.rootId ? route(a.rootId) : undefined,
            })),
        } : null,
        swarmGroupCost: cost ? {
            ...cost, rootId: route(cost.rootId), lineageRollup: undefined,
            directCostByMember: Object.fromEntries(Object.entries(cost.directCostByMember).map(([id, member]) => [
                route(id), { ...member, cascadeId: route(id) },
            ])),
        } : null,
        swarmOverview: overview ? {
            ...overview, rootId: route(overview.rootId), title: alias(overview.rootId),
            members: overview.members.map(member => ({
                ...member, cascadeId: route(member.cascadeId), memberName: alias(member.cascadeId),
                role: undefined, assignedModel: undefined, measuredModel: undefined, phase: phase(member.phase),
            })),
        } : null,
    };
}

/** Project every title-bearing representation, including JSON aliases and hidden tabs. */
export function withDisplayMetadata<T extends MonitorDocumentBuildParams>(params: T, display: DisplayMetadata): T & DisplayMetadata {
    const identity = (id: string) => display.displayIdentities.get(id);
    const anonymous = anonymousPanels.get(display);
    const route = (id: string) => anonymous ? identity(id)?.sessionHandle ?? anonymous(id) : id;
    // Keep all joins consistent without exposing the routing IDs of a live
    // session to the bootstrap shell or a session-less SDK request.
    let output = display;
    if (anonymous) {
        const safe = new Map([...display.displayIdentities.values()].map(item => [item.sessionHandle, item]));
        output = { ...display, displayIdentities: safe };
        projections.set(safe, output);
    }
    const named = <U extends { cascadeId: string; title: string }>(item: U): U =>
        ({ ...item, cascadeId: route(item.cascadeId), title: identity(item.cascadeId)?.sessionLabel ?? '',
            // Some providers extend a usage reading with trajectory fields.
            // They must not bypass the title/path projection in snapshot.data.
            ...('summary' in item ? { summary: undefined } : {}),
            ...('workspaceUris' in item ? { workspaceUris: undefined, trajectoryMetadata: undefined } : {}),
            ...(anonymous && 'trajectoryId' in item ? { trajectoryId: undefined } : {}) });
    // A cached conversation can outlive a replaced trajectory. Drop mismatches
    // before comparing call counts or stripping IDs for anonymous panels.
    const live = new Map(params.allTrajectories?.map(t => [t.cascadeId, t.trajectoryId]));
    const matches = (item: GMConversationData) => !item.trajectoryId || !live.get(item.cascadeId)
        || live.get(item.cascadeId) === item.trajectoryId;
    const gm = (value: GMSummary) => ({ ...value, conversations: value.conversations.filter(matches).map(named) });
    const conversations = params.gmConversations;
    const options = params.conversationOptions?.map(item => ({
        ...named(item), workspaceLabel: identity(item.cascadeId)?.workspaceLabel ?? '',
    }));
    const binding = anonymous ? {
        activeConversationId: params.activeConversationId ? route(params.activeConversationId) : null,
        pinnedConversationId: params.pinnedConversationId ? route(params.pinnedConversationId) : null,
        inspectedMemberId: params.inspectedMemberId ? route(params.inspectedMemberId) : null,
        lockedRootId: params.lockedRootId ? route(params.lockedRootId) : null,
        inspectedMemberLabel: null, retargetOfferTitle: null, retargetOfferId: null,
        ...anonymousCollaboration(params, route),
        observation: params.observation ? {
            ...params.observation,
            rootCascadeId: params.observation.rootCascadeId ? route(params.observation.rootCascadeId) : null,
            subjectCascadeId: params.observation.subjectCascadeId ? route(params.observation.subjectCascadeId) : null,
            speedCallId: null,
        } : null,
    } : {};
    return {
        ...params, ...output, ...binding,
        ...(anonymous && params.extras ? { extras: { ...params.extras, ...output, ...binding, conversationOptions: options } } : {}),
        ...(params.currentUsage ? { currentUsage: named(params.currentUsage) } : {}),
        ...(params.data ? { data: named(params.data) } : {}),
        ...(params.allTrajectoryUsages ? { allTrajectoryUsages: params.allTrajectoryUsages.map(named) } : {}),
        ...(params.allTrajectories ? { allTrajectories: params.allTrajectories.map(item => ({
            ...item, summary: identity(item.cascadeId)?.sessionLabel ?? '',
            ...(anonymous ? { cascadeId: route(item.cascadeId), trajectoryId: '', parentTrajectoryId: undefined,
                parentCascadeId: item.parentCascadeId ? route(item.parentCascadeId) : undefined, swarmId: undefined } : {}),
        })) } : {}),
        ...(options ? { conversationOptions: options } : {}),
        ...(params.gmSummary ? { gmSummary: gm(params.gmSummary) } : {}),
        ...(params.gmFullSummary ? { gmFullSummary: gm(params.gmFullSummary) } : {}),
        ...(conversations ? { gmConversations: Object.fromEntries(Object.entries(conversations)
            .filter(([id, conv]) => id === conv.cascadeId && matches(conv))
            .map(([id, conv]): [string, GMConversationData] => [route(id), named(conv)])) } : {}),
        ...(params.calendarOptions ? { calendarOptions: {
            ...params.calendarOptions, workspaceDisplayIdentities: display.workspaceDisplayIdentities,
        } } : {}),
    };
}
