import { createHash, createHmac, randomUUID } from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import type { LSInfo } from '../discovery';
import { sanitizeLinuxXdgDir } from './cdp-launcher-core';
import { currentCatalogLoad, modelPickerFingerprint } from './model-catalog-refresh';
import { isPlatformModelId, parseAvailableModelsSyncPayload, parsePositiveTokenLimit } from './model-catalog-sync';
import { isSafeModelKey } from './model-effort';

function scrubEmailText(text: string): string {
    return text.includes('@')
        ? text.replace(/[\w.%+-]+@[\w-]+(?:\.[\w-]+)*/g, '****@redacted')
        : text;
}

// ─── IDE Poll Lifecycle Counter ──────────────────────────────────────────────

let ideGenerationCounter = 0;
export const idePollGeneration = (): number => ideGenerationCounter;
export const invalidateIdePollIdentity = (): void => { ideGenerationCounter++; };

// ─── Typed Per-Cascade & Auth Circuit Breaker ────────────────────────────────

export type RpcFailureKind =
    | 'BYTE_BUDGET'
    | 'RPC_TIMEOUT'
    | 'RATE_LIMITED'
    | 'UNAUTHENTICATED'
    | 'UNSUPPORTED'
    | 'TRANSIENT';

export class PollRpcFailure extends Error {
    constructor(readonly kind: RpcFailureKind, message: string) {
        super(message);
    }
}

export function rpcFailure(error: unknown): PollRpcFailure {
    if (error instanceof PollRpcFailure) { return error; }
    const message = error instanceof Error ? error.message : 'RPC transport error';
    const status = /^RPC (?:stream )?HTTP (\d{3}):/.exec(message)?.[1];
    const kind: RpcFailureKind =
        status === '401' || status === '403' || /(?:^|:\s*)UNAUTHENTICATED\b/i.test(message)
            ? 'UNAUTHENTICATED'
            : status === '429' || status === '503'
                ? 'RATE_LIMITED'
                : status === '404' || status === '501'
                    ? 'UNSUPPORTED'
                    : /^Trajectory poll (?:byte )?budget exhausted$|^RPC (?:stream )?response exceeded \d+ bytes$|^Connect stream frame exceeded \d+ bytes$/.test(message)
                        ? 'BYTE_BUDGET'
                        : /^(?:RPC timeout|RPC stream timeout)$/.test(message) || (error as NodeJS.ErrnoException | null)?.code === 'ETIMEDOUT'
                            ? 'RPC_TIMEOUT'
                            : 'TRANSIENT';
    return new PollRpcFailure(kind, message);
}

interface Penalty {
    count: number;
    until: number;
    failure: PollRpcFailure;
    tick?: object;
    read?: TrajectoryRead;
}

/** Reuse one object for all probes of a single logical read. Never sent over RPC. */
export interface TrajectoryRead {
    readonly purpose: 'steps' | 'activity' | 'metadata' | 'full' | 'member';
}

const byteKey = (cascade: string, read?: TrajectoryRead) => `${read?.purpose ?? 'steps'}:${cascade}`;

export class CascadePollBreaker {
    private penalties = new Map<string, Penalty>();
    private authPaused = false;

    get needsRediscovery(): boolean {
        return this.authPaused;
    }

    constructor(private readonly now = () => performance.now()) {}

    rediscovered(): void {
        this.authPaused = false;
    }

    /** A complete live tail makes the failed size probes harmless for the next poll. */
    clearByteBudgetPenalty(cascade: string, tick: object | undefined, read: TrajectoryRead): void {
        const key = byteKey(cascade, read);
        const current = this.penalties.get(key);
        if (tick && current?.tick === tick && current.read === read) { this.penalties.delete(key); }
    }

    async run<T>(
        cascade: string | null,
        tick: object | undefined,
        signal: AbortSignal | undefined,
        work: () => Promise<T>,
        read?: TrajectoryRead,
    ): Promise<T> {
        if (this.authPaused) {
            throw new PollRpcFailure('UNAUTHENTICATED', 'RPC paused pending backend discovery');
        }
        // Optional enrichment may be far larger than the live tail. Back off each
        // byte-limited reader independently, but keep timeouts and 429s shared.
        const sharedKey = `rpc:${cascade}`;
        const sizeKey = byteKey(cascade ?? '', read);
        const shared = cascade ? this.penalties.get(sharedKey) : undefined;
        const previous = cascade ? this.penalties.get(sizeKey) : undefined;
        if (shared && this.now() < shared.until) { throw shared.failure; }
        if (previous && this.now() < previous.until && !(tick && previous.tick === tick)) {
            throw previous.failure;
        }
        try {
            const value = await work();
            if (shared && this.penalties.get(sharedKey) === shared) { this.penalties.delete(sharedKey); }
            if (previous && this.now() >= previous.until && this.penalties.get(sizeKey) === previous) { this.penalties.delete(sizeKey); }
            return value;
        } catch (error) {
            const failure = rpcFailure(error);
            if (!signal?.aborted) {
                if (failure.kind === 'UNAUTHENTICATED') {
                    this.authPaused = true;
                }
                if (
                    cascade
                    && ['BYTE_BUDGET', 'RPC_TIMEOUT', 'RATE_LIMITED'].includes(failure.kind)
                    && failure.message !== 'Trajectory poll budget exhausted'
                ) {
                    const key = failure.kind === 'BYTE_BUDGET' ? sizeKey : sharedKey;
                    const prior = this.penalties.get(key);
                    const owner = tick && /^RPC response exceeded \d+ bytes$/.test(failure.message)
                        ? read
                        : undefined;
                    if (!prior || this.now() >= prior.until) {
                        const count = Math.min((prior?.count ?? 0) + 1, 3);
                        if (this.penalties.size >= 4096) {
                            for (const [id, entry] of this.penalties) {
                                if (this.now() >= entry.until && id !== key) {
                                    this.penalties.delete(id);
                                }
                            }
                        }
                        this.penalties.set(key, {
                            count,
                            until: this.now() + [30_000, 120_000, 600_000][count - 1],
                            tick,
                            read: owner,
                            failure: new PollRpcFailure(failure.kind, `Cascade cooldown: ${failure.kind}`),
                        });
                    } else if (prior.read !== owner) {
                        // One successful read cannot forgive another's failure.
                        prior.read = undefined;
                    }
                }
            }
            throw failure;
        }
    }
}

const breakerByBackend = new WeakMap<object, CascadePollBreaker>();

export function backendPollBreaker(ls: object): CascadePollBreaker {
    let breaker = breakerByBackend.get(ls);
    if (!breaker) {
        breaker = new CascadePollBreaker();
        breakerByBackend.set(ls, breaker);
    }
    return breaker;
}

// ─── Zero-Subprocess Cross-Process Poll Lease & In-Process Single-Flight ─────

export const pollFreshness = {
    GetUserStatus: 45_000,
    RetrieveUserQuotaSummary: 45_000,
    JetboxSubscribeToState: 45_000,
    GetMendelFlags: 60_000,
    GetAvailableModels: 300_000,
    agyUsage: 300_000,
} as const;

export type PollLeaseMethod = keyof typeof pollFreshness;

const LEASE_RECORD_KEY_RE =
    /^(GetUserStatus|RetrieveUserQuotaSummary|JetboxSubscribeToState|GetMendelFlags|GetAvailableModels|agyUsage)\.[0-9a-f]{24}$/;

const CLAIM_LEASE_TTL_MS = 15_000;
const LEDGER_LOCK_TTL_MS = 5_000;
const PROCESS_INSTANCE_UUID = randomUUID();

export const pollDigest = (value: string): string =>
    createHash('sha256').update(value).digest('hex');

export function isPidAliveFast(pid: number): boolean {
    if (!Number.isSafeInteger(pid) || pid <= 0 || pid > 0x7fffffff) { return false; }
    if (pid === process.pid) { return true; }
    try {
        process.kill(pid, 0);
        return true;
    } catch (err) {
        return (err as NodeJS.ErrnoException)?.code === 'EPERM';
    }
}

export interface PollIdentity {
    verifiedAccountHash?: string;
    lsPid: number;
    backendAuthDigest?: string;
    lsProcessStartTime?: string;
}

