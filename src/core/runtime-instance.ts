import { execFile, execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import {
    existsSync,
    lstatSync,
    mkdirSync,
    readFileSync,
    renameSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface RuntimeInstance {
    instanceId: string;
    pid: number;
    processStartTime: string;
    version: string;
    buildId: string;
    listeningPort: number;
    heartbeatAtMs: number;
}

export function sidecarDataDirectory(home: string, env: NodeJS.ProcessEnv): string {
    return env.ANTIGRAVITY_EXECUTABLE_DATA_DIR
        || join(home, '.gemini', 'antigravity', 'sidecar_data', 'antigravity-context-monitor', 'context_monitor', 'data');
}

function validPid(pid: number): boolean {
    return Number.isSafeInteger(pid) && pid > 0 && pid <= 0x7fffffff;
}

function validPort(port: number): boolean {
    return Number.isInteger(port) && port > 0 && port <= 65535;
}

export function readRuntimeInstance(dir: string): RuntimeInstance | null {
    try {
        const file = join(dir, 'runtime-instance.json');
        const stat = lstatSync(file);
        if (!stat.isFile() || stat.size > 4096) { return null; }
        const record = JSON.parse(readFileSync(file, 'utf8'));
        if (
            !record
            || !validPid(record.pid)
            || !validPort(record.listeningPort)
            || !Number.isSafeInteger(record.heartbeatAtMs)
            || ![record.instanceId, record.version, record.processStartTime, record.buildId].every(
                value => typeof value === 'string' && value.length > 0,
            )
        ) {
            return null;
        }
        return record as RuntimeInstance;
    } catch {
        return null;
    }
}

function runSync(file: string, args: string[], timeout: number): string {
    return execFileSync(file, args, {
        encoding: 'utf8',
        windowsHide: true,
        timeout,
        maxBuffer: 65_536,
        env: { ...process.env, LC_ALL: 'C', TZ: 'UTC' },
        stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
}

async function runAsync(file: string, args: string[], timeout: number): Promise<string> {
    const { stdout } = await execFileAsync(file, args, {
        encoding: 'utf8',
        windowsHide: true,
        timeout,
        maxBuffer: 65_536,
        env: { ...process.env, LC_ALL: 'C', TZ: 'UTC' },
    });
    return String(stdout ?? '').trim();
}

function resolveWindowsSystemExe(exeName: string): string {
    const sysRoot = (process.env.SystemRoot || process.env.SYSTEMROOT || process.env.windir || '').trim().replace(/[\\/]+$/, '');
    if (!sysRoot) { return exeName; }
    if (exeName.toLowerCase() === 'powershell.exe') {
        const candidate = `${sysRoot}\\System32\\WindowsPowerShell\\v1.0\\powershell.exe`;
        return existsSync(candidate) ? candidate : exeName;
    }
    const candidate = `${sysRoot}\\System32\\${exeName}`;
    return existsSync(candidate) ? candidate : exeName;
}

function readLinuxProcStartTime(pid: number): string | null {
    try {
        const stat = readFileSync(`/proc/${pid}/stat`, 'utf8');
        const closeParen = stat.lastIndexOf(')');
        if (closeParen < 0) { return null; }
        const ticks = stat.slice(closeParen + 2).split(' ')[19];
        if (!ticks || !/^\d+$/.test(ticks)) { return null; }
        const bootId = readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim();
        return bootId ? `${bootId}:${ticks}` : ticks;
    } catch {
        return null;
    }
}

let cachedSelfPid = 0;
let cachedSelfStartTime: string | null | undefined;

/**
 * Inspect OS process birth timestamp strictly for CLI `--status` and one-shot
 * Sidecar instance publication. NEVER called on hot RPC polling or lease paths.
 */
export function processStartTime(pid: number, timeout = 350): string | null {
    if (!validPid(pid)) { return null; }
    if (pid === process.pid && cachedSelfPid === process.pid && cachedSelfStartTime !== undefined) {
        return cachedSelfStartTime;
    }
    let resolved: string | null = null;
    try {
        if (process.platform === 'linux') {
            resolved = readLinuxProcStartTime(pid);
        } else if (process.platform === 'win32') {
            const psExe = resolveWindowsSystemExe('powershell.exe');
            const ticks = runSync(
                psExe,
                ['-NoProfile', '-NonInteractive', '-Command', `(Get-Process -Id ${pid} -ErrorAction Stop).StartTime.ToUniversalTime().Ticks`],
                timeout,
            );
            resolved = /^\d+$/.test(ticks) ? ticks : null;
        } else if (process.platform === 'darwin') {
            resolved = runSync('/bin/ps', ['-p', String(pid), '-o', 'lstart='], timeout) || null;
        }
    } catch {
        resolved = null;
    }
    if (pid === process.pid && resolved !== null) {
        cachedSelfPid = process.pid;
        cachedSelfStartTime = resolved;
    }
    return resolved;
}

export async function processStartTimeAsync(pid: number, timeout = 350): Promise<string | null> {
    if (!validPid(pid)) { return null; }
    if (pid === process.pid && cachedSelfPid === process.pid && cachedSelfStartTime !== undefined) {
        return cachedSelfStartTime;
    }
    let resolved: string | null = null;
    try {
        if (process.platform === 'linux') {
            resolved = readLinuxProcStartTime(pid);
        } else if (process.platform === 'win32') {
            const psExe = resolveWindowsSystemExe('powershell.exe');
            const ticks = await runAsync(
                psExe,
                ['-NoProfile', '-NonInteractive', '-Command', `(Get-Process -Id ${pid} -ErrorAction Stop).StartTime.ToUniversalTime().Ticks`],
                timeout,
            );
            resolved = /^\d+$/.test(ticks) ? ticks : null;
        } else if (process.platform === 'darwin') {
            resolved = (await runAsync('/bin/ps', ['-p', String(pid), '-o', 'lstart='], timeout)) || null;
        }
    } catch {
        resolved = null;
    }
    if (pid === process.pid && resolved !== null) {
        cachedSelfPid = process.pid;
        cachedSelfStartTime = resolved;
    }
    return resolved;
}

function matchesLsofLoopbackListen(fields: readonly string[], pid: number, port: number): boolean {
    if (!fields.includes(`p${pid}`)) { return false; }
    const suffix = `:${port}`;
    const validHosts = new Set(['127.0.0.1', '0.0.0.0', '*', '[::1]', '[::]', '::1', '::']);
    for (const line of fields) {
        if (!line.startsWith('n') || !line.endsWith(suffix)) { continue; }
        const host = line.slice(1, line.length - suffix.length);
        if (validHosts.has(host)) { return true; }
    }
    return false;
}

function matchesWindowsNetstatListen(output: string, pid: number, port: number): boolean {
    const pidStr = String(pid);
    const suffix = `:${port}`;
    const validHosts = new Set(['127.0.0.1', '0.0.0.0', '[::1]', '[::]', '::1', '::']);
    for (const rawLine of output.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line) { continue; }
        const cols = line.split(/\s+/);
        if (cols.length < 5 || cols[0].toUpperCase() !== 'TCP') { continue; }
        const localAddr = cols[1];
        const state = cols[3].toUpperCase();
        const ownerPid = cols[4];
        if (ownerPid !== pidStr || state !== 'LISTENING' || !localAddr.endsWith(suffix)) { continue; }
        const host = localAddr.slice(0, localAddr.length - suffix.length);
        if (validHosts.has(host)) { return true; }
    }
    return false;
}

/**
 * Verify listening TCP socket ownership strictly for CLI `--status` (`wedged` vs `unknown`
 * within `<= 4.5s` total status budget). Supports IPv4 (`127.0.0.1`) and IPv6 (`::1`).
 * NEVER called during runtime RPC polling or `withPollLease`.
 */
export function ownsListeningPort(pid: number, port: number, timeout = 550): boolean {
    if (!validPid(pid) || !validPort(port)) { return false; }
    try {
        if (process.platform === 'win32') {
            try {
                const netstatOut = runSync(resolveWindowsSystemExe('NETSTAT.EXE'), ['-ano', '-p', 'tcp'], Math.min(timeout, 250));
                if (matchesWindowsNetstatListen(netstatOut, pid, port)) {
                    return true;
                }
            } catch {
                // Fall back to PowerShell Get-NetTCPConnection if netstat is unavailable
            }
            const psExe = resolveWindowsSystemExe('powershell.exe');
            const addresses = runSync(
                psExe,
                [
                    '-NoProfile',
                    '-NonInteractive',
                    '-Command',
                    `(Get-NetTCPConnection -State Listen -LocalPort ${port} -OwningProcess ${pid} -ErrorAction Stop).LocalAddress`,
                ],
                Math.max(200, timeout - 250),
            );
            return addresses.split(/\s+/).some(addr => ['0.0.0.0', '127.0.0.1', '::', '::1'].includes(addr.trim()));
        }
        const lsofBin = process.platform === 'darwin' ? '/usr/sbin/lsof' : 'lsof';
        const fields = runSync(lsofBin, ['-nP', '-a', '-p', `${pid}`, `-iTCP:${port}`, '-sTCP:LISTEN', '-Fpn'], timeout).split('\n');
        return matchesLsofLoopbackListen(fields, pid, port);
    } catch {
        return false;
    }
}

export async function ownsListeningPortAsync(pid: number, port: number, timeout = 550): Promise<boolean> {
    if (!validPid(pid) || !validPort(port)) { return false; }
    try {
        if (process.platform === 'win32') {
            try {
                const netstatOut = await runAsync(resolveWindowsSystemExe('NETSTAT.EXE'), ['-ano', '-p', 'tcp'], Math.min(timeout, 250));
                if (matchesWindowsNetstatListen(netstatOut, pid, port)) {
                    return true;
                }
            } catch {
                // Fall back to PowerShell
            }
            const psExe = resolveWindowsSystemExe('powershell.exe');
            const addresses = await runAsync(
                psExe,
                [
                    '-NoProfile',
                    '-NonInteractive',
                    '-Command',
                    `(Get-NetTCPConnection -State Listen -LocalPort ${port} -OwningProcess ${pid} -ErrorAction Stop).LocalAddress`,
                ],
                Math.max(200, timeout - 250),
            );
            return addresses.split(/\s+/).some(addr => ['0.0.0.0', '127.0.0.1', '::', '::1'].includes(addr.trim()));
        }
        const lsofBin = process.platform === 'darwin' ? '/usr/sbin/lsof' : 'lsof';
        const out = await runAsync(lsofBin, ['-nP', '-a', '-p', `${pid}`, `-iTCP:${port}`, '-sTCP:LISTEN', '-Fpn'], timeout);
        return matchesLsofLoopbackListen(out.split('\n'), pid, port);
    } catch {
        return false;
    }
}

function writeInstanceAtomically(target: string, payload: RuntimeInstance): void {
    const tmp = `${target}.${randomUUID()}`;
    try {
        writeFileSync(tmp, JSON.stringify(payload), { flag: 'wx', mode: 0o600 });
        renameSync(tmp, target);
    } finally {
        rmSync(tmp, { force: true });
    }
}

/**
 * Atomically publish `runtime-instance.json` and refresh `heartbeatAtMs` once a minute
 * via atomic tmp+rename (eliminating fixed-width timestamp corruption and open-fd locks).
 * Never overwrites `runtime-instance.json` if a newer `instanceId` has superseded this instance.
 */
export function publishRuntimeInstance(dir: string, record: RuntimeInstance): () => void {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const target = join(dir, 'runtime-instance.json');
    const { heartbeatAtMs, ...identity } = record;
    writeInstanceAtomically(target, { ...identity, heartbeatAtMs });

    let stopped = false;
    // Status probes validate the live instance over loopback, not the age of this timestamp.
    const timer = setInterval(() => {
        if (stopped) { return; }
        try {
            const current = readRuntimeInstance(dir);
            if (!current || current.instanceId !== identity.instanceId) {
                return;
            }
            writeInstanceAtomically(target, { ...identity, heartbeatAtMs: Date.now() });
        } catch {
            // CLI --status independently verifies PID & socket ownership
        }
    }, 60_000);
    timer.unref?.();

    return () => {
        if (stopped) { return; }
        stopped = true;
        clearInterval(timer);
    };
}
