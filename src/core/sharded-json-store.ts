// ─── Fast Incremental Generation-Addressed Sharded Store (Zero Subprocess) ──
// Consolidates sharded-json-store.ts + pure-Node atomic IO + 3-way settings overlay.
// - ZERO PowerShell / C# Add-Type subprocesses (native handle.sync() + jittered rename + POSIX dir fsync).
// - ZERO monolithic per-commit recovery.g<N> full-store dumps: writes ONLY dirty shards
//   (<shard>.g<gen>.json) + manifest.g<gen>.json + manifest.prev.json + manifest.json + dual receipts,
//   retaining >=2 committed checkpoints and >=60s post-retirement grace for crash recovery.

import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';

export type Fence = () => Promise<void>;
export type JsonMap = Record<string, unknown>;

export const digest = (value: string | Buffer): string => crypto.createHash('sha256').update(value).digest('hex');
export const storageError = (code = 'ESTORAGEUNAVAILABLE'): Error => Object.assign(new Error(`Durable storage: ${code}`), { code });
export const object = (value: unknown): value is JsonMap => !!value && typeof value === 'object' && !Array.isArray(value);

export function readOptional(file: string): Buffer | null {
    try { return fs.readFileSync(file); } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') { return null; }
        throw error;
    }
}

export const yieldIo = (p: string): Promise<void> => fs.promises.access(p).catch(() => {});

export function parseLegacyBytes(bytes: Buffer): unknown {
    try {
        const source = new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^\uFEFF/, '');
        const parsed: unknown = JSON.parse(source);
        let offset = 0;
        const whitespace = () => { while (offset < source.length && /[\t\n\r ]/.test(source[offset])) { offset++; } };
        function stringEnd(): number {
            const start = offset++;
            while (source[offset] !== '"') { if (source[offset++] === '\\') { offset++; } }
            offset++;
            return start;
        }
        function scan(depth: number): void {
            if (depth > 256) { throw storageError(); }
            whitespace();
            const token = source[offset];
            if (token === '{' || token === '[') {
                const keys = new Set<string>();
                offset++;
                whitespace();
                while (source[offset] !== (token === '{' ? '}' : ']')) {
                    if (token === '{') {
                        const start = stringEnd();
                        const key: string = JSON.parse(source.slice(start, offset));
                        if (keys.has(key)) { throw storageError(); }
                        keys.add(key);
                        whitespace(); offset++;
                    }
                    scan(depth + 1); whitespace();
                    if (source[offset] === ',') { offset++; whitespace(); }
                }
                offset++;
            } else if (token === '"') { stringEnd(); } else {
                const start = offset;
                while (offset < source.length && !/[\s\]},]/.test(source[offset])) { offset++; }
                if (token === '-' || (token >= '0' && token <= '9')) {
                    const number = Number(source.slice(start, offset));
                    if (!Number.isFinite(number) || (Number.isInteger(number) && !Number.isSafeInteger(number))) { throw storageError(); }
                }
            }
        }
        scan(0);
        return parsed;
    } catch { throw storageError('EINVALIDSTATE'); }
}

export function syncDirectory(directory: string): void {
    if (process.platform === 'win32') { return; }
    let descriptor: number | undefined;
    try {
        descriptor = fs.openSync(directory, 'r');
        fs.fsyncSync(descriptor);
    } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        if (!['EINVAL', 'ENOTSUP', 'EISDIR', 'EPERM'].includes(code ?? '')) { throw error; }
    } finally {
        if (descriptor !== undefined) { fs.closeSync(descriptor); }
    }
}

export function privateDirectory(directory: string): void {
    try {
        const stat = fs.lstatSync(directory);
        if (!stat.isDirectory()) { throw storageError(); }
        return;
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') { throw error; }
    }
    fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
    if (!fs.lstatSync(directory).isDirectory()) { throw storageError(); }
    syncDirectory(path.dirname(directory));
}

export const namespaceIO = {
    async replace(source: string, target: string): Promise<void> {
        await fs.promises.rename(source, target);
    },
};

export async function publish(
    file: string,
    chunks: Iterable<string | Buffer>,
    fence: Fence,
    opts?: { syncParentDir?: boolean },
): Promise<void> {
    const temp = `${file}.tmp.${process.pid}.${crypto.randomUUID()}`;
    const mode = process.platform === 'win32' ? undefined : 0o600;
    const handle = await fs.promises.open(temp, 'wx', mode);
    try {
        try {
            for (const chunk of chunks) { await handle.writeFile(chunk); }
            await handle.sync();
        } finally { await handle.close(); }
        const delays = [15, 35, 80, 180, 400];
        for (let attempt = 0; ; attempt++) {
            await fence();
            try {
                await namespaceIO.replace(temp, file);
                break;
            } catch (error) {
                if (attempt >= delays.length || !['EPERM', 'EACCES', 'EBUSY'].includes((error as NodeJS.ErrnoException).code || '')) { throw error; }
                await new Promise(resolve => setTimeout(resolve, delays[attempt] + Math.random() * 8));
            }
        }
        if (process.platform !== 'win32' && opts?.syncParentDir !== false) {
            syncDirectory(path.dirname(file));
        }
    } finally {
        await fs.promises.rm(temp, { force: true });
    }
}