export function sharedBackendFingerprint(identity: PollIdentity | null): string | null {
    if (!identity || !Number.isSafeInteger(identity.lsPid) || identity.lsPid <= 0) {
        return null;
    }
    if (identity.verifiedAccountHash !== undefined && !/^[a-f0-9]{64}$/.test(identity.verifiedAccountHash)) {
        return null;
    }
    if (typeof identity.backendAuthDigest === 'string' && /^[a-f0-9]{64}$/.test(identity.backendAuthDigest)) {
        const acctPart = identity.verifiedAccountHash ?? 'backend';
        return pollDigest(`${acctPart}|${identity.lsPid}:${identity.backendAuthDigest}`).slice(0, 24);
    }
    if (
        identity.verifiedAccountHash
        && typeof identity.lsProcessStartTime === 'string'
        && identity.lsProcessStartTime.length > 0
        && identity.lsProcessStartTime !== 'unavailable'
    ) {
        return pollDigest(`${identity.verifiedAccountHash}|${identity.lsPid}:${identity.lsProcessStartTime}`).slice(0, 24);
    }
    return null;
}

export function pollSupportDirectory(): string {
    if (process.platform === 'win32' && process.env.APPDATA) {
        return path.join(process.env.APPDATA, 'Antigravity Context Monitor');
    }
    if (process.platform === 'darwin') {
        return path.join(os.homedir(), 'Library', 'Application Support', 'Antigravity Context Monitor');
    }
    return path.join(
        sanitizeLinuxXdgDir(process.env.XDG_STATE_HOME) ?? path.join(os.homedir(), '.local', 'state'),
        'antigravity-context-monitor',
    );
}

type Flight<T> = { promise: Promise<T>; controller: AbortController; subscribers: number };

export class LocalPollFlights<T> {
    private flights = new Map<string, Flight<T>>();

    run(key: string, signal: AbortSignal | undefined, work: (signal: AbortSignal) => Promise<T>): Promise<T> {
        if (signal?.aborted) { return Promise.reject(new Error('Poll aborted')); }
        let flight = this.flights.get(key);
        if (!flight) {
            const controller = new AbortController();
            const promise = Promise.resolve().then(() => {
                controller.signal.throwIfAborted();
                return work(controller.signal);
            });
            flight = { controller, promise, subscribers: 0 };
            this.flights.set(key, flight);
        }
        const current = flight;
        current.subscribers++;
        return new Promise((resolve, reject) => {
            let done = false;
            const leave = () => {
                if (done) { return false; }
                done = true;
                signal?.removeEventListener('abort', abort);
                if (--current.subscribers === 0 && this.flights.get(key) === current) {
                    this.flights.delete(key);
                }
                return true;
            };
            const abort = () => {
                if (leave()) {
                    if (!current.subscribers) { current.controller.abort(); }
                    reject(new Error('Poll aborted'));
                }
            };
            signal?.addEventListener('abort', abort, { once: true });
            current.promise.then(
                value => { if (leave()) { resolve(value); } },
                error => { if (leave()) { reject(error); } },
            );
        });
    }
}

type Receipt = { at: number; data: unknown };
type Claim = { pid: number; instanceUuid: string; token: string; leaseUntilMs: number };
type LedgerLockPayload = { pid: number; instanceUuid: string; token: string; untilMs: number };

function ensurePrivateDir(dir: string): void {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const stat = fs.lstatSync(dir);
    if (!stat.isDirectory()) {
        throw new Error('Unsafe poll directory');
    }
    if (process.getuid) {
        if (stat.uid !== process.getuid()) {
            throw new Error('Unsafe poll directory');
        }
        if ((stat.mode & 0o022) !== 0) {
            try {
                fs.chmodSync(dir, 0o700);
            } catch {
                throw new Error('Unsafe poll directory');
            }
        }
    }
}

function readJsonRecord(file: string): unknown {
    let descriptor: number;
    try {
        descriptor = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') { return null; }
        throw error;
    }
    try {
        const stat = fs.fstatSync(descriptor);
        if (!stat.isFile() || stat.size > 512 * 1024) {
            throw new Error('Invalid poll record');
        }
        if (process.getuid && (stat.nlink !== 1 || stat.uid !== process.getuid() || (stat.mode & 0o077) !== 0)) {
            throw new Error('Invalid poll record');
        }
        const raw = fs.readFileSync(descriptor, 'utf8');
        if (!raw.trim()) { return null; }
        return JSON.parse(raw) as unknown;
    } finally {
        fs.closeSync(descriptor);
    }
}

function replaceJsonRecord(file: string, value: unknown): void {
    const tmp = `${file}.${randomUUID()}`;
    try {
        fs.writeFileSync(tmp, JSON.stringify(value), { flag: 'wx', mode: 0o600 });
        for (let attempt = 0; attempt < 4; attempt++) {
            try {
                fs.renameSync(tmp, file);
                return;
            } catch (err) {
                const code = (err as NodeJS.ErrnoException)?.code;
                if (attempt < 3 && (code === 'EPERM' || code === 'EACCES' || code === 'EBUSY')) {
                    continue;
                }
                throw err;
            }
        }
    } finally {
        fs.rmSync(tmp, { force: true });
    }
}

async function acquireZeroSubprocessLock(
    lockPath: string,
    signal: AbortSignal | undefined,
    now: () => number,
): Promise<{ verifyOwned: () => boolean; release: () => void }> {
    const token = randomUUID();
    const deadline = performance.now() + 5_000;
    for (;;) {
        signal?.throwIfAborted();
        const payload: LedgerLockPayload = {
            pid: process.pid,
            instanceUuid: PROCESS_INSTANCE_UUID,
            token,
            untilMs: now() + LEDGER_LOCK_TTL_MS,
        };
        try {
            fs.writeFileSync(lockPath, JSON.stringify(payload), { flag: 'wx', mode: 0o600 });
            const verifyOwned = (): boolean => {
                try {
                    const cur = readJsonRecord(lockPath) as Partial<LedgerLockPayload> | null;
                    return Boolean(cur && cur.token === token && cur.pid === process.pid);
                } catch {
                    return false;
                }
            };
            const release = (): void => {
                try {
                    if (verifyOwned()) {
                        fs.rmSync(lockPath, { force: true });
                    }
                } catch {
                    // Best-effort cleanup
                }
            };
            return { verifyOwned, release };
        } catch (err) {
            if ((err as NodeJS.ErrnoException)?.code !== 'EEXIST') {
                throw err;
            }
            try {
                const existing = readJsonRecord(lockPath) as Partial<LedgerLockPayload> | null;
                const holderPid = typeof existing?.pid === 'number' ? existing.pid : 0;
                const untilMs = typeof existing?.untilMs === 'number' ? existing.untilMs : 0;
                const expiredByWall = untilMs > 0 && now() >= untilMs;
                let expiredByMtime = false;
                if (!existing) {
                    try {
                        const st = fs.lstatSync(lockPath);
                        expiredByMtime = Date.now() - st.mtimeMs >= LEDGER_LOCK_TTL_MS;
                    } catch {
                        expiredByMtime = false;
                    }
                }
                if ((holderPid > 0 && !isPidAliveFast(holderPid)) || expiredByWall || expiredByMtime) {
                    fs.rmSync(lockPath, { force: true });
                    continue;
                }
            } catch {
                // Concurrent holder updating or releasing lock
            }
            if (performance.now() >= deadline) {
                throw new PollLeaseDeferred();
            }
            await new Promise(resolve => setTimeout(resolve, 15 + Math.random() * 25));
        }
    }
}

export class PollLeaseDeferred extends Error {
    constructor(message = 'Poll deferred: fenced result unavailable') {
        super(message);
    }
}

/**
 * Thrown by `reuse()` when a cached cross-process receipt cannot reconstruct the
 * caller's view (e.g., cold-start peer without in-memory email baseline or account switch),
 * instructing `withPollLease` to acquire the single-leader claim and fetch fresh data
 * instead of failing all peers with `PollLeaseDeferred`.
 */
export class PollLeaseFallbackNeeded extends Error {
    constructor(message = 'Poll receipt cannot be reused; single-leader refresh required') {
        super(message);
    }
}

