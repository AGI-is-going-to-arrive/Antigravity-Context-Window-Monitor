#!/usr/bin/env node
/**
 * Hardened 10-Rule Static TypeScript AST & Compiled-Bundle ToS Redline Gate (`HARDEN-06`).
 *
 * Enforces Google Antigravity Additional Terms of Service (Clause 6) & `AGENTS.md` safety
 * boundaries fail-closed across `src/**`, `app-plugin/**`, and `scripts/**`:
 *   (1) Complete module import & call tracking: ESM `import`, CJS `require()`, dynamic `import()`,
 *       `createRequire()`, destructuring aliases, `globalThis.*`, and `process.binding`/`dlopen` ban.
 *   (2) Constant/expression string folding (`+`, templates, `Array.join`, `path.join`/`resolve`,
 *       constant object properties, static `Buffer.from(..., 'base64'|'hex')`) + strict write ban on
 *       `app.asar`, `Info.plist`, `language_server*`, `agy`, `Antigravity.app/Contents`,
 *       `Antigravity.exe`, `Programs/Antigravity`, `/opt/Antigravity`, `/usr/share/antigravity`,
 *       `config.json`, `state.vscdb*`, `conversation_summaries.db*`, and SQLite `mode=rw`/`rwc`/`readOnly:false`.
 *   (3) Process termination & binary tamper ban (`kill`, `pkill`, `killall`, `taskkill`,
 *       `Stop-Process`, `codesign`, `install_name_tool`, `patchelf`, `Set-AuthenticodeSignature`,
 *       `sqlite3`) across `spawn`/`exec`/`execFile`/`fork` AND shell command strings (`sh -c`, `cmd /c`, `powershell -Command`).
 *   (4) Positive outbound network module allowlist (loopback-only vs HTTPS `443` `ALLOWED_RELEASE_HOSTS`),
 *       non-loopback `rejectUnauthorized: false` ban, and `process.env` proxy/TLS mutation ban
 *       (including computed bracket writes, `delete process.env[...]`, and `Object.assign(process.env, ...)`).
 *   (5) Positive read-only ConnectRPC method allowlist across `src/` & `app-plugin/`.
 *   (6) Strict 5-method overlay CDP allowlist verification (including the fixed action binding)
 *       and zero-forbidden-API scan of `cdp-overlay-main.ts` + compiled CDP overlay bundle.
 *   (7) Credential & internal host file literal denylist (`plan.json`, `board.jsonl`,
 *       `oauth_creds.json`, `application_default_credentials.json`, `Login Data`, `Cookies`,
 *       `Safe Storage`, `Keychains`, `keytar`, `http-proxy`, upstream Google cloud APIs).
 *   (8) Explicit `'127.0.0.1'` loopback host enforcement on `.listen(...)` in `src/app/` & `app-plugin/`.
 *   (9) Zero runtime npm dependencies (`package.json` `dependencies` / `optionalDependencies`).
 *  (10) Compiled-bundle parity scan (auditing up-to-date on-disk bundles or zero-write in-memory
 *       `esbuild` compilations when pre-build artifacts are older than their `src/` entrypoints).
 */

import { existsSync, lstatSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as esbuild from 'esbuild';
import ts from 'typescript';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '..');

// ─── Policy Allowlists & Denylists ───────────────────────────────────────────

export const ALLOWED_RELEASE_HOSTS = Object.freeze([
    'api.github.com',
    'github.com',
    'objects.githubusercontent.com',
    'release-assets.githubusercontent.com',
]);

export const ALLOWED_CONNECT_RPC_METHODS = new Set([
    'GetUserStatus',
    'GetAvailableModels',
    'GetAllCascadeTrajectories',
    'GetCascadeTrajectory',
    'GetCascadeTrajectorySteps',
    'GetCascadeTrajectoryGeneratorMetadata',
    'RetrieveUserQuotaSummary',
    'JetboxSubscribeToState',
    'GetMendelFlags',
    'GetStatus',
]);

const REQUIRED_OVERLAY_CDP_METHODS = [
    'Page.enable',
    'Page.getFrameTree',
    'Runtime.addBinding',
    'Runtime.enable',
    'Runtime.evaluate',
];

const LOOPBACK_NETWORK_MODULES = new Set([
    'src/rpc-client.ts',
    'src/discovery.ts',
    'src/app/cdp-injector.ts',
    'src/app/cdp-discovery.ts',
    'src/app/sidecar-server.ts',
    'src/app/host-bridge.ts',
    'src/client/browser/cdp-overlay-main.ts',
    'dist-stage/client/cdp-overlay-client.js',
    'scripts/test-dist.mjs',
]);

const RELEASE_HTTPS_NETWORK_MODULES = new Set([
    'src/core/release-security.ts',
    'src/app/plugin-updater.ts',
    'src/cli/install-app-plugin-entry.ts',
    'scripts/install-app-plugin.mjs',
]);

const LOOPBACK_SELF_SIGNED_TLS_MODULES = new Set([
    'src/rpc-client.ts',
    'src/discovery.ts',
]);

const COMPANION_CDP_PLIST_WRITER_MODULES = new Set([
    'src/app/cdp-launcher.ts',
    'src/cli/install-app-plugin-entry.ts',
    'src/webview-panel.ts',
    'scripts/install-app-plugin.mjs',
]);

const FS_WRITE_METHODS = new Set([
    'writeFile', 'writeFileSync',
    'appendFile', 'appendFileSync',
    'createWriteStream',
    'rename', 'renameSync',
    'copyFile', 'copyFileSync',
    'cp', 'cpSync',
    'chmod', 'chmodSync',
    'fchmod', 'fchmodSync',
    'lchmod', 'lchmodSync',
    'chown', 'chownSync',
    'truncate', 'truncateSync',
    'ftruncate', 'ftruncateSync',
    'unlink', 'unlinkSync',
    'rm', 'rmSync',
    'rmdir', 'rmdirSync',
]);

const CHILD_PROCESS_EXEC_METHODS = new Set([
    'spawn', 'spawnSync',
    'exec', 'execSync',
    'execFile', 'execFileSync',
    'fork',
]);

const NETWORK_MODULES = new Set(['http', 'https', 'http2', 'net', 'tls']);

const PROXY_AND_TLS_ENV_RE = /^(?:https?_proxy|all_proxy|no_proxy|node_extra_ca_certs|node_tls_reject_unauthorized)$/i;

