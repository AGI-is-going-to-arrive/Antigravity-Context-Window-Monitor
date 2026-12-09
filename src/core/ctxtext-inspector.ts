// ─── TOS-06b Read-Only Context Text Inspector & 18-Category Secret Scrubber ──
// Pure Node.js built-ins only (`node:fs`, `node:path`, `node:string_decoder`).
//
// Enforces all TOS-06b / TOS-F07 / CC-21 security invariants:
// - Verified principal & session scope + `realpathSync` root containment (`ERR_PATH_TRAVERSAL` on escape)
// - `fstatSync(fd)` `{ dev, ino, mtimeMs, size }` ETag binding across continuation pages
// - `mcp_config.json` NEVER emits raw text; emits ONLY 6-field `SanitizedMcpServerSummary`
// - Stateful >= 512 B sliding-carry 18-category secret scrubber executed across title, metadata,
//   AND body chunks BEFORE pagination (handling multi-chunk tokens, PEM blocks, YAML block scalars,
//   unterminated quotes, standalone `key`/`token`/`dsn`, CLI flags, URL userinfo/query, cookies, CSRF)
// - Surrogate- & grapheme-safe `<= 20,000` UTF-16 code-unit continuation paginator (`<= 512 KiB` stream cap)
// - Transient memory-only `<= 256 KiB` local image guard (`[已打码图片 / Masked Image]` when `privacyMasked`)
// - `Cache-Control: no-store`, zero disk cache, zero network transmission

import { closeSync, fstatSync, openSync, readSync, realpathSync } from 'node:fs';
import * as path from 'node:path';
import { StringDecoder } from 'node:string_decoder';

// ─── Constants ───────────────────────────────────────────────────────────────

export const CTXTEXT_MAX_STREAM_BYTES = 512 * 1024;           // 512 KiB stream cap
export const CTXTEXT_CHUNK_READ_BYTES = 64 * 1024;            // 64 KiB read chunks
export const CTXTEXT_CARRY_WINDOW_BYTES = 1024;               // >= 512 B stateful cross-chunk carry window
export const CTXTEXT_MAX_PAGE_CODE_UNITS = 20_000;            // <= 20,000 UTF-16 code units per page
export const CTXTEXT_MAX_IMAGE_BYTES = 256 * 1024;            // <= 256 KiB transient local image guard
export const MASKED_IMAGE_PLACEHOLDER_TEXT = '[已打码图片 / Masked Image]';

export const NO_STORE_HEADERS: Readonly<Record<string, string>> = Object.freeze({
    'Cache-Control': 'no-store, no-cache, must-revalidate',
    Pragma: 'no-cache',
});

// ─── Types ───────────────────────────────────────────────────────────────────

export interface CtxtextPrincipalContext {
    principalScope: 'sidecar' | 'ide_webview';
    verifiedPrincipalId: string;
    sessionId: string;
    boundWindowId?: string;
    accountHash?: string;
    allowedRoots: readonly string[];
    privacyMasked?: boolean;
}

export interface SanitizedMcpServerSummary {
    serverName: string;
    transport: 'stdio' | 'sse' | 'streamable_http' | 'unknown';
    enabled: boolean;
    commandBasename: string | null;
    argCount: number;
    envKeyNames: string[];
}

export interface CtxtextPageResult {
    kind: 'scrubbed_text' | 'mcp_structural_summary';
    title: string;
    metadataLabel: string;
    fileETag: string;
    pageText: string;
    mcpSummary: SanitizedMcpServerSummary[] | null;
    pageIndex: number;
    offsetCodeUnits: number;
    nextOffsetCodeUnits: number | null;
    continuationToken: string | null;
    totalCodeUnits: number;
    truncatedAtStreamCap: boolean;
    redactionCount: number;
    headers: Readonly<Record<string, string>>;
}

export interface CtxtextImageInspectionResult {
    kind: 'inline_image' | 'masked_placeholder' | 'oversize_rejected' | 'unsupported_format';
    placeholderText: string | null;
    mimeType: string | null;
    byteLength: number;
    maxBytes: number;
    dataUri: string | null;
    headers: Readonly<Record<string, string>>;
}

// ─── Access & Containment Validation ─────────────────────────────────────────

export function assertVerifiedCtxtextPrincipal(ctx: CtxtextPrincipalContext): void {
    if (
        (ctx.principalScope !== 'sidecar' && ctx.principalScope !== 'ide_webview')
        || typeof ctx.verifiedPrincipalId !== 'string'
        || !ctx.verifiedPrincipalId.trim()
        || typeof ctx.sessionId !== 'string'
        || !ctx.sessionId.trim()
    ) {
        const err = new Error('Unverified ctxtext principal or missing session binding') as Error & { code?: string };
        err.code = 'ERR_UNVERIFIED_PRINCIPAL';
        throw err;
    }
    if (!Array.isArray(ctx.allowedRoots) || ctx.allowedRoots.length === 0) {
        const err = new Error('ctxtext inspection requires explicit allowedRoots') as Error & { code?: string };
        err.code = 'ERR_EMPTY_ALLOWED_ROOTS';
        throw err;
    }
}