export async function withPollLease<T>(options: {
    method: PollLeaseMethod;
    identity: PollIdentity | null;
    variant?: string;
    supportDir: string;
    signal: AbortSignal;
    work: () => Promise<T>;
    project: (value: T) => unknown;
    reuse: (data: unknown) => T;
    current: () => boolean;
    now?: () => number;
}): Promise<T> {
    const { method, signal, supportDir } = options;
    signal.throwIfAborted();
    const fingerprint = sharedBackendFingerprint(options.identity);
    if (!fingerprint) {
        return options.work();
    }

    const scopeKey = options.variant === undefined
        ? fingerprint
        : pollDigest(`${fingerprint}|${options.variant}`).slice(0, 24);
    const key = `${method}.${scopeKey}`;
    const claimsDir = path.join(supportDir, 'poll-claims');
    ensurePrivateDir(claimsDir);
    const v2Root = path.join(supportDir, 'telemetry-v2');
    const ledgerName = 'shared-rpc-lease.json';
    const bootstrapFile = path.join(claimsDir, ledgerName);
    const resolveLedgerFile = (): string => {
        if (!fs.existsSync(path.join(v2Root, 'installation.key'))) {
            return bootstrapFile;
        }
        ensurePrivateDir(v2Root);
        return path.join(v2Root, ledgerName);
    };
    const now = options.now ?? Date.now;
    const loadLiveRecords = (activeFile: string): Record<string, Receipt> => {
        const live: Record<string, Receipt> = Object.create(null);
        const collect = (raw: unknown) => {
            if (raw === null || raw === undefined) { return; }
            if (Array.isArray(raw) || typeof raw !== 'object') { return; }
            const curNow = now();
            for (const [id, entry] of Object.entries(raw as Record<string, unknown>)) {
                const match = LEASE_RECORD_KEY_RE.exec(id);
                if (!match || !entry || typeof entry !== 'object' || Array.isArray(entry)) { continue; }
                const rec = entry as Partial<Receipt>;
                // Never load null/undefined poison-pill receipts!
                if (rec.data === null || rec.data === undefined) { continue; }
                if (
                    typeof rec.at === 'number'
                    && Number.isSafeInteger(rec.at)
                    && rec.at <= curNow
                    && curNow - rec.at < pollFreshness[match[1] as PollLeaseMethod]
                ) {
                    live[id] = { at: rec.at, data: rec.data };
                }
            }
        };
        try { collect(readJsonRecord(bootstrapFile)); } catch { /* ignore unreadable bootstrap */ }
        if (activeFile !== bootstrapFile) {
            try { collect(readJsonRecord(activeFile)); } catch { /* ignore unreadable ledger */ }
        }
        return live;
    };

    const claimFile = path.join(claimsDir, `${key}.claim`);
    const lockFile = path.join(claimsDir, 'ledger.lock');
    const claimToken = randomUUID();
    const guarded = async <R>(action: () => R, lockSignal?: AbortSignal): Promise<R> => {
        const lock = await acquireZeroSubprocessLock(lockFile, lockSignal, now);
        try {
            if (!lock.verifyOwned()) { throw new PollLeaseDeferred(); }
            return action();
        } finally {
            lock.release();
        }
    };

    const deadline = performance.now() + 20_000;
    let skipReceiptAt: number | null = null;

    for (;;) {
        signal.throwIfAborted();
        const state = await guarded(() => {
            signal.throwIfAborted();
            const receipt = loadLiveRecords(resolveLedgerFile())[key];
            if (receipt && receipt.at !== skipReceiptAt) {
                return { receipt };
            }
            let owner: Claim | null = null;
            try {
                owner = readJsonRecord(claimFile) as Claim | null;
            } catch {
                owner = null;
            }
            if (owner && typeof owner === 'object') {
                const validOwner =
                    Number.isSafeInteger(owner.pid)
                    && owner.pid >= 1
                    && typeof owner.token === 'string'
                    && owner.token.length > 0;
                const until = typeof owner.leaseUntilMs === 'number' && Number.isFinite(owner.leaseUntilMs)
                    ? owner.leaseUntilMs
                    : now() + CLAIM_LEASE_TTL_MS;
                if (validOwner && isPidAliveFast(owner.pid) && now() < until) {
                    return null;
                }
            }
            const nextClaim: Claim = {
                pid: process.pid,
                instanceUuid: PROCESS_INSTANCE_UUID,
                token: claimToken,
                leaseUntilMs: now() + CLAIM_LEASE_TTL_MS,
            };
            replaceJsonRecord(claimFile, nextClaim);
            return { owner: true as const };
        }, signal);

        if (state?.receipt) {
            if (!options.current()) {
                throw new PollLeaseDeferred();
            }
            try {
                return options.reuse(state.receipt.data);
            } catch (err) {
                if (err instanceof PollLeaseFallbackNeeded) {
                    // Receipt could not reconstruct this peer's view — fall back to a fenced single-leader fetch!
                    skipReceiptAt = state.receipt.at;
                    continue;
                }
                throw err;
            }
        }
        if (state?.owner) {
            break;
        }
        if (performance.now() >= deadline) {
            throw new PollLeaseDeferred();
        }
        await new Promise(resolve => setTimeout(resolve, 60 + Math.random() * 50));
    }

    let projectedData: unknown = null;
    let completed = false;
    try {
        signal.throwIfAborted();
        if (!options.current()) { throw new PollLeaseDeferred(); }
        const value = await options.work();
        signal.throwIfAborted();
        if (!options.current()) { throw new PollLeaseDeferred(); }
        try {
            projectedData = options.project(value);
        } catch {
            projectedData = null;
        }
        completed = true;
        return value;
    } finally {
        // Cancellation must not cancel release of our own claim. Keep the lock
        // deadline and token check, and never publish the cancelled result.
        await guarded(() => {
            let currentClaim: Claim | null = null;
            try {
                currentClaim = readJsonRecord(claimFile) as Claim | null;
            } catch {
                currentClaim = null;
            }
            if (currentClaim?.token !== claimToken) {
                throw new PollLeaseDeferred();
            }
            const isCurrent = !signal.aborted && options.current();
            // NEVER poison-pill shared-rpc-lease.json with `{ data: null }`!
            if (isCurrent && projectedData !== null && projectedData !== undefined) {
                const file = resolveLedgerFile();
                const live = loadLiveRecords(file);
                live[key] = { at: now(), data: projectedData };
                if (Buffer.byteLength(JSON.stringify(live)) <= 512 * 1024) {
                    replaceJsonRecord(file, live);
                    if (file !== bootstrapFile) {
                        fs.rmSync(bootstrapFile, { force: true });
                    }
                }
            }
            fs.rmSync(claimFile, { force: true });
            if (!isCurrent && completed) {
                throw new PollLeaseDeferred();
            }
        });
    }
}

// ─── Backend Context Registry & Safe Allowlisted RPC Receipt Projectors ──────

type JsonRecord = Record<string, unknown>;
const isObj = (raw: unknown): raw is JsonRecord => !!raw && typeof raw === 'object' && !Array.isArray(raw);

interface BackendProof {
    identity: PollIdentity;
    accountGeneration: number;
    picker: { fingerprint: string; generation: number };
    baselineEmail?: string;
    baselineName?: string;
    epoch?: number;
}

interface BackendContext {
    dir: string;
    generation: number;
    backendAuthDigest: string;
    ide?: boolean;
    proof?: BackendProof;
}

const statusFlights = new LocalPollFlights<JsonRecord>();
const auxRpcFlights = new LocalPollFlights<JsonRecord>();
const discoverySignals = new WeakMap<AbortSignal, LSInfo>();
const discoveryTickets = new WeakMap<AbortSignal, symbol>();
const contexts = new WeakMap<LSInfo, BackendContext>();
const hmacKeyCache = new Map<string, Buffer>();
let nextScope = 0;

const lsAuthorityKey = (ls: LSInfo): string =>
    pollDigest(JSON.stringify([ls.pid, ls.hostname || '127.0.0.1', ls.port, Boolean(ls.useTls), ls.csrfToken]));