export function readInstallationKey(root: string): Buffer {
    const file = path.join(root, 'installation.key');
    const descriptor = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
    try {
        const stat = fs.fstatSync(descriptor);
        if (!stat.isFile() || stat.nlink !== 1 || stat.size !== 32
            || (process.platform !== 'win32' && (stat.mode & 0o077) !== 0)
            || (process.getuid && stat.uid !== process.getuid())) {
            throw storageError('EINSTALLATIONKEY');
        }
        return fs.readFileSync(descriptor);
    } finally { fs.closeSync(descriptor); }
}

export async function installationKey(root: string, fence: Fence): Promise<Buffer> {
    try { return readInstallationKey(root); } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') { throw error; }
    }
    if (fs.readdirSync(root).some(name => !name.startsWith('manifest.lock') && !/^installation\.key\.tmp\.\d+\.[a-f0-9-]{36}$/.test(name))) {
        throw storageError('EINSTALLATIONKEY');
    }
    const fresh = crypto.randomBytes(32);
    await publish(path.join(root, 'installation.key'), [fresh], fence);
    const installed = readInstallationKey(root);
    if (!crypto.timingSafeEqual(fresh, installed)) { throw storageError('EINSTALLATIONKEY'); }
    return installed;
}

export function canonical(value: unknown): string {
    if (Array.isArray(value)) { return `[${value.map(canonical).join(',')}]`; }
    if (!object(value)) { return JSON.stringify(value); }
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
}

export function sha256Canonical(value: unknown): string {
    const hash = crypto.createHash('sha256');
    let chunk = '';
    const emit = (s: string) => { chunk += s; if (chunk.length >= 32_768) { hash.update(chunk); chunk = ''; } };
    const walk = (v: unknown): void => {
        if (Array.isArray(v)) {
            emit('[');
            v.forEach((x, i) => { if (i) { emit(','); } walk(x); });
            emit(']');
        } else if (!object(v)) {
            emit(JSON.stringify(v) ?? 'undefined');
        } else {
            emit('{');
            Object.keys(v).sort().forEach((k, i) => { if (i) { emit(','); } emit(JSON.stringify(k) + ':'); walk(v[k]); });
            emit('}');
        }
    };
    walk(value);
    if (chunk) { hash.update(chunk); }
    return hash.digest('hex');
}

export function sameShardMap(a: JsonMap, b: JsonMap): boolean {
    const keys = Object.keys(a);
    return a === b || (keys.length === Object.keys(b).length && keys.every(k =>
        Object.hasOwn(b, k) && (a[k] === b[k] || sha256Canonical(a[k]) === sha256Canonical(b[k]))));
}

export function utf16CodeUnitBytes(rawId: string): Buffer { return Buffer.from(rawId, 'utf16le'); }
export function encodeShardId(rawId: string): string {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(rawId)
        ? `uuid-${rawId}` : `u16-${digest(utf16CodeUnitBytes(rawId)).slice(0, 32)}`;
}

// ─── Tagged-Presence Per-Setting 3-Way Overlay (§2.1 Rule 3) ─────────────────

const settingGroups = ['appSettings', 'customModelPricing', 'languagePreference'] as const;
const owns = (map: JsonMap, key: string): boolean => Object.hasOwn(map, key) && map[key] !== undefined;
export const canonicalSettingSlotDigest = (map: JsonMap, key: string): string =>
    owns(map, key) ? `PRESENT:${digest(canonical(map[key]))}` : 'ABSENT';

function slots(global: JsonMap): JsonMap {
    const result: JsonMap = Object.create(null);
    for (const group of settingGroups) {
        if (!owns(global, group)) { continue; }
        const value = global[group];
        if (group !== 'languagePreference' && object(value)) {
            result[JSON.stringify([group])] = 'object';
            for (const [key, field] of Object.entries(value)) {
                // Only the fenced palette transaction owns this slot. Never
                // duplicate it in legacy merge bases or resolve it by mtime.
                if (group !== 'appSettings' || key !== 'paletteProfile') { result[JSON.stringify([group, key])] = field; }
            }
        } else { result[JSON.stringify([group])] = value; }
    }
    return result;
}

export function settingTouches(before: JsonMap, after: JsonMap, now: number): Map<string, number> {
    const base = slots(before);
    const local = slots(after);
    const changed = new Map<string, number>();
    for (const key of new Set([...Object.keys(base), ...Object.keys(local)])) {
        if (canonicalSettingSlotDigest(base, key) !== canonicalSettingSlotDigest(local, key)) { changed.set(key, now); }
    }
    return changed;
}

export function mergePendingSettings(disk: JsonMap, base: JsonMap, local: JsonMap, touches: Map<string, number>, diskTime: number): JsonMap {
    const overlay = buildOverlay(0, '', 0, base, local, null, 0, 0);
    overlay.fieldUpdatedAtMs = Object.fromEntries(touches);
    return applySettings(disk, disk, overlay, diskTime);
}

export interface Overlay {
    generation: number;
    lastObservedEnvelopeSha256: string;
    lastObservedWriterFence: number;
    perSettingMergeBase: JsonMap;
    perSettingBaseDigests: Record<string, string>;
    settings: JsonMap;
    fieldUpdatedAtMs: Record<string, number>;
    legacyWriterActiveUntilMs: number;
}

