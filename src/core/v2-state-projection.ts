// ─── Tolerant Zero-Text & Zero-PII State Projection Layer ────────────────────
// Consolidates v2-projection*.ts + v2-storage-inventory.ts + phase0-workspace-projection.ts:
// 1. Zero raw prompt/response/title/checkpoint/git-credential persistence across
//    state-v1.json, telemetry-v2/**, AND gunzipped v1-rollback.json.gz.
// 2. Zero plaintext email persistence on disk (TOS-F04): NO v2StorageMeta.owners map!
//    All on-disk account keys/fields persist as `acct-<hmac>`, backed by an in-memory-only
//    live session email display map (populated from GetUserStatus / active runtime) and
//    `Account #a1b2` fallback labels for historical signed-out hashes.
// 3. Conflict-tolerant call deduplication (`mergeConversationCallsLossless`): coexisting
//    provisional (`stepIndices: []`) and settled (`stepIndices: [k, ...]`) records across
//    single- and multi-step `executionId`s deduplicate cleanly (`gmTrackerState` / newest
//    settled record wins over stale `workspaces[*]` snapshots — zero EV1AMBIGUOUS / EV1INCOMPLETE).
// 4. Preserves unknown scalar/object `global.*` preferences, `null` global slots, compound
//    Antigravity `video/(?:audio|text|videoframe)/<mime>` + `image/svg+xml` MIME types, and
//    BOTH single-root AND multi-root (`root.includes('|')`) legacy workspace buckets.

import { createHash, createHmac } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { projectStepEvent } from '../activity/helpers';
import type { StepEvent } from '../activity/types';
import {
    cacheWriteSplit,
    safeErrorMessage,
    slimConversationForPersistence,
    slimSummaryForPersistence,
    type GMConversationData,
    type GMSummary,
    type GMTrackerState,
} from '../gm/types';
import { parseErrorCode } from '../gm/summary';
import { canonicalWorkspaceRoots, workspaceKeyForRoots, workspaceMap, type WorkspaceIndexEntry } from '../monitor-store';
import { mapRollingPoolOwner, rollingPipeEmail, rollingPoolName } from '../quota-runway';
import { canonical, digest, object, scanSha256Canonical, scanSync, storageError, type JsonMap } from './sharded-json-store';
import {
    CONVERSATIONS_INDEX_PAGE_SIZE,
    count,
    identifier,
    immutableJson,
    isImmutableJson,
    jsonCopy,
    list,
    projectionFailure,
    record,
    safeKey,
    sanitizeGitRemoteUrl,
    type ProjectionRecord,
    type V1Projection,
} from './v2-schemas';

export type Rule = (value: unknown) => unknown;

export const wire = (value: unknown): ProjectionRecord => record(jsonCopy(value));

// Keep the descriptor, key and depth checks of jsonCopy at the two levels
// split into batches. Empty keys are allowed in JSON (e.g. account buckets).
function* scanCopyRecord(src: ProjectionRecord, depth: number): Generator<void, ProjectionRecord> {
    const out: ProjectionRecord = {};
    let n = 0;
    for (const k of Object.keys(src)) {
        const d = Object.getOwnPropertyDescriptor(src, k);
        if (!d || !('value' in d)) { return projectionFailure(); }
        if (d.value === undefined) { continue; }
        out[k && safeKey(k)] = depth === 0 && (k === 'global' || k === 'workspaces') && object(d.value) && !isImmutableJson(d.value)
            ? yield* scanCopyRecord(record(d.value), 1)
            : jsonCopy(d.value, depth + 1);
        if (!depth || ++n % 4 === 0) { yield; }
    }
    return out;
}
export const scanWireEnvelope = (value: unknown): Generator<void, ProjectionRecord> => scanCopyRecord(record(value), 0);

export function numericParity(raw: unknown, output: unknown): void {
    if (typeof raw === 'number' || typeof raw === 'boolean' || raw === null) {
        if (raw !== output) { return projectionFailure(); }
    } else if (Array.isArray(raw)) {
        if (!Array.isArray(output) || output.length !== raw.length) { return projectionFailure(); }
        raw.forEach((item, index) => numericParity(item, output[index]));
    } else if (raw && typeof raw === 'object') {
        for (const [name, value] of Object.entries(raw)) {
            numericParity(value, (output as ProjectionRecord | undefined)?.[name]);
        }
    }
}

// ─── Stateless Pre-Scrub Activity Step Identity (D01, Zero Memory Leak) ──────

const activityDigestFields = [
    'cascadeId', 'source', 'stepIndex', 'category', 'timestamp', 'icon',
    'toolName', 'detail', 'userInput', 'fullUserInput', 'aiResponse', 'fullAiResponse',
] as const;

function frameActivityTuple(domain: string, values: unknown[]): Buffer {
    const hash = createHash('sha256').update(domain).update('\0');
    for (const value of values) {
        let tag: number;
        let bytes: Buffer;
        if (value === undefined || value === null) {
            tag = value === null ? 1 : 0;
            bytes = Buffer.alloc(0);
        } else if (typeof value === 'string') {
            tag = 2;
            bytes = Buffer.from(value, 'utf16le');
        } else if (typeof value === 'number' && Number.isFinite(value)) {
            tag = 3;
            bytes = Buffer.alloc(8);
            bytes.writeDoubleLE(value);
        } else {
            return projectionFailure();
        }
        const header = Buffer.alloc(5);
        header[0] = tag;
        header.writeUInt32LE(bytes.length, 1);
        hash.update(header).update(bytes);
    }
    return hash.digest();
}

const digestOfActivity = (raw: ProjectionRecord) =>
    frameActivityTuple('activity-fields-v2', activityDigestFields.map(name => raw[name]));
const aliasOfActivity = (raw: ProjectionRecord) =>
    typeof raw.stepFingerprint === 'string' && raw.stepFingerprint
        ? frameActivityTuple('activity-alias-v2', [raw.stepFingerprint])
        : undefined;
const macHex = (key: Buffer, data: Buffer) => createHmac('sha256', key).update(data).digest('hex');
const bindingOfSafeActivity = (safe: ProjectionRecord) =>
    frameActivityTuple('activity-safe-v2', [...activityDigestFields, 'stepFingerprint'].map(name => safe[name])).toString('hex');

export function buildActivityStepFingerprint(event: ProjectionRecord | StepEvent, key: Buffer): string {
    if (!Buffer.isBuffer(key) || key.length !== 32) { return projectionFailure(); }
    return `v2:${macHex(key, digestOfActivity(event as ProjectionRecord))}`;
}

export function activityIdentity(raw: ProjectionRecord, safe: ProjectionRecord, key?: Buffer): ProjectionRecord {
    if (key !== undefined && (!Buffer.isBuffer(key) || key.length !== 32)) { return projectionFailure(); }
    const binding = bindingOfSafeActivity(safe);

    // Already HMAC-keyed v2 record
    if (typeof raw.activityId === 'string' && /^v2:[0-9a-f]{64}$/.test(raw.activityId)) {
        const alias = typeof raw.activityAlias === 'string' && /^[0-9a-f]{64}$/.test(raw.activityAlias)
            ? raw.activityAlias
            : undefined;
        if (!key) {
            return {
                activityId: raw.activityId,
                ...(typeof raw.activityProof === 'string' ? { activityProof: raw.activityProof } : {}),
                ...(alias ? { activityAlias: alias } : {}),
            };
        }
        const proof = macHex(key, frameActivityTuple('activity-proof-v2', [raw.activityId, alias, binding]));
        return {
            activityId: raw.activityId,
            activityProof: proof,
            ...(alias ? { activityAlias: alias } : {}),
        };
    }

    // Pre-scrubbed in-memory event carrying stateless SHA-256 pre-digest
    const preDigestHex = typeof raw.activityPreDigest === 'string' && /^[0-9a-f]{64}$/.test(raw.activityPreDigest)
        ? raw.activityPreDigest
        : null;
    const preAliasHex = typeof raw.activityPreAlias === 'string' && /^[0-9a-f]{64}$/.test(raw.activityPreAlias)
        ? raw.activityPreAlias
        : null;

    const digestBuf = preDigestHex ? Buffer.from(preDigestHex, 'hex') : digestOfActivity(raw);
    const aliasBuf = preAliasHex ? Buffer.from(preAliasHex, 'hex') : aliasOfActivity(raw);

    if (!key) {
        return {
            activityPreDigest: digestBuf.toString('hex'),
            ...(aliasBuf ? { activityPreAlias: aliasBuf.toString('hex') } : {}),
        };
    }

    const id = `v2:${macHex(key, digestBuf)}`;
    const aliasId = aliasBuf ? macHex(key, aliasBuf) : undefined;
    const proof = macHex(key, frameActivityTuple('activity-proof-v2', [id, aliasId, binding]));
    return {
        activityId: id,
        activityProof: proof,
        ...(aliasId ? { activityAlias: aliasId } : {}),
    };
}

export const activityShape = (eventRule: Rule): Rule => value => {
    const root = record(value);
    if (root.version !== 1) { return projectionFailure(); }
    const projectSteps = (items: unknown) => list(items).map(item => eventRule(record(item)));
    const projectSum = (rawSum: unknown): ProjectionRecord => {
        const s = record(rawSum);
        return {
            ...s,
            recentSteps: projectSteps(s.recentSteps ?? []),
            ...(s.gmModelBreakdown && typeof s.gmModelBreakdown === 'object'
                ? { gmModelBreakdown: scrubModelBreakdownMap(record(s.gmModelBreakdown)) }
                : {}),
        };
    };
    const out: ProjectionRecord = { ...root, version: 1, summary: projectSum(root.summary) };
    if (root.archives !== undefined) {
        out.archives = list(root.archives).map(item => {
            const arch = record(item);
            return {
                ...arch,
                summary: projectSum(arch.summary),
                ...(arch.recentSteps !== undefined ? { recentSteps: projectSteps(arch.recentSteps) } : {}),
            };
        });
    }
    if (root.gmModelBreakdown && typeof root.gmModelBreakdown === 'object') {
        out.gmModelBreakdown = scrubModelBreakdownMap(record(root.gmModelBreakdown));
    }
    return out;
};

export function projectActivityState(value: unknown, key: Buffer): ProjectionRecord {
    return wire(activityShape(item => projectStepEvent(item as StepEvent, key))(value));
}

// In-memory serialization may carry a keyed identity through without a key.
// A disk read must authenticate it before the tracker can use or compact it.
function verifyStoredStep(event: ProjectionRecord, key?: Buffer): void {
    const projected = projectStepEvent(event as unknown as StepEvent, key) as unknown as ProjectionRecord;
    if (event.activityId !== undefined || event.activityProof !== undefined || event.activityAlias !== undefined) {
        if (!key || event.activityId !== projected.activityId || event.activityProof !== projected.activityProof
            || event.activityAlias !== projected.activityAlias || event.activityPreDigest !== undefined
            || event.activityPreAlias !== undefined) { return projectionFailure(); }
    }
}