function resolveSupportHmacKey(supportDir: string): Buffer {
    const installKeyPath = path.join(supportDir, 'telemetry-v2', 'installation.key');
    const cacheKey = `${supportDir}|${fs.existsSync(installKeyPath) ? '1' : '0'}`;
    const cached = hmacKeyCache.get(cacheKey);
    if (cached) { return cached; }
    let keyBuf: Buffer | null = null;
    try {
        if (fs.existsSync(installKeyPath)) {
            const raw = fs.readFileSync(installKeyPath);
            if (raw.length >= 16) {
                keyBuf = createHash('sha256').update('acm-poll-lease-v2:').update(raw).digest();
            }
        }
    } catch {
        keyBuf = null;
    }
    if (!keyBuf) {
        keyBuf = createHash('sha256').update(`acm-poll-lease-bootstrap:${supportDir}`).digest();
    }
    if (hmacKeyCache.size >= 32) { hmacKeyCache.clear(); }
    hmacKeyCache.set(cacheKey, keyBuf);
    return keyBuf;
}

function computeBackendAuthDigest(ls: LSInfo, supportDir: string): string {
    const csrfSha = pollDigest(String(ls.csrfToken || ''));
    const msg = `${ls.pid}:${ls.port}:${ls.useTls ? 1 : 0}:${csrfSha}`;
    return createHmac('sha256', resolveSupportHmacKey(supportDir)).update(msg).digest('hex');
}

export function beginPollDiscovery(signal?: AbortSignal, supportDir?: string) {
    const ticket = Symbol();
    const previous = signal && discoverySignals.get(signal);
    if (signal) { discoveryTickets.set(signal, ticket); }
    return (ls: LSInfo | null) => {
        if (!signal && ls) {
            registerPollBackend(ls, supportDir);
        }
        if (signal && !signal.aborted && discoveryTickets.get(signal) === ticket && ls) {
            const same = previous && lsAuthorityKey(previous) === lsAuthorityKey(ls);
            const active = same ? previous : ls;
            registerPollBackend(active, supportDir, signal);
            contexts.get(active)!.ide = true;
            discoverySignals.set(signal, active);
            if (!same) { forgetPollBackend(previous); }
            return active;
        } else if (signal && !signal.aborted && discoveryTickets.get(signal) === ticket) {
            discoverySignals.delete(signal);
            forgetPollBackend(previous);
        }
        return ls;
    };
}

export function registerPollBackend(ls: LSInfo, dir?: string, signal?: AbortSignal): void {
    backendPollBreaker(ls).rediscovered();
    const existing = contexts.get(ls);
    const effectiveDir = dir ?? existing?.dir ?? pollSupportDirectory();
    const backendAuthDigest = computeBackendAuthDigest(ls, effectiveDir);
    if (!existing || existing.dir !== effectiveDir || existing.backendAuthDigest !== backendAuthDigest) {
        contexts.set(ls, {
            dir: effectiveDir,
            generation: ++nextScope,
            backendAuthDigest,
            ...(existing?.ide ? { ide: true } : {}),
        });
    }
    if (signal && !signal.aborted) {
        discoverySignals.set(signal, ls);
    }
}

export function pollBackendForSignal(signal?: AbortSignal): LSInfo | undefined {
    return signal && !signal.aborted ? discoverySignals.get(signal) : undefined;
}

export function forgetPollBackend(ls?: LSInfo | null): void {
    if (ls) { contexts.delete(ls); }
}

export const hasPollBackend = (ls: LSInfo): boolean => contexts.has(ls);

/** A reused LS object can be registered again or switch verified accounts. */
export function trajectoryPollGeneration(ls: LSInfo): number {
    const ctx = contexts.get(ls);
    return ctx?.proof?.accountGeneration ?? ctx?.generation ?? 0;
}

function accountHash(email: unknown): string | undefined {
    if (typeof email !== 'string') { return undefined; }
    const trimmed = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+$/.test(trimmed)) { return undefined; }
    return pollDigest(trimmed);
}

/** Match fetchFullUserStatus's accepted rows for both wire and projected status. */
function statusPicker(user: JsonRecord): string {
    const data = isObj(user.cascadeModelConfigData) ? user.cascadeModelConfigData : undefined;
    const rows = Array.isArray(data?.clientModelConfigs) ? data.clientModelConfigs : [];
    return modelPickerFingerprint(rows.flatMap(row => {
        if (!isObj(row)) { return []; }
        const raw = isObj(row.modelOrAlias) ? row.modelOrAlias.model : row.model;
        const model = typeof raw === 'string' ? raw.trim() : '';
        const label = typeof row.label === 'string' ? row.label.trim() : '';
        const modelId = typeof row.modelId === 'string' ? row.modelId.trim() : '';
        if (!isSafeModelKey(model) || !isSafeModelKey(label)) { return []; }
        return [{ model, label, modelId: isSafeModelKey(modelId) ? modelId : undefined }];
    }));
}

function canShareBackendAcrossProcesses(ls: LSInfo, ctx: BackendContext | undefined): ctx is BackendContext {
    return Boolean(
        ctx
        && Number.isSafeInteger(ls.pid)
        && ls.pid > 0
        && Number.isInteger(ls.port)
        && ls.port > 0
        && typeof ls.csrfToken === 'string'
        && ls.csrfToken.trim().length > 0
        && isPidAliveFast(ls.pid),
    );
}

function backendLevelPollScope(ls: LSInfo | null | undefined) {
    if (!ls) { return null; }
    const ctx = contexts.get(ls);
    if (!canShareBackendAcrossProcesses(ls, ctx)) { return null; }
    const epoch = ctx.ide ? idePollGeneration() : undefined;
    const identity: PollIdentity = {
        lsPid: ls.pid,
        backendAuthDigest: ctx.backendAuthDigest,
        ...(ctx.proof?.identity.verifiedAccountHash ? { verifiedAccountHash: ctx.proof.identity.verifiedAccountHash } : {}),
    };
    const current = () =>
        contexts.get(ls) === ctx
        && (!ctx.ide || epoch === idePollGeneration())
        && isPidAliveFast(ls.pid);
    return { identity, supportDir: ctx.dir, current };
}

export function verifiedPollScope(ls: LSInfo | null | undefined, email?: string | null) {
    if (!ls) { return null; }
    const ctx = contexts.get(ls);
    const proof = ctx?.proof;
    if (!canShareBackendAcrossProcesses(ls, ctx) || !proof || !proof.identity.verifiedAccountHash) {
        return null;
    }
    const cleanEmail = typeof email === 'string' ? email.trim() : '';
    if (cleanEmail && accountHash(cleanEmail) !== proof.identity.verifiedAccountHash) {
        return null;
    }
    const current = () =>
        contexts.get(ls) === ctx
        && ctx.proof?.accountGeneration === proof.accountGeneration
        && (!ctx.ide || proof.epoch === idePollGeneration())
        && isPidAliveFast(ls.pid);
    if (current()) {
        return {
            identity: proof.identity,
            supportDir: ctx.dir,
            current,
            baselineEmail: proof.baselineEmail,
            baselineName: proof.baselineName,
        };
    }
    ctx.proof = undefined;
    return null;
}

// ─── Safe Zero-PII Receipt Projections (Immune to Extra-Field Poison Pills) ──

function cleanSafeStr(value: unknown, maxLen = 256): string | undefined {
    if (typeof value !== 'string') { return undefined; }
    const trimmed = value.trim();
    if (!trimmed || trimmed.length > maxLen) { return undefined; }
    return scrubEmailText(trimmed);
}

function cleanSafeBool(value: unknown): boolean | undefined {
    return typeof value === 'boolean' ? value : undefined;
}

function cleanSafeIntOrStrInt(value: unknown): number | string | undefined {
    if (typeof value === 'number' && Number.isFinite(value)) { return value; }
    if (typeof value === 'string' && /^-?\d+(?:\.\d+)?$/.test(value.trim()) && value.trim().length <= 32) {
        return value.trim();
    }
    return undefined;
}

interface ProjectedStatusReceipt {
    v: 2;
    acct: string;
    hasUser: boolean;
    planInfo?: JsonRecord;
    userTier?: JsonRecord;
    configData?: JsonRecord;
}