export function buildOverlay(
    generation: number,
    envelopeDigest: string,
    fence: number,
    disk: JsonMap,
    merged: JsonMap,
    previous: Overlay | null,
    legacyUntil: number,
    now: number,
): Overlay {
    const base = slots(disk);
    const settings = slots(merged);
    const all = new Set([...Object.keys(base), ...Object.keys(settings), ...Object.keys(previous?.settings ?? {})]);
    const times: Record<string, number> = Object.create(null);
    const digests: Record<string, string> = Object.create(null);
    for (const key of all) {
        digests[key] = canonicalSettingSlotDigest(base, key);
        times[key] = previous && canonicalSettingSlotDigest(previous.settings, key) === canonicalSettingSlotDigest(settings, key)
            ? previous.fieldUpdatedAtMs[key] ?? now : now;
    }
    return {
        generation,
        lastObservedEnvelopeSha256: envelopeDigest,
        lastObservedWriterFence: fence,
        perSettingMergeBase: base,
        perSettingBaseDigests: digests,
        settings,
        fieldUpdatedAtMs: times,
        legacyWriterActiveUntilMs: legacyUntil,
    };
}

export function unpackOverlay(bytes: Buffer | null): Overlay | null {
    if (!bytes) { return null; }
    const { checksum, ...data } = JSON.parse(bytes.toString('utf8'));
    if (!object(data) || digest(JSON.stringify(data)) !== checksum || !object(data.settings) || !object(data.fieldUpdatedAtMs)
        || !object(data.perSettingBaseDigests) || !object(data.perSettingMergeBase)) { throw storageError(); }
    return data as unknown as Overlay;
}

export function packOverlay(data: Overlay): string { return JSON.stringify({ ...data, checksum: digest(JSON.stringify(data)) }); }

export function applySettings(global: JsonMap, disk: JsonMap, overlay: Overlay, mtime: number): JsonMap {
    const diskSlots = slots(disk);
    const result = { ...global };
    for (const group of settingGroups) { delete result[group]; }
    const keys = new Set([...Object.keys(overlay.perSettingBaseDigests), ...Object.keys(diskSlots), ...Object.keys(overlay.settings)]);
    const chosen: JsonMap = Object.create(null);
    for (const key of keys) {
        const base = overlay.perSettingBaseDigests[key] ?? 'ABSENT';
        const local = canonicalSettingSlotDigest(overlay.settings, key);
        const remote = canonicalSettingSlotDigest(diskSlots, key);
        const fromOverlay = local !== base && (remote === base || (overlay.fieldUpdatedAtMs[key] ?? 0) >= mtime);
        const from = fromOverlay ? overlay.settings : diskSlots;
        if (owns(from, key)) { chosen[key] = from[key]; }
    }
    for (const group of settingGroups) {
        const key = JSON.stringify([group]);
        if (!owns(chosen, key)) { continue; }
        result[group] = chosen[key] !== 'object' || group === 'languagePreference' ? chosen[key] : Object.fromEntries(
            Object.entries(chosen).flatMap(([slot, value]) => {
                const fields = JSON.parse(slot);
                return fields[0] === group && fields.length === 2 ? [[fields[1], value]] : [];
            }),
        );
    }
    if (object(global.appSettings) && owns(global.appSettings, 'paletteProfile')) {
        result.appSettings = { ...(object(result.appSettings) ? result.appSettings : {}), paletteProfile: global.appSettings.paletteProfile };
    }
    return result;
}

// Two single-event timelines can each have a unique model or cascade while
// describing different steps. Prefer their projected event identities.
const ARRAY_IDENTITIES: ((row: JsonMap) => unknown)[] = [
    ...['id', 'email', 'activityId', 'model', 'cascadeId', 'stepFingerprint', 'name'].map(field => (row: JsonMap) => row[field]),
    // An archive has two nested timelines and no id of its own.
    row => object(row.summary) && Array.isArray(row.summary.recentSteps)
        && typeof row.startTime === 'string' && row.startTime && typeof row.endTime === 'string' && row.endTime
        ? canonical([row.startTime, row.endTime]) : undefined,
];