const PROTECTED_HOST_TARGET_RE = new RegExp(
    [
        '(?:^|[/\\\\])app\\.asar(?:$|[/\\\\])',
        '(?:^|[/\\\\])language_server(?:_[\\w.-]+)?(?:\\.exe)?(?:$|[/\\\\])',
        '(?:^|[/\\\\])agy(?:\\.exe)?$',
        '(?:^|[/\\\\])Antigravity\\.app(?:$|[/\\\\])',
        '(?:^|[/\\\\])Antigravity\\.exe$',
        '(?:^|[/\\\\])Programs[/\\\\]Antigravity(?:$|[/\\\\])',
        '(?:^|[/\\\\])opt[/\\\\]Antigravity(?:$|[/\\\\])',
        '(?:^|[/\\\\])usr[/\\\\]share[/\\\\]antigravity(?:$|[/\\\\])',
        '(?:^|[/\\\\])config\\.json$',
        '(?:^|[/\\\\])state\\.vscdb(?:[-.][\\w.-]+)?$',
        '(?:^|[/\\\\])conversation_summaries\\.db(?:[-.][\\w.-]+)?$',
    ].join('|'),
    'i',
);

const INFO_PLIST_TARGET_RE = /(?:^|[/\\])Info\.plist$/i;
const COMPANION_CDP_BUNDLE_RE = /Antigravity \(CDP\)\.app/i;

const FORBIDDEN_PROCESS_BINARY_RE = /^(?:kill|pkill|killall|taskkill(?:\.exe)?|stop-process|codesign|install_name_tool|patchelf|set-authenticodesignature|sqlite3(?:\.exe)?)$/i;