export function resolveContainedFilePath(targetPath: string, allowedRoots: readonly string[]): string {
    const realTarget = realpathSync(targetPath);
    for (const root of allowedRoots) {
        if (!root || !root.trim()) { continue; }
        let realRoot: string;
        try {
            realRoot = realpathSync(root);
        } catch {
            continue;
        }
        const rootWithSep = realRoot.endsWith(path.sep) ? realRoot : realRoot + path.sep;
        if (realTarget === realRoot || realTarget.startsWith(rootWithSep)) {
            return realTarget;
        }
    }
    const err = new Error('Target path escapes permitted ctxtext roots') as Error & { code?: string };
    err.code = 'ERR_PATH_TRAVERSAL';
    throw err;
}

// ─── 18-Category Secret Scrubber (Single-Pass & Stateful 512B+ Carry) ────────

const SECRET_FIELD_CORE_PATTERN = '(?:api[_-]?key|apikey|x-api-key|x-goog-api-key|x-auth-token|access[_-]?token|refresh[_-]?token|id[_-]?token|auth[_-]?token|client[_-]?secret|private[_-]?key|secret[_-]?key|aws[_-]?secret[_-]?access[_-]?key|webhook[_-]?secret|signing[_-]?secret|csrf[_-]?token|session[_-]?token|bearer[_-]?token|connection[_-]?string|database[_-]?url|passwd|password|secret|token|dsn|cookie|authorization)';
const SECRET_FIELD_NAME_PATTERN = `(?:(?:[A-Za-z0-9_.-]*[_-])?${SECRET_FIELD_CORE_PATTERN}(?:[_-][A-Za-z0-9_.-]*)?|key)`;

const SAFE_NON_SECRET_KEY_VALUES = new Set([
    'true', 'false', 'null', 'undefined', 'none', 'auto', 'default', 'id', 'name', 'type',
    'string', 'number', 'boolean', 'object', 'array', 'integer', 'asc', 'desc', 'enter',
    'escape', 'tab', 'space', 'shift', 'ctrl', 'alt', 'meta', 'cmd', 'up', 'down', 'left', 'right',
]);

