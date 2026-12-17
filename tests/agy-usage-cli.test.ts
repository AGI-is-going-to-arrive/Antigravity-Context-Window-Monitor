import { describe, expect, it } from 'vitest';
import {
    AGY_USAGE_AUTO_COOLDOWN_MS,
    AGY_USAGE_MANUAL_COOLDOWN_MS,
    type AgyExecFileLike,
    buildAgyCliCandidatePaths,
    createAgyUsageCliRunner,
    isSafeAgyBinaryPath,
    redactCliDiagnosticText,
    resolveAgyCliBinary,
    resolveAgyUsageAccountScope,
    runAgyUsageOnce,
    UNVERIFIED_CLI_ACCOUNT_KEY,
} from '../src/core/agy-usage-cli';
import { parseUserQuotaSummary } from '../src/tracker';

const SAMPLE_AGY_USAGE_JSON = {
    conversation_id: '',
    status: 'SUCCESS',
    response:
        'Gemini Models\tWeekly Limit Remaining\t95%\t2026-12-10T06:46:21Z\n' +
        'Gemini Models\tFive Hour Limit Remaining\t93%\t2026-12-04T03:21:00Z\n' +
        'Claude and GPT models\tWeekly Limit Remaining\t79%\t2026-12-06T21:56:36Z\n' +
        'Claude and GPT models\tFive Hour Limit Remaining\t100%\t1970-01-01T00:00:00Z\n',
    duration_seconds: 0,
    num_turns: 0,
    usage: {
        input_tokens: 0,
        output_tokens: 0,
        thinking_tokens: 0,
        cache_read_tokens: 0,
        total_tokens: 0,
    },
    command: {
        name: 'usage',
        data: {
            description: 'Within each group, models share a weekly limit and a 5-hour limit.',
            groups: [
                {
                    name: 'Gemini Models',
                    description: 'Models within this group: Gemini 4 Neon, Gemini 4 Carbon',
                    buckets: [
                        {
                            id: 'gemini-weekly',
                            name: 'Weekly Limit Remaining',
                            description: 'You have used some of your weekly limit.',
                            window: 'weekly',
                            remaining_fraction: 0.9516639709472656,
                            reset_time: '2026-12-10T06:46:21Z',
                        },
                        {
                            id: 'gemini-5h',
                            name: 'Five Hour Limit Remaining',
                            description: 'You have used some of your 5-hour limit.',
                            window: '5h',
                            remaining_fraction: 0.9269287586212158,
                            reset_time: '2026-12-04T03:21:00Z',
                        },
                    ],
                },
                {
                    name: 'Claude and GPT models',
                    description: 'Models within this group: Claude Opus 5.5, Claude Sonnet 5.5',
                    buckets: [
                        {
                            id: '3p-weekly',
                            name: 'Weekly Limit Remaining',
                            window: 'weekly',
                            remaining_fraction: 0.7939269542694092,
                            reset_time: '2026-12-06T21:56:36Z',
                        },
                        {
                            id: '3p-5h',
                            name: 'Five Hour Limit Remaining',
                            window: '5h',
                            remaining_fraction: 1,
                            reset_time: '1970-01-01T00:00:00Z',
                        },
                    ],
                },
            ],
        },
    },
};