function projectUserStatusReceipt(response: JsonRecord): ProjectedStatusReceipt | null {
    const rawUser = isObj(response.userStatus) ? response.userStatus : (isObj(response.response) && isObj(response.response.userStatus) ? response.response.userStatus : null);
    if (!rawUser) { return null; }
    const hash = accountHash(rawUser.email);
    if (!hash) { return null; }

    let planInfoOut: JsonRecord | undefined;
    if (isObj(rawUser.planStatus) && isObj(rawUser.planStatus.planInfo)) {
        const pi = rawUser.planStatus.planInfo;
        const tc = isObj(pi.defaultTeamConfig) ? pi.defaultTeamConfig : undefined;
        planInfoOut = {
            ...(cleanSafeStr(pi.planName, 128) ? { planName: cleanSafeStr(pi.planName, 128) } : {}),
            ...(cleanSafeStr(pi.teamsTier, 128) ? { teamsTier: cleanSafeStr(pi.teamsTier, 128) } : {}),
            ...(cleanSafeIntOrStrInt(pi.maxNumChatInputTokens) !== undefined ? { maxNumChatInputTokens: cleanSafeIntOrStrInt(pi.maxNumChatInputTokens) } : {}),
            ...(cleanSafeIntOrStrInt(pi.maxNumPremiumChatMessages) !== undefined ? { maxNumPremiumChatMessages: cleanSafeIntOrStrInt(pi.maxNumPremiumChatMessages) } : {}),
            ...(cleanSafeIntOrStrInt(pi.maxCustomChatInstructionCharacters) !== undefined ? { maxCustomChatInstructionCharacters: cleanSafeIntOrStrInt(pi.maxCustomChatInstructionCharacters) } : {}),
            ...(cleanSafeIntOrStrInt(pi.maxNumPinnedContextItems) !== undefined ? { maxNumPinnedContextItems: cleanSafeIntOrStrInt(pi.maxNumPinnedContextItems) } : {}),
            ...(cleanSafeIntOrStrInt(pi.maxLocalIndexSize) !== undefined ? { maxLocalIndexSize: cleanSafeIntOrStrInt(pi.maxLocalIndexSize) } : {}),
            ...(cleanSafeIntOrStrInt(pi.monthlyFlexCreditPurchaseAmount) !== undefined ? { monthlyFlexCreditPurchaseAmount: cleanSafeIntOrStrInt(pi.monthlyFlexCreditPurchaseAmount) } : {}),
            ...(tc ? {
                defaultTeamConfig: {
                    allowMcpServers: Boolean(tc.allowMcpServers),
                    allowAutoRunCommands: Boolean(tc.allowAutoRunCommands),
                    allowBrowserExperimentalFeatures: Boolean(tc.allowBrowserExperimentalFeatures),
                },
            } : {}),
            ...(cleanSafeBool(pi.canBuyMoreCredits) !== undefined ? { canBuyMoreCredits: pi.canBuyMoreCredits } : {}),
            ...(cleanSafeBool(pi.browserEnabled) !== undefined ? { browserEnabled: pi.browserEnabled } : {}),
            ...(cleanSafeBool(pi.cascadeWebSearchEnabled) !== undefined ? { cascadeWebSearchEnabled: pi.cascadeWebSearchEnabled } : {}),
            ...(cleanSafeBool(pi.knowledgeBaseEnabled) !== undefined ? { knowledgeBaseEnabled: pi.knowledgeBaseEnabled } : {}),
            ...(cleanSafeBool(pi.canGenerateCommitMessages) !== undefined ? { canGenerateCommitMessages: pi.canGenerateCommitMessages } : {}),
            ...(cleanSafeBool(pi.cascadeCanAutoRunCommands) !== undefined ? { cascadeCanAutoRunCommands: pi.cascadeCanAutoRunCommands } : {}),
            ...(cleanSafeBool(pi.canAllowCascadeInBackground) !== undefined ? { canAllowCascadeInBackground: pi.canAllowCascadeInBackground } : {}),
            ...(cleanSafeBool(pi.hasAutocompleteFastMode) !== undefined ? { hasAutocompleteFastMode: pi.hasAutocompleteFastMode } : {}),
            ...(cleanSafeBool(pi.allowStickyPremiumModels) !== undefined ? { allowStickyPremiumModels: pi.allowStickyPremiumModels } : {}),
            ...(cleanSafeBool(pi.allowPremiumCommandModels) !== undefined ? { allowPremiumCommandModels: pi.allowPremiumCommandModels } : {}),
            ...(cleanSafeBool(pi.hasTabToJump) !== undefined ? { hasTabToJump: pi.hasTabToJump } : {}),
            ...(cleanSafeBool(pi.canCustomizeAppIcon) !== undefined ? { canCustomizeAppIcon: pi.canCustomizeAppIcon } : {}),
        };
    }

    let userTierOut: JsonRecord | undefined;
    if (isObj(rawUser.userTier)) {
        const ut = rawUser.userTier;
        const credits = Array.isArray(ut.availableCredits)
            ? ut.availableCredits.slice(0, 32).flatMap((c): JsonRecord[] => {
                if (!isObj(c) || typeof c.creditType !== 'string') { return []; }
                const ct = cleanSafeStr(c.creditType, 128);
                if (!ct) { return []; }
                return [{
                    creditType: ct,
                    ...(cleanSafeIntOrStrInt(c.creditAmount) !== undefined ? { creditAmount: cleanSafeIntOrStrInt(c.creditAmount) } : {}),
                    ...(cleanSafeIntOrStrInt(c.minimumCreditAmountForUsage) !== undefined ? { minimumCreditAmountForUsage: cleanSafeIntOrStrInt(c.minimumCreditAmountForUsage) } : {}),
                }];
            })
            : undefined;
        userTierOut = {
            ...(cleanSafeStr(ut.id, 128) ? { id: cleanSafeStr(ut.id, 128) } : {}),
            ...(cleanSafeStr(ut.name, 128) ? { name: cleanSafeStr(ut.name, 128) } : {}),
            ...(cleanSafeStr(ut.description, 256) ? { description: cleanSafeStr(ut.description, 256) } : {}),
            ...(cleanSafeStr(ut.upgradeSubscriptionText, 256) ? { upgradeSubscriptionText: cleanSafeStr(ut.upgradeSubscriptionText, 256) } : {}),
            ...(credits ? { availableCredits: credits } : {}),
        };
    }

    let configDataOut: JsonRecord | undefined;
    if (isObj(rawUser.cascadeModelConfigData)) {
        const cd = rawUser.cascadeModelConfigData;
        const rawConfigs = Array.isArray(cd.clientModelConfigs) ? cd.clientModelConfigs : undefined;
        if (rawConfigs && rawConfigs.length > 512) { return null; }
        const clientModelConfigs = rawConfigs?.flatMap((cfg): JsonRecord[] => {
            if (!isObj(cfg)) { return []; }
            const moa = isObj(cfg.modelOrAlias) ? cfg.modelOrAlias : undefined;
            const modelStr = cleanSafeStr(moa?.model ?? cfg.model, 128);
            const aliasStr = cleanSafeStr(moa?.alias, 128);
            const labelStr = cleanSafeStr(cfg.label, 160);
            let quotaOut: JsonRecord | undefined;
            if (isObj(cfg.quotaInfo)) {
                // Project ONLY known safe quota fields — ignore unknown extra protobuf fields without failing!
                const q = cfg.quotaInfo;
                const rem = typeof q.remainingFraction === 'number' && Number.isFinite(q.remainingFraction) && q.remainingFraction >= 0 && q.remainingFraction <= 1
                    ? q.remainingFraction
                    : undefined;
                const rst = typeof q.resetTime === 'string' && q.resetTime.length <= 64 && !q.resetTime.includes('@')
                    ? q.resetTime.trim()
                    : undefined;
                quotaOut = {
                    ...(rem !== undefined ? { remainingFraction: rem } : {}),
                    ...(rst !== undefined ? { resetTime: rst } : {}),
                };
            }
            const mimes = Array.isArray(cfg.supportedMimeTypes)
                ? cfg.supportedMimeTypes.slice(0, 128).filter((m): m is string => typeof m === 'string' && m.length <= 160 && !m.includes('@'))
                : (isObj(cfg.supportedMimeTypes)
                    ? Object.fromEntries(
                        Object.entries(cfg.supportedMimeTypes)
                            .slice(0, 128)
                            .filter(([k, v]) => k.length <= 160 && !k.includes('@') && typeof v === 'boolean'),
                    )
                    : undefined);
            const tiers = Array.isArray(cfg.allowedTiers)
                ? cfg.allowedTiers.slice(0, 32).filter((t): t is string | number =>
                    (typeof t === 'string' && t.length <= 64 && !t.includes('@')) || (typeof t === 'number' && Number.isFinite(t)),
                )
                : undefined;
            return [{
                ...(modelStr || aliasStr ? { modelOrAlias: { ...(modelStr ? { model: modelStr } : {}), ...(aliasStr ? { alias: aliasStr } : {}) } } : {}),
                ...(cleanSafeStr(cfg.modelId, 128) ? { modelId: cleanSafeStr(cfg.modelId, 128) } : {}),
                ...(labelStr ? { label: labelStr } : {}),
                ...(cleanSafeBool(cfg.supportsImages) !== undefined ? { supportsImages: cfg.supportsImages } : {}),
                ...(cleanSafeBool(cfg.isRecommended) !== undefined ? { isRecommended: cfg.isRecommended } : {}),
                ...(cleanSafeStr(cfg.tagTitle, 64) ? { tagTitle: cleanSafeStr(cfg.tagTitle, 64) } : {}),
                ...(cleanSafeStr(cfg.tagDescription, 160) ? { tagDescription: cleanSafeStr(cfg.tagDescription, 160) } : {}),
                ...(mimes !== undefined ? { supportedMimeTypes: mimes } : {}),
                ...(tiers !== undefined ? { allowedTiers: tiers } : {}),
                ...(quotaOut !== undefined ? { quotaInfo: quotaOut } : {}),
            }];
        });

        let defaultOverrideOut: JsonRecord | undefined;
        if (isObj(cd.defaultOverrideModelConfig) && isObj(cd.defaultOverrideModelConfig.modelOrAlias)) {
            const dm = cleanSafeStr(cd.defaultOverrideModelConfig.modelOrAlias.model, 128);
            if (dm) { defaultOverrideOut = { modelOrAlias: { model: dm } }; }
        }

        let sortsOut: JsonRecord[] | undefined;
        if (Array.isArray(cd.clientModelSorts) && cd.clientModelSorts.length > 0 && isObj(cd.clientModelSorts[0])) {
            const rawGroups = Array.isArray(cd.clientModelSorts[0].groups) ? cd.clientModelSorts[0].groups : [];
            if (rawGroups.length > 0 && isObj(rawGroups[0]) && Array.isArray(rawGroups[0].modelLabels)) {
                const labels = rawGroups[0].modelLabels
                    .slice(0, 128)
                    .map((l: unknown) => cleanSafeStr(l, 160))
                    .filter((l): l is string => Boolean(l));
                sortsOut = [{ groups: [{ modelLabels: labels }] }];
            }
        }

        configDataOut = {
            ...(clientModelConfigs !== undefined ? { clientModelConfigs } : {}),
            ...(defaultOverrideOut ? { defaultOverrideModelConfig: defaultOverrideOut } : {}),
            ...(sortsOut ? { clientModelSorts: sortsOut } : {}),
        };
    }

    return {
        v: 2,
        acct: hash,
        hasUser: true,
        ...(planInfoOut ? { planInfo: planInfoOut } : {}),
        ...(userTierOut ? { userTier: userTierOut } : {}),
        ...(configDataOut ? { configData: configDataOut } : {}),
    };
}