function isLikelyHarmlessShortWord(fieldName: string, rawVal: string): boolean {
    const cleanField = fieldName.trim().toLowerCase();
    const cleanVal = rawVal.trim().replace(/^['"]|['"]$/g, '');
    if (!cleanVal) { return true; }
    if (/^\[REDACTED(?::[A-Z0-9_]+)?\]$/.test(cleanVal)) { return true; }
    if (SAFE_NON_SECRET_KEY_VALUES.has(cleanVal.toLowerCase())) { return true; }
    // For generic `"key"` (e.g. `{ "key": "system" }` in UI metadata), keep plain short identifier labels
    // while scrubbing anything that looks like a credential (>= 12 chars with mixed case/digits/symbols or no spaces >= 16 chars)
    if (cleanField === 'key') {
        if (/^[a-z][a-z0-9_-]{0,14}$/.test(cleanVal) && !/\d{3,}/.test(cleanVal)) {
            return true;
        }
    }
    return false;
}

/**
 * Scrub all 18 secret categories from a string buffer, returning `{ text, redactions }`.
 * Never short-circuits strings that already contain `[REDACTED]` alongside remaining live secrets.
 */
export function scrubSecretsFromBlock(input: string): { text: string; redactions: number } {
    if (!input) { return { text: '', redactions: 0 }; }
    let text = input;
    let redactions = 0;
    const mark = (tag: string): string => {
        redactions += 1;
        return `[REDACTED:${tag}]`;
    };

    // 10. Multi-line PEM / OpenSSH / PGP Private Key blocks (including unclosed trailing PEM blocks)
    text = text.replace(
        /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z0-9 ]*PRIVATE KEY-----|$)/g,
        () => mark('PRIVATE_KEY'),
    );

    // 1. Google API keys (AIza...)
    text = text.replace(/\bAIza[0-9A-Za-z_-]{20,}\b/g, () => mark('GOOGLE_API_KEY'));

    // 2. Google OAuth access & refresh tokens (ya29.* and 1//*)
    text = text.replace(/\bya29\.[0-9A-Za-z._-]{16,}/g, () => mark('GOOGLE_OAUTH_TOKEN'));
    text = text.replace(/(^|[\s"'=:])1\/\/[0-9A-Za-z_-]{20,}/g, (_m, p1: string) => `${p1}${mark('GOOGLE_OAUTH_TOKEN')}`);

    // 3 & 4. GitHub classic tokens (ghp_/gho_/ghu_/ghs_/ghr_) & fine-grained PATs (github_pat_)
    text = text.replace(/\b(?:ghp|gho|ghu|ghs|ghr)_[0-9A-Za-z]{20,}\b/g, () => mark('GITHUB_TOKEN'));
    text = text.replace(/\bgithub_pat_[0-9A-Za-z_]{20,}\b/g, () => mark('GITHUB_PAT'));

    // 5. Anthropic API keys (sk-ant-...)
    text = text.replace(/\bsk-ant-[0-9A-Za-z_-]{16,}\b/g, () => mark('ANTHROPIC_KEY'));

    // 6. OpenAI & generic sk-* keys
    text = text.replace(/\bsk-(?:proj-|svcacct-|live-|test-|or-v1-)?[0-9A-Za-z_-]{16,}\b/g, () => mark('API_KEY'));

    // 7. AWS Access Key IDs
    text = text.replace(/\b(?:AKIA|ASIA|ABIA|ACCA)[0-9A-Z]{16}\b/g, () => mark('AWS_ACCESS_KEY'));

    // 8. Slack tokens & incoming webhook URLs
    text = text.replace(/\bxox[baprs]-[0-9A-Za-z-]{16,}\b/g, () => mark('SLACK_TOKEN'));
    text = text.replace(/https:\/\/hooks\.slack\.com\/services\/[A-Za-z0-9/_-]+/gi, () => mark('SLACK_WEBHOOK'));

    // 9. 3-part base64url JWTs
    text = text.replace(/\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, () => mark('JWT'));

    // 11. HTTP Authorization / Proxy-Authorization headers (Bearer, Basic, Token, ApiKey, Digest)
    text = text.replace(
        /(\b(?:Proxy-)?Authorization\s*[:=]\s*(?:Bearer|Basic|Token|ApiKey|Digest)\s+)(?!\[REDACTED)[^\s"',;}\]\r\n]+/gi,
        (_m, prefix: string) => `${prefix}${mark('AUTH_HEADER')}`,
    );
    text = text.replace(
        /(\bBearer\s+)(?!\[REDACTED)(?:[A-Za-z0-9._~+/-]{20,}=*)/g,
        (_m, prefix: string) => `${prefix}${mark('BEARER_TOKEN')}`,
    );

    // 12. Dedicated secret HTTP headers (x-api-key, x-goog-api-key, x-auth-token)
    text = text.replace(
        /(\b(?:x-api-key|x-goog-api-key|x-auth-token|api-key)\s*:\s*)(?!\[REDACTED)[^\r\n"',;}\]]+/gi,
        (_m, prefix: string) => `${prefix}${mark('HEADER_SECRET')}`,
    );

    // 13. Antigravity / LS CSRF tokens (csrf_token, csrfToken, --csrf_token)
    text = text.replace(
        /((?:--)?csrf[_-]?token\s*(?:[:=]|\s+)\s*["']?)(?!\[REDACTED)[A-Za-z0-9._~+/-]{8,}(["']?)/gi,
        (_m, prefix: string, quote: string) => `${prefix}${mark('CSRF_TOKEN')}${quote}`,
    );

    // 14. Cookie & Set-Cookie headers
    text = text.replace(
        /(\b(?:Set-)?Cookie\s*:\s*)(?!\[REDACTED)[^\r\n]+/gi,
        (_m, prefix: string) => `${prefix}${mark('COOKIE')}`,
    );

    // 15. URL userinfo credentials (`scheme://user:pass@host`) & secret URL query/fragment params & DB DSNs
    text = text.replace(
        /\b([a-z][a-z0-9+.-]*:\/\/)(?!\[REDACTED)([^/\s:@"'?#]+):([^@\s/"']+)@/gi,
        (_m, scheme: string) => `${scheme}${mark('URL_USERINFO')}@`,
    );
    text = text.replace(
        /([?&;#](?:api[_-]?key|apikey|access[_-]?token|refresh[_-]?token|auth[_-]?token|id[_-]?token|client[_-]?secret|token|key|secret|password|passwd|pwd|sig|signature|x-amz-signature|x-amz-security-token|x-goog-signature)=)(?!\[REDACTED)([^&\s"'#>\]]+)/gi,
        (_m, prefix: string) => `${prefix}${mark('URL_QUERY_SECRET')}`,
    );

    // 16. CLI flags (`--api-key=...`, `--token ...`, `--password=...`, `--secret=...`, `--client-secret=...`)
    text = text.replace(
        /(--(?:api[_-]?key|access[_-]?token|auth[_-]?token|refresh[_-]?token|client[_-]?secret|private[_-]?key|webhook[_-]?secret|csrf[_-]?token|token|secret|password|passwd)(?:=|\s+))("[^"\r\n]*"|'[^'\r\n]*'|(?!\[REDACTED)[^\s"']+)/gi,
        (_m, prefix: string) => `${prefix}${mark('CLI_SECRET')}`,
    );

    // 17. `.env` / shell `export` assignments (including inline prefixes, quoted & unterminated quotes at line/EOF boundary)
    text = text.replace(
        /((?:^|[\s;:])(?:export\s+)?[A-Za-z_][A-Za-z0-9_]*(?:API_KEY|APIKEY|TOKEN|SECRET|PASSWORD|PASSWD|PWD|CREDENTIAL|PRIVATE_KEY|ACCESS_KEY|AUTH|DSN|DATABASE_URL|CONNECTION_STRING|COOKIE|CSRF)[A-Za-z0-9_]*\s*=\s*)("[^"\r\n]*"?|'[^'\r\n]*'?|(?!\[REDACTED)[^\r\n#]+)$/gim,
        (_m, prefix: string, rhs: string) => {
            const trimmedRhs = rhs.trim();
            if (!trimmedRhs || trimmedRhs.startsWith('[REDACTED')) { return _m; }
            return `${prefix}${mark('ENV_SECRET')}`;
        },
    );

    // 18a. JSON / JS / TOML / YAML inline key-value secret fields (handles strings already containing `[REDACTED]` + live tail, AND unterminated trailing quotes!)
    const jsonOrYamlKvRe = new RegExp(
        `(["']?\\b(${SECRET_FIELD_NAME_PATTERN})\\b["']?\\s*[:=]\\s*)(?:"((?:\\\\.|[^"\\\\])*)(?:"|$)|'((?:[^']|'')*)(?:'|$)|((?!\\[REDACTED\\b)[^\\s"',;}\\]#\\r\\n]+))`,
        'gi',
    );
    text = text.replace(
        jsonOrYamlKvRe,
        (fullMatch, prefix: string, fieldName: string, dqVal?: string, sqVal?: string, bareVal?: string) => {
            const rawVal = dqVal ?? sqVal ?? bareVal ?? '';
            if (bareVal !== undefined && /^(?:\||>|\|-|\|\+|>-|>\+)$/.test(bareVal.trim())) {
                // Handled by YAML block-scalar scrubber below
                return fullMatch;
            }
            if (/^\[REDACTED(?::[A-Z0-9_]+)?\]$/.test(rawVal.trim())) {
                return fullMatch;
            }
            if (isLikelyHarmlessShortWord(fieldName, rawVal)) {
                return fullMatch;
            }
            const quote = dqVal !== undefined ? '"' : (sqVal !== undefined ? '\'' : '');
            return `${prefix}${quote}${mark('SECRET_VALUE')}${quote}`;
        },
    );

    return { text, redactions };
}

export interface StatefulSecretScrubber {
    write(chunk: string): string;
    flush(): string;
    getRedactionCount(): number;
}

const YAML_BLOCK_SCALAR_SECRET_RE = new RegExp(
    `^(\\s*)(?:["']?${SECRET_FIELD_NAME_PATTERN}["']?)\\s*:\\s*(?:\\||>|\\|-|\\|\\+|>-|>\\+)\\s*(?:#.*)?$`,
    'i',
);

/**
 * Stateful pre-pagination secret scrubber with a `>= 512 B` (`1024` UTF-16 code-unit) RAW sliding carry
 * window plus persistent state for multi-chunk PEM private keys and multi-line YAML block scalars.
 * Keeps `rawCarry` unscrubbed until committed past the `>= 512 B` lookahead horizon so every line/segment
 * is scrubbed ONCE in exact order without re-scrubbing `[REDACTED]` markers across chunk boundaries.
 */
export function createStatefulSecretScrubber(carryCodeUnits = CTXTEXT_CARRY_WINDOW_BYTES): StatefulSecretScrubber {
    const windowSize = Math.max(512, Math.floor(carryCodeUnits));
    let rawCarry = '';
    let inPemBlock = false;
    let yamlSecretIndent: number | null = null;
    let totalRedactions = 0;

    const scrubCommittedSegment = (segment: string): string => {
        if (!segment) { return ''; }
        const hasTrailingNewline = segment.endsWith('\n');
        const bodyToSplit = hasTrailingNewline ? segment.slice(0, -1) : segment;
        const lines = bodyToSplit.split('\n');
        const keptLines: string[] = [];

        for (const line of lines) {
            if (inPemBlock) {
                if (/-----END [A-Z0-9 ]*PRIVATE KEY-----/.test(line)) {
                    inPemBlock = false;
                }
                continue;
            }
            if (/-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/.test(line)) {
                totalRedactions += 1;
                keptLines.push('[REDACTED:PRIVATE_KEY]');
                if (!/-----END [A-Z0-9 ]*PRIVATE KEY-----/.test(line)) {
                    inPemBlock = true;
                }
                continue;
            }

            if (yamlSecretIndent !== null) {
                const trimmed = line.trim();
                const indent = line.length - line.trimStart().length;
                if (trimmed === '' || indent > yamlSecretIndent) {
                    continue;
                }
                yamlSecretIndent = null;
            }

            const yamlMatch = YAML_BLOCK_SCALAR_SECRET_RE.exec(line);
            if (yamlMatch) {
                yamlSecretIndent = yamlMatch[1].length;
                totalRedactions += 1;
                const colonIdx = line.indexOf(':');
                keptLines.push(`${line.slice(0, colonIdx + 1)} [REDACTED:YAML_BLOCK_SECRET]`);
                continue;
            }

            keptLines.push(line);
        }

        const joined = keptLines.join('\n');
        const scrubbed = scrubSecretsFromBlock(joined);
        totalRedactions += scrubbed.redactions;
        if (!hasTrailingNewline) {
            return scrubbed.text;
        }
        // If every line in `segment` was swallowed inside an active PEM or YAML secret block, emit nothing
        if (keptLines.length === 0) {
            return '';
        }
        return `${scrubbed.text}\n`;
    };

    return {
        write(chunk: string): string {
            if (!chunk) { return ''; }
            rawCarry += chunk.replace(/\r\n/g, '\n');
            if (rawCarry.length <= windowSize * 2) {
                return '';
            }
            const maxCommitPos = rawCarry.length - windowSize;
            // Prefer committing up to the latest complete newline at or before `maxCommitPos`
            const nlIdx = rawCarry.lastIndexOf('\n', maxCommitPos - 1);
            if (nlIdx >= 0) {
                const committed = rawCarry.slice(0, nlIdx + 1);
                rawCarry = rawCarry.slice(nlIdx + 1);
                return scrubCommittedSegment(committed);
            }

            // Single long line without newlines (> 2 * windowSize): split at delimiter before `maxCommitPos`
            let splitAt = maxCommitPos;
            const leadCode = rawCarry.charCodeAt(splitAt - 1);
            if (leadCode >= 0xd800 && leadCode <= 0xdbff) {
                splitAt -= 1;
            }
            const minBacktrack = Math.max(1, splitAt - 256);
            for (let k = splitAt; k > minBacktrack; k--) {
                const ch = rawCarry.charCodeAt(k - 1);
                if (ch === 0x20 || ch === 0x09 || ch === 0x2c /* , */ || ch === 0x3b /* ; */) {
                    splitAt = k;
                    break;
                }
            }
            const committed = rawCarry.slice(0, splitAt);
            rawCarry = rawCarry.slice(splitAt);
            return scrubCommittedSegment(committed);
        },
        flush(): string {
            const remaining = rawCarry;
            rawCarry = '';
            const out = scrubCommittedSegment(remaining);
            inPemBlock = false;
            yamlSecretIndent = null;
            return out;
        },
        getRedactionCount(): number {
            return totalRedactions;
        },
    };
}

export function scrubSecretsStateful(text: string, chunkSize = 4096): { text: string; redactions: number } {
    if (!text) { return { text: '', redactions: 0 }; }
    const scrubber = createStatefulSecretScrubber(CTXTEXT_CARRY_WINDOW_BYTES);
    let out = '';
    for (let i = 0; i < text.length; i += chunkSize) {
        out += scrubber.write(text.slice(i, i + chunkSize));
    }
    out += scrubber.flush();
    return { text: out, redactions: scrubber.getRedactionCount() };
}

// ─── 6-Field Structural `mcp_config.json` Summarizer ─────────────────────────

function sanitizeCommandBasename(rawCommand: unknown): string | null {
    if (typeof rawCommand !== 'string') { return null; }
    const trimmed = rawCommand.trim();
    if (!trimmed) { return null; }
    // Take only the executable token before whitespace if someone embedded args in `command`
    const firstToken = trimmed.split(/\s+/)[0].replace(/^['"]|['"]$/g, '');
    if (!firstToken || firstToken.includes('=')) { return null; }
    const normalized = firstToken.replace(/\\/g, '/');
    const base = path.posix.basename(normalized);
    return base || null;
}

export function summarizeMcpConfigStructurally(rawJsonText: string): SanitizedMcpServerSummary[] {
    let parsed: unknown;
    try {
        parsed = JSON.parse(rawJsonText.charCodeAt(0) === 0xfeff ? rawJsonText.slice(1) : rawJsonText);
    } catch {
        return [];
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return [];
    }
    const root = parsed as Record<string, unknown>;
    const serversObj = (root.mcpServers ?? root.servers) as Record<string, unknown> | undefined;
    if (!serversObj || typeof serversObj !== 'object' || Array.isArray(serversObj)) {
        return [];
    }

    const summaries: SanitizedMcpServerSummary[] = [];
    for (const [rawServerName, rawDef] of Object.entries(serversObj)) {
        if (!rawDef || typeof rawDef !== 'object' || Array.isArray(rawDef)) { continue; }
        const def = rawDef as Record<string, unknown>;
        const enabled = def.disabled !== true && def.enabled !== false;

        let transport: SanitizedMcpServerSummary['transport'] = 'unknown';
        const explicitTransport = typeof def.transport === 'string'
            ? def.transport.trim().toLowerCase()
            : (typeof def.type === 'string' ? def.type.trim().toLowerCase() : '');
        if (explicitTransport === 'stdio') {
            transport = 'stdio';
        } else if (explicitTransport === 'sse') {
            transport = 'sse';
        } else if (explicitTransport === 'http' || explicitTransport === 'streamable_http' || explicitTransport === 'streamable-http') {
            transport = 'streamable_http';
        } else if (typeof def.command === 'string' && def.command.trim()) {
            transport = 'stdio';
        } else if (typeof def.serverUrl === 'string' || typeof def.url === 'string') {
            const u = String(def.serverUrl ?? def.url).toLowerCase();
            transport = u.includes('/sse') ? 'sse' : 'streamable_http';
        }

        const commandBasename = transport === 'stdio' ? sanitizeCommandBasename(def.command) : null;
        const argCount = Array.isArray(def.args) ? def.args.length : 0;
        const envObj = def.env && typeof def.env === 'object' && !Array.isArray(def.env)
            ? (def.env as Record<string, unknown>)
            : null;
        const envKeyNames = envObj
            ? Object.keys(envObj)
                .map(k => scrubSecretsFromBlock(k).text)
                .sort()
            : [];

        // Enforce exact 6-field object shape
        summaries.push({
            serverName: scrubSecretsFromBlock(rawServerName).text,
            transport,
            enabled,
            commandBasename,
            argCount,
            envKeyNames,
        });
    }

    return summaries;
}

// ─── Surrogate- & Grapheme-Safe `<= 20,000` Code-Unit Paginator ──────────────

const sharedGraphemeSegmenter: Intl.Segmenter | null = typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    : null;

/**
 * Find the highest grapheme-cluster-safe UTF-16 offset `<= startOffset + maxUnits`
 * so pagination NEVER splits a UTF-16 surrogate pair or ZWJ/modifier emoji grapheme cluster.
 */
export function findGraphemeSafePageEnd(
    text: string,
    startOffset: number,
    maxCodeUnits = CTXTEXT_MAX_PAGE_CODE_UNITS,
): number {
    const cap = Math.max(1, Math.min(CTXTEXT_MAX_PAGE_CODE_UNITS, Math.floor(maxCodeUnits)));
    if (startOffset >= text.length) { return text.length; }
    const rawLimit = startOffset + cap;
    if (rawLimit >= text.length) { return text.length; }

    // Segment a small window around `rawLimit` (`[windowStart, windowEnd)`) for O(1) boundary precision
    const windowStart = Math.max(startOffset, rawLimit - 128);
    const windowEnd = Math.min(text.length, rawLimit + 64);
    const slice = text.slice(windowStart, windowEnd);

    if (sharedGraphemeSegmenter) {
        let bestEnd = windowStart;
        for (const seg of sharedGraphemeSegmenter.segment(slice)) {
            const candidateEnd = windowStart + seg.index + seg.segment.length;
            if (candidateEnd <= rawLimit) {
                bestEnd = candidateEnd;
            } else {
                break;
            }
        }
        if (bestEnd > startOffset) {
            return bestEnd;
        }
    }

    // Fallback surrogate-pair guard
    let fallbackEnd = rawLimit;
    const high = text.charCodeAt(fallbackEnd - 1);
    if (high >= 0xd800 && high <= 0xdbff) {
        fallbackEnd -= 1;
    }
    return Math.max(startOffset + 1, fallbackEnd);
}

export function encodeCtxtextContinuationToken(offsetCodeUnits: number, fileETag: string): string {
    return Buffer.from(JSON.stringify({ o: offsetCodeUnits, e: fileETag }), 'utf8').toString('base64url');
}

export function decodeCtxtextContinuationToken(token: string, expectedETag: string): number {
    let parsed: unknown;
    try {
        parsed = JSON.parse(Buffer.from(token, 'base64url').toString('utf8'));
    } catch {
        const err = new Error('Malformed ctxtext continuation token') as Error & { code?: string };
        err.code = 'ERR_INVALID_CONTINUATION_TOKEN';
        throw err;
    }
    const obj = parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
    if (!obj || typeof obj.o !== 'number' || !Number.isInteger(obj.o) || obj.o < 0 || obj.e !== expectedETag) {
        const err = new Error('Stale or mismatched ctxtext continuation token') as Error & { code?: string };
        err.code = 'ERR_STALE_CONTINUATION_TOKEN';
        throw err;
    }
    return obj.o;
}

export function paginateScrubbedText(
    scrubbedText: string,
    options: {
        offsetCodeUnits?: number;
        maxCodeUnitsPerPage?: number;
        fileETag?: string;
    } = {},
): {
    pageText: string;
    offsetCodeUnits: number;
    nextOffsetCodeUnits: number | null;
    continuationToken: string | null;
    totalCodeUnits: number;
} {
    const maxUnits = Math.max(1, Math.min(CTXTEXT_MAX_PAGE_CODE_UNITS, Math.floor(options.maxCodeUnitsPerPage ?? CTXTEXT_MAX_PAGE_CODE_UNITS)));
    const start = Math.max(0, Math.min(scrubbedText.length, Math.floor(options.offsetCodeUnits ?? 0)));
    const end = findGraphemeSafePageEnd(scrubbedText, start, maxUnits);
    const pageText = scrubbedText.slice(start, end);
    const nextOffsetCodeUnits = end < scrubbedText.length ? end : null;
    const eTag = options.fileETag ?? 'memory:0';
    const continuationToken = nextOffsetCodeUnits !== null
        ? encodeCtxtextContinuationToken(nextOffsetCodeUnits, eTag)
        : null;

    return {
        pageText,
        offsetCodeUnits: start,
        nextOffsetCodeUnits,
        continuationToken,
        totalCodeUnits: scrubbedText.length,
    };
}

// ─── Verified Read-Only File & Transient Image Inspector ─────────────────────

export interface InspectContextFileOptions {
    principal: CtxtextPrincipalContext;
    targetPath: string;
    title?: string;
    metadataLabel?: string;
    continuationToken?: string | null;
    maxCodeUnitsPerPage?: number;
    maxStreamBytes?: number;
}

export function inspectContextFileReadOnly(options: InspectContextFileOptions): CtxtextPageResult {
    assertVerifiedCtxtextPrincipal(options.principal);
    const realTarget = resolveContainedFilePath(options.targetPath, options.principal.allowedRoots);

    const fd = openSync(realTarget, 'r');
    try {
        const st = fstatSync(fd);
        if (!st.isFile()) {
            const err = new Error('Target is not a regular file') as Error & { code?: string };
            err.code = 'ERR_NOT_REGULAR_FILE';
            throw err;
        }
        const fileETag = `${Number(st.dev)}:${Number(st.ino)}:${Math.trunc(st.mtimeMs)}:${st.size}`;
        const maxStreamBytes = Math.max(1024, Math.min(CTXTEXT_MAX_STREAM_BYTES, Math.floor(options.maxStreamBytes ?? CTXTEXT_MAX_STREAM_BYTES)));

        const scrubbedTitle = scrubSecretsFromBlock(options.title ?? path.basename(realTarget));
        const scrubbedMeta = scrubSecretsFromBlock(options.metadataLabel ?? '');
        let redactionCount = scrubbedTitle.redactions + scrubbedMeta.redactions;

        // Special TOS-06b mandate: `mcp_config.json` NEVER emits raw text; emits 6-field structural summary ONLY!
        if (path.basename(realTarget).toLowerCase() === 'mcp_config.json') {
            const toRead = Math.min(st.size, maxStreamBytes);
            const buf = Buffer.allocUnsafe(toRead);
            const n = toRead > 0 ? readSync(fd, buf, 0, toRead, 0) : 0;
            const rawJson = buf.subarray(0, n).toString('utf8');
            const mcpSummary = summarizeMcpConfigStructurally(rawJson);
            const formattedSummary = JSON.stringify(mcpSummary, null, 2);
            return {
                kind: 'mcp_structural_summary',
                title: scrubbedTitle.text,
                metadataLabel: scrubbedMeta.text,
                fileETag,
                pageText: formattedSummary,
                mcpSummary,
                pageIndex: 0,
                offsetCodeUnits: 0,
                nextOffsetCodeUnits: null,
                continuationToken: null,
                totalCodeUnits: formattedSummary.length,
                truncatedAtStreamCap: st.size > maxStreamBytes,
                redactionCount,
                headers: NO_STORE_HEADERS,
            };
        }

        // Stream up to `maxStreamBytes` in `64 KiB` chunks through `StringDecoder` + stateful `>=512 B` secret scrubber
        // BEFORE pagination so cross-chunk secrets are 100% scrubbed prior to slicing pages!
        const decoder = new StringDecoder('utf8');
        const scrubber = createStatefulSecretScrubber(CTXTEXT_CARRY_WINDOW_BYTES);
        const chunkBuf = Buffer.allocUnsafe(Math.min(CTXTEXT_CHUNK_READ_BYTES, maxStreamBytes));
        let pos = 0;
        const limitBytes = Math.min(st.size, maxStreamBytes);
        const scrubbedParts: string[] = [];

        while (pos < limitBytes) {
            const toRead = Math.min(chunkBuf.length, limitBytes - pos);
            const n = readSync(fd, chunkBuf, 0, toRead, pos);
            if (n <= 0) { break; }
            let textChunk = decoder.write(chunkBuf.subarray(0, n));
            if (pos === 0 && textChunk.charCodeAt(0) === 0xfeff) {
                textChunk = textChunk.slice(1);
            }
            const scrubbedChunk = scrubber.write(textChunk);
            if (scrubbedChunk) {
                scrubbedParts.push(scrubbedChunk);
            }
            pos += n;
        }
        const tailDecoded = decoder.end();
        if (tailDecoded) {
            const s = scrubber.write(tailDecoded);
            if (s) { scrubbedParts.push(s); }
        }
        const finalFlushed = scrubber.flush();
        if (finalFlushed) {
            scrubbedParts.push(finalFlushed);
        }

        const fullScrubbedBody = scrubbedParts.join('');
        redactionCount += scrubber.getRedactionCount();

        const startOffset = options.continuationToken
            ? decodeCtxtextContinuationToken(options.continuationToken, fileETag)
            : 0;
        const pageCap = Math.max(1, Math.min(CTXTEXT_MAX_PAGE_CODE_UNITS, Math.floor(options.maxCodeUnitsPerPage ?? CTXTEXT_MAX_PAGE_CODE_UNITS)));
        const paged = paginateScrubbedText(fullScrubbedBody, {
            offsetCodeUnits: startOffset,
            maxCodeUnitsPerPage: pageCap,
            fileETag,
        });

        return {
            kind: 'scrubbed_text',
            title: scrubbedTitle.text,
            metadataLabel: scrubbedMeta.text,
            fileETag,
            pageText: paged.pageText,
            mcpSummary: null,
            pageIndex: Math.floor(startOffset / pageCap),
            offsetCodeUnits: paged.offsetCodeUnits,
            nextOffsetCodeUnits: paged.nextOffsetCodeUnits,
            continuationToken: paged.continuationToken,
            totalCodeUnits: paged.totalCodeUnits,
            truncatedAtStreamCap: st.size > maxStreamBytes,
            redactionCount,
            headers: NO_STORE_HEADERS,
        };
    } finally {
        closeSync(fd);
    }
}

function sniffImageMimeType(buf: Buffer): string | null {
    if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
        return 'image/png';
    }
    if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
        return 'image/jpeg';
    }
    if (buf.length >= 6 && buf.subarray(0, 6).toString('ascii').startsWith('GIF8')) {
        return 'image/gif';
    }
    if (
        buf.length >= 12
        && buf.subarray(0, 4).toString('ascii') === 'RIFF'
        && buf.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
        return 'image/webp';
    }
    return null;
}

/**
 * Inspect a local attachment image transiently in memory (`<= 256 KiB` cap, zero disk cache).
 * Immediately substitutes `[已打码图片 / Masked Image]` without reading image payload when `privacyMasked` is active.
 */
export function inspectLocalImageTransient(options: {
    principal: CtxtextPrincipalContext;
    targetPath: string;
    maxImageBytes?: number;
}): CtxtextImageInspectionResult {
    assertVerifiedCtxtextPrincipal(options.principal);
    const maxBytes = Math.max(1024, Math.min(CTXTEXT_MAX_IMAGE_BYTES, Math.floor(options.maxImageBytes ?? CTXTEXT_MAX_IMAGE_BYTES)));

    if (options.principal.privacyMasked === true) {
        return {
            kind: 'masked_placeholder',
            placeholderText: MASKED_IMAGE_PLACEHOLDER_TEXT,
            mimeType: null,
            byteLength: 0,
            maxBytes,
            dataUri: null,
            headers: NO_STORE_HEADERS,
        };
    }

    const realTarget = resolveContainedFilePath(options.targetPath, options.principal.allowedRoots);
    const fd = openSync(realTarget, 'r');
    try {
        const st = fstatSync(fd);
        if (!st.isFile()) {
            return {
                kind: 'unsupported_format',
                placeholderText: null,
                mimeType: null,
                byteLength: 0,
                maxBytes,
                dataUri: null,
                headers: NO_STORE_HEADERS,
            };
        }
        if (st.size > maxBytes) {
            return {
                kind: 'oversize_rejected',
                placeholderText: null,
                mimeType: null,
                byteLength: st.size,
                maxBytes,
                dataUri: null,
                headers: NO_STORE_HEADERS,
            };
        }
        const buf = Buffer.allocUnsafe(st.size);
        const n = st.size > 0 ? readSync(fd, buf, 0, st.size, 0) : 0;
        const slice = buf.subarray(0, n);
        const mimeType = sniffImageMimeType(slice);
        if (!mimeType) {
            return {
                kind: 'unsupported_format',
                placeholderText: null,
                mimeType: null,
                byteLength: n,
                maxBytes,
                dataUri: null,
                headers: NO_STORE_HEADERS,
            };
        }
        return {
            kind: 'inline_image',
            placeholderText: null,
            mimeType,
            byteLength: n,
            maxBytes,
            dataUri: `data:${mimeType};base64,${slice.toString('base64')}`,
            headers: NO_STORE_HEADERS,
        };
    } finally {
        closeSync(fd);
    }
}