export function verifyLegacyActivityState(value: unknown, key?: Buffer): void {
    activityShape(item => verifyStoredStep(record(item), key))(wire(value));
}

function scrubModelBreakdownMap(map: ProjectionRecord): ProjectionRecord {
    return Object.fromEntries(Object.entries(map).map(([modelKey, rawStats]) => {
        const stats = record(rawStats);
        return [modelKey, { ...stats, promptSectionTitles: [] }];
    }));
}

// ─── In-Memory-Only Live Email Display & Account HMAC Registry (TOS-F04) ─────
// NEVER persisted to disk (`v2StorageMeta.owners` is permanently abolished).

const ACCOUNT_HASH_RE = /^acct-[0-9a-f]{24,64}$/;
// A pipe is valid in the local part. It cannot be a domain character.
const PLAUSIBLE_EMAIL_RE = /^[^\s@/<>"'\\:]{1,128}@[^\s@/<>"'\\|:]{1,255}$/;
const liveAccountEmails = new Set<string>();

export function isHashedAccountId(value: string): boolean {
    return ACCOUNT_HASH_RE.test(value);
}

export function registerLiveAccountEmail(email: string | null | undefined): void {
    if (typeof email !== 'string') { return; }
    const trimmed = email.trim();
    if (!trimmed || isHashedAccountId(trimmed) || trimmed === '__global__' || trimmed === '__shared__') { return; }
    if (PLAUSIBLE_EMAIL_RE.test(trimmed)) {
        liveAccountEmails.add(trimmed);
    }
}

function registerCandidateEmailToken(raw: string): void {
    const at = raw.indexOf('@');
    if (at <= 0) { return; }
    const end = raw.slice(at + 1).search(/[|:]/);
    registerLiveAccountEmail(end < 0 ? raw : raw.slice(0, at + 1 + end));
}

export function registerLiveAccountEmailsFromValue(value: unknown, depth = 0): void {
    if (depth > 8 || value === null || value === undefined) { return; }
    if (typeof value === 'string') {
        registerCandidateEmailToken(value);
        return;
    }
    if (Array.isArray(value)) {
        for (let i = 0; i < Math.min(value.length, 200); i++) {
            registerLiveAccountEmailsFromValue(value[i], depth + 1);
        }
        return;
    }
    if (typeof value === 'object') {
        for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
            const owner = k.startsWith('|') && object(v) && Array.isArray(v.samples) && v.poolKey === rollingPoolName(k)
                ? rollingPipeEmail(k) : undefined;
            if (owner) { registerLiveAccountEmail(owner); } else { registerCandidateEmailToken(k); }
            registerLiveAccountEmailsFromValue(v, depth + 1);
        }
    }
}

export function getLiveAccountEmails(): readonly string[] {
    return [...liveAccountEmails];
}

export function clearLiveAccountEmailsForTesting(): void {
    liveAccountEmails.clear();
}

export function computeAccountHmacId(owner: string, installationKey: Buffer): string {
    if (!Buffer.isBuffer(installationKey) || installationKey.length !== 32) { return projectionFailure(); }
    if (!owner) { return ''; }
    if (owner === '__global__' || owner === '__shared__' || owner === 'default' || owner === 'unverified_cli') {
        return owner;
    }
    if (isHashedAccountId(owner)) { return owner; }
    return `acct-${createHmac('sha256', installationKey).update('account-v2\0').update(owner, 'utf16le').digest('hex')}`;
}

export function formatAccountDisplayLabel(accountOrId: string | null | undefined): string {
    if (typeof accountOrId !== 'string' || !accountOrId.trim()) { return ''; }
    const trimmed = accountOrId.trim();
    if (isHashedAccountId(trimmed)) {
        return `Account #${trimmed.slice(5, 9)}`;
    }
    return trimmed;
}

// Keep aliases for old, partially masked keys separate from the hash of a
// real address that happens to start with the same acct-... prefix.
function legacyCompositeId(partial: string, key: Buffer): string {
    return 'acct-' + createHmac('sha256', key).update('legacy-composite-v2\0').update(partial, 'utf16le').digest('hex');
}

function buildRuntimeReverseMap(installationKey?: Buffer): ReadonlyMap<string, string> {
    const map = new Map<string, string>();
    if (!installationKey || !Buffer.isBuffer(installationKey) || installationKey.length !== 32) {
        return map;
    }
    for (const email of liveAccountEmails) {
        map.set(computeAccountHmacId(email, installationKey), email);
        // Older writers hashed only the prefix up to the first pipe. Match
        // that exact representation using a live email and this installation's
        // key, even after an offline rewrite has masked the remaining suffix.
        const pipe = email.indexOf('|');
        if (pipe >= 0) {
            const legacy = computeAccountHmacId(email.slice(0, pipe), installationKey) + email.slice(pipe);
            map.set(legacyCompositeId(legacy, installationKey), email);
        }
    }
    return map;
}

function transformCallIdAccountSuffix(callId: string, mapOwner: (owner: string) => string): string {
    const idx = callId.lastIndexOf('|acct:');
    if (idx < 0) { return callId; }
    const owner = callId.slice(idx + 6);
    if (!owner) { return callId; }
    return `${callId.slice(0, idx + 6)}${mapOwner(owner)}`;
}

// ─── GM Error Scrubber (Exported for GMTracker.serialize) ────────────────────

export function scrubErrorState(state: GMTrackerState): Partial<GMTrackerState> {
    const cleanRecentMap: NonNullable<GMTrackerState['persistedRecentErrorsByAccount']> = {};
    for (const [owner, entries] of Object.entries(state.persistedRecentErrorsByAccount ?? {})) {
        if (owner === '__shared__' || !Array.isArray(entries)) { continue; }
        cleanRecentMap[owner] = entries
            .filter((msg): msg is string => typeof msg === 'string')
            .map(msg => (msg ? safeErrorMessage(msg) : ''));
    }

    const cleanUniqueMap: NonNullable<GMTrackerState['persistedUniqueErrorsByAccount']> = {};
    for (const [owner, entries] of Object.entries(state.persistedUniqueErrorsByAccount ?? {})) {
        if (owner === '__shared__' || !entries || typeof entries !== 'object' || Array.isArray(entries)) { continue; }
        const seen = new Map<string, { message: string; firstSeen: string }>();
        for (const item of Object.values(entries)) {
            if (!item || typeof item !== 'object') { continue; }
            const rawMsg = typeof item.message === 'string' ? safeErrorMessage(item.message) : 'unknown';
            const firstSeen = typeof item.firstSeen === 'string' ? item.firstSeen : '';
            const prior = seen.get(rawMsg);
            if (!prior || (firstSeen && (!prior.firstSeen || Date.parse(firstSeen) < Date.parse(prior.firstSeen)))) {
                seen.set(rawMsg, { message: rawMsg, firstSeen });
            }
        }
        cleanUniqueMap[owner] = Object.fromEntries(seen);
    }

    const scopedCodes: NonNullable<GMTrackerState['persistedRetryErrorCodesByAccount']> = {};
    for (const [owner, codes] of Object.entries(state.persistedRetryErrorCodesByAccount ?? {})) {
        if (owner === '__shared__' || !codes || typeof codes !== 'object' || Array.isArray(codes)) { continue; }
        const cleanCodes: Record<string, number> = {};
        for (const [codeKey, cnt] of Object.entries(codes)) {
            if (typeof cnt === 'number' && Number.isSafeInteger(cnt) && cnt >= 0) {
                cleanCodes[codeKey] = cnt;
            }
        }
        if (Object.keys(cleanCodes).length > 0) {
            scopedCodes[owner] = cleanCodes;
        }
    }

    const current = state.currentAccountEmail;
    if (state.persistedRetryErrorCodes && typeof state.persistedRetryErrorCodes === 'object') {
        const legacyCounts: Record<string, number> = {};
        for (const [k, v] of Object.entries(state.persistedRetryErrorCodes)) {
            if (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0) { legacyCounts[k] = v; }
        }
        if (Object.keys(legacyCounts).length > 0 && !Object.keys(scopedCodes).length) {
            scopedCodes[current || '__global__'] = legacyCounts;
        }
    }
    if (Array.isArray(state.persistedRecentErrors) && state.persistedRecentErrors.length > 0) {
        const legacyRecent = state.persistedRecentErrors
            .filter((m): m is string => typeof m === 'string')
            .map(m => (m ? safeErrorMessage(m) : ''));
        const targetOwner = current || '__global__';
        if (!cleanRecentMap[targetOwner]) {
            cleanRecentMap[targetOwner] = legacyRecent;
        }
    }

    return {
        persistedRecentErrors: undefined,
        persistedRetryErrorCodes: undefined,
        persistedRecentErrorsByAccount: Object.keys(cleanRecentMap).length ? cleanRecentMap : undefined,
        persistedUniqueErrorsByAccount: Object.keys(cleanUniqueMap).length ? cleanUniqueMap : undefined,
        persistedRetryErrorCodesByAccount: Object.keys(scopedCodes).length ? scopedCodes : undefined,
    };
}

function buildStructuredErrorsByAccount(state: ProjectionRecord): ProjectionRecord {
    const rows: ProjectionRecord = {};
    for (const [owner, codeCounts] of Object.entries(record(state.persistedRetryErrorCodesByAccount ?? {}))) {
        if (owner === '__global__' || owner === '__shared__') { continue; }
        const catalog = record(record(state.persistedUniqueErrorsByAccount ?? {})[owner] ?? {});
        rows[owner] = Object.entries(record(codeCounts)).map(([errorCode, amount]) => {
            const times = Object.values(catalog)
                .filter((item): item is ProjectionRecord => !!item && typeof item === 'object')
                .filter(item => parseErrorCode(String(item.message ?? '')) === errorCode && typeof item.firstSeen === 'string' && item.firstSeen.length > 0)
                .map(item => String(item.firstSeen))
                .sort((left, right) => Date.parse(left) - Date.parse(right));
            return {
                errorCode,
                httpStatus: /^\d{3}$/.test(errorCode) ? Number(errorCode) : null,
                count: amount,
                firstSeenIso: times[0] ?? null,
                lastSeenIso: times.at(-1) ?? null,
            };
        });
    }
    return rows;
}

// ─── MIME & DTO Scrubbers ────────────────────────────────────────────────────