function reuseUserStatusReceipt(
    data: unknown,
    expectedAcctHash: string,
    inMemoryEmail: string | undefined,
    inMemoryName: string | undefined,
): JsonRecord {
    if (!isObj(data) || data.v !== 2 || data.acct !== expectedAcctHash || !inMemoryEmail) {
        throw new PollLeaseFallbackNeeded('Account baseline changed or missing in RAM');
    }
    return {
        userStatus: {
            email: inMemoryEmail,
            ...(inMemoryName ? { name: inMemoryName } : {}),
            ...(isObj(data.planInfo) ? { planStatus: { planInfo: structuredClone(data.planInfo) } } : {}),
            ...(isObj(data.userTier) ? { userTier: structuredClone(data.userTier) } : {}),
            ...(isObj(data.configData) ? { cascadeModelConfigData: structuredClone(data.configData) } : {}),
        },
    };
}

function projectQuotaSummaryReceipt(response: JsonRecord): JsonRecord | null {
    const cmdObj = isObj(response.command) ? response.command : null;
    const cmdData = cmdObj && isObj(cmdObj.data) ? cmdObj.data : null;
    const payload = cmdData
        ?? (isObj(response.response)
            ? response.response
            : (isObj(response.data) && Array.isArray(response.data.groups)
                ? response.data
                : (isObj(response.quotaSummary) && Array.isArray(response.quotaSummary.groups)
                    ? response.quotaSummary
                    : (isObj(response.userQuotaSummary) && Array.isArray(response.userQuotaSummary.groups)
                        ? response.userQuotaSummary
                        : response))));
    const rawGroups = Array.isArray(payload.groups) ? payload.groups : null;
    if (!rawGroups || rawGroups.length > 32) { return null; }
    const groups = rawGroups.flatMap((g): JsonRecord[] => {
        if (!isObj(g)) { return []; }
        const rawBuckets = Array.isArray(g.buckets) ? g.buckets : [];
        if (rawBuckets.length > 32) { return []; }
        const buckets = rawBuckets.flatMap((b): JsonRecord[] => {
            if (!isObj(b)) { return []; }
            const rem = b.remainingFraction ?? b.remaining_fraction;
            const rst = b.resetTime ?? b.reset_time;
            return [{
                ...(cleanSafeStr(b.bucketId ?? b.bucket_id ?? b.id, 128) ? { bucketId: cleanSafeStr(b.bucketId ?? b.bucket_id ?? b.id, 128) } : {}),
                ...(cleanSafeStr(b.window, 64) ? { window: cleanSafeStr(b.window, 64) } : {}),
                ...(cleanSafeStr(b.displayName ?? b.display_name ?? b.name, 128) ? { displayName: cleanSafeStr(b.displayName ?? b.display_name ?? b.name, 128) } : {}),
                ...(cleanSafeStr(b.description, 256) ? { description: cleanSafeStr(b.description, 256) } : {}),
                ...(typeof rem === 'number' && Number.isFinite(rem) ? { remainingFraction: rem } : (typeof rem === 'string' && rem.length <= 32 ? { remainingFraction: rem } : {})),
                ...(typeof rst === 'string' && rst.length <= 64 && !rst.includes('@') ? { resetTime: rst } : {}),
            }];
        });
        const gName = cleanSafeStr(g.displayName ?? g.name ?? g.groupName, 128);
        return [{
            ...(gName ? { displayName: gName } : {}),
            ...(cleanSafeStr(g.description, 256) ? { description: cleanSafeStr(g.description, 256) } : {}),
            buckets,
        }];
    });
    return {
        v: 2,
        groups,
        ...(cleanSafeStr(payload.description, 256) ? { description: cleanSafeStr(payload.description, 256) } : {}),
    };
}

function reuseQuotaSummaryReceipt(data: unknown): JsonRecord {
    if (!isObj(data) || data.v !== 2 || !Array.isArray(data.groups)) {
        throw new PollLeaseFallbackNeeded();
    }
    return {
        groups: structuredClone(data.groups),
        ...(typeof data.description === 'string' ? { description: data.description } : {}),
    };
}