export function mergeLegacyDelta(committed: unknown, base: unknown, incoming: unknown): unknown {
    if (canonical(base) === canonical(incoming) || canonical(committed) === canonical(incoming)) { return committed; }
    if (canonical(base) === canonical(committed)) { return incoming; }
    if (committed === undefined) { return incoming; }
    if (incoming === undefined) { return committed; }
    if (object(committed) && object(incoming) && (base === undefined || object(base))) {
        const merged: JsonMap = {};
        for (const key of new Set([...Object.keys(committed), ...Object.keys(incoming)])) {
            if (key === '__proto__') { continue; }
            const value = mergeLegacyDelta(
                owns(committed, key) ? committed[key] : undefined,
                base && owns(base, key) ? base[key] : undefined,
                owns(incoming, key) ? incoming[key] : undefined,
            );
            if (value !== undefined) {
                Object.defineProperty(merged, key, { value, enumerable: true, configurable: true, writable: true });
            }
        }
        return merged;
    }
    if (Array.isArray(committed) && Array.isArray(incoming) && (base === undefined || Array.isArray(base))) {
        const [shorter, longer] = committed.length <= incoming.length ? [committed, incoming] : [incoming, committed];
        const prefix = (l: unknown[], r: unknown[]) => l.length <= r.length && l.every((v, i) => canonical(v) === canonical(r[i]));
        if ((!base || prefix(base, shorter)) && prefix(shorter, longer)) { return longer; }

        const present = [base, committed, incoming].filter((a): a is JsonMap[] => Array.isArray(a) && a.length > 0);
        const identity = present.length && present.every(a => a.every(object))
            ? ARRAY_IDENTITIES.find(getId => present.every(a => {
                const seen = new Set<string>();
                return a.every(row => {
                    const id = getId(row);
                    if (typeof id !== 'string' || !id.trim() || seen.has(id)) { return false; }
                    seen.add(id);
                    return true;
                });
            }))
            : undefined;
        if (identity) {
            const toMap = (a?: unknown[]) => new Map(((a as JsonMap[] | undefined) ?? []).map(x => [String(identity(x)), x]));
            const bMap = base ? toMap(base) : undefined, cMap = toMap(committed), iMap = toMap(incoming);
            const out: unknown[] = [];
            for (const id of new Set([...cMap.keys(), ...iMap.keys()])) {
                const cVal = cMap.get(id), iVal = iMap.get(id), bVal = bMap?.get(id);
                if (!cVal || !iVal) {
                    const lone = (cVal ?? iVal)!;
                    if (!bVal || canonical(bVal) !== canonical(lone)) { out.push(lone); }
                } else {
                    out.push(mergeLegacyDelta(cVal, bVal, iVal));
                }
            }
            return out;
        }

        const isPrim = (v: unknown) => v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean';
        if (committed.every(isPrim) && incoming.every(isPrim) && (!base || base.every(isPrim))) {
            const bSet = base ? new Set(base.map(canonical)) : null;
            const cSet = new Set(committed.map(canonical)), iSet = new Set(incoming.map(canonical)), seen = new Set<string>();
            return [...committed, ...incoming].filter(item => {
                const k = canonical(item);
                if (seen.has(k) || (bSet?.has(k) && (!cSet.has(k) || !iSet.has(k)))) { return false; }
                seen.add(k);
                return true;
            });
        }
        return committed;
    }
    return committed;
}

// ─── Incremental Generation-Addressed Sharded Store ──────────────────────────

export interface Projection { control: JsonMap; shards: JsonMap; rollback: JsonMap }
export interface Manifest {
    schemaVersion: 2;
    generationId: number;
    committedAtMs: number;
    sourceDigest: string;
    rollbackDigest: string;
    installationKeyDigest: string;
    overlay: Overlay;
    control: JsonMap;
    totals: JsonMap;
    shardPaths: Record<string, string>;
    shardDigests: Record<string, string>;
    retainedManifestRoots: number[];
}
export interface Receipt { generation: number; predecessor: string; primary: string; image: string; checksum: string }
export interface Generation { manifest: Manifest; shards: JsonMap; receipt: Receipt; primaryOK: boolean; imageOK: boolean }

const hashPattern = /^[0-9a-f]{64}$/;
const streamNames = ['receipts-a', 'receipts-b'] as const;
const rootName = (generation: number) => `manifest.g${generation}.json`;
const legacyImageName = (generation: number) => `recovery.g${generation}`;