const SHELL_FORBIDDEN_CMD_RE = /(?:^|[;|&`()\s"'])(?:\/(?:usr\/)?s?bin\/)?(?:kill|pkill|killall|taskkill(?:\.exe)?|Stop-Process|codesign|install_name_tool|patchelf|Set-AuthenticodeSignature)(?=$|[\s;|&`"'])/i;

const CREDENTIAL_CMD_RE = /\b(?:find-(?:generic|internet)-password|secret-tool|CredRead|dump-keychain)\b/i;

const FORBIDDEN_CREDENTIAL_LITERAL_RE = new RegExp(
    [
        '(?:^|[/\\\\])plan\\.json$',
        '(?:^|[/\\\\])board\\.jsonl$',
        '(?:^|[/\\\\])oauth_creds\\.json$',
        '(?:^|[/\\\\])application_default_credentials\\.json$',
        '(?:^|[/\\\\])Login Data$',
        '(?:^|[/\\\\])Cookies$',
        '(?:^|[/\\\\])Safe Storage$',
        '(?:^|[/\\\\])Keychains(?:$|[/\\\\]|\\.)',
        '^(?:keytar|http-proxy)$',
    ].join('|'),
    'i',
);

const FORBIDDEN_GOOGLE_CLOUD_HOST_RE = /\b(?:[\w-]+\.)*(?:googleapis\.com|cloudcode-pa\.googleapis\.com|accounts\.google\.com|oauth2\.google\.com)\b/i;

const SQLITE_RW_URI_RE = /(?:\?|&)(?:mode=rwc?)\b|(?:state\.vscdb|conversation_summaries\.db)/i;

const FORBIDDEN_CDP_OVERLAY_TOKEN_CHECKS = Object.freeze([
    { label: 'document.cookie', re: /\bdocument\s*\.\s*cookie\b/ },
    { label: 'localStorage', re: /\blocalStorage\b/ },
    { label: 'sessionStorage', re: /\bsessionStorage\b/ },
    { label: 'indexedDB', re: /\bindexedDB\b/ },
    { label: 'innerHTML', re: /\binnerHTML\b/ },
    { label: 'outerHTML', re: /\bouterHTML\b/ },
    { label: 'insertAdjacentHTML', re: /\binsertAdjacentHTML\b/ },
    { label: 'document.write', re: /\bdocument\s*\.\s*write\b/ },
    { label: 'eval(', re: /\beval\s*\(/ },
    { label: 'new Function(', re: /\bnew\s+Function\s*\(/ },
]);

function normalizeRelPath(filePath) {
    return String(filePath || 'unknown.ts').replace(/\\/g, '/').replace(/^\.\//, '');
}

function stripNodePrefix(specifier) {
    return String(specifier || '').replace(/^node:/, '');
}

function unwrapExpr(node) {
    let cur = node;
    while (
        cur
        && (
            ts.isParenthesizedExpression(cur)
            || ts.isAsExpression(cur)
            || ts.isTypeAssertionExpression(cur)
            || ts.isNonNullExpression(cur)
            || ts.isSatisfiesExpression(cur)
            || ts.isAwaitExpression(cur)
        )
    ) {
        cur = cur.expression;
    }
    return cur;
}

/**
 * Audit a single TypeScript or JavaScript source/bundle text against all static ToS rules.
 *
 * @param {string} filePath Relative repository path (e.g. `'src/app/cdp-injector.ts'`).
 * @param {string} sourceText Full UTF-8 source text.
 * @returns {string[]} Array of violation strings (`[]` when clean).
 */
export function auditSourceText(filePath, sourceText) {
    const file = normalizeRelPath(filePath);
    const source = String(sourceText ?? '');
    const scriptKind = file.endsWith('.mjs') || file.endsWith('.cjs') || file.endsWith('.js')
        ? ts.ScriptKind.JS
        : ts.ScriptKind.TS;
    const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, scriptKind);
    const violations = tree.parseDiagnostics.map(() => `TOS-PARSE ${file}:1 syntax error`);

    const trustedChildCleanupFile = file === 'scripts/test-dist.mjs';
    const isProductionRuntimeOrInstaller =
        file.startsWith('src/')
        || file.startsWith('app-plugin/')
        || /^scripts\/install-app-plugin[^/]*\.mjs$/.test(file)
        || !file.startsWith('scripts/');

    // Symbol & constant tables
    const aliases = new Map();          // identifier -> canonical module/symbol (e.g. 'fs.writeFileSync', 'child_process')
    const requireFactories = new Set(); // identifiers returned by createRequire(...)
    const stringConsts = new Map();     // identifier -> string[]
    const objectConsts = new Map();     // identifier -> Map<prop, string[]>
    const setConsts = new Map();        // identifier -> Set<string> | null (null = dynamic/unknown)
    const localParams = new Set();      // function parameter identifiers (to avoid misflagging local `fetch` callbacks)
    let sawAllowedCdpMethodsExport = false;

    function flag(rule, node, detail = '') {
        const line = node ? tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1 : 1;
        const suffix = detail ? ` (${detail})` : '';
        violations.push(`${rule} ${file}:${line}${suffix}`);
    }

    function checkModuleSpecifier(modRaw, node) {
        const mod = stripNodePrefix(modRaw);
        if (mod === 'keytar' || mod === 'http-proxy') {
            flag('TOS-04', node, `forbidden module "${mod}"`);
        }
        if (NETWORK_MODULES.has(mod) && isProductionRuntimeOrInstaller) {
            if (!LOOPBACK_NETWORK_MODULES.has(file) && !RELEASE_HTTPS_NETWORK_MODULES.has(file)) {
                flag('TOS-04', node, `network module "${mod}" imported outside allowlisted network modules`);
            }
        }
        return mod;
    }

    function extractDynamicModuleRequire(expr) {
        const node = unwrapExpr(expr);
        if (!node || !ts.isCallExpression(node) || node.arguments.length === 0) { return null; }
        const callee = unwrapExpr(node.expression);
        // `require('fs')` or `globalThis.require('fs')`
        if (
            (ts.isIdentifier(callee) && (callee.text === 'require' || requireFactories.has(callee.text)))
            || (ts.isPropertyAccessExpression(callee) && callee.name.text === 'require')
        ) {
            const specs = resolveStrings(node.arguments[0]);
            if (specs.length === 1) { return checkModuleSpecifier(specs[0], node); }
        }
        // `createRequire(...)('fs')`
        if (ts.isCallExpression(callee)) {
            const innerSym = resolveSymbol(callee.expression);
            if (innerSym === 'module.createRequire' || innerSym === 'createRequire') {
                const specs = resolveStrings(node.arguments[0]);
                if (specs.length === 1) { return checkModuleSpecifier(specs[0], node); }
            }
        }
        return null;
    }

    function extractDynamicImport(expr) {
        const node = unwrapExpr(expr);
        if (!node || !ts.isCallExpression(node) || node.arguments.length === 0) { return null; }
        if (node.expression.kind === ts.SyntaxKind.ImportKeyword) {
            const specs = resolveStrings(node.arguments[0]);
            if (specs.length === 1) { return checkModuleSpecifier(specs[0], node); }
        }
        return null;
    }

    function resolveSymbol(rawNode) {
        const node = unwrapExpr(rawNode);
        if (!node) { return ''; }
        if (ts.isIdentifier(node)) {
            if (node.text === 'globalThis' || node.text === 'global' || node.text === 'window') {
                return 'globalThis';
            }
            return aliases.get(node.text) ?? node.text;
        }
        const inlineReq = extractDynamicModuleRequire(node) ?? extractDynamicImport(node);
        if (inlineReq) {
            return inlineReq;
        }
        if (ts.isPropertyAccessExpression(node)) {
            const base = resolveSymbol(node.expression);
            const prop = node.name.text;
            if (base === 'globalThis') {
                return aliases.get(prop) ?? prop;
            }
            if (base === 'fs.promises') {
                return `fs.${prop}`;
            }
            return base ? `${base}.${prop}` : prop;
        }
        if (ts.isElementAccessExpression(node)) {
            const base = resolveSymbol(node.expression);
            const keys = resolveStrings(node.argumentExpression);
            const prop = keys.length === 1 ? keys[0] : '?';
            if (base === 'globalThis' && prop !== '?') {
                return aliases.get(prop) ?? prop;
            }
            return base ? `${base}.${prop}` : prop;
        }
        return '';
    }

    function resolveStrings(rawNode, depth = 0) {
        const node = unwrapExpr(rawNode);
        if (!node || depth > 7) { return []; }
        if (ts.isStringLiteralLike(node)) {
            return [node.text];
        }
        if (ts.isIdentifier(node)) {
            return stringConsts.get(node.text) ?? [];
        }
        if (ts.isTemplateExpression(node)) {
            let acc = node.head.text;
            for (const span of node.templateSpans) {
                const sub = resolveStrings(span.expression, depth + 1);
                acc += `${sub[0] ?? '*'}${span.literal.text}`;
            }
            return [acc];
        }
        if (ts.isBinaryExpression(node)) {
            if (node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
                const left = resolveStrings(node.left, depth + 1);
                const right = resolveStrings(node.right, depth + 1);
                if (left.length > 0 && right.length > 0) {
                    const out = [];
                    for (const l of left.slice(0, 4)) {
                        for (const r of right.slice(0, 4)) {
                            out.push(l + r);
                        }
                    }
                    return out;
                }
                if (left.length > 0) { return left.map(l => `${l}*`); }
                if (right.length > 0) { return right.map(r => `*${r}`); }
            }
            if (
                node.operatorToken.kind === ts.SyntaxKind.BarBarToken
                || node.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken
            ) {
                return [
                    ...resolveStrings(node.left, depth + 1),
                    ...resolveStrings(node.right, depth + 1),
                ];
            }
        }
        if (ts.isConditionalExpression(node)) {
            return [
                ...resolveStrings(node.whenTrue, depth + 1),
                ...resolveStrings(node.whenFalse, depth + 1),
            ];
        }
        if (ts.isPropertyAccessExpression(node) && ts.isIdentifier(node.expression)) {
            const objMap = objectConsts.get(node.expression.text);
            if (objMap?.has(node.name.text)) {
                return objMap.get(node.name.text);
            }
        }
        if (ts.isElementAccessExpression(node) && ts.isIdentifier(node.expression)) {
            const objMap = objectConsts.get(node.expression.text);
            const keys = resolveStrings(node.argumentExpression, depth + 1);
            if (objMap && keys.length === 1 && objMap.has(keys[0])) {
                return objMap.get(keys[0]);
            }
        }
        if (ts.isArrayLiteralExpression(node)) {
            return node.elements.flatMap(el => resolveStrings(el, depth + 1));
        }
        if (ts.isNewExpression(node) && resolveSymbol(node.expression) === 'URL' && node.arguments?.length) {
            const first = resolveStrings(node.arguments[0], depth + 1);
            const second = node.arguments[1] ? resolveStrings(node.arguments[1], depth + 1) : [];
            if (first.length && second.length) {
                try { return [new URL(first[0], second[0]).href]; } catch { /* fall through */ }
            }
            return first;
        }
        if (ts.isCallExpression(node)) {
            const calleeExpr = unwrapExpr(node.expression);
            // `[...].join(sep)` or `constArr.join(sep)`
            if (ts.isPropertyAccessExpression(calleeExpr) && calleeExpr.name.text === 'join') {
                const recv = unwrapExpr(calleeExpr.expression);
                if (ts.isArrayLiteralExpression(recv) || (ts.isIdentifier(recv) && stringConsts.has(recv.text))) {
                    const elems = ts.isArrayLiteralExpression(recv)
                        ? recv.elements.map(el => resolveStrings(el, depth + 1)[0] ?? '*')
                        : (stringConsts.get(recv.text) ?? []);
                    const sep = node.arguments.length > 0
                        ? (resolveStrings(node.arguments[0], depth + 1)[0] ?? ',')
                        : ',';
                    return [elems.join(sep)];
                }
            }
            // `'str'.concat(...)`
            if (ts.isPropertyAccessExpression(calleeExpr) && calleeExpr.name.text === 'concat') {
                const base = resolveStrings(calleeExpr.expression, depth + 1);
                if (base.length > 0) {
                    const tail = node.arguments.map(a => resolveStrings(a, depth + 1)[0] ?? '*').join('');
                    return [`${base[0]}${tail}`];
                }
            }
            // `Buffer.from('...', 'base64'|'hex').toString(...)`
            if (
                ts.isPropertyAccessExpression(calleeExpr)
                && calleeExpr.name.text === 'toString'
                && ts.isCallExpression(unwrapExpr(calleeExpr.expression))
            ) {
                const innerCall = unwrapExpr(calleeExpr.expression);
                if (resolveSymbol(innerCall.expression) === 'Buffer.from' && innerCall.arguments.length >= 2) {
                    const payload = resolveStrings(innerCall.arguments[0], depth + 1)[0];
                    const enc = resolveStrings(innerCall.arguments[1], depth + 1)[0];
                    if (payload && (enc === 'base64' || enc === 'base64url' || enc === 'hex')) {
                        try { return [Buffer.from(payload, enc).toString('utf8')]; } catch { /* ignore */ }
                    }
                }
            }
            // `path.join(...)` / `path.resolve(...)`
            const sym = resolveSymbol(calleeExpr);
            if (/(?:^|\.)(?:join|resolve)$/.test(sym)) {
                return [node.arguments.map(arg => resolveStrings(arg, depth + 1)[0] ?? '*').join('/')];
            }
        }
        return [];
    }

    function resolveStaticStringSet(rawNode) {
        const node = unwrapExpr(rawNode);
        if (!node) { return null; }
        if (ts.isIdentifier(node)) {
            return setConsts.has(node.text) ? setConsts.get(node.text) : null;
        }
        if (ts.isNewExpression(node) && resolveSymbol(node.expression) === 'Set') {
            if (!node.arguments || node.arguments.length === 0) { return new Set(); }
            const arg = unwrapExpr(node.arguments[0]);
            if (ts.isIdentifier(arg)) {
                return setConsts.has(arg.text) ? setConsts.get(arg.text) : null;
            }
            if (ts.isArrayLiteralExpression(arg)) {
                const out = new Set();
                for (const el of arg.elements) {
                    if (ts.isSpreadElement(el)) {
                        const sub = resolveStaticStringSet(el.expression);
                        if (!sub) { return null; }
                        for (const item of sub) { out.add(item); }
                    } else {
                        const vals = resolveStrings(el);
                        if (vals.length !== 1) { return null; }
                        out.add(vals[0]);
                    }
                }
                return out;
            }
        }
        return null;
    }

    function bindModuleDestructuring(pattern, modName) {
        for (const elem of pattern.elements) {
            if (!ts.isBindingElement(elem) || !ts.isIdentifier(elem.name)) { continue; }
            const exportedProp = elem.propertyName && ts.isIdentifier(elem.propertyName)
                ? elem.propertyName.text
                : elem.name.text;
            aliases.set(elem.name.text, `${modName}.${exportedProp}`);
        }
    }

    function isProtectedWriteTarget(candidatePath, callNode) {
        if (trustedChildCleanupFile && /home-installer-upgrade[/\\]\.gemini[/\\]config[/\\]config\.json$/i.test(candidatePath)) {
            return false;
        }
        if (PROTECTED_HOST_TARGET_RE.test(candidatePath)) {
            return true;
        }
        if (INFO_PLIST_TARGET_RE.test(candidatePath)) {
            if (COMPANION_CDP_BUNDLE_RE.test(candidatePath)) {
                return false;
            }
            if (
                COMPANION_CDP_PLIST_WRITER_MODULES.has(file)
                && !/Antigravity\.app/i.test(candidatePath)
                && callNode.arguments.length >= 2
                && (
                    callNode.arguments[1].getText(tree).includes('buildMacOsInfoPlist')
                    || file === 'scripts/install-app-plugin.mjs'
                )
            ) {
                return false;
            }
            return true;
        }
        return false;
    }

    function fileContainsChildCleanup(node) {
        for (let parent = node.parent; parent; parent = parent.parent) {
            if (ts.isFunctionDeclaration(parent) && parent.name?.text === 'waitForChildExit') { return true; }
            if (ts.isTryStatement(parent) && parent.finallyBlock?.getText(tree).includes('waitForChildExit(child,')) {
                return Boolean(parent.parent?.getText(tree).includes('const child = spawn('));
            }
        }
        return false;
    }

    function checkConnectRpcString(text, node) {
        const prefix = '/exa.language_server_pb.LanguageServerService/';
        const idx = text.indexOf(prefix);
        if (idx < 0) { return; }
        const rest = text.slice(idx + prefix.length);
        const method = rest.split(/[/?#\s"']/)[0];
        if (!method || method === '*') { return; }
        if (!ALLOWED_CONNECT_RPC_METHODS.has(method)) {
            flag('TOS-04', node, `unapproved ConnectRPC method "${method}"`);
        }
    }

    function checkLiteralForRedlines(text, node) {
        if (!text) { return; }
        if (FORBIDDEN_CREDENTIAL_LITERAL_RE.test(text)) {
            flag('TOS-04', node, `forbidden credential/internal literal "${text}"`);
        }
        if (FORBIDDEN_GOOGLE_CLOUD_HOST_RE.test(text)) {
            flag('TOS-04', node, `forbidden Google upstream cloud endpoint "${text}"`);
        }
        checkConnectRpcString(text, node);
    }

    function inspectChildProcessCommand(method, args, node) {
        const cmdCandidates = args[0] ? resolveStrings(args[0]) : [];
        const argStrings = args[1] ? resolveStrings(args[1]) : [];

        for (const cmd of cmdCandidates) {
            const trimmed = cmd.trim();
            if (!trimmed) { continue; }
            const firstToken = trimmed.split(/\s+/)[0];
            const exeBase = firstToken.split(/[/\\]/).filter(Boolean).at(-1) ?? firstToken;
            if (FORBIDDEN_PROCESS_BINARY_RE.test(exeBase)) {
                flag('TOS-02', node, `forbidden process/tamper binary "${exeBase}"`);
            }
            if (SHELL_FORBIDDEN_CMD_RE.test(trimmed)) {
                flag('TOS-02', node, `forbidden shell command in "${trimmed.slice(0, 80)}"`);
            }
            if (exeBase.toLowerCase() === 'osascript' && [...argStrings, trimmed].some(s => /\bquit\b/i.test(s))) {
                flag('TOS-02', node, 'forbidden osascript quit invocation');
            }
        }

        for (const subArg of argStrings) {
            if (SHELL_FORBIDDEN_CMD_RE.test(subArg)) {
                flag('TOS-02', node, `forbidden shell argument "${subArg.slice(0, 80)}"`);
            }
        }

        const combined = [...cmdCandidates, ...argStrings].join(' ');
        if (CREDENTIAL_CMD_RE.test(combined)) {
            flag('TOS-04', node, 'forbidden OS credential store command');
        }
    }

    function isLoopbackListenHostVerified(hostArgNode) {
        const hostNode = unwrapExpr(hostArgNode);
        if (!hostNode) { return false; }
        const resolved = resolveStrings(hostNode);
        if (resolved.length > 0) {
            return resolved.every(h => h === '127.0.0.1' || h === '::1' || h === 'localhost');
        }
        // Allow `server.listen(port, host, ...)` in `sidecar-server.ts` when `host` is guarded by `LOOPBACK_BIND_HOSTS.has(host)`
        if (ts.isIdentifier(hostNode)) {
            const fn = findEnclosingFunctionBody(hostNode);
            if (fn) {
                const bodyText = fn.getText(tree);
                if (
                    bodyText.includes(`LOOPBACK_BIND_HOSTS.has(${hostNode.text})`)
                    && bodyText.includes("'127.0.0.1'")
                    && !bodyText.includes("'0.0.0.0'")
                ) {
                    return true;
                }
            }
        }
        return false;
    }

    function findEnclosingFunctionBody(node) {
        for (let cur = node.parent; cur; cur = cur.parent) {
            if ((ts.isFunctionDeclaration(cur) || ts.isFunctionExpression(cur) || ts.isArrowFunction(cur) || ts.isMethodDeclaration(cur)) && cur.body) {
                return cur.body;
            }
        }
        return null;
    }

    function checkSqliteConstructorOrCall(node, args) {
        const targetStrings = args[0] ? resolveStrings(args[0]) : [];
        for (const t of targetStrings) {
            if (SQLITE_RW_URI_RE.test(t) || /(?:^|[/\\])(?:state\.vscdb|conversation_summaries\.db)/i.test(t)) {
                flag('TOS-07', node, `forbidden SQLite target or rw URI "${t}"`);
                return;
            }
        }
        const optsNode = args[1] ? unwrapExpr(args[1]) : null;
        if (optsNode && ts.isObjectLiteralExpression(optsNode)) {
            for (const prop of optsNode.properties) {
                if (ts.isPropertyAssignment(prop)) {
                    const name = ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name) ? prop.name.text : '';
                    if (name === 'readOnly' && prop.initializer.kind === ts.SyntaxKind.FalseKeyword) {
                        flag('TOS-07', node, 'SQLite DatabaseSync opened with readOnly: false');
                        return;
                    }
                }
            }
        }
        if (isProductionRuntimeOrInstaller) {
            // Every production DatabaseSync open MUST explicitly pass `{ readOnly: true }`
            let hasExplicitReadOnlyTrue = false;
            if (optsNode && ts.isObjectLiteralExpression(optsNode)) {
                for (const prop of optsNode.properties) {
                    if (ts.isPropertyAssignment(prop)) {
                        const name = ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name) ? prop.name.text : '';
                        if (
                            name === 'readOnly'
                            && (prop.initializer.kind === ts.SyntaxKind.TrueKeyword || prop.initializer.getText(tree) === '!0')
                        ) {
                            hasExplicitReadOnlyTrue = true;
                        }
                    }
                }
            }
            if (!hasExplicitReadOnlyTrue) {
                flag('TOS-07', node, 'SQLite DatabaseSync in production code must pass { readOnly: true }');
            }
        }
    }

    function visit(node) {
        // Track function parameters so local callback params like `fetch` are distinguished from globals
        if (
            ts.isFunctionDeclaration(node)
            || ts.isFunctionExpression(node)
            || ts.isArrowFunction(node)
            || ts.isMethodDeclaration(node)
        ) {
            for (const param of node.parameters) {
                if (ts.isIdentifier(param.name)) {
                    localParams.add(param.name.text);
                }
            }
        }

        // Rule (1): ESM import tracking
        if (ts.isImportDeclaration(node) && ts.isStringLiteralLike(node.moduleSpecifier)) {
            const isTypeOnly = Boolean(node.importClause?.isTypeOnly);
            const mod = isTypeOnly
                ? stripNodePrefix(node.moduleSpecifier.text)
                : checkModuleSpecifier(node.moduleSpecifier.text, node);
            if (!isTypeOnly && node.importClause) {
                if (node.importClause.name) {
                    aliases.set(node.importClause.name.text, mod);
                }
                const bindings = node.importClause.namedBindings;
                if (bindings && ts.isNamespaceImport(bindings)) {
                    aliases.set(bindings.name.text, mod);
                } else if (bindings && ts.isNamedImports(bindings)) {
                    for (const spec of bindings.elements) {
                        if (spec.isTypeOnly) { continue; }
                        const orig = spec.propertyName ? spec.propertyName.text : spec.name.text;
                        aliases.set(spec.name.text, `${mod}.${orig}`);
                    }
                }
            }
        }

        // Rule (1) & (2): Variable declarations (CJS require, dynamic import, createRequire, constants, sets, objects)
        if (ts.isVariableDeclaration(node) && node.initializer) {
            const init = unwrapExpr(node.initializer);

            // `const req = createRequire(...)`
            if (ts.isIdentifier(node.name) && ts.isCallExpression(init)) {
                const initSym = resolveSymbol(init.expression);
                if (initSym === 'module.createRequire' || initSym === 'createRequire') {
                    requireFactories.add(node.name.text);
                }
            }

            // `const fs = require('fs')` / `const { writeFileSync } = require('node:fs')` / `await import('...')`
            const reqMod = extractDynamicModuleRequire(init) ?? extractDynamicImport(init);
            if (reqMod) {
                if (ts.isIdentifier(node.name)) {
                    aliases.set(node.name.text, reqMod);
                } else if (ts.isObjectBindingPattern(node.name)) {
                    bindModuleDestructuring(node.name, reqMod);
                }
            } else if (ts.isObjectBindingPattern(node.name)) {
                const rhsSym = resolveSymbol(init);
                if (rhsSym) {
                    bindModuleDestructuring(node.name, rhsSym);
                }
            } else if (ts.isIdentifier(node.name)) {
                const varName = node.name.text;
                const vals = resolveStrings(init);
                if (vals.length > 0) {
                    stringConsts.set(varName, vals);
                }
                if (ts.isObjectLiteralExpression(init)) {
                    const propMap = new Map();
                    for (const prop of init.properties) {
                        if (ts.isPropertyAssignment(prop)) {
                            const key = ts.isIdentifier(prop.name) || ts.isStringLiteralLike(prop.name)
                                ? prop.name.text
                                : '';
                            if (key) {
                                const pVals = resolveStrings(prop.initializer);
                                if (pVals.length > 0) { propMap.set(key, pVals); }
                            }
                        }
                    }
                    if (propMap.size > 0) {
                        objectConsts.set(varName, propMap);
                    }
                }
                const setVal = resolveStaticStringSet(init);
                if (setVal !== null) {
                    setConsts.set(varName, setVal);
                }
                const sym = resolveSymbol(init);
                if (sym && (ts.isPropertyAccessExpression(init) || ts.isElementAccessExpression(init) || ts.isIdentifier(init))) {
                    aliases.set(varName, sym);
                }

                // Rule (6): Verify `ALLOWED_CDP_METHODS` in `cdp-injector.ts`
                if (varName === 'ALLOWED_CDP_METHODS') {
                    sawAllowedCdpMethodsExport = true;
                    if (setVal === null || setVal.size !== REQUIRED_OVERLAY_CDP_METHODS.length
                        || !REQUIRED_OVERLAY_CDP_METHODS.every(method => setVal.has(method))) {
                        flag('TOS-05', node, `ALLOWED_CDP_METHODS must strictly equal ${JSON.stringify(REQUIRED_OVERLAY_CDP_METHODS)}`);
                    }
                }

                // Rule (5): Verify ConnectRPC endpoint arrays (e.g. PROBE_ENDPOINTS)
                if (varName === 'PROBE_ENDPOINTS' && ts.isArrayLiteralExpression(init)) {
                    for (const el of init.elements) {
                        for (const ep of resolveStrings(el)) {
                            const allowedInProbe = ALLOWED_CONNECT_RPC_METHODS.has(ep)
                                || (file === 'src/discovery.ts' && ep === 'GetUnleashData');
                            if (!allowedInProbe) {
                                flag('TOS-04', el, `unapproved probe ConnectRPC method "${ep}"`);
                            }
                        }
                    }
                }
            }
        }

        // Rule (4): `rejectUnauthorized: false` banned everywhere outside loopback LS modules
        if (ts.isPropertyAssignment(node)) {
            const propName = ts.isIdentifier(node.name) || ts.isStringLiteralLike(node.name)
                ? node.name.text
                : '';
            if (propName === 'rejectUnauthorized') {
                const val = unwrapExpr(node.initializer);
                const isFalse = val?.kind === ts.SyntaxKind.FalseKeyword || val?.getText(tree) === '!1';
                if (isFalse && !LOOPBACK_SELF_SIGNED_TLS_MODULES.has(file)) {
                    flag('TOS-03', node, 'rejectUnauthorized: false is forbidden outside loopback LS RPC client');
                }
            }
        }

        // Rule (7): Check every string/template literal for credential files, Google cloud hosts & ConnectRPC paths
        if (ts.isStringLiteralLike(node)) {
            checkLiteralForRedlines(node.text, node);
        } else if (ts.isTemplateExpression(node)) {
            for (const folded of resolveStrings(node)) {
                checkLiteralForRedlines(folded, node);
            }
        }

        // Rule (4): `process.env` proxy/TLS mutations (direct, bracket/computed, and delete)
        if (
            (ts.isBinaryExpression(node)
                && node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment
                && node.operatorToken.kind <= ts.SyntaxKind.LastAssignment)
            || ts.isDeleteExpression(node)
        ) {
            const target = unwrapExpr(ts.isBinaryExpression(node) ? node.left : node.expression);
            const targetSym = resolveSymbol(target);
            if (targetSym.startsWith('process.env.')) {
                const envKey = targetSym.slice('process.env.'.length);
                if (envKey === '?' || PROXY_AND_TLS_ENV_RE.test(envKey)) {
                    flag('TOS-03', node, `forbidden process.env mutation (${targetSym})`);
                }
            }
        }

        // Rule (6): AST checks on `cdp-overlay-main.ts` (including `.value` reads on inputs/textareas)
        if (file === 'src/client/browser/cdp-overlay-main.ts' && ts.isPropertyAccessExpression(node)) {
            if (node.name.text === 'value') {
                flag('TOS-05', node, 'forbidden .value property access in CDP overlay client');
            }
        }

        // `new WebSocket(...)`, `new DatabaseSync(...)`, `new Function(...)`
        if (ts.isNewExpression(node)) {
            const ctorSym = resolveSymbol(node.expression);
            const ctorMethod = ctorSym.split('.').at(-1) ?? '';
            if (ctorSym === 'Function' || ctorMethod === 'Function') {
                if (file === 'src/client/browser/cdp-overlay-main.ts') {
                    flag('TOS-05', node, 'forbidden new Function() in CDP overlay');
                }
            }
            if (ctorSym === 'WebSocket' || ctorMethod === 'WebSocket') {
                if (!LOOPBACK_NETWORK_MODULES.has(file)) {
                    flag('TOS-04', node, 'WebSocket construction outside allowlisted loopback modules');
                }
            }
            if (ctorMethod === 'DatabaseSync' || ctorSym === 'sqlite.DatabaseSync') {
                checkSqliteConstructorOrCall(node, node.arguments ?? []);
            }
        }

        // Call expressions: Rules (1), (2), (3), (4), (5), (7), (8)
        if (ts.isCallExpression(node)) {
            // Ensure standalone `require('...')` / `import('...')` calls without variable assignment are audited too
            extractDynamicModuleRequire(node);
            extractDynamicImport(node);

            const calleeExpr = unwrapExpr(node.expression);
            const callee = resolveSymbol(calleeExpr);
            const parts = callee.split('.');
            const method = parts.at(-1) ?? '';
            const receiver = parts.length > 1 ? parts.slice(0, -1).join('.') : '';
            const args = node.arguments;

            // Folded string inspection on call arguments (catches `['app','asar'].join('.')` even in nested calls)
            for (const arg of args) {
                for (const folded of resolveStrings(arg)) {
                    checkLiteralForRedlines(folded, arg);
                }
            }

            // Rule (1): Ban `process.binding` & `process.dlopen`
            if (callee === 'process.binding' || callee === 'process.dlopen') {
                flag('TOS-01', node, `forbidden native process hook "${callee}"`);
            }

            // Rule (2): SQLite `DatabaseSync(...)` call or `url.searchParams.set('mode', 'rw'|'rwc')`
            if (method === 'DatabaseSync' || callee === 'sqlite.DatabaseSync') {
                checkSqliteConstructorOrCall(node, args);
            }
            if (method === 'set' && args.length >= 2) {
                const k = resolveStrings(args[0])[0];
                const v = resolveStrings(args[1])[0];
                if (k === 'mode' && (v === 'rw' || v === 'rwc')) {
                    flag('TOS-07', node, `forbidden SQLite URI searchParams mode="${v}"`);
                }
            }

            // Rule (2): File-system write / chmod / unlink / rename / open('w'|'a'|'+') checks
            const isFsOpenWrite =
                (method === 'open' || method === 'openSync')
                && (receiver === '' || receiver === 'fs' || receiver.endsWith('.fs'))
                && args.length >= 2
                && resolveStrings(args[1]).some(mode => /[wa+]/.test(mode));

            const isFsMutator =
                FS_WRITE_METHODS.has(method)
                && (
                    receiver === ''
                    || receiver === 'fs'
                    || receiver.endsWith('.fs')
                    || ts.isCallExpression(ts.isPropertyAccessExpression(calleeExpr) ? unwrapExpr(calleeExpr.expression) : calleeExpr)
                );

            if (isFsOpenWrite || isFsMutator) {
                const targetArgs = /^rename|^cp|^copyFile/.test(method)
                    ? [args[0], args[1]].filter(Boolean)
                    : [args[0]].filter(Boolean);
                for (const tArg of targetArgs) {
                    for (const resolvedPath of resolveStrings(tArg)) {
                        if (isProtectedWriteTarget(resolvedPath, node)) {
                            const rule = /config\.json$/i.test(resolvedPath)
                                ? 'TOS-09'
                                : /\.(?:vscdb|db)/i.test(resolvedPath)
                                    ? 'TOS-07'
                                    : 'TOS-01';
                            flag(rule, node, `forbidden write/mutation target "${resolvedPath}"`);
                        }
                    }
                }
            }

            // Rule (3): `process.kill` / `.kill()` & `child_process` execution
            if (method === 'kill') {
                const isLivenessProbe = callee === 'process.kill' && args[1]?.getText(tree).trim() === '0';
                const isTrustedHarnessCleanup = trustedChildCleanupFile && callee === 'child.kill' && fileContainsChildCleanup(node);
                if (!isLivenessProbe && !isTrustedHarnessCleanup) {
                    flag('TOS-02', node, `forbidden kill invocation "${callee}"`);
                }
            }

            const isBareOrChildProcExec =
                CHILD_PROCESS_EXEC_METHODS.has(method)
                && (
                    receiver === 'child_process'
                    || (receiver === '' && ts.isIdentifier(calleeExpr) && !localParams.has(calleeExpr.text))
                );
            if (isBareOrChildProcExec) {
                inspectChildProcessCommand(method, args, node);
            }

            // Rule (4): MITM server ban & `Object.assign(process.env, ...)` / `Reflect.set(process.env, ...)` ban
            if (callee === 'tls.createServer') {
                flag('TOS-03', node, 'forbidden tls.createServer MITM server');
            }
            if (
                (callee === 'Object.assign' || callee === 'Object.defineProperty' || callee === 'Object.defineProperties' || callee === 'Reflect.set' || callee === 'Reflect.deleteProperty')
                && args.length >= 1
                && resolveSymbol(args[0]) === 'process.env'
            ) {
                flag('TOS-03', node, `forbidden ${callee}(process.env, ...) mutation`);
            }

            // Rule (4): Positive outbound network call-site module allowlist + URL host validation
            const isGlobalFetchCall =
                callee === 'fetch'
                && !(ts.isIdentifier(calleeExpr) && localParams.has(calleeExpr.text));
            const isWindowOrSidecarFetch = callee === 'window.fetch' || callee === 'sidecarApi.fetch';
            const isNodeNetCall =
                ((receiver === 'http' || receiver === 'https') && (method === 'request' || method === 'get'))
                || (receiver === 'http2' && method === 'connect')
                || ((receiver === 'net' || receiver === 'tls') && (method === 'connect' || method === 'createConnection'));

            if (isGlobalFetchCall || isWindowOrSidecarFetch || isNodeNetCall) {
                const allowedInModule =
                    LOOPBACK_NETWORK_MODULES.has(file)
                    || RELEASE_HTTPS_NETWORK_MODULES.has(file);
                if (!allowedInModule) {
                    flag('TOS-04', node, `outbound network call "${callee}" outside allowlisted network modules`);
                }
                if (args[0]) {
                    for (const urlText of resolveStrings(args[0])) {
                        if (/^https?:\/\//i.test(urlText) && !urlText.includes('*')) {
                            try {
                                const parsed = new URL(urlText);
                                const host = parsed.hostname.toLowerCase();
                                const isLoopback = host === '127.0.0.1' || host === '::1' || host === '[::1]' || host === 'localhost';
                                const isReleaseHost =
                                    parsed.protocol === 'https:'
                                    && (parsed.port === '' || parsed.port === '443')
                                    && ALLOWED_RELEASE_HOSTS.includes(host)
                                    && RELEASE_HTTPS_NETWORK_MODULES.has(file);
                                if (!isLoopback && !isReleaseHost) {
                                    flag('TOS-04', node, `unapproved outbound network host "${host}"`);
                                }
                            } catch {
                                // Partially interpolated template; host verified by runtime validator
                            }
                        }
                    }
                }
            }

            // Rule (5): Positive ConnectRPC method allowlist on `rpcCall(ls, endpoint, ...)` & `rpcStreamFirstFrame(ls, endpoint, ...)`
            if ((method === 'rpcCall' || method === 'rpcStreamFirstFrame') && args.length >= 2) {
                const endpoints = resolveStrings(args[1]);
                for (const ep of endpoints) {
                    if (ep && !ep.includes('*') && !ALLOWED_CONNECT_RPC_METHODS.has(ep)) {
                        flag('TOS-04', node, `unapproved ConnectRPC endpoint "${ep}"`);
                    }
                }
            }

            // Rule (8): Explicit loopback `'127.0.0.1'` host binding on `.listen(...)` in `src/app/` and `app-plugin/`
            if (method === 'listen' && (file.startsWith('src/app/') || file.startsWith('app-plugin/'))) {
                const nonCallbackArgs = args.filter(a => {
                    const u = unwrapExpr(a);
                    return !ts.isArrowFunction(u) && !ts.isFunctionExpression(u);
                });
                if (nonCallbackArgs.length < 2 || !isLoopbackListenHostVerified(nonCallbackArgs[1])) {
                    flag('TOS-08', node, '.listen() in src/app/ or app-plugin/ must explicitly bind to 127.0.0.1 loopback');
                }
            }
        }

        ts.forEachChild(node, visit);
    }

    visit(tree);

    // Rule (6): Enforce presence of `ALLOWED_CDP_METHODS` in `src/app/cdp-injector.ts`
    if (file === 'src/app/cdp-injector.ts' && !sawAllowedCdpMethodsExport) {
        violations.push(`TOS-05 ${file}:1 (missing ALLOWED_CDP_METHODS export)`);
    }

    // Rule (6): Raw & compiled CDP overlay token scan
    if (
        file === 'src/client/browser/cdp-overlay-main.ts'
        || file === 'dist-stage/client/cdp-overlay-client.js'
    ) {
        const strippedComments = stripJsCommentsPreserveStrings(source);
        for (const check of FORBIDDEN_CDP_OVERLAY_TOKEN_CHECKS) {
            if (check.re.test(strippedComments)) {
                violations.push(`TOS-05 ${file}:1 (forbidden CDP overlay construct: ${check.label})`);
            }
        }
    }

    return violations;
}

/** Backward-compatible parameter order `(source, file)` used by legacy Phase 0 callers. */
export function auditTos(sourceText, filePath) {
    return auditSourceText(filePath, sourceText);
}

function stripJsCommentsPreserveStrings(code) {
    const sf = ts.createSourceFile('overlay.js', code, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS);
    const printer = ts.createPrinter({ removeComments: true });
    return printer.printFile(sf);
}

function walkFiles(baseDir, relDir) {
    const abs = join(baseDir, relDir);
    if (!existsSync(abs)) { return []; }
    const st = lstatSync(abs);
    if (st.isFile()) { return [relDir.replace(/\\/g, '/')]; }
    if (!st.isDirectory()) { return []; }
    return readdirSync(abs)
        .sort()
        .filter(name => name !== '.DS_Store')
        .flatMap(name => walkFiles(baseDir, `${relDir}/${name}`));
}

function compileFreshBundleInMemory(repoRoot, entryRel, platform, format) {
    const res = esbuild.buildSync({
        entryPoints: [join(repoRoot, entryRel)],
        bundle: true,
        write: false,
        platform,
        format,
        target: platform === 'browser' ? ['es2022', 'chrome120'] : 'node20',
        minify: true,
        legalComments: 'none',
        charset: 'utf8',
        external: platform === 'node' ? ['vscode', 'node:sqlite'] : [],
    });
    return res.outputFiles[0]?.text ?? '';
}

function loadGeneratedOrFreshBundle(repoRoot, artifactRel, entryRel, platform, format) {
    const artifactAbs = join(repoRoot, artifactRel);
    const entryAbs = join(repoRoot, entryRel);
    if (existsSync(artifactAbs) && existsSync(entryAbs)) {
        const artMtime = statSync(artifactAbs).mtimeMs;
        const entryMtime = statSync(entryAbs).mtimeMs;
        // Also check src/core mtime in case an imported src/core module changed more recently than the artifact
        let newestCoreMtime = entryMtime;
        const coreDir = join(repoRoot, 'src', 'core');
        if (existsSync(coreDir)) {
            for (const name of readdirSync(coreDir)) {
                if (name.endsWith('.ts')) {
                    newestCoreMtime = Math.max(newestCoreMtime, statSync(join(coreDir, name)).mtimeMs);
                }
            }
        }
        if (artMtime >= newestCoreMtime) {
            return readFileSync(artifactAbs, 'utf8');
        }
    }
    if (existsSync(entryAbs)) {
        return compileFreshBundleInMemory(repoRoot, entryRel, platform, format);
    }
    return existsSync(artifactAbs) ? readFileSync(artifactAbs, 'utf8') : '';
}

/**
 * Run the full repository 10-rule ToS static AST & compiled-bundle audit.
 */
export function runRepositoryTosAudit(repoRoot = REPO_ROOT) {
    const violations = [];
    const scannedFiles = [];

    // Rule (9): Zero runtime npm dependencies in package.json
    const pkgPath = join(repoRoot, 'package.json');
    if (existsSync(pkgPath)) {
        const pkg = JSON.parse(readFileSync(pkgPath, 'utf8').replace(/^\uFEFF/, ''));
        if (Object.keys(pkg.dependencies ?? {}).length > 0 || Object.keys(pkg.optionalDependencies ?? {}).length > 0) {
            violations.push('TOS-11 package.json:1 (runtime npm dependencies are forbidden)');
        }
    }

    const generatedBundles = new Map([
        ['scripts/install-app-plugin.mjs', { entry: 'src/cli/install-app-plugin-entry.ts', platform: 'node', format: 'esm' }],
        ['app-plugin/bin/agy-statusline.mjs', { entry: 'src/cli/agy-statusline-entry.ts', platform: 'node', format: 'esm' }],
    ]);

    const candidateFiles = ['src', 'app-plugin', 'scripts']
        .flatMap(dir => walkFiles(repoRoot, dir))
        .filter(rel =>
            /\.[cm]?[jt]s$/.test(rel)
            && !rel.endsWith('.d.ts')
            && rel !== 'src/client/generated/client-bundles.generated.ts'
            && rel !== 'scripts/gate-tos-audit.mjs',
        );

    for (const rel of candidateFiles) {
        scannedFiles.push(rel);
        const genSpec = generatedBundles.get(rel);
        const text = genSpec
            ? loadGeneratedOrFreshBundle(repoRoot, rel, genSpec.entry, genSpec.platform, genSpec.format)
            : readFileSync(join(repoRoot, rel), 'utf8');
        violations.push(...auditSourceText(rel, text));
    }

    // Rule (6) & (10): Always audit the compiled CDP overlay client bundle too
    const cdpBundleText = loadGeneratedOrFreshBundle(
        repoRoot,
        'dist-stage/client/cdp-overlay-client.js',
        'src/client/browser/cdp-overlay-main.ts',
        'browser',
        'iife',
    );
    if (cdpBundleText) {
        scannedFiles.push('dist-stage/client/cdp-overlay-client.js');
        violations.push(...auditSourceText('dist-stage/client/cdp-overlay-client.js', cdpBundleText));
    }

    return {
        ok: violations.length === 0,
        scannedCount: scannedFiles.length,
        scannedFiles,
        violations,
    };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
    const report = runRepositoryTosAudit(REPO_ROOT);
    if (!report.ok) {
        console.error(`[gate-tos-audit] FAILED with ${report.violations.length} violation(s):`);
        for (const v of report.violations) {
            console.error(`  - ${v}`);
        }
        process.exitCode = 1;
    } else {
        console.log(`[gate-tos-audit] PASSED (0 ToS violations across ${report.scannedCount} source & bundle targets).`);
    }
}