function projectJetboxStateReceipt(frame: JsonRecord): JsonRecord | null {
    const appState = isObj(frame.appState) ? frame.appState : undefined;
    const userConfig = isObj(frame.userConfig) ? frame.userConfig : undefined;
    const userSettings = isObj(userConfig?.userSettings)
        ? userConfig!.userSettings
        : (isObj(frame.userSettings) ? frame.userSettings : undefined);
    const orch = cleanSafeStr(userSettings?.orchestratorModel ?? userConfig?.orchestratorModel, 128) ?? '';
    const exec = cleanSafeStr(userSettings?.orchestratorExecutorModel ?? userConfig?.orchestratorExecutorModel, 128) ?? '';
    const lastAgent = cleanSafeStr(appState?.lastSelectedAgentModel, 128) ?? '';
    const useAiCredits = typeof userSettings?.useAiCredits === 'boolean'
        ? userSettings.useAiCredits
        : (typeof userConfig?.useAiCredits === 'boolean' ? userConfig.useAiCredits : undefined);
    return {
        v: 2,
        orchestratorModel: orch,
        orchestratorExecutorModel: exec,
        lastSelectedAgentModel: lastAgent,
        ...(useAiCredits !== undefined ? { useAiCredits } : {}),
    };
}

function reuseJetboxStateReceipt(data: unknown): JsonRecord {
    if (!isObj(data) || data.v !== 2) {
        throw new PollLeaseFallbackNeeded();
    }
    return {
        appState: {
            lastSelectedAgentModel: typeof data.lastSelectedAgentModel === 'string' ? data.lastSelectedAgentModel : '',
        },
        userConfig: {
            userSettings: {
                orchestratorModel: typeof data.orchestratorModel === 'string' ? data.orchestratorModel : '',
                orchestratorExecutorModel: typeof data.orchestratorExecutorModel === 'string' ? data.orchestratorExecutorModel : '',
                ...(typeof data.useAiCredits === 'boolean' ? { useAiCredits: data.useAiCredits } : {}),
            },
        },
    };
}

function projectMendelFlagsReceipt(raw: JsonRecord): JsonRecord | null {
    const response = isObj(raw.response) ? raw.response : raw;
    const expCfg = isObj(response.experimentConfig) ? response.experimentConfig : response;
    const experiments = Array.isArray(expCfg.experiments) ? expCfg.experiments : [];
    const matched: JsonRecord[] = [];
    for (const item of experiments) {
        if (!isObj(item) || item.disabled === true || item.keyString !== 'orchestrator-model-roles') { continue; }
        const payloadObj = isObj(item.payload) ? item.payload : undefined;
        const jsonStr = typeof item.string === 'string'
            ? item.string
            : (typeof item.stringValue === 'string'
                ? item.stringValue
                : (typeof payloadObj?.value === 'string' ? payloadObj.value : ''));
        if (!jsonStr.trim() || jsonStr.length > 8192 || jsonStr.includes('@')) { continue; }
        matched.push({ keyString: 'orchestrator-model-roles', payload: { value: jsonStr } });
        break;
    }
    return { v: 2, experiments: matched };
}

function reuseMendelFlagsReceipt(data: unknown): JsonRecord {
    if (!isObj(data) || data.v !== 2 || !Array.isArray(data.experiments)) {
        throw new PollLeaseFallbackNeeded();
    }
    return {
        experimentConfig: {
            experiments: structuredClone(data.experiments),
        },
    };
}

function usefulCatalogReceipt(data: JsonRecord): boolean {
    if (!isObj(data.models)) { return false; }
    // Raw RPC readers can share native capacities alone. A refresh needs
    // a checkpointer or complete metadata, or the next retry must hit the wire.
    const load = currentCatalogLoad();
    if (!load && Object.entries(data.models).some(([id, row]) =>
        isSafeModelKey(id) && id === id.trim() && isObj(row)
        && isPlatformModelId(row.model) && parsePositiveTokenLimit(row.maxTokens) > 0,
    )) { return true; }
    if (!parseAvailableModelsSyncPayload(data, { isInLivePicker: () => true }).hasEffectiveUpdates) { return false; }
    // Only the host can check its live aliases and SKU bindings. A second
    // attempt in this round means it declined the previous projection.
    if (load) {
        const digest = pollDigest(JSON.stringify(data));
        if (digest === load.lastReceipt) { return false; }
        load.lastReceipt = digest;
    }
    return true;
}

function projectAvailableModelsReceipt(resp: JsonRecord): JsonRecord | null {
    const nested = isObj(resp.response) ? resp.response : undefined;
    const rawModels = (nested && isObj(nested.models) ? nested.models : undefined)
        ?? (isObj(resp.models) ? resp.models : undefined);
    const rawImageIds = nested?.imageGenerationModelIds ?? resp.imageGenerationModelIds;
    const hasImageList = Array.isArray(rawImageIds) && rawImageIds.every(id => typeof id === 'string');
    const imageIds = hasImageList
        ? (rawImageIds as string[]).slice(0, 64).map(id => id.trim()).filter(id => id.length > 0 && id.length <= 128 && !id.includes('@'))
        : undefined;

    let modelsOut: Record<string, JsonRecord> | undefined;
    if (rawModels) {
        const entries = Object.entries(rawModels);
        if (entries.length > 512) { return null; }
        modelsOut = {};
        for (const [catalogId, rawEntry] of entries) {
            if (!isSafeModelKey(catalogId) || catalogId.length > 128 || catalogId.includes('@') || !isObj(rawEntry)) { continue; }
            const expsIn = isObj(rawEntry.modelExperiments) && isObj(rawEntry.modelExperiments.experiments)
                ? rawEntry.modelExperiments.experiments
                : undefined;
            const expsOut: Record<string, JsonRecord> = {};
            if (expsIn) {
                for (const expKey of ['CASCADE_USE_EXPERIMENT_CHECKPOINTER', 'plan-execute-config'] as const) {
                    const expVal = expsIn[expKey];
                    if (isObj(expVal) && typeof expVal.stringValue === 'string' && expVal.stringValue.length <= 2048 && !expVal.stringValue.includes('@')) {
                        expsOut[expKey] = { stringValue: expVal.stringValue };
                    }
                }
            }
            modelsOut[catalogId] = {
                ...(cleanSafeStr(rawEntry.model, 128) ? { model: cleanSafeStr(rawEntry.model, 128) } : {}),
                ...(cleanSafeStr(rawEntry.displayName, 160) ? { displayName: cleanSafeStr(rawEntry.displayName, 160) } : {}),
                ...(cleanSafeStr(rawEntry.modelId, 128) ? { modelId: cleanSafeStr(rawEntry.modelId, 128) } : {}),
                ...(cleanSafeStr(rawEntry.model_id, 128) ? { model_id: cleanSafeStr(rawEntry.model_id, 128) } : {}),
                ...(cleanSafeStr(rawEntry.apiProvider, 128) ? { apiProvider: cleanSafeStr(rawEntry.apiProvider, 128) } : {}),
                ...(cleanSafeIntOrStrInt(rawEntry.maxTokens) !== undefined ? { maxTokens: cleanSafeIntOrStrInt(rawEntry.maxTokens) } : {}),
                ...(cleanSafeIntOrStrInt(rawEntry.maxOutputTokens) !== undefined ? { maxOutputTokens: cleanSafeIntOrStrInt(rawEntry.maxOutputTokens) } : {}),
                ...(typeof rawEntry.thinkingBudget === 'number' && Number.isFinite(rawEntry.thinkingBudget) ? { thinkingBudget: rawEntry.thinkingBudget } : {}),
                ...(typeof rawEntry.supportsThinking === 'boolean' ? { supportsThinking: rawEntry.supportsThinking } : {}),
                ...(typeof rawEntry.supportsAdaptiveThinking === 'boolean' ? { supportsAdaptiveThinking: rawEntry.supportsAdaptiveThinking } : {}),
                ...(typeof rawEntry.thinkingLevel === 'number' && Number.isSafeInteger(rawEntry.thinkingLevel) ? { thinkingLevel: rawEntry.thinkingLevel } : {}),
                ...(Object.keys(expsOut).length > 0 ? { modelExperiments: { experiments: expsOut } } : {}),
            };
        }
    }

    if (!modelsOut) { return null; }
    const receipt = {
        v: 2,
        ...(imageIds !== undefined ? { imageGenerationModelIds: imageIds } : {}),
        models: modelsOut,
    };
    return usefulCatalogReceipt(receipt) ? receipt : null;
}