function stem(key: string): string {
    const logical = key.replace(/^telemetry-v2\//, '').replace(/\.json$/, '');
    if (logical.startsWith('conversations/')) { return `conversations/${encodeShardId(logical.slice(14))}`; }
    if (/^daily-archive\/\d{4}-\d{2}$/.test(logical) || /^(?:gm-accounting|activity-recent|quota-history|topology-edges|daily-ledger-active|conversations-index(?:\.p\d+)?)$/.test(logical)) {
        return logical;
    }
    return `records/${encodeShardId(key)}`;
}

export function rankedShardLocks(keys: string[]): string[] {
    const paths = new Map<string, number>();
    for (const key of keys) {
        const name = stem(key);
        const index = name.startsWith('conversations-index');
        paths.set(
            index ? 'conversations-index.lock' : `${name}.lock`,
            index ? 2 : name.startsWith('conversations/') ? 3 : name.startsWith('daily-archive/') ? 4 : 5,
        );
    }
    return [...paths]
        .sort(([left, leftRank], [right, rightRank]) => leftRank - rightRank || Buffer.compare(Buffer.from(left), Buffer.from(right)))
        .map(([name]) => name);
}

function shardBytes(key: string, value: unknown): string { return JSON.stringify({ rawId: key, value }); }

/** Called under manifest.lock with the verified head. Reuse the same object
 * commitGeneration recognizes as immutable. Deleted keys still need locks. */
export function prepareShardLocks(shards: JsonMap, previous: Generation | null): string[] {
    const changed = new Set(Object.keys(previous?.shards ?? {}));
    for (const [key, value] of Object.entries(shards)) {
        const prior = previous?.manifest.shardDigests[key];
        if (previous && prior && (previous.shards[key] === value || prior === digest(shardBytes(key, value)))) {
            changed.delete(key);
            shards[key] = previous.shards[key];
        } else {
            changed.add(key);
        }
    }
    return rankedShardLocks([...changed]);
}

function receipt(generation: number, predecessor: string, primary: string, image: string): Receipt {
    return { generation, predecessor, primary, image, checksum: digest(JSON.stringify([generation, predecessor, primary, image])) };
}

function shardMapDigest(shardDigests: Record<string, string>): string {
    return digest(canonical(shardDigests));
}

function parseReceipt(raw: string | undefined, generation: number): Receipt | undefined {
    if (!raw) { return undefined; }
    let record: Receipt;
    try { record = JSON.parse(raw); } catch { return undefined; }
    if (!record || record.generation !== generation || !hashPattern.test(record.primary) || !hashPattern.test(record.image)
        || record.checksum !== receipt(generation, record.predecessor, record.primary, record.image).checksum) { return undefined; }
    return record;
}

export interface VerifiedHistoryContext { readonly history: Receipt[]; readonly repairs: Receipt[]; readonly shardsVerified: boolean; }

function presentRootGens(root: string): Set<number> {
    try {
        return new Set(fs.readdirSync(root).flatMap(n => {
            const m = /^manifest\.g([1-9]\d*)\.json$/.exec(n);
            return m && Number.isSafeInteger(Number(m[1])) ? [Number(m[1])] : [];
        }));
    } catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') { return new Set(); } throw e; }
}

function scanReceiptHighest(root: string): { directories: string[]; highest: number } {
    const directories = streamNames.map(stream => path.join(root, stream));
    let highest = 0;
    for (const directory of directories) {
        let names: string[];
        try { names = fs.readdirSync(directory); } catch (error) {
            if ((error as NodeJS.ErrnoException).code === 'ENOENT') { continue; }
            throw error;
        }
        for (const name of names) {
            if (/\.tmp\.\d+\.[\da-f-]+$/.test(name)) { continue; }
            if (!/^[1-9]\d*\.json$/.test(name)) { throw storageError(); }
            const generation = Number(name.slice(0, -5));
            if (!Number.isSafeInteger(generation)) { throw storageError(); }
            highest = Math.max(highest, generation);
        }
    }
    return { directories, highest };
}

function verifyReceiptPair(dirs: string[], gen: number, prev: string, repairs?: Receipt[]): Receipt {
    const name = `${gen}.json`;
    const a = readOptional(path.join(dirs[0], name))?.toString('utf8');
    const b = readOptional(path.join(dirs[1], name))?.toString('utf8');
    const first = parseReceipt(a, gen), second = a === b ? first : parseReceipt(b, gen);
    if (first && second && first.checksum !== second.checksum) { throw storageError(); }
    const rec = second ?? first;
    if (!rec || rec.predecessor !== prev) { throw storageError(); }
    if (repairs && (a !== b || a !== JSON.stringify(rec))) { repairs.push(rec); }
    return rec;
}

function readHistory(root: string, repairs?: Receipt[]): Receipt[] {
    const { directories, highest } = scanReceiptHighest(root);
    const history: Receipt[] = [];
    for (let g = 1; g <= highest; g++) { history.push(verifyReceiptPair(directories, g, history.at(-1)?.checksum ?? '', repairs)); }
    return history;
}

async function readHistoryAsync(root: string, repairs?: Receipt[]): Promise<Receipt[]> {
    const { directories, highest } = scanReceiptHighest(root);
    const history: Receipt[] = [];
    for (let g = 1; g <= highest; g++) {
        history.push(verifyReceiptPair(directories, g, history.at(-1)?.checksum ?? '', repairs));
        if ((g & 127) === 0) { await yieldIo(root); }
    }
    return history;
}

function resolveHistory(root: string, expected: Receipt | undefined, verified?: Receipt[], errCode?: string): Receipt[] {
    if (verified && verified.at(-1)?.checksum === expected?.checksum) {
        const { directories, highest } = scanReceiptHighest(root);
        let ok = !expected && highest === 0;
        if (expected && highest === expected.generation) {
            try { ok = verifyReceiptPair(directories, expected.generation, expected.predecessor).checksum === expected.checksum; } catch { ok = false; }
        }
        if (ok) { return verified; }
        throw storageError(errCode);
    }
    const h = readHistory(root);
    if (h.at(-1)?.checksum !== expected?.checksum) { throw storageError(errCode); }
    return h;
}

function isCollectedGeneration(root: string, generation: number): boolean {
    const raw = readOptional(path.join(root, 'gc-retirements.json'));
    if (!raw) { return false; }
    try {
        const stored = JSON.parse(raw.toString('utf8'));
        if (!object(stored) || !object(stored.times) || !Array.isArray(stored.collected)) { return false; }
        if (digest(canonical({ times: stored.times, collected: stored.collected })) !== stored.checksum) { return false; }
        return stored.collected.includes(generation);
    } catch {
        return false;
    }
}

export function loadLegacyMergeBaseGeneration(
    root: string,
    generation: number,
    cached?: Generation | null,
): { manifest: Manifest | null; shards: JsonMap | null } {
    const record = readHistory(root)[generation - 1];
    if (!record || record.generation !== generation) { throw storageError('ELEGACYCONFLICT'); }
    const bytes = readOptional(path.join(root, rootName(generation)));
    if (!bytes) {
        if (isCollectedGeneration(root, generation)) { return { manifest: null, shards: null }; }
        throw storageError('ELEGACYCONFLICT');
    }
    const manifest = manifestFrom(bytes.toString('utf8'), record);
    try {
        return { manifest, shards: readAllShards(root, manifest, cached) };
    } catch (err) {
        if (isCollectedGeneration(root, generation)) { return { manifest, shards: null }; }
        throw err;
    }
}

function manifestFrom(raw: string, record: Receipt): Manifest {
    if (digest(raw) !== record.primary) { throw storageError(); }
    const manifest: Manifest = JSON.parse(raw);
    if (manifest.schemaVersion !== 2 || manifest.generationId !== record.generation || !object(manifest.control)
        || !object(manifest.shardPaths) || !object(manifest.shardDigests) || !object(manifest.totals)
        || Object.keys(manifest.shardPaths).length !== Object.keys(manifest.shardDigests).length) { throw storageError(); }
    for (const [key, filename] of Object.entries(manifest.shardPaths)) {
        const match = /\.g([1-9]\d*)\.json$/.exec(filename);
        if (!match || Number(match[1]) > record.generation || filename !== `${stem(key)}${match[0]}` || !hashPattern.test(manifest.shardDigests[key])) {
            throw storageError();
        }
    }
    return manifest;
}

function decodeShard(key: string, bytes: string, manifest: Manifest): unknown {
    if (digest(bytes) !== manifest.shardDigests[key]) { throw storageError(); }
    const frame = JSON.parse(bytes);
    if (!object(frame) || frame.rawId !== key || !Object.hasOwn(frame, 'value')) { throw storageError(); }
    return frame.value;
}

function readOneShard(root: string, key: string, filename: string, manifest: Manifest, cached?: Generation | null): unknown {
    const raw = readOptional(path.join(root, filename));
    if (!raw) { throw storageError(); }
    if (cached && cached.manifest.shardDigests[key] === manifest.shardDigests[key] && digest(raw) === manifest.shardDigests[key]) {
        return cached.shards[key];
    }
    return decodeShard(key, raw.toString('utf8'), manifest);
}

function readAllShards(root: string, manifest: Manifest, cached?: Generation | null): JsonMap {
    const shards: JsonMap = Object.create(null);
    for (const [key, filename] of Object.entries(manifest.shardPaths)) {
        shards[key] = readOneShard(root, key, filename, manifest, cached);
    }
    return shards;
}

async function readAllShardsAsync(root: string, manifest: Manifest, cached?: Generation | null): Promise<JsonMap> {
    const shards: JsonMap = Object.create(null);
    let i = 0;
    for (const [key, filename] of Object.entries(manifest.shardPaths)) {
        shards[key] = readOneShard(root, key, filename, manifest, cached);
        if ((++i & 31) === 0) { await yieldIo(root); }
    }
    return shards;
}

function readVerifiedManifestRoot(root: string, record: Receipt): { manifest: Manifest; primaryOK: boolean; imageOK: boolean } {
    let primaryManifest: Manifest | undefined;
    let primaryOK = false;
    const publishedRaw = readOptional(path.join(root, 'manifest.json'))?.toString('utf8');
    if (publishedRaw !== undefined) {
        try {
            if (digest(publishedRaw) === record.primary) {
                primaryManifest = manifestFrom(publishedRaw, record);
                primaryOK = true;
            } else {
                const candidate = JSON.parse(publishedRaw);
                if (object(candidate) && candidate.generationId === record.generation + 1
                    && publishedRaw === readOptional(path.join(root, rootName(Number(candidate.generationId))))?.toString('utf8')) {
                    const prevRaw = readOptional(path.join(root, 'manifest.prev.json'))?.toString('utf8');
                    if (prevRaw !== undefined && digest(prevRaw) === record.primary) {
                        primaryManifest = manifestFrom(prevRaw, record);
                        primaryOK = true;
                    }
                }
            }
        } catch {
            primaryOK = false;
        }
    }

    let immutableManifest: Manifest | undefined;
    let imageOK = false;
    const immutableRaw = readOptional(path.join(root, rootName(record.generation)))?.toString('utf8')
        ?? readOptional(path.join(root, 'manifest.prev.json'))?.toString('utf8');
    if (immutableRaw !== undefined) {
        try {
            immutableManifest = manifestFrom(immutableRaw, record);
            imageOK = true;
        } catch {
            imageOK = false;
        }
    }

    const manifest = primaryManifest ?? immutableManifest;
    if (!manifest) { throw storageError(); }
    return { manifest, primaryOK, imageOK };
}

function validateLoadHead(root: string, record: Receipt | undefined, minimum: number): Receipt | null {
    if ((record?.generation ?? 0) < minimum) { throw storageError(); }
    if (!record) {
        if (readOptional(path.join(root, 'manifest.prev.json')) || readOptional(path.join(root, 'v1-rollback.json.gz'))) { throw storageError(); }
        return null;
    }
    return record;
}

export function loadGeneration(root: string, minimum = 0, cached?: Generation | null): Generation | null {
    const record = validateLoadHead(root, readHistory(root).at(-1), minimum);
    if (!record) { return null; }
    const { manifest, primaryOK, imageOK } = readVerifiedManifestRoot(root, record);
    return { manifest, shards: readAllShards(root, manifest, cached), receipt: record, primaryOK, imageOK };
}

export async function loadGenerationAsync(
    root: string,
    minimum = 0,
    cached?: Generation | null,
): Promise<{ generation: Generation | null; verified: VerifiedHistoryContext }> {
    const repairs: Receipt[] = [];
    const history = await readHistoryAsync(root, repairs);
    const record = validateLoadHead(root, history.at(-1), minimum);
    const verified: VerifiedHistoryContext = { history, repairs, shardsVerified: true };
    if (!record) { return { generation: null, verified }; }
    const { manifest, primaryOK, imageOK } = readVerifiedManifestRoot(root, record);
    return { generation: { manifest, shards: await readAllShardsAsync(root, manifest, cached), receipt: record, primaryOK, imageOK }, verified };
}

async function publishReceipts(root: string, record: Receipt, fence: Fence): Promise<void> {
    const bytes = JSON.stringify(record);
    for (const stream of streamNames) {
        const directory = path.join(root, stream);
        privateDirectory(directory);
        const file = path.join(directory, `${record.generation}.json`);
        if (readOptional(file)?.toString('utf8') !== bytes) {
            // Finish each stream's directory barrier before attempting its
            // twin. A failed second rename must not strand the first barrier.
            await publish(file, [bytes], fence);
        }
    }
    for (const stream of streamNames) {
        if (fs.readFileSync(path.join(root, stream, `${record.generation}.json`), 'utf8') !== bytes) { throw storageError(); }
    }
}

export async function repairGeneration(root: string, generation: Generation, fence: Fence, verified?: VerifiedHistoryContext): Promise<void> {
    const { manifest, receipt: record } = generation;
    const immutable = path.join(root, rootName(record.generation)), current = path.join(root, 'manifest.json');
    let manifestBytes: string | undefined, rootTouched = false;
    const bytes = () => (manifestBytes ??= JSON.stringify(manifest));
    if (digest(readOptional(immutable) ?? '') !== record.primary) { await publish(immutable, [bytes()], fence, { syncParentDir: false }); rootTouched = true; }
    if (digest(readOptional(current) ?? '') !== record.primary) {
        resolveHistory(root, record, verified?.history, 'ELOCKLOST');
        await publish(current, [bytes()], fence, { syncParentDir: false });
        rootTouched = true;
    }
    if (rootTouched) { syncDirectory(root); }
    if (!verified?.shardsVerified || rootTouched) { readAllShards(root, manifest, generation); }
    const repairs: Receipt[] = [];
    const list = verified && verified.history.at(-1)?.checksum === record.checksum && !rootTouched ? verified.repairs : (readHistory(root, repairs), repairs);
    for (const entry of list) { await publishReceipts(root, entry, fence); }
}

export async function commitGeneration(
    root: string,
    previous: Generation | null,
    projection: Projection,
    sourceDigest: string,
    totals: JsonMap,
    fence: Fence,
    validate: (control: JsonMap, shards: JsonMap) => void,
    extraBytes = 0,
    overlay = buildOverlay((previous?.receipt.generation ?? 0) + 1, sourceDigest, 0, {}, {}, null, 0, Date.now()),
    rollbackDigest = '',
    installationKeyDigest = '',
    onPrepared?: (checksum: string) => void,
    verified?: VerifiedHistoryContext,
): Promise<Generation> {
    const generation = (previous?.receipt.generation ?? 0) + 1;
    const history = resolveHistory(root, previous?.receipt, verified?.history, 'ELOCKLOST');
    const presentRoots = presentRootGens(root);
    const retainedManifestRoots = history
        .filter(entry => presentRoots.has(entry.generation))
        .map(entry => entry.generation);

    const manifest: Manifest = {
        schemaVersion: 2,
        generationId: generation,
        committedAtMs: Date.now(),
        sourceDigest,
        rollbackDigest,
        installationKeyDigest,
        overlay,
        control: projection.control,
        totals,
        shardPaths: Object.create(null),
        shardDigests: Object.create(null),
        retainedManifestRoots,
    };

    const dirtyWrites: Array<{ key: string; filename: string; frame: string }> = [];
    let dirtyWriteBytes = Buffer.byteLength(JSON.stringify(projection.control)) + extraBytes;

    for (const [key, value] of Object.entries(projection.shards)) {
        if (previous && previous.shards[key] === value && previous.manifest.shardDigests[key]) {
            manifest.shardDigests[key] = previous.manifest.shardDigests[key];
            manifest.shardPaths[key] = previous.manifest.shardPaths[key];
            continue;
        }
        const frame = shardBytes(key, value);
        const frameDigest = digest(frame);
        manifest.shardDigests[key] = frameDigest;
        if (previous?.manifest.shardDigests[key] === frameDigest) {
            manifest.shardPaths[key] = previous.manifest.shardPaths[key];
        } else {
            const filename = `${stem(key)}.g${generation}.json`;
            manifest.shardPaths[key] = filename;
            dirtyWriteBytes += Buffer.byteLength(frame);
            dirtyWrites.push({ key, filename, frame });
        }
    }

    if (new Set(Object.values(manifest.shardPaths)).size !== Object.keys(projection.shards).length) {
        throw storageError('ESHARDCOLLISION');
    }

    const manifestBytes = JSON.stringify(manifest);
    const stat = fs.statfsSync(root);
    const requiredFreeBytes = Math.max(32 * 1024 * 1024, 3 * (dirtyWriteBytes + 4 * Buffer.byteLength(manifestBytes) + 8192));
    if (stat.bavail * stat.bsize < requiredFreeBytes) { throw storageError('ENOSPC'); }

    // Write ONLY dirty shards in bounded parallel batches and sync each touched parent dir once.
    const touchedDirs = new Set<string>([root]);
    for (const item of dirtyWrites) {
        const dir = path.dirname(path.join(root, item.filename));
        privateDirectory(dir);
        touchedDirs.add(dir);
    }
    const BATCH_SIZE = 8;
    for (let offset = 0; offset < dirtyWrites.length; offset += BATCH_SIZE) {
        const batch = dirtyWrites.slice(offset, offset + BATCH_SIZE);
        // A failed publish must not release the writer lock while a sibling
        // can still rename a file for the generation a retry will reuse.
        const results = await Promise.allSettled(batch.map(item =>
            publish(path.join(root, item.filename), [item.frame], fence, { syncParentDir: false }),
        ));
        const failed = results.find(result => result.status === 'rejected');
        if (failed) { throw failed.reason; }
    }

    await publish(path.join(root, rootName(generation)), [manifestBytes], fence, { syncParentDir: false });
    for (const dir of touchedDirs) { syncDirectory(dir); }

    const record = receipt(generation, previous?.receipt.checksum ?? '', digest(manifestBytes), shardMapDigest(manifest.shardDigests));
    const stagedShards = await readAllShardsAsync(root, manifest, previous);
    validate(manifest.control, stagedShards);

    if (previous) {
        await publish(path.join(root, 'manifest.prev.json'), [JSON.stringify(previous.manifest)], fence, { syncParentDir: false });
    }
    await publish(path.join(root, 'manifest.json'), [manifestBytes], fence, { syncParentDir: false });
    syncDirectory(root);

    manifestFrom(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'), record);
    onPrepared?.(record.checksum);
    await publishReceipts(root, record, fence);

    return { manifest, shards: stagedShards, receipt: record, primaryOK: true, imageOK: true };
}

export async function retireGenerations(root: string, current: Generation, fence: Fence, now = Date.now(), verifiedHistory?: Receipt[]): Promise<void> {
    const history = resolveHistory(root, current.receipt, verifiedHistory);
    const currentBytes = JSON.stringify(current.receipt);
    if (streamNames.some(name => readOptional(path.join(root, name, `${current.receipt.generation}.json`))?.toString('utf8') !== currentBytes)) {
        throw storageError();
    }
    const journal = path.join(root, 'gc-retirements.json');
    const raw = readOptional(journal);
    const stored = raw ? JSON.parse(raw.toString('utf8')) : null;
    if (stored && (!object(stored.times) || !Array.isArray(stored.collected)
        || digest(canonical({ times: stored.times, collected: stored.collected })) !== stored.checksum)) {
        throw storageError();
    }
    const times: Record<string, number> = { ...(stored?.times ?? {}) };
    const retired = new Set<number>(stored?.collected ?? []);
    const pinned = new Set<string>();
    const expired: Array<{ record: Receipt; manifest: Manifest }> = [];
    let timesChanged = false;
    const presentRoots = presentRootGens(root);

    for (const record of history) {
        const gen = record.generation;
        const data = presentRoots.has(gen) ? readOptional(path.join(root, rootName(gen))) : null;
        if (!data) {
            if (!retired.has(gen)) { return; }
            if (Object.hasOwn(times, gen)) { delete times[gen]; timesChanged = true; }
            continue;
        }
        const manifest = manifestFrom(data.toString('utf8'), record);
        if (gen < current.receipt.generation && !Object.hasOwn(times, gen)) {
            times[gen] = now;
            timesChanged = true;
        }
        if (gen >= current.receipt.generation - 1
            || gen === current.manifest.overlay.lastObservedWriterFence
            || !Number.isFinite(times[gen])
            || now - times[gen] < 60_000) {
            for (const name of Object.values(manifest.shardPaths)) { pinned.add(name); }
        } else {
            expired.push({ record, manifest });
        }
    }

    // Record the retirement decision before unlinking anything. If the host
    // exits mid-batch, intact roots are retried and missing roots are known.
    for (const { record } of expired) { retired.add(record.generation); }
    if (timesChanged || expired.length) {
        const collected = [...retired];
        const journalBytes = JSON.stringify({ times, collected, checksum: digest(canonical({ times, collected })) });
        if (raw?.toString('utf8') !== journalBytes) { await publish(journal, [journalBytes], fence); }
    }

    if (!expired.length) { return; }
    const touchedDirs = new Set<string>();
    for (const { record, manifest } of expired) {
        const obsoleteFiles = [
            ...Object.values(manifest.shardPaths).filter(name => !pinned.has(name)),
            legacyImageName(record.generation),
            rootName(record.generation),
        ];
        for (const name of obsoleteFiles) {
            await fence();
            const fullPath = path.join(root, name);
            await fs.promises.rm(fullPath, { force: true });
            touchedDirs.add(path.dirname(fullPath));
        }
    }
    for (const dir of touchedDirs) { syncDirectory(dir); }
}