const MIME_TOKEN_RE = /^[a-z0-9][a-z0-9!#$&^_.+-]{0,126}$/i;
const COMPOUND_VIDEO_SUBTYPES = new Set(['audio', 'text', 'videoframe']);

export function isValidSupportedMimeType(value: unknown): value is string {
    if (typeof value !== 'string' || !value || value.length > 256 || /[^\x20-\x7e]|[#<>\\]/.test(value)) {
        return false;
    }
    const [rawMedia, ...params] = value.split(/\s*;\s*/);
    if (!rawMedia) { return false; }
    const lowerMedia = rawMedia.toLowerCase();
    if (lowerMedia === '*/*') { return params.length === 0; }
    const segments = lowerMedia.split('/');
    if (segments.length === 2) {
        const [type, subtype] = segments;
        if (!MIME_TOKEN_RE.test(type) || !subtype || subtype.length > 127) { return false; }
        if (subtype !== '*' && !(subtype.startsWith('*+') && MIME_TOKEN_RE.test(subtype.slice(2))) && !MIME_TOKEN_RE.test(subtype)) {
            return false;
        }
    } else if (segments.length === 3) {
        // Antigravity compound internal media descriptors: video/(audio|text|videoframe)/<mimeName>
        const [type, channel, codecName] = segments;
        if (type !== 'video' || !COMPOUND_VIDEO_SUBTYPES.has(channel) || !MIME_TOKEN_RE.test(codecName)) {
            return false;
        }
    } else {
        return false;
    }

    const seenParams = new Set<string>();
    for (const param of params) {
        if (!param) { return false; }
        const eqIdx = param.indexOf('=');
        if (eqIdx <= 0 || eqIdx === param.length - 1) { return false; }
        const name = param.slice(0, eqIdx).trim().toLowerCase();
        const val = param.slice(eqIdx + 1).trim();
        if (!MIME_TOKEN_RE.test(name) || seenParams.has(name) || !val || /[?#@<>\\"]/.test(val)) {
            return false;
        }
        seenParams.add(name);
    }
    return true;
}

const frozenScrubbedConvCache = new WeakMap<object, { key: string; value: ProjectionRecord }>();
const frozenConvShardCache = new WeakMap<object, { variants: ProjectionRecord[]; shard: ProjectionRecord }>();
const restoredConvVariantsCache = new WeakMap<object, { key: string; variants: ProjectionRecord[] }>();

function scrubConversationDto(rawConv: unknown, mapOwner: (owner: string) => string, keyDigest: string): ProjectionRecord {
    const obj = record(rawConv);
    const cacheable = isImmutableJson(obj);
    if (cacheable) {
        const hit = frozenScrubbedConvCache.get(obj);
        if (hit && hit.key === keyDigest) { return hit.value; }
    }
    identifier(obj.cascadeId);
    const sanitizedCalls = list(obj.calls ?? []).map(rawCall => {
        const c = record(rawCall);
        return {
            ...c,
            errorMessage: typeof c.errorMessage === 'string' && c.errorMessage ? safeErrorMessage(c.errorMessage) : '',
            retryErrors: Array.isArray(c.retryErrors)
                ? c.retryErrors.filter((e): e is string => typeof e === 'string').map(e => (e ? safeErrorMessage(e) : ''))
                : [],
            accountEmail: typeof c.accountEmail === 'string' ? mapOwner(c.accountEmail) : c.accountEmail,
        };
    });
    const out = (cacheable ? immutableJson : wire)(slimConversationForPersistence({
        ...(obj as unknown as GMConversationData),
        calls: sanitizedCalls as unknown as GMConversationData['calls'],
        checkpointSummaries: list(obj.checkpointSummaries ?? []) as GMConversationData['checkpointSummaries'],
    }));
    if (cacheable) { frozenScrubbedConvCache.set(obj, { key: keyDigest, value: out }); }
    return out;
}

function* scanScrubSummaryDto(rawSummary: unknown, mapOwner: (owner: string) => string, keyDigest: string): Generator<void, ProjectionRecord> {
    const obj = record(rawSummary);
    const conversations: ProjectionRecord[] = [];
    for (const c of list(obj.conversations ?? [])) {
        conversations.push(scrubConversationDto(c, mapOwner, keyDigest));
        if ((conversations.length & 15) === 0) { yield; }
    }
    const out = wire(slimSummaryForPersistence({ ...(obj as unknown as GMSummary), conversations: [] }));
    out.conversations = conversations;
    return out;
}

/** Cap keys end in pool|window, weekly series add a reset epoch, and GM
 * cutoffs end in a model. Keep the original suffix bytes on both paths. */
function mapCompositeOwner(raw: string, mapOwner: (owner: string) => string, fields: 1 | 2 | 3, hint?: string): string {
    const first = raw.indexOf('|');
    if (first < 0) { return raw; }
    let split = raw.length;
    for (let i = 0; i < fields; i++) {
        split = raw.lastIndexOf('|', split - 1);
        if (split <= 0) { split = first; break; }
    }
    // A model or weekly pool may contain a pipe. An email's domain or an
    // already projected owner supplies a stronger boundary in that case.
    const at = raw.indexOf('@');
    if (at > 0 && at < split) { split = raw.indexOf('|', at); }
    else if (hint && raw.startsWith(hint + '|')) { split = hint.length; }
    else if (fields === 1 || isHashedAccountId(raw.slice(0, first))) { split = first; }
    return split > 0 ? mapOwner(raw.slice(0, split)) + raw.slice(split) : raw;
}

function transformGmAccountFields(gm: ProjectionRecord, mapOwner: (owner: string) => string): void {
    if (typeof gm.currentAccountEmail === 'string') {
        gm.currentAccountEmail = mapOwner(gm.currentAccountEmail);
    }
    if (gm.callAccountMap && typeof gm.callAccountMap === 'object' && !Array.isArray(gm.callAccountMap)) {
        gm.callAccountMap = Object.fromEntries(
            Object.entries(record(gm.callAccountMap)).map(([id, owner]) => [id, typeof owner === 'string' ? mapOwner(owner) : owner]),
        );
    }
    for (const field of [
        'persistedRetryErrorCodesByAccount',
        'persistedRecentErrorsByAccount',
        'persistedUniqueErrorsByAccount',
        'persistedToolCatalogByAccount',
        'archivedAccountModelCutoffs',
    ] as const) {
        if (gm[field] && typeof gm[field] === 'object' && !Array.isArray(gm[field])) {
            const entries = Object.entries(record(gm[field]));
            const next: ProjectionRecord = {};
            for (const [k, v] of entries) {
                if (k === '__shared__') { continue; }
                const mappedKey = field === 'archivedAccountModelCutoffs' ? mapCompositeOwner(k, mapOwner, 1) : (k === '__global__' ? k : mapOwner(k));
                if (field === 'persistedToolCatalogByAccount' && v && typeof v === 'object' && !Array.isArray(v)) {
                    next[mappedKey] = Object.fromEntries(
                        Object.entries(record(v)).map(([toolName, meta]) => [toolName, { firstSeen: record(meta).firstSeen ?? '' }]),
                    );
                } else {
                    next[mappedKey] = v;
                }
            }
            gm[field] = next;
        }
    }
    if (Array.isArray(gm.exactArchivedAccountModels)) {
        gm.exactArchivedAccountModels = gm.exactArchivedAccountModels.map(id => mapCompositeOwner(String(id), mapOwner, 1));
    }
}

function mapCallIdList(ids: unknown[], mapOwner: (owner: string) => string): unknown[] {
    return ids.map(id => typeof id === 'string' ? transformCallIdAccountSuffix(id, mapOwner) : id);
}

function transformDailyStoreAccounts(daily: ProjectionRecord, mapOwner: (owner: string) => string): ProjectionRecord {
    if (daily.version !== 1) { return projectionFailure(); }
    const nextRecords: ProjectionRecord = {};
    for (const [dateKey, rawRec] of Object.entries(record(daily.records ?? {}))) {
        const rec = record(rawRec);
        if (rec.date !== dateKey) { return projectionFailure(); }
        const cycles = list(rec.cycles ?? []).map(rawCycle => {
            const cyc = { ...record(rawCycle) };
            if (typeof cyc.accountEmail === 'string') { cyc.accountEmail = mapOwner(cyc.accountEmail); }
            if (Array.isArray(cyc.recordedCallIds)) { cyc.recordedCallIds = mapCallIdList(cyc.recordedCallIds, mapOwner); }
            if (cyc.lateMergedCalls && typeof cyc.lateMergedCalls === 'object' && !Array.isArray(cyc.lateMergedCalls)) {
                cyc.lateMergedCalls = Object.fromEntries(
                    Object.entries(record(cyc.lateMergedCalls)).map(([cid, rawCall]) => [
                        transformCallIdAccountSuffix(cid, mapOwner),
                        transformLedgerCallRecord(rawCall, mapOwner),
                    ]),
                );
            }
            return cyc;
        });
        nextRecords[dateKey] = { ...rec, cycles };
    }
    return { ...daily, version: 1, records: nextRecords };
}

function transformLedgerCallRecord(rawCall: unknown, mapOwner: (owner: string) => string): ProjectionRecord {
    const c = { ...record(rawCall) };
    if (typeof c.callId === 'string') { c.callId = transformCallIdAccountSuffix(c.callId, mapOwner); }
    if (typeof c.account === 'string') { c.account = mapOwner(c.account); }
    if (typeof c.accountEmail === 'string') { c.accountEmail = mapOwner(c.accountEmail); }
    return c;
}

function transformLedgerAccountMap(accountsObj: ProjectionRecord, mapOwner: (owner: string) => string): ProjectionRecord {
    const out: ProjectionRecord = {};
    for (const [rawKey, rawBucket] of Object.entries(accountsObj)) {
        const b = { ...record(rawBucket) };
        const mappedKey = rawKey ? mapOwner(rawKey) : '';
        if (typeof b.accountEmail === 'string') { b.accountEmail = b.accountEmail ? mapOwner(b.accountEmail) : mappedKey; }
        if (Array.isArray(b.recordedCallIds)) { b.recordedCallIds = mapCallIdList(b.recordedCallIds, mapOwner); }
        if (Array.isArray(b.recordedCalls)) { b.recordedCalls = b.recordedCalls.map(c => transformLedgerCallRecord(c, mapOwner)); }
        out[mappedKey] = b;
    }
    return out;
}

export function transformDailyLedgerAccounts(ledgerObj: ProjectionRecord, mapOwner: (owner: string) => string): ProjectionRecord {
    if (ledgerObj.version !== 1) { return projectionFailure(); }
    const out: ProjectionRecord = { ...ledgerObj, version: 1 };
    if (ledgerObj.accounts !== undefined) { out.accounts = transformLedgerAccountMap(record(ledgerObj.accounts), mapOwner); }
    if (ledgerObj.settled !== undefined) {
        out.settled = list(ledgerObj.settled).map(rawSettled => {
            const s = { ...record(rawSettled) };
            if (typeof s.accountEmail === 'string') { s.accountEmail = mapOwner(s.accountEmail); }
            if (Array.isArray(s.recordedCallIds)) { s.recordedCallIds = mapCallIdList(s.recordedCallIds, mapOwner); }
            if (Array.isArray(s.settledCalls)) { s.settledCalls = s.settledCalls.map(c => transformLedgerCallRecord(c, mapOwner)); }
            return s;
        });
    }
    if (ledgerObj.lateDays && typeof ledgerObj.lateDays === 'object' && !Array.isArray(ledgerObj.lateDays)) {
        out.lateDays = Object.fromEntries(
            Object.entries(record(ledgerObj.lateDays)).map(([dayKey, dayBuckets]) => [
                dayKey,
                transformLedgerAccountMap(record(dayBuckets), mapOwner),
            ]),
        );
    }
    return out;
}

const QUOTA_SHARD_FIELDS = [
    'quotaCapState',
    'quotaRunwayState',
    'quotaRunwayWeeklyBuckets',
    'quotaHistory',
    'quotaActiveTracking',
] as const;

function mapSeriesDictionary(
    dict: ProjectionRecord,
    mapOwner: (owner: string) => string,
    mapEntry?: (entry: unknown, newKey: string) => unknown,
    fields: 2 | 3 = 2,
): ProjectionRecord {
    const out: ProjectionRecord = {};
    for (const [seriesKey, val] of Object.entries(dict)) {
        const hint = fields === 3 && object(val) && object(val.key) ? val.key.account : undefined;
        const nextKey = mapCompositeOwner(seriesKey, mapOwner, fields, typeof hint === 'string' ? hint : undefined);
        out[nextKey] = mapEntry ? mapEntry(val, nextKey) : val;
    }
    return out;
}

function transformWeeklyBuckets(rawWeekly: unknown, mapOwner: (owner: string) => string): ProjectionRecord {
    return mapSeriesDictionary(record(rawWeekly), mapOwner, (entry, newSeriesKey) => {
        const e: ProjectionRecord = { ...record(entry), seriesKey: newSeriesKey };
        if (e.key && typeof e.key === 'object' && !Array.isArray(e.key)) {
            const k: ProjectionRecord = { ...record(e.key) };
            if (typeof k.account === 'string') { k.account = mapOwner(k.account); }
            e.key = k;
        }
        return e;
    }, 3);
}

function transformQuotaField(field: string, value: unknown, mapOwner: (owner: string) => string): unknown {
    if (value === null || value === undefined) { return value; }
    if (field === 'quotaCapState') {
        const cap = record(value);
        if (cap.version !== 1) { return projectionFailure(); }
        return {
            ...cap,
            activeCycles: cap.activeCycles ? mapSeriesDictionary(record(cap.activeCycles), mapOwner) : {},
            settledCycles: cap.settledCycles ? mapSeriesDictionary(record(cap.settledCycles), mapOwner) : {},
            pinnedBaselines: cap.pinnedBaselines
                ? mapSeriesDictionary(record(cap.pinnedBaselines), mapOwner, item => {
                    const b = { ...record(item) };
                    if (typeof b.label === 'string') { b.label = ''; }
                    return b;
                })
                : {},
            ...(cap.unpinnedTombstones ? { unpinnedTombstones: mapSeriesDictionary(record(cap.unpinnedTombstones), mapOwner) } : {}),
        };
    }
    if (field === 'quotaRunwayState') {
        const rw = record(value);
        if (rw.version !== 1) { return projectionFailure(); }
        return {
            ...rw,
            ...(rw.pools ? { pools: Object.fromEntries(Object.entries(record(rw.pools)).map(([key, item]) => {
                const mapped = mapRollingPoolOwner(key, mapOwner);
                return [mapped, mapped === key ? item : { ...record(item), poolKey: rollingPoolName(mapped) }];
            })) } : {}),
            ...(rw.weeklyBuckets ? { weeklyBuckets: transformWeeklyBuckets(rw.weeklyBuckets, mapOwner) } : {}),
        };
    }
    if (field === 'quotaRunwayWeeklyBuckets') {
        return transformWeeklyBuckets(value, mapOwner);
    }
    if (field === 'quotaHistory') {
        return list(value).map(rawItem => {
            const item = { ...record(rawItem) };
            if (typeof item.accountEmail === 'string') { item.accountEmail = mapOwner(item.accountEmail); }
            return item;
        });
    }
    if (field === 'quotaActiveTracking') {
        const out: ProjectionRecord = {};
        for (const [k, rawTrack] of Object.entries(record(value))) {
            const colon = k.indexOf(':');
            const prefix = colon > 0 ? k.slice(0, colon) : '';
            const isScoped = colon > 0 && (prefix.includes('@') || isHashedAccountId(prefix));
            const nextKey = isScoped ? `${mapOwner(prefix)}:${k.slice(colon + 1)}` : k;
            const tr = { ...record(rawTrack) };
            if (tr.currentSession && typeof tr.currentSession === 'object' && !Array.isArray(tr.currentSession)) {
                const sess = { ...record(tr.currentSession) };
                if (typeof sess.accountEmail === 'string') { sess.accountEmail = mapOwner(sess.accountEmail); }
                tr.currentSession = sess;
            }
            out[nextKey] = tr;
        }
        return out;
    }
    return value;
}

function scrubSnapshotDto(rawSnap: unknown): ProjectionRecord {
    const s = { ...record(rawSnap) };
    identifier(s.cascadeId);
    s.title = '';
    for (const k of ['repositoryName', 'branchName', 'gitRootUri'] as const) { if (k in s) { s[k] = ''; } }
    for (const k of ['gitOriginUrl', 'remoteUrl'] as const) { if (k in s) { s[k] = sanitizeGitRemoteUrl(s[k]); } }
    return s;
}

function* scanScrubWorkspaceBucket(rawBucket: unknown, mapOwner: (owner: string) => string, keyDigest: string): Generator<void, ProjectionRecord> {
    const b = { ...record(rawBucket) };
    if (b.monitorSnapshotState !== undefined && b.monitorSnapshotState !== null) {
        const mon = { ...record(b.monitorSnapshotState) };
        if (mon.version !== 1) { return projectionFailure(); }
        const snaps: ProjectionRecord = {};
        for (const [cid, snap] of Object.entries(record(mon.snapshots ?? {}))) {
            snaps[identifier(cid)] = scrubSnapshotDto(snap);
        }
        mon.snapshots = snaps;
        if (mon.gmConversations !== undefined && mon.gmConversations !== null) {
            const convs: ProjectionRecord = {};
            let idx = 0;
            for (const [cid, conv] of Object.entries(record(mon.gmConversations))) {
                const scrubbed = scrubConversationDto(conv, mapOwner, keyDigest);
                if (scrubbed.cascadeId !== cid) { return projectionFailure(); }
                convs[cid] = scrubbed;
                if ((++idx & 15) === 0) { yield; }
            }
            mon.gmConversations = convs;
        }
        b.monitorSnapshotState = mon;
    }
    return b;
}

function scrubArbitraryPreferenceValue(value: unknown, depth = 0): unknown {
    if (depth > 40) { return projectionFailure(); }
    if (value === null || typeof value === 'boolean' || typeof value === 'number') { return value; }
    if (typeof value === 'string') {
        if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) { return projectionFailure(); }
        return value;
    }
    if (Array.isArray(value)) {
        return value.map(item => scrubArbitraryPreferenceValue(item, depth + 1));
    }
    const obj = record(value);
    const out: ProjectionRecord = {};
    for (const [k, v] of Object.entries(obj)) {
        safeKey(k);
        if (k === 'gitOriginUrl' || k === 'remoteUrl') {
            out[k] = sanitizeGitRemoteUrl(v);
        } else {
            out[k] = scrubArbitraryPreferenceValue(v, depth + 1);
        }
    }
    return out;
}

function accountSnapshotTimestampMs(snap: ProjectionRecord): number {
    for (const field of ['lastSeen', 'savedAt', 'capturedAt'] as const) {
        const raw = snap[field];
        if (typeof raw === 'number' && Number.isFinite(raw)) { return raw; }
        if (typeof raw === 'string' && raw.trim()) {
            const parsed = Date.parse(raw);
            if (Number.isFinite(parsed)) { return parsed; }
        }
    }
    return -Infinity;
}

function mergeSameAccountSnapshots(prev: ProjectionRecord, next: ProjectionRecord): ProjectionRecord {
    const prevTs = accountSnapshotTimestampMs(prev);
    const nextTs = accountSnapshotTimestampMs(next);
    const [older, newer] = nextTs >= prevTs ? [prev, next] : [next, prev];
    return {
        ...older,
        ...newer,
        email: newer.email,
        name: '',
    };
}

function transformControlAccountFields(global: ProjectionRecord, mapOwner: (owner: string) => string): void {
    if (global.accountBillingDays && typeof global.accountBillingDays === 'object' && !Array.isArray(global.accountBillingDays)) {
        const nextDays: ProjectionRecord = {};
        for (const [owner, day] of Object.entries(record(global.accountBillingDays))) {
            if (!owner || typeof day !== 'number' || !Number.isSafeInteger(day) || day < 0 || day > 31) {
                return projectionFailure();
            }
            const mapped = mapOwner(owner);
            nextDays[mapped] = day;
        }
        global.accountBillingDays = nextDays;
    }
    if (Array.isArray(global.accountSnapshots)) {
        const byAccount = new Map<string, ProjectionRecord>();
        for (const item of global.accountSnapshots) {
            const snap = { ...record(item) };
            if (typeof snap.email !== 'string' || !snap.email.trim() || /[\u0000-\u001f\u007f?#<>]/.test(snap.email)) {
                return projectionFailure();
            }
            snap.email = mapOwner(snap.email);
            snap.name = '';
            const acctKey = String(snap.email);
            const existing = byAccount.get(acctKey);
            byAccount.set(acctKey, existing ? mergeSameAccountSnapshots(existing, snap) : snap);
        }
        global.accountSnapshots = [...byAccount.values()];
    }
}

function* scanScrubGlobalState(originalGlobal: ProjectionRecord, key: Buffer, mapOwner: (owner: string) => string, keyDigest: string): Generator<void, ProjectionRecord> {
    const global: ProjectionRecord = {};
    for (const [name, value] of Object.entries(originalGlobal)) {
        safeKey(name);
        if (name === 'v2StorageMeta') { continue; }
        if (value === null) {
            global[name] = null;
            continue;
        }
        switch (name) {
            case 'activityTrackerState': {
                global[name] = projectActivityState(value, key);
                break;
            }
            case 'gmTrackerState': {
                const gmObj = record(value);
                if (gmObj.version !== 1) { return projectionFailure(); }
                const scrubbedSummary = yield* scanScrubSummaryDto(gmObj.summary, mapOwner, keyDigest);
                const stateWithCleanErrors = {
                    ...gmObj,
                    summary: scrubbedSummary,
                    ...scrubErrorState(gmObj as unknown as GMTrackerState),
                } as ProjectionRecord;
                transformGmAccountFields(stateWithCleanErrors, mapOwner);
                global[name] = wire(stateWithCleanErrors);
                break;
            }
            case 'gmDetailedSummary': {
                global[name] = yield* scanScrubSummaryDto(value, mapOwner, keyDigest);
                break;
            }
            case 'dailyStoreState': {
                global[name] = wire(transformDailyStoreAccounts(record(value), mapOwner));
                break;
            }
            case 'dailyLedgerState':
            case 'dailyLedger': {
                global[name] = wire(transformDailyLedgerAccounts(record(value), mapOwner));
                break;
            }
            case 'cachedModelConfigs': {
                global[name] = list(value).map(rawCfg => {
                    const cfg = { ...record(rawCfg) };
                    if ('tagDescription' in cfg) { cfg.tagDescription = ''; }
                    if (cfg.supportedMimeTypes !== undefined && cfg.supportedMimeTypes !== null) {
                        if (Array.isArray(cfg.supportedMimeTypes)) {
                            cfg.supportedMimeTypes = cfg.supportedMimeTypes.filter(isValidSupportedMimeType);
                            if (typeof cfg.mimeTypeCount === 'number') {
                                cfg.mimeTypeCount = (cfg.supportedMimeTypes as unknown[]).length;
                            }
                        } else if (object(cfg.supportedMimeTypes)) {
                            const filteredEntries = Object.entries(record(cfg.supportedMimeTypes))
                                .filter(([mimeKey, flag]) => isValidSupportedMimeType(mimeKey) && typeof flag === 'boolean');
                            cfg.supportedMimeTypes = Object.fromEntries(filteredEntries);
                            if (typeof cfg.mimeTypeCount === 'number') {
                                cfg.mimeTypeCount = filteredEntries.filter(([, flag]) => flag).length;
                            }
                        } else {
                            return projectionFailure();
                        }
                    }
                    return cfg;
                });
                break;
            }
            case 'modelDNAState': {
                const dna = record(value);
                if (dna.version !== 1) { return projectionFailure(); }
                const entries = Object.fromEntries(
                    Object.entries(record(dna.entries ?? {})).map(([mk, entry]) => [
                        mk,
                        { ...record(entry), promptSectionTitles: [] },
                    ]),
                );
                global[name] = { ...dna, version: 1, entries };
                break;
            }
            case 'appSettings': {
                const s = { ...record(value) };
                if (s.lastUpdateCheck && typeof s.lastUpdateCheck === 'object' && !Array.isArray(s.lastUpdateCheck)) {
                    const luc = { ...record(s.lastUpdateCheck) };
                    if (typeof luc.releaseNotesSummary === 'string') { luc.releaseNotesSummary = ''; }
                    if (typeof luc.error === 'string' && luc.error) { luc.error = 'Update check failed'; }
                    s.lastUpdateCheck = luc;
                }
                global[name] = scrubArbitraryPreferenceValue(s);
                break;
            }
            case 'accountBillingDays': {
                if (!object(value)) { return projectionFailure(); }
                global[name] = wire(value);
                break;
            }
            case 'accountSnapshots': {
                if (!Array.isArray(value)) { return projectionFailure(); }
                global[name] = jsonCopy(value);
                break;
            }
            default: {
                if ((QUOTA_SHARD_FIELDS as readonly string[]).includes(name)) {
                    global[name] = jsonCopy(transformQuotaField(name, value, mapOwner));
                } else {
                    global[name] = scrubArbitraryPreferenceValue(value);
                }
            }
        }
        yield;
    }
    transformControlAccountFields(global, mapOwner);
    return global;
}

// ─── Conflict-Tolerant Call Deduplication (Fixes EV1AMBIGUOUS / EV1INCOMPLETE) ─

function normalizeStepIndices(raw: unknown): number[] {
    if (!Array.isArray(raw)) { return []; }
    const valid = new Set<number>();
    for (const s of raw) {
        if (typeof s === 'number' && Number.isSafeInteger(s) && s >= 0) {
            valid.add(s);
        }
    }
    return [...valid].sort((a, b) => a - b);
}

function callRichnessScore(call: ProjectionRecord): number {
    const steps = normalizeStepIndices(call.stepIndices);
    const tokSum = Number(call.inputTokens ?? 0)
        + Number(call.outputTokens ?? 0)
        + Number(call.thinkingTokens ?? 0)
        + Number(call.cacheReadTokens ?? 0)
        + Number(call.cacheCreationTokens ?? 0);
    const hasExactModel = call.modelAccuracy === 'exact' ? 1 : 0;
    const hasCreatedAt = typeof call.createdAt === 'string' && call.createdAt.length > 0 ? 1 : 0;
    const hasStreaming = Number(call.streamingSeconds ?? 0) > 0 ? 1 : 0;
    return (steps.length > 0 ? 1e12 : 0)
        + hasExactModel * 1e11
        + hasCreatedAt * 1e10
        + steps.length * 1e8
        + hasStreaming * 1e7
        + Math.min(tokSum, 9_999_999);
}

// Lifetimes describe subsets of the winning total. Never add two observations
// of one call, or borrow a split contradicted by the selected token counts.
export function mergeCacheWriteSplit(winner: ProjectionRecord, peer: ProjectionRecord) {
    const primary = cacheWriteSplit(winner.cacheCreation5mTokens, winner.cacheCreation1hTokens);
    const combined = cacheWriteSplit(primary.cacheCreation5mTokens ?? peer.cacheCreation5mTokens,
        primary.cacheCreation1hTokens ?? peer.cacheCreation1hTokens);
    const total = typeof winner.cacheCreationTokens === 'number' ? winner.cacheCreationTokens : 0;
    return (combined.cacheCreation5mTokens ?? 0) + (combined.cacheCreation1hTokens ?? 0) <= total ? combined : primary;
}

function mergeTwoCallRecords(preferred: ProjectionRecord, secondary: ProjectionRecord): ProjectionRecord {
    const stepsA = normalizeStepIndices(preferred.stepIndices);
    const stepsB = normalizeStepIndices(secondary.stepIndices);
    const mergedSteps = [...new Set([...stepsA, ...stepsB])].sort((a, b) => a - b);
    const winner = callRichnessScore(secondary) > callRichnessScore(preferred) ? secondary : preferred;
    const loser = winner === preferred ? secondary : preferred;
    return {
        ...winner,
        ...mergeCacheWriteSplit(winner, loser),
        stepIndices: mergedSteps,
        createdAt: (typeof winner.createdAt === 'string' && winner.createdAt) ? winner.createdAt : (loser.createdAt ?? ''),
        accountEmail: (typeof winner.accountEmail === 'string' && winner.accountEmail) ? winner.accountEmail : (loser.accountEmail ?? undefined),
    };
}

export function mergeConversationCallsLossless(variants: ProjectionRecord[]): ProjectionRecord[] {
    // Variants arrive ordered by precedence: gmTrackerState -> gmDetailedSummary -> v2Workspaces -> workspaces
    const settledByExec = new Map<string, ProjectionRecord[]>();
    const provisionalByExec = new Map<string, ProjectionRecord[]>();
    const maxExecCallsInSettledVariant = new Map<string, number>();
    const archiveByKey = new Map<string, ProjectionRecord>();
    const orderedResultKeys: Array<{ kind: 'settled'; exec: string; index: number } | { kind: 'provisional'; exec: string; index: number } | { kind: 'archive'; key: string }> = [];

    for (const variant of variants) {
        const calls = list(variant.calls ?? []).map(record);
        const execCountsInThisVariant = new Map<string, number>();
        const execHasSettledInThisVariant = new Set<string>();
        const provisionalOrdByExec = new Map<string, number>();
        let noExecOrd = 0;

        for (const call of calls) {
            const exec = typeof call.executionId === 'string' ? call.executionId : '';
            const steps = normalizeStepIndices(call.stepIndices);
            if (exec) {
                execCountsInThisVariant.set(exec, (execCountsInThisVariant.get(exec) ?? 0) + 1);
                if (steps.length > 0) { execHasSettledInThisVariant.add(exec); }
            }

            if (exec && steps.length > 0) {
                const listForExec = settledByExec.get(exec) ?? [];
                const minStep = steps[0];
                const matchIdx = listForExec.findIndex(existing => {
                    const exSteps = normalizeStepIndices(existing.stepIndices);
                    return exSteps[0] === minStep || exSteps.some(s => steps.includes(s));
                });
                if (matchIdx >= 0) {
                    listForExec[matchIdx] = mergeTwoCallRecords(listForExec[matchIdx], { ...call, stepIndices: steps });
                } else {
                    const idx = listForExec.length;
                    listForExec.push({ ...call, stepIndices: steps });
                    settledByExec.set(exec, listForExec);
                    orderedResultKeys.push({ kind: 'settled', exec, index: idx });
                }
            } else if (exec) {
                const ord = provisionalOrdByExec.get(exec) ?? 0;
                provisionalOrdByExec.set(exec, ord + 1);
                const provList = provisionalByExec.get(exec) ?? [];
                if (ord < provList.length) {
                    provList[ord] = mergeTwoCallRecords(provList[ord], { ...call, stepIndices: [] });
                } else {
                    const idx = provList.length;
                    provList.push({ ...call, stepIndices: [] });
                    provisionalByExec.set(exec, provList);
                    orderedResultKeys.push({ kind: 'provisional', exec, index: idx });
                }
            } else {
                const ord = noExecOrd++;
                const archKey = JSON.stringify([
                    ord,
                    call.model ?? '',
                    call.inputTokens ?? 0,
                    call.outputTokens ?? 0,
                    call.thinkingTokens ?? 0,
                    call.cacheReadTokens ?? 0,
                    call.startStepIndex ?? -1,
                ]);
                const existing = archiveByKey.get(archKey);
                if (existing) {
                    archiveByKey.set(archKey, mergeTwoCallRecords(existing, call));
                } else {
                    archiveByKey.set(archKey, call);
                    orderedResultKeys.push({ kind: 'archive', key: archKey });
                }
            }
        }

        for (const [exec, cnt] of execCountsInThisVariant) {
            if (execHasSettledInThisVariant.has(exec)) {
                maxExecCallsInSettledVariant.set(exec, Math.max(maxExecCallsInSettledVariant.get(exec) ?? 0, cnt));
            }
        }
    }

    // Promote provisional stepless records into settled step-anchored records of the same executionId
    const promotedProvisional = new Map<string, Set<number>>();
    for (const [exec, provList] of provisionalByExec) {
        const settledList = settledByExec.get(exec);
        if (!settledList || settledList.length === 0) { continue; }
        const maxExpected = Math.max(settledList.length, maxExecCallsInSettledVariant.get(exec) ?? settledList.length);
        const excessTrailingToKeep = Math.max(0, maxExpected - settledList.length);
        const dropCount = Math.max(0, provList.length - excessTrailingToKeep);
        const dropped = new Set<number>();
        for (let i = 0; i < dropCount; i++) {
            const prov = provList[i];
            // Backfill missing metadata onto the closest settled record
            const targetIdx = Math.min(i, settledList.length - 1);
            const target = settledList[targetIdx];
            settledList[targetIdx] = {
                ...target,
                createdAt: (typeof target.createdAt === 'string' && target.createdAt) ? target.createdAt : (prov.createdAt ?? ''),
                accountEmail: (typeof target.accountEmail === 'string' && target.accountEmail) ? target.accountEmail : (prov.accountEmail ?? undefined),
            };
            dropped.add(i);
        }
        promotedProvisional.set(exec, dropped);
    }

    const merged: ProjectionRecord[] = [];
    for (const slot of orderedResultKeys) {
        if (slot.kind === 'settled') {
            merged.push(settledByExec.get(slot.exec)![slot.index]);
        } else if (slot.kind === 'provisional') {
            if (promotedProvisional.get(slot.exec)?.has(slot.index)) { continue; }
            merged.push(provisionalByExec.get(slot.exec)![slot.index]);
        } else {
            merged.push(archiveByKey.get(slot.key)!);
        }
    }
    return merged;
}

// ─── Partition & Restoration Between Control Plane + Shards ──────────────────

const logical = (name: string) => `telemetry-v2/${name}.json`;
const pageKey = (index: number) => logical(`conversations-index.p${index}`);
const conversationKey = (id: string) => logical(`conversations/${id}`);

const take = (obj: ProjectionRecord, name: string) => {
    const result = obj[name];
    delete obj[name];
    return result;
};
const selected = (obj: ProjectionRecord, names: readonly string[]) =>
    Object.fromEntries(names.filter(name => Object.hasOwn(obj, name)).map(name => [name, take(obj, name)]));

function convertTimelineEventsForShard(state: ProjectionRecord, toShard: boolean, key?: Buffer): void {
    const groups: unknown[][] = [];
    const sum = state.summary && typeof state.summary === 'object' ? record(state.summary) : null;
    if (sum && Array.isArray(sum.recentSteps)) { groups.push(sum.recentSteps); }
    for (const item of list(state.archives ?? [])) {
        const arch = record(item);
        const archSum = arch.summary && typeof arch.summary === 'object' ? record(arch.summary) : null;
        if (archSum && Array.isArray(archSum.recentSteps)) { groups.push(archSum.recentSteps); }
        if (Array.isArray(arch.recentSteps)) { groups.push(arch.recentSteps); }
    }
    for (const entries of groups) {
        for (const entry of entries) {
            const ev = record(entry);
            if (toShard) {
                if (ev.stepFingerprint !== undefined) { ev.nativeStepFingerprint = ev.stepFingerprint; }
                if (ev.activityId !== undefined) { ev.stepFingerprint = take(ev, 'activityId'); }
            } else {
                if (ev.activityId !== undefined || typeof ev.stepFingerprint !== 'string'
                    || !ev.stepFingerprint.startsWith('v2:')) { return projectionFailure(); }
                ev.activityId = take(ev, 'stepFingerprint');
                if (ev.nativeStepFingerprint !== undefined) {
                    ev.stepFingerprint = take(ev, 'nativeStepFingerprint');
                }
                verifyStoredStep(ev, key);
            }
        }
    }
}

function rootsForLegacyWorkspaceKey(legacyRoot: string): readonly string[] {
    const rawParts = legacyRoot.includes('|')
        ? legacyRoot.split('|').map(s => s.trim()).filter(Boolean)
        : [legacyRoot.trim()].filter(Boolean);
    if (!rawParts.length) { return Object.freeze([]); }
    const canon = canonicalWorkspaceRoots(rawParts);
    if (canon.length > 0) { return canon; }
    const fallback = [...new Set(rawParts)].filter(s => s.length > 0 && s.length <= 2048 && !/[\u0000-\u001f\u007f?#@<>]/.test(s)).sort();
    return Object.freeze(fallback);
}

function extractTopologyFromSnapshots(workspaces: ProjectionRecord, v2Workspaces: ProjectionRecord): ProjectionRecord {
    const edges = new Map<string, Set<string>>();
    for (const container of [workspaces, v2Workspaces]) {
        for (const raw of Object.values(container)) {
            if (!raw || typeof raw !== 'object') { continue; }
            const monitor = record(raw).monitorSnapshotState;
            if (!monitor || typeof monitor !== 'object') { continue; }
            for (const [parentId, value] of Object.entries(record(record(monitor).snapshots ?? {}))) {
                const workflow = record(value).imageWorkflow;
                if (!workflow || typeof workflow !== 'object') { continue; }
                for (const linked of list(record(workflow).linkedCascadeIds ?? [])) {
                    const childId = identifier(linked);
                    if (childId === parentId) { continue; }
                    const parents = edges.get(childId) ?? new Set<string>();
                    parents.add(parentId);
                    edges.set(childId, parents);
                }
            }
        }
    }
    return {
        schemaVersion: 2,
        edges: [...edges].flatMap(([childId, parents]) =>
            [...parents].map(parentId => ({ childId, parentId, source: 'v1_image_workflow' })),
        ),
    };
}

type ConversationShardBuilder = { rawCascadeId: string; variants: ProjectionRecord[]; calls: ProjectionRecord[] };

const CONTROL_BYTE_LIMIT = 1_500_000;
const workspaceSnapshotsKey = (id: string) => logical(`workspace-snapshots/${id}`);

// The per-workspace snapshot cap does not bound the sum across workspaces.
// Keep small controls unchanged. Large controls can include both a legacy
// workspace and its bound copy, so store identical maps only once.
function partitionSnapshots(buckets: ProjectionRecord, shards: ProjectionRecord, overhead: number): ProjectionRecord {
    const refs: ProjectionRecord = {};
    for (const [workspace, bucket] of Object.entries(buckets)) {
        const monitor = record(bucket).monitorSnapshotState;
        if (!object(monitor) || !object(monitor.snapshots)) { continue; }
        const snapshots = JSON.stringify(monitor.snapshots);
        if (Buffer.byteLength(snapshots) <= Buffer.byteLength(JSON.stringify(workspace)) + overhead) { continue; }
        const id = digest(snapshots);
        shards[workspaceSnapshotsKey(id)] = monitor.snapshots;
        refs[workspace] = id;
        monitor.snapshots = {};
    }
    return refs;
}

function restoreSnapshots(
    meta: ProjectionRecord,
    workspaces: ProjectionRecord,
    loadShard: (key: string) => unknown,
): void {
    if (meta.snapshotRefs === undefined) { return; }
    const refs = record(meta.snapshotRefs);
    const loaded = new Map<string, ProjectionRecord>();
    for (const [buckets, bindings] of [[workspaces, record(refs.legacy)], [record(meta.v2Workspaces), record(refs.bound)]]) {
        for (const [workspace, id] of Object.entries(bindings)) {
            if (typeof id !== 'string' || !/^[a-f0-9]{64}$/.test(id) || !Object.hasOwn(buckets, workspace)) {
                return projectionFailure();
            }
            const monitor = record(record(buckets[workspace]).monitorSnapshotState);
            if (Object.keys(record(monitor.snapshots)).length) { return projectionFailure(); }
            let snapshots = loaded.get(id);
            if (!snapshots) {
                snapshots = record(loadShard(workspaceSnapshotsKey(id)));
                if (digest(JSON.stringify(snapshots)) !== id) { return projectionFailure(); }
                loaded.set(id, snapshots);
            }
            monitor.snapshots = snapshots;
        }
    }
}

// Keep quota observations small even when a single series has thousands of
// retained calls. Split only the already anonymized projection. The rollback
// and runtime continue to contain complete cycles.
const quotaDetailFields = ['ledgerEntries', 'seenCallIds', 'compactedCallIds', 'compactedCallMeta'];
function quotaDetails(cap: unknown, shards: ProjectionRecord, load?: (key: string) => unknown): void {
    if (!object(cap)) { return; }
    for (const field of ['activeCycles', 'settledCycles']) {
        const entries = record(cap[field] ?? {});
        const active = field === 'activeCycles';
        for (const [series, value] of Object.entries(entries)) {
            const split = object(value) && Object.hasOwn(value, 'quotaDetailsShard');
            if (load ? !split : Buffer.byteLength(JSON.stringify(value)) < 64 * 1024) { continue; }
            const key = logical('quota-details/' + digest(JSON.stringify([field, series])));
            if (!load) {
                if (split) { return projectionFailure(); }
                const head = active ? record(value) : {};
                shards[key] = active ? selected(head, quotaDetailFields) : list(value);
                head.quotaDetailsShard = true;
                entries[series] = head;
            } else {
                const head = record(value);
                if (take(head, 'quotaDetailsShard') !== true) { return projectionFailure(); }
                const details = load(key);
                if (active) {
                    for (const name of Object.keys(record(details))) {
                        if (!quotaDetailFields.includes(name) || Object.hasOwn(head, name)) { return projectionFailure(); }
                    }
                    Object.assign(head, details);
                } else {
                    if (Object.keys(head).length) { return projectionFailure(); }
                    entries[series] = list(details);
                }
            }
        }
    }
}

export interface CanonicalTelemetryTotals {
    totalConversations: number;
    totalCalls: number;
    totalInputTokens: number;
    totalOutputTokens: number;
    totalCacheReadTokens: number;
    totalThinkingTokens: number;
}

export function computeCanonicalTotalsFromShards(shards: ProjectionRecord): CanonicalTelemetryTotals {
    const totals: CanonicalTelemetryTotals = {
        totalConversations: 0,
        totalCalls: 0,
        totalInputTokens: 0,
        totalOutputTokens: 0,
        totalCacheReadTokens: 0,
        totalThinkingTokens: 0,
    };
    for (const [key, rawShard] of Object.entries(shards)) {
        if (!key.startsWith('telemetry-v2/conversations/')) { continue; }
        totals.totalConversations++;
        const shard = record(rawShard);
        for (const rawCall of list(shard.calls ?? [])) {
            const call = record(rawCall);
            totals.totalCalls++;
            totals.totalInputTokens += Number(call.inputTokens ?? 0);
            totals.totalOutputTokens += Number(call.outputTokens ?? 0);
            totals.totalCacheReadTokens += Number(call.cacheReadTokens ?? 0);
            totals.totalThinkingTokens += Number(call.thinkingTokens ?? 0);
        }
    }
    return totals;
}

export function* scanProjectV1State(
    state: unknown,
    installationKey: Buffer,
): Generator<void, V1Projection & { totals: CanonicalTelemetryTotals }> {
    if (!Buffer.isBuffer(installationKey) || installationKey.length !== 32) {
        return projectionFailure();
    }
    const raw = yield* scanWireEnvelope(state);
    if (raw.version !== 1 || !object(raw.global) || !object(raw.workspaces)) {
        return projectionFailure();
    }

    const mapOwner = (owner: string) => computeAccountHmacId(owner, installationKey);
    const existingMeta = raw.global.v2StorageMeta !== undefined && raw.global.v2StorageMeta !== null
        ? workspaceMap(raw.global.v2StorageMeta)
        : { workspaceIndex: {}, v2Workspaces: {} };
    const existingSwept = object(raw.global.v2StorageMeta) && object(raw.global.v2StorageMeta.sweptMementoScopes)
        ? wire(raw.global.v2StorageMeta.sweptMementoScopes)
        : undefined;

    const keyDigest = digest(installationKey);
    const scrubbedGlobal = yield* scanScrubGlobalState(raw.global, installationKey, mapOwner, keyDigest);
    const scrubbedWorkspaces: ProjectionRecord = {};
    for (const [rootKey, rawBucket] of Object.entries(raw.workspaces)) {
        if (!rootKey || rootKey.length > 2048 || /[\u0000-\u001f?#@<>]/.test(rootKey)) {
            return projectionFailure();
        }
        scrubbedWorkspaces[rootKey] = yield* scanScrubWorkspaceBucket(rawBucket, mapOwner, keyDigest);
    }

    const scrubbedBoundV2Workspaces: Record<string, ProjectionRecord> = {};
    const boundWorkspaceIndex: Record<string, WorkspaceIndexEntry> = {};
    for (const [wsKey, entry] of Object.entries(existingMeta.workspaceIndex)) {
        boundWorkspaceIndex[wsKey] = {
            roots: [...entry.roots],
            ...(entry.lastSeenAtMs !== undefined ? { lastSeenAtMs: entry.lastSeenAtMs } : {}),
            ...(entry.missingSinceMs !== undefined ? { missingSinceMs: entry.missingSinceMs } : {}),
        };
        scrubbedBoundV2Workspaces[wsKey] = yield* scanScrubWorkspaceBucket(existingMeta.v2Workspaces[wsKey], mapOwner, keyDigest);
    }

    const hasExplicitWorkspaceBindings = Object.keys(boundWorkspaceIndex).length > 0
        || existingMeta.prunedWorkspaceTombstones !== undefined;

    // Build sanitized v1-readable rollback (ZERO raw text, ZERO plaintext emails!)
    const rollbackMeta: ProjectionRecord = {};
    if (hasExplicitWorkspaceBindings) {
        rollbackMeta.workspaceIndex = boundWorkspaceIndex;
        rollbackMeta.v2Workspaces = scrubbedBoundV2Workspaces;
        if (existingMeta.prunedWorkspaceTombstones !== undefined) {
            rollbackMeta.prunedWorkspaceTombstones = existingMeta.prunedWorkspaceTombstones;
        }
    }
    const rollback: ProjectionRecord = yield* scanWireEnvelope({
        version: 1,
        global: {
            ...scrubbedGlobal,
            ...(hasExplicitWorkspaceBindings ? { v2StorageMeta: rollbackMeta } : {}),
        },
        workspaces: scrubbedWorkspaces,
    });

    // Partition rollback into <= 1.5 MB control plane + telemetry-v2 shards.
    const control = yield* scanWireEnvelope(rollback);
    const global = record(control.global);
    const bound = workspaceMap(take(global, 'v2StorageMeta')).v2Workspaces;
    const shards: ProjectionRecord = {};
    const conversations = new Map<string, ConversationShardBuilder>();

    const collectConversationRefs = (values: unknown[]) => {
        const seenInList = new Set<string>();
        return values.map(value => {
            const item = record(value);
            const id = identifier(item.cascadeId);
            if (seenInList.has(id)) { return projectionFailure(); }
            seenInList.add(id);
            const shard = conversations.get(id) ?? { rawCascadeId: id, calls: [], variants: [] };
            let idx = shard.variants.findIndex(v => v === item || isDeepStrictEqual(v, item));
            if (idx < 0) {
                idx = shard.variants.length;
                shard.variants.push(item);
            }
            conversations.set(id, shard);
            return [id, idx];
        });
    };

    const accounting = selected(global, ['gmTrackerState', 'gmDetailedSummary']);
    const gm = accounting.gmTrackerState && typeof accounting.gmTrackerState === 'object'
        ? record(accounting.gmTrackerState)
        : undefined;
    const errorsByAccount = gm ? buildStructuredErrorsByAccount(gm) : {};
    for (const summary of [gm?.summary, accounting.gmDetailedSummary]) {
        if (summary && typeof summary === 'object') {
            record(summary).conversations = collectConversationRefs(list(record(summary).conversations ?? []));
        }
    }

    const v2WorkspacesControl: Record<string, ProjectionRecord> = {};
    const workspaceIndexControl: Record<string, WorkspaceIndexEntry> = {};
    const v2WorkspaceRefs: ProjectionRecord = {};
    const tombstones = existingMeta.prunedWorkspaceTombstones
        ? { ...existingMeta.prunedWorkspaceTombstones }
        : undefined;

    // 1. Project explicit bound v2Workspaces first (higher precedence than legacy workspaces)
    for (const [wsKey, entry] of Object.entries(boundWorkspaceIndex)) {
        const boundBucket = bound[wsKey];
        const mon = boundBucket.monitorSnapshotState;
        if (mon && typeof mon === 'object') {
            const dto = record(mon);
            if (dto.gmConversations !== undefined && dto.gmConversations !== null) {
                const items = record(take(dto, 'gmConversations'));
                v2WorkspaceRefs[wsKey] = collectConversationRefs(Object.values(items));
            }
        }
        workspaceIndexControl[wsKey] = entry;
        v2WorkspacesControl[wsKey] = boundBucket;
    }

    // 2. Project BOTH single-root AND multi-root (`root.includes('|')`) legacy workspaces
    const workspaceRefs: ProjectionRecord = {};
    for (const [legacyRoot, rawBucket] of Object.entries(record(control.workspaces)).sort(([a], [b]) => (a < b ? -1 : 1))) {
        const bucket = record(rawBucket);
        const monitor = bucket.monitorSnapshotState;
        if (monitor && typeof monitor === 'object') {
            const dto = record(monitor);
            if (dto.gmConversations !== undefined && dto.gmConversations !== null) {
                const items = record(take(dto, 'gmConversations'));
                workspaceRefs[legacyRoot] = collectConversationRefs(Object.values(items));
            }
        }
        const roots = rootsForLegacyWorkspaceKey(legacyRoot);
        if (roots.length > 0) {
            const wsKey = workspaceKeyForRoots(roots);
            if (!tombstones?.[wsKey] && !Object.hasOwn(v2WorkspacesControl, wsKey)) {
                workspaceIndexControl[wsKey] = { roots };
                v2WorkspacesControl[wsKey] = structuredClone(bucket);
            }
        }
    }

    const cascadeIds = [...conversations.keys()].sort();
    let prepared = 0;
    for (const id of cascadeIds) {
        if (++prepared % 16 === 0) { yield; }
        const shard = conversations.get(id)!;
        const variants = shard.variants;
        const cached = frozenConvShardCache.get(variants[0]);
        if (cached && cached.variants.length === variants.length && variants.every((v, i) => v === cached.variants[i])) {
            shards[conversationKey(id)] = cached.shard;
            continue;
        }
        shard.calls = mergeConversationCallsLossless(variants);
        shard.variants = variants.map(v => ({ ...v }));
        const payloads: ProjectionRecord[] = [...shard.calls];
        const positions = new Map(payloads.map((item, idx) => [canonical(item), idx]));
        for (const variant of shard.variants) {
            variant.calls = list(variant.calls).map(item => {
                const identity = canonical(item);
                const idx = positions.get(identity);
                if (idx !== undefined) { return idx; }
                positions.set(identity, payloads.length);
                payloads.push(record(item));
                return payloads.length - 1;
            });
        }
        const built = { ...shard, historicalCalls: payloads.slice(shard.calls.length) };
        if (variants.every(isImmutableJson)) {
            const cachedShard = immutableJson(built);
            frozenConvShardCache.set(variants[0], { variants, shard: cachedShard });
            shards[conversationKey(id)] = cachedShard;
        } else {
            shards[conversationKey(id)] = built;
        }
    }

    const pages = Math.ceil(cascadeIds.length / CONVERSATIONS_INDEX_PAGE_SIZE);
    for (let page = 0; page < pages; page++) {
        shards[pageKey(page)] = cascadeIds.slice(
            page * CONVERSATIONS_INDEX_PAGE_SIZE,
            (page + 1) * CONVERSATIONS_INDEX_PAGE_SIZE,
        );
    }

    const activity = selected(global, ['activityTrackerState']);
    if (activity.activityTrackerState && typeof activity.activityTrackerState === 'object') {
        convertTimelineEventsForShard(record(activity.activityTrackerState), true);
    }

    const daily = selected(global, ['dailyStoreState']);
    const months: Record<string, ProjectionRecord> = {};
    if (daily.dailyStoreState && typeof daily.dailyStoreState === 'object') {
        const recordsMap = record(take(record(daily.dailyStoreState), 'records') ?? {});
        for (const [dateKey, val] of Object.entries(recordsMap)) {
            if (record(val).date !== dateKey) { return projectionFailure(); }
            (months[dateKey.slice(0, 7)] ??= {})[dateKey] = val;
        }
        for (const [month, monthRecords] of Object.entries(months)) {
            shards[logical(`daily-archive/${month}`)] = monthRecords;
        }
    }

    shards[logical('activity-recent')] = activity;
    shards[logical('gm-accounting')] = {
        schemaVersion: 2,
        ...accounting,
        workspaceRefs,
        ...(Object.keys(v2WorkspaceRefs).length ? { v2WorkspaceRefs } : {}),
        errorsByAccount,
    };
    shards[logical('daily-ledger-active')] = {
        ...selected(global, ['dailyLedgerState', 'dailyLedger']),
        ...daily,
    };
    const quota = selected(global, QUOTA_SHARD_FIELDS);
    quotaDetails(quota.quotaCapState, shards);
    shards[logical('quota-history')] = quota;
    shards[logical('topology-edges')] = extractTopologyFromSnapshots(
        record(control.workspaces),
        v2WorkspacesControl,
    );

    const projectionDigest = yield* scanSha256Canonical(rollback);

    // ZERO `owners` table on disk (TOS-F04)!
    global.v2StorageMeta = {
        epoch: 2,
        pages,
        months: Object.keys(months).sort(),
        workspaceIndex: workspaceIndexControl,
        v2Workspaces: v2WorkspacesControl,
        ...(hasExplicitWorkspaceBindings ? { workspaceBindingVersion: 1 } : {}),
        ...(tombstones !== undefined ? { prunedWorkspaceTombstones: tombstones } : {}),
        ...(existingSwept !== undefined ? { sweptMementoScopes: existingSwept } : {}),
        projectionDigest,
    };

    // Quota-only saves copy inline maps into the control and three manifests.
    const controlBytes = Buffer.byteLength(JSON.stringify(control));
    if (controlBytes > 128 * 1024) {
        // Allow for manifest paths and digests on routine saves. Near the hard
        // limit (including the writer fence), count only the control reference:
        // a quoted 64-byte hash, colon and the empty snapshot object. The first
        // reference needs no comma. Later ones can break even at 70 bytes.
        const overhead = controlBytes > CONTROL_BYTE_LIMIT - 128 ? 69 : 512;
        const legacy = partitionSnapshots(record(control.workspaces), shards, overhead);
        const bound = partitionSnapshots(v2WorkspacesControl, shards, overhead);
        if (Object.keys(legacy).length || Object.keys(bound).length) {
            record(global.v2StorageMeta).snapshotRefs = { legacy, bound };
        }
        if (Buffer.byteLength(JSON.stringify(control)) > CONTROL_BYTE_LIMIT) { return projectionFailure(); }
    }

    const totals = computeCanonicalTotalsFromShards(shards);
    return { control, shards, rollback, totals };
}

export function projectV1State(
    state: unknown,
    installationKey: Buffer,
): V1Projection & { totals: CanonicalTelemetryTotals } {
    return scanSync(scanProjectV1State(state, installationKey));
}

export function* scanRestoreV1Projection(
    control: ProjectionRecord,
    shards: ProjectionRecord,
    installationKey?: Buffer,
    reuse = false,
): Generator<void, ProjectionRecord> {
    const result = wire(control);
    const global = record(result.global);
    const meta = record(take(global, 'v2StorageMeta'));
    if (result.version !== 1 || meta.epoch !== 2) { return projectionFailure(); }

    const remaining = new Set(Object.keys(shards));
    const loadShard = (key: string, clone = true) => {
        if (!remaining.delete(key)) { return projectionFailure(); }
        return clone ? structuredClone(shards[key]) : shards[key];
    };
    restoreSnapshots(meta, record(result.workspaces), loadShard);

    const pages = count(meta.pages);
    const months = list(meta.months ?? []);
    if (pages > remaining.size) { return projectionFailure(); }

    const reverseMap = buildRuntimeReverseMap(installationKey);
    const resolveOwner = (idOrEmail: string): string => {
        const key = idOrEmail.includes('|') && idOrEmail.includes('@') && installationKey?.length === 32
            ? legacyCompositeId(idOrEmail, installationKey)
            : idOrEmail;
        return reverseMap.get(key) ?? key;
    };

    const context = reuse ? JSON.stringify([installationKey && digest(installationKey), getLiveAccountEmails()]) : '';
    const convVariantsById = new Map<string, ProjectionRecord[]>();
    let restoredConvCount = 0;
    for (let page = 0; page < pages; page++) {
        const ids = list(loadShard(pageKey(page)));
        if (!ids.length || ids.length > CONVERSATIONS_INDEX_PAGE_SIZE || (page + 1 < pages && ids.length !== CONVERSATIONS_INDEX_PAGE_SIZE)) {
            return projectionFailure();
        }
        for (const item of ids) {
            if ((++restoredConvCount & 31) === 0) { yield; }
            const id = identifier(item);
            const shard = record(loadShard(conversationKey(id), false));
            if (id !== shard.rawCascadeId || convVariantsById.has(id)) { return projectionFailure(); }
            // Validated immutableJson shards are deeply frozen and cannot be mutated;
            // fall back to content hashing for mutable caller-provided shards.
            const key = reuse ? (isImmutableJson(shard) ? context : context + digest(JSON.stringify(shard))) : '';
            const cached = reuse && restoredConvVariantsCache.get(shard);
            if (cached && cached.key === key) { convVariantsById.set(id, cached.variants); continue; }
            const allPayloads = [...list(shard.calls), ...list(shard.historicalCalls ?? [])].map(rawCall => {
                const c = { ...record(rawCall) };
                if (typeof c.accountEmail === 'string' && c.accountEmail) {
                    c.accountEmail = resolveOwner(c.accountEmail);
                }
                return c;
            });
            const variants = list(shard.variants).map(vItem => {
                const v = { ...record(vItem) };
                if (v.cascadeId !== id) { return projectionFailure(); }
                v.calls = list(v.calls).map(idx => {
                    const resolved = allPayloads[count(idx)];
                    return resolved ?? projectionFailure();
                });
                return reuse ? immutableJson(v) : v;
            });
            if (reuse) { restoredConvVariantsCache.set(shard, { key, variants }); }
            convVariantsById.set(id, variants);
        }
    }

    const resolveRefs = (refs: unknown): ProjectionRecord[] =>
        list(refs).map(entry => {
            const [id, index] = list(entry);
            const variant = convVariantsById.get(identifier(id))?.[count(index)];
            return variant ?? projectionFailure();
        });

    const accounting = record(loadShard(logical('gm-accounting')));
    if (take(accounting, 'schemaVersion') !== 2) { return projectionFailure(); }
    take(accounting, 'errorsByAccount');
    const gm = accounting.gmTrackerState && typeof accounting.gmTrackerState === 'object'
        ? record(accounting.gmTrackerState)
        : undefined;
    if (gm) { transformGmAccountFields(gm, resolveOwner); }
    for (const summary of [gm?.summary, accounting.gmDetailedSummary]) {
        if (summary && typeof summary === 'object') {
            record(summary).conversations = resolveRefs(record(summary).conversations);
        }
    }

    const wsRefs = record(take(accounting, 'workspaceRefs') ?? {});
    for (const [legacyRoot, refs] of Object.entries(wsRefs)) {
        const wsBucket = record(result.workspaces)[legacyRoot];
        if (wsBucket && typeof wsBucket === 'object' && record(wsBucket).monitorSnapshotState) {
            record(record(wsBucket).monitorSnapshotState).gmConversations = Object.fromEntries(
                resolveRefs(refs).map(item => [item.cascadeId, item]),
            );
        }
    }

    const v2WsRefs = take(accounting, 'v2WorkspaceRefs');
    const explicitBinding = meta.workspaceBindingVersion === 1;
    if (explicitBinding) {
        const map = workspaceMap(meta);
        const restoredV2Workspaces: ProjectionRecord = structuredClone(map.v2Workspaces);
        if (v2WsRefs && typeof v2WsRefs === 'object') {
            for (const [wsKey, refs] of Object.entries(record(v2WsRefs))) {
                const bucket = restoredV2Workspaces[wsKey];
                if (bucket && typeof bucket === 'object' && record(bucket).monitorSnapshotState) {
                    record(record(bucket).monitorSnapshotState).gmConversations = Object.fromEntries(
                        resolveRefs(refs).map(item => [item.cascadeId, item]),
                    );
                }
            }
        }
        // Keep only explicitly bound or tombstoned workspace metadata on restored runtime envelope
        global.v2StorageMeta = {
            workspaceIndex: structuredClone(map.workspaceIndex),
            v2Workspaces: restoredV2Workspaces,
            ...(map.prunedWorkspaceTombstones !== undefined
                ? { prunedWorkspaceTombstones: structuredClone(map.prunedWorkspaceTombstones) }
                : {}),
        };
    }

    const activity = record(loadShard(logical('activity-recent')));
    if (activity.activityTrackerState != null) {
        try {
            convertTimelineEventsForShard(record(activity.activityTrackerState), false, installationKey);
        } catch {
            throw storageError('EUNSAFEPROJECTION');
        }
    }

    const daily = record(loadShard(logical('daily-ledger-active')));
    if (daily.dailyStoreState && typeof daily.dailyStoreState === 'object') {
        const dates: ProjectionRecord = {};
        for (const month of months) {
            if (typeof month !== 'string' || !/^\d{4}-\d{2}$/.test(month)) { return projectionFailure(); }
            for (const [dateKey, val] of Object.entries(record(loadShard(logical(`daily-archive/${month}`), false)))) {
                if (!dateKey.startsWith(`${month}-`) || dateKey !== record(val).date) { return projectionFailure(); }
                dates[dateKey] = val;
            }
        }
        record(daily.dailyStoreState).records = dates;
        daily.dailyStoreState = transformDailyStoreAccounts(record(daily.dailyStoreState), resolveOwner);
    }
    yield;
    for (const ledgerField of ['dailyLedgerState', 'dailyLedger'] as const) {
        if (daily[ledgerField] && typeof daily[ledgerField] === 'object') {
            daily[ledgerField] = transformDailyLedgerAccounts(record(daily[ledgerField]), resolveOwner);
        }
    }

    const quotaRaw = record(loadShard(logical('quota-history')));
    quotaDetails(quotaRaw.quotaCapState, shards, k => loadShard(k, false));
    const quotaRestored: ProjectionRecord = {};
    for (const [qField, qVal] of Object.entries(quotaRaw)) {
        quotaRestored[qField] = transformQuotaField(qField, qVal, resolveOwner);
    }

    // Consume topology-edges shard (tolerating enriched historical lineage edges)
    const topoShard = record(loadShard(logical('topology-edges')));
    if (topoShard.schemaVersion !== 2 || !Array.isArray(topoShard.edges)) { return projectionFailure(); }

    if (remaining.size > 0) { return projectionFailure(); }

    yield;
    Object.assign(global, accounting, activity, daily, quotaRestored);
    transformControlAccountFields(global, resolveOwner);
    return yield* scanWireEnvelope(result);
}

export function restoreV1Projection(
    control: ProjectionRecord,
    shards: ProjectionRecord,
    installationKey?: Buffer,
    reuse = false,
): ProjectionRecord {
    return scanSync(scanRestoreV1Projection(control, shards, installationKey, reuse));
}

export const projectWorkspaceState = projectV1State;
export const restoreWorkspaceState = restoreV1Projection;