function reuseAvailableModelsReceipt(data: unknown): JsonRecord {
    if (!isObj(data) || data.v !== 2 || !usefulCatalogReceipt(data)) {
        throw new PollLeaseFallbackNeeded();
    }
    return {
        ...(Array.isArray(data.imageGenerationModelIds) ? { imageGenerationModelIds: [...data.imageGenerationModelIds] } : {}),
        ...(isObj(data.models) ? { models: structuredClone(data.models) } : {}),
    };
}

// ─── Public Leased ConnectRPC Coordinators ───────────────────────────────────

export function pollUserStatus(
    ls: LSInfo,
    body: JsonRecord,
    signal: AbortSignal | undefined,
    fetch: (signal: AbortSignal) => Promise<JsonRecord>,
    timeoutMs = 10_000,
    maxResponseBytes?: number,
): Promise<JsonRecord> {
    const ctx = contexts.get(ls);
    const bodyJson = JSON.stringify(body);
    const canonical =
        maxResponseBytes === undefined
        && timeoutMs === 10_000
        && (bodyJson === '{}' || bodyJson === '{"metadata":{"ideName":"antigravity","extensionName":"antigravity"}}');
    const scope = canonical ? verifiedPollScope(ls) : null;
    const epoch = ctx?.ide ? idePollGeneration() : undefined;
    const bodyKey = pollDigest(bodyJson);
    const flightKey = JSON.stringify([
        lsAuthorityKey(ls),
        ctx?.dir,
        ctx?.generation,
        epoch,
        sharedBackendFingerprint(scope?.identity ?? null),
        bodyKey,
        timeoutMs,
        maxResponseBytes,
    ]);

    return statusFlights.run(flightKey, signal, async upstream => {
        const work = () => fetch(upstream);
        const result = scope && canonical && scope.identity.verifiedAccountHash
            ? await withPollLease({
                identity: scope.identity,
                supportDir: scope.supportDir,
                current: scope.current,
                signal: upstream,
                method: 'GetUserStatus',
                work,
                project: value => {
                    const rawUser = isObj(value.userStatus) ? value.userStatus : undefined;
                    const actualHash = accountHash(rawUser?.email);
                    return actualHash === scope.identity.verifiedAccountHash
                        ? projectUserStatusReceipt(value)
                        : { identityChanged: true };
                },
                reuse: data => {
                    if (isObj(data) && data.identityChanged === true) {
                        if (ctx && ctx.proof?.identity.verifiedAccountHash === scope.identity.verifiedAccountHash && !upstream.aborted) {
                            ctx.proof = undefined;
                        }
                        throw new PollLeaseFallbackNeeded('Account changed; fresh verification required');
                    }
                    return reuseUserStatusReceipt(
                        data,
                        scope.identity.verifiedAccountHash!,
                        scope.baselineEmail,
                        scope.baselineName,
                    );
                },
            })
            : await work();

        if (ctx && (contexts.get(ls) !== ctx || (ctx.ide && epoch !== idePollGeneration()))) {
            throw new Error('Backend changed during status poll');
        }
        if (ctx && canonical && !upstream.aborted && canShareBackendAcrossProcesses(ls, ctx)) {
            const rawUser = isObj(result.userStatus) ? result.userStatus : undefined;
            const hash = accountHash(rawUser?.email);
            if (hash && rawUser) {
                const fingerprint = statusPicker(rawUser);
                // Keep the local generation across quota-only updates, but
                // never join an outstanding A request after A -> B -> A.
                const sameAccount = ctx.proof?.identity.verifiedAccountHash === hash ? ctx.proof : undefined;
                const picker = sameAccount?.picker.fingerprint === fingerprint
                    ? sameAccount.picker
                    : { fingerprint, generation: ++nextScope };
                ctx.proof = {
                    accountGeneration: sameAccount?.accountGeneration ?? ++nextScope,
                    picker,
                    identity: {
                        verifiedAccountHash: hash,
                        lsPid: ls.pid,
                        backendAuthDigest: ctx.backendAuthDigest,
                    },
                    baselineEmail: typeof rawUser?.email === 'string' ? rawUser.email.trim() : undefined,
                    baselineName: typeof rawUser?.name === 'string' ? rawUser.name : undefined,
                    epoch,
                };
            } else {
                ctx.proof = undefined;
            }

            // Publish initial zero-PII receipt into shared-rpc-lease.json on first cold verification
            // so the 2nd GetUserStatus call within 45s reuses the receipt without a 2nd wire hit!
            if (!scope && ctx.proof) {
                const freshScope = verifiedPollScope(ls);
                if (freshScope && freshScope.identity.verifiedAccountHash === hash) {
                    await withPollLease({
                        identity: freshScope.identity,
                        supportDir: freshScope.supportDir,
                        current: freshScope.current,
                        signal: upstream,
                        method: 'GetUserStatus',
                        work: async () => result,
                        project: value => projectUserStatusReceipt(value),
                        reuse: () => result,
                    }).catch(() => {});
                    if (!freshScope.current()) { throw new PollLeaseDeferred(); }
                }
            }
        }
        return result;
    });
}

export type LeasedAuxiliaryEndpoint =
    | 'RetrieveUserQuotaSummary'
    | 'JetboxSubscribeToState'
    | 'GetMendelFlags'
    | 'GetAvailableModels';

export function pollAuxiliaryRpc(
    ls: LSInfo,
    endpoint: LeasedAuxiliaryEndpoint,
    body: JsonRecord,
    signal: AbortSignal | undefined,
    fetch: (signal: AbortSignal) => Promise<JsonRecord>,
    timeoutMs: number,
    maxResponseBytes?: number,
): Promise<JsonRecord> {
    const ctx = contexts.get(ls);
    const epoch = ctx?.ide ? idePollGeneration() : undefined;
    const bodyJson = JSON.stringify(body);
    const canonical =
        maxResponseBytes === undefined
        && (bodyJson === '{}' || bodyJson === '{"metadata":{"ideName":"antigravity","extensionName":"antigravity"}}');
    const catalog = endpoint === 'GetAvailableModels';
    // A backend alone cannot vouch for the account that owns a model picker.
    const scope = canonical ? (catalog ? verifiedPollScope(ls) : backendLevelPollScope(ls)) : null;
    const picker = catalog ? ctx?.proof?.picker : undefined;
    const variant = catalog ? picker?.fingerprint ?? currentCatalogLoad()?.picker : undefined;
    const accountGeneration = ctx?.proof?.accountGeneration;
    const current = () => (!ctx || (contexts.get(ls) === ctx && (!ctx.ide || epoch === idePollGeneration())))
        && (accountGeneration === undefined || ctx?.proof?.accountGeneration === accountGeneration)
        && (!catalog || ctx?.proof?.picker === picker);
    const flightKey = JSON.stringify([
        endpoint,
        lsAuthorityKey(ls),
        ctx?.dir,
        ctx?.generation,
        epoch,
        sharedBackendFingerprint(scope?.identity ?? null),
        accountGeneration,
        picker?.generation,
        variant,
        pollDigest(bodyJson),
        timeoutMs,
        maxResponseBytes,
    ]);

    return auxRpcFlights.run(flightKey, signal, async upstream => {
        const work = () => fetch(upstream);
        if (!scope) {
            const value = await work();
            if (!current()) { throw new PollLeaseDeferred(); }
            return value;
        }
        const handlers: {
            project: (v: JsonRecord) => unknown;
            reuse: (d: unknown) => JsonRecord;
        } = endpoint === 'RetrieveUserQuotaSummary'
            ? { project: projectQuotaSummaryReceipt, reuse: reuseQuotaSummaryReceipt }
            : endpoint === 'JetboxSubscribeToState'
                ? { project: projectJetboxStateReceipt, reuse: reuseJetboxStateReceipt }
                : endpoint === 'GetMendelFlags'
                    ? { project: projectMendelFlagsReceipt, reuse: reuseMendelFlagsReceipt }
                    : { project: projectAvailableModelsReceipt, reuse: reuseAvailableModelsReceipt };

        const result = await withPollLease({
            method: endpoint,
            identity: scope.identity,
            variant,
            supportDir: scope.supportDir,
            current: () => scope.current() && current(),
            signal: upstream,
            work,
            project: handlers.project,
            reuse: handlers.reuse,
        });
        if (!current()) {
            throw new Error(`Backend changed during ${endpoint} poll`);
        }
        return result;
    });
}