describe('[agy-usage-cli] Cross-platform agy usage --json adapter & parseUserQuotaSummary parity', () => {
    describe('1. parseUserQuotaSummary dual-schema support (LS camelCase + agy usage snake_case)', () => {
        it('parses agy usage --json envelope preserving full float32 precision and filtering epoch-0 reset_time', () => {
            const summary = parseUserQuotaSummary(SAMPLE_AGY_USAGE_JSON);
            expect(summary).not.toBeNull();
            expect(summary!.groups).toHaveLength(2);

            const gemini = summary!.groups.find(g => g.pool === 'gemini')!;
            expect(gemini.displayName).toBe('Gemini Models');
            expect(gemini.fiveHour?.bucketId).toBe('gemini-5h');
            expect(gemini.fiveHour?.remainingFraction).toBe(0.9269287586212158);
            expect(gemini.fiveHour?.resetTime).toBe('2026-12-04T03:21:00Z');
            expect(gemini.weekly?.bucketId).toBe('gemini-weekly');
            expect(gemini.weekly?.remainingFraction).toBe(0.9516639709472656);

            const premium = summary!.groups.find(g => g.pool === 'premium')!;
            expect(premium.weekly?.remainingFraction).toBe(0.7939269542694092);
            // Untouched 1970-01-01T00:00:00Z normalized to null resetTime / resetAt with remainingFraction = 1
            expect(premium.fiveHour?.remainingFraction).toBe(1);
            expect(premium.fiveHour?.resetTime).toBeNull();
            expect(premium.fiveHour?.resetAt).toBeNull();
        });

        it('preserves Connect-RPC camelCase RetrieveUserQuotaSummary & proto3 omitted-zero exhaustion', () => {
            const lsPayload = {
                response: {
                    groups: [
                        {
                            displayName: 'Claude and GPT models',
                            buckets: [
                                {
                                    bucketId: '3p-5h',
                                    displayName: 'Five Hour Limit Remaining',
                                    window: '5h',
                                    // remainingFraction omitted in proto3 when exhausted (0.0) with valid future resetTime
                                    resetTime: '2026-12-04T08:00:00Z',
                                },
                            ],
                        },
                    ],
                },
            };
            const parsed = parseUserQuotaSummary(lsPayload);
            expect(parsed?.groups[0].fiveHour?.remainingFraction).toBe(0);
            expect(parsed?.groups[0].fiveHour?.resetTime).toBe('2026-12-04T08:00:00Z');

            expect(parseUserQuotaSummary({ status: 'ERROR', command: { data: { groups: [] } } })).toBeNull();
        });
    });

    describe('2. Cross-platform binary discovery & shell-injection safety (macOS, Linux, Windows)', () => {
        it('discovers agy across darwin, linux, and win32 while rejecting relative CWD and unsafe .cmd paths', () => {
            const macCandidates = buildAgyCliCandidatePaths({
                platform: 'darwin',
                homedir: '/Users/alice',
                env: { PATH: '.:/usr/bin:/custom/tools' },
            });
            expect(macCandidates[0].path).toBe('/Users/alice/.local/bin/agy');
            expect(macCandidates.some(c => c.path === '/opt/homebrew/bin/agy')).toBe(true);
            expect(macCandidates.some(c => c.path === '/custom/tools/agy')).toBe(true);
            expect(macCandidates.some(c => c.path.startsWith('./') || c.path === 'agy')).toBe(false);

            const winSet = new Set([
                'C:\\Users\\Alice\\AppData\\Local\\Programs\\Antigravity\\bin\\agy.cmd',
            ]);
            const resolvedWin = resolveAgyCliBinary({
                platform: 'win32',
                homedir: 'C:\\Users\\Alice',
                env: {
                    LOCALAPPDATA: 'C:\\Users\\Alice\\AppData\\Local',
                    Path: '.;"C:\\Program Files\\Git\\cmd";C:\\Tools',
                },
                existsSync: p => winSet.has(p),
                isExecutableFile: p => winSet.has(p),
            });
            expect(resolvedWin).toEqual({
                binaryPath: 'C:\\Users\\Alice\\AppData\\Local\\Programs\\Antigravity\\bin\\agy.cmd',
                source: 'standard_dir',
                isWindowsCmdShim: true,
            });

            // Rejects flag injection, control chars, and Windows cmd metacharacters while permitting safe (x86) paths
            expect(isSafeAgyBinaryPath('-malicious', 'linux')).toBe(false);
            expect(isSafeAgyBinaryPath('/usr/bin/agy\nwhoami', 'linux')).toBe(false);
            expect(isSafeAgyBinaryPath('C:\\bad&calc\\agy.cmd', 'win32')).toBe(false);
            expect(isSafeAgyBinaryPath('C:\\Program Files (x86)\\agy.cmd', 'win32')).toBe(true);
            expect(isSafeAgyBinaryPath('C:\\Program Files (x86)\\agy.bat', 'win32')).toBe(true);
            expect(isSafeAgyBinaryPath('C:\\Program Files (x86)\\agy.exe', 'win32')).toBe(true);
        });

        it.each([
            ['darwin', '/mock/agy'],
            ['linux', '/mock/agy'],
            ['win32', 'C:\\Mock\\agy.exe'],
            ['win32', 'C:\\Mock\\agy.cmd'],
            ['win32', 'C:\\Mock\\agy.bat'],
        ] as const)('isolates host credentials for %s %s without changing the parent environment', async (platform, binary) => {
            const keep = {
                Path: 'C:\\Mock', PATH: '/mock', ComSpec: 'C:\\Mock\\cmd.exe', SystemRoot: 'C:\\Mock',
                HOME: '/mock/home', USERPROFILE: 'C:\\Mock\\User', XDG_CONFIG_HOME: '/mock/config',
                AGY_ACCOUNT: 'work', AGY_HOME: '/mock/agy', AGY_CONFIG_DIR: '/mock/agy/config',
                ANTIGRAVITY_CONFIG_DIR: '/mock/app', ANTIGRAVITY_HOME: '/mock/app-home',
                GEMINI_CONFIG_DIR: '/mock/gemini', GEMINI_API_KEY: 'mock-cli-key',
                HTTPS_PROXY: 'http://proxy.invalid:8080', http_proxy: 'http://proxy.invalid:8080',
                ALL_PROXY: 'socks5://proxy.invalid:1080', NO_PROXY: 'localhost',
                NODE_EXTRA_CA_CERTS: '/mock/ca.pem', LS_COLORS: 'di=01', LANG: 'en_US.UTF-8',
            };
            const parent = Object.freeze({
                ...keep,
                ANTIGRAVITY_LS_ADDRESS: 'localhost:12345', Antigravity_Ls_Address: 'localhost:12346',
                ANTIGRAVITY_CSRF_TOKEN: 'mock-csrf', antigravity_csrf_token: 'mock-duplicate',
                ANTIGRAVITY_SIDECAR_WEB_PORT: '12347', antigravity_Sidecar_Port: '12348',
                ANTIGRAVITY_SIDECAR_SESSION_TOKEN: 'mock-sidecar', ANTIGRAVITY_LS_TOKEN: 'mock-ls',
                AgY_Language_Server_Port: '12350', 'X-Codeium-CSRF-Token': 'mock-header',
                SIDECAR_WEB_PORT: '12351', csrf_token: 'mock-alias', ANTIGRAVITY_SESSION_TOKEN: 'mock-session',
                ANTIGRAVITY_SERVER_URL: 'http://localhost:12349', ANTIGRAVITY_CONVERSATION_ID: 'mock-chat',
                ANTIGRAVITY_STANDALONE_PAIRING_FILE: '/mock/pairing', AGY_BROWSER_ACTIVE_PORT_FILE: '/mock/cdp',
            });
            const calls: Array<{ file: string; env?: NodeJS.ProcessEnv }> = [];
            const result = await runAgyUsageOnce({
                platform, explicitBinaryPath: binary, env: parent, existsSync: () => true,
                execFileImpl: (file, _args, opts, cb) => {
                    calls.push({ file, env: opts.env });
                    cb(null, JSON.stringify(SAMPLE_AGY_USAGE_JSON), '');
                },
            });
            expect(result.status).toBe('ok');
            expect(calls).toEqual([{ file: /\.(cmd|bat)$/.test(binary) ? keep.ComSpec : binary, env: keep }]);
            expect(calls[0].env).not.toBe(parent);
        });

        it('supplies an explicit empty environment when only host credentials are provided', async () => {
            let childEnv: NodeJS.ProcessEnv | undefined;
            const runner = createAgyUsageCliRunner({
                platform: 'linux', explicitBinaryPath: '/mock/agy', existsSync: () => true,
                env: { ANTIGRAVITY_CSRF_TOKEN: 'mock-csrf', ANTIGRAVITY_LS_ADDRESS: 'localhost:12345' },
                execFileImpl: (_file, _args, opts, cb) => {
                    childEnv = opts.env;
                    cb(null, JSON.stringify(SAMPLE_AGY_USAGE_JSON), '');
                },
            });
            expect((await runner.run({ trigger: 'manual' })).status).toBe('ok');
            // An undefined env would cause execFile to inherit process.env again.
            expect(childEnv).toEqual({});
        });

        it('invokes POSIX/.exe directly via execFile and wraps validated Windows .cmd via ComSpec /d /s /c', async () => {
            const calls: Array<{ file: string; args: readonly string[]; verbatim?: boolean }> = [];
            const mockExec: AgyExecFileLike = (file, args, opts, cb) => {
                calls.push({ file, args, verbatim: opts.windowsVerbatimArguments });
                cb(null, JSON.stringify(SAMPLE_AGY_USAGE_JSON), '');
            };

            // 1. macOS direct execFile (with explicit caller verification)
            const macRes = await runAgyUsageOnce({
                platform: 'darwin',
                explicitBinaryPath: '/Users/alice/.local/bin/agy',
                existsSync: () => true,
                isExecutableFile: () => true,
                execFileImpl: mockExec,
                knownAccountCount: 1,
                accountVerified: true,
                activeAccountEmail: 'Alice@Example.com',
            });
            expect(macRes.ok).toBe(true);
            expect(calls[0]).toEqual({
                file: '/Users/alice/.local/bin/agy',
                args: ['usage', '--json'],
                verbatim: undefined,
            });
            expect(macRes.accountVerified).toBe(true);
            expect(macRes.estimatorAccountKey).toBe('alice@example.com');

            // 2. Windows .cmd via ComSpec
            const winRes = await runAgyUsageOnce({
                platform: 'win32',
                env: { ComSpec: 'C:\\Windows\\System32\\cmd.exe' },
                explicitBinaryPath: 'C:\\Users\\Alice\\.local\\bin\\agy.cmd',
                existsSync: () => true,
                isExecutableFile: () => true,
                execFileImpl: mockExec,
                knownAccountCount: 2, // multi-account -> unverified!
                activeAccountEmail: 'Alice@Example.com',
            });
            expect(winRes.ok).toBe(true);
            expect(calls[1].file).toBe('C:\\Windows\\System32\\cmd.exe');
            expect(calls[1].args).toEqual([
                '/d',
                '/s',
                '/c',
                '""C:\\Users\\Alice\\.local\\bin\\agy.cmd" usage --json"',
            ]);
            expect(calls[1].verbatim).toBe(true);
            expect(winRes.accountVerified).toBe(false);
            expect(winRes.estimatorAccountKey).toBe(UNVERIFIED_CLI_ACCOUNT_KEY);
        });
    });

    describe('3. Single-flight runner, 5m/10s cooldowns, timeouts, errors & PII redaction', () => {
        it('deduplicates concurrent invocations (single-flight) and enforces 5m auto vs 10s manual cooldowns', async () => {
            let spawnCount = 0;
            let nowMs = 1_700_000_000_000;

            const slowExec: AgyExecFileLike = (_file, _args, _opts, cb) => {
                spawnCount += 1;
                setTimeout(() => {
                    cb(null, JSON.stringify(SAMPLE_AGY_USAGE_JSON), '');
                }, 25);
            };

            const runner = createAgyUsageCliRunner({
                platform: 'linux',
                explicitBinaryPath: '/home/dev/.local/bin/agy',
                existsSync: () => true,
                isExecutableFile: () => true,
                execFileImpl: slowExec,
                now: () => nowMs,
            });

            // 3 concurrent calls -> 1 child process spawned, per-caller account scope preserved
            const [r1, r2, r3] = await Promise.all([
                runner.run({ trigger: 'auto_fallback', knownAccountCount: 2, activeAccountEmail: 'a@b.com' }),
                runner.run({ trigger: 'manual', accountVerified: true, activeAccountEmail: 'a@b.com' }),
                runner.run({ trigger: 'auto_fallback' }),
            ]);
            expect(spawnCount).toBe(1);
            expect(r1.ok && r2.ok && r3.ok).toBe(true);
            expect(r1.accountVerified).toBe(false);
            expect(r2.accountVerified).toBe(true);
            expect(r2.estimatorAccountKey).toBe('a@b.com');

            // Auto fallback 1 minute later -> blocked by 5m cooldown, returns cached summary
            nowMs += 60_000;
            const autoBlocked = await runner.run({ trigger: 'auto_fallback', nowMs });
            expect(autoBlocked.ok).toBe(false);
            expect(autoBlocked.status).toBe('cooldown');
            expect(autoBlocked.summary).not.toBeNull();
            expect(autoBlocked.cooldownRemainingMs).toBeGreaterThan(AGY_USAGE_AUTO_COOLDOWN_MS - 65_000);
            expect(spawnCount).toBe(1);

            // Manual trigger at +60s is NOT blocked by 5m auto cooldown!
            const manualAllowed = await runner.run({ trigger: 'manual', nowMs });
            expect(manualAllowed.ok).toBe(true);
            expect(spawnCount).toBe(2);

            // Second manual trigger 3s later -> blocked by 10s manual cooldown
            nowMs += 3_000;
            const manualBlocked = await runner.run({ trigger: 'manual', nowMs });
            expect(manualBlocked.ok).toBe(false);
            expect(manualBlocked.status).toBe('cooldown');
            expect(manualBlocked.cooldownRemainingMs).toBe(AGY_USAGE_MANUAL_COOLDOWN_MS - 3_000);
            expect(spawnCount).toBe(2);
        });

        it('handles binary_not_found, timeout, nonzero_exit with PII redaction, invalid_json, and AbortSignal', async () => {
            expect(redactCliDiagnosticText('Auth failed for secret.user@corp.io token Bearer eyJhbGciOiJIUzI1NiJ9.secret')).toBe(
                'Auth failed for <redacted-email> token <redacted-token>',
            );
            const redacted = redactCliDiagnosticText('Error for alice@corp.io: ya29.secret_oauth_token_value');
            expect(redacted).not.toContain('alice@corp.io');
            expect(redacted).not.toContain('ya29.secret_oauth_token_value');

            const missing = await runAgyUsageOnce({
                platform: 'darwin',
                explicitBinaryPath: '/nonexistent/agy',
                existsSync: () => false,
            });
            expect(missing.status).toBe('binary_not_found');

            const timedOut = await runAgyUsageOnce({
                platform: 'darwin',
                explicitBinaryPath: '/usr/local/bin/agy',
                existsSync: () => true,
                isExecutableFile: () => true,
                timeoutMs: 500,
                execFileImpl: (_f, _a, _o, cb) => {
                    const err = Object.assign(new Error('Command timed out'), { killed: true, signal: 'SIGTERM' as const });
                    cb(err, '', '');
                },
            });
            expect(timedOut.status).toBe('timeout');

            const badExit = await runAgyUsageOnce({
                platform: 'darwin',
                explicitBinaryPath: '/usr/local/bin/agy',
                existsSync: () => true,
                isExecutableFile: () => true,
                execFileImpl: (_f, _a, _o, cb) => {
                    const err = Object.assign(new Error('exit 1'), { code: 1 });
                    cb(err, '', 'Not signed in: bob@private.org');
                },
            });
            expect(badExit.status).toBe('nonzero_exit');
            expect(badExit.errorMessage).not.toContain('bob@private.org');

            const badJson = await runAgyUsageOnce({
                platform: 'darwin',
                explicitBinaryPath: '/usr/local/bin/agy',
                existsSync: () => true,
                isExecutableFile: () => true,
                execFileImpl: (_f, _a, _o, cb) => cb(null, '{not-json', ''),
            });
            expect(badJson.status).toBe('invalid_json');

            const ac = new AbortController();
            ac.abort();
            const aborted = await runAgyUsageOnce({
                platform: 'darwin',
                explicitBinaryPath: '/usr/local/bin/agy',
                existsSync: () => true,
                isExecutableFile: () => true,
                signal: ac.signal,
            });
            expect(aborted.status).toBe('aborted');

            expect(resolveAgyUsageAccountScope({ knownAccountCount: 0 }).accountVerified).toBe(false);
            expect(resolveAgyUsageAccountScope({ knownAccountCount: 3, activeAccountEmail: 'a@b.com' }).accountVerified).toBe(false);
            expect(resolveAgyUsageAccountScope({ knownAccountCount: 1, activeAccountEmail: 'a@b.com' }).accountVerified).toBe(false);
            expect(resolveAgyUsageAccountScope({ knownAccountCount: 1, activeAccountEmail: 'a@b.com', accountVerified: true }).accountVerified).toBe(true);
            expect(resolveAgyUsageAccountScope({ knownAccountCount: 1, activeAccountEmail: 'a@b.com', cliAccountEmail: 'a@b.com' }).accountVerified).toBe(true);
        });
    });
});
