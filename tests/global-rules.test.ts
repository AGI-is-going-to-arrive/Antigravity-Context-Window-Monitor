import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import {
    DEFAULT_GLOBAL_RULES_TEMPLATE,
    GLOBAL_RULES_CANDIDATE_PATHS,
    GLOBAL_RULES_FILE_NAME,
    GLOBAL_RULES_MAX_BYTES,
    getGlobalRulesDir,
    getGlobalRulesPath,
    getMaskedGlobalRulesPath,
    listGlobalRulesCandidates,
    readGlobalRulesStatus,
    resolveGlobalRulesRelativePath,
    validateGlobalRulesRevealTarget,
    writeGlobalRulesFile,
} from '../src/global-rules';
import { buildSettingsContent } from '../src/webview-settings-tab';
import {
    createSidecarRuntimeProvider,
    type SidecarDocumentParams,
    type SidecarRuntimeProvider,
} from '../src/app/sidecar-runtime';
import {
    createSidecarHandler,
    isCommandAllowedForScope,
    SDK_ONLY_ACTION_COMMANDS,
} from '../src/app/sidecar-server';

describe('global-rules manager', () => {
    const tmpDirs: string[] = [];
    const providers: SidecarRuntimeProvider[] = [];

    function makeTmpHome(prefix = 'acm-global-rules-'): string {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
        tmpDirs.push(dir);
        return dir;
    }

    afterEach(async () => {
        while (providers.length > 0) {
            const p = providers.pop()!;
            await p.dispose().catch(() => {});
        }
        while (tmpDirs.length > 0) {
            const d = tmpDirs.pop()!;
            fs.rmSync(d, { recursive: true, force: true });
        }
    });

    it('uses a strict 200 KiB cap and resolves ~/.gemini/GEMINI.md', () => {
        const home = makeTmpHome();
        expect(GLOBAL_RULES_MAX_BYTES).toBe(200 * 1024);
        expect(GLOBAL_RULES_FILE_NAME).toBe('GEMINI.md');
        expect(getGlobalRulesDir(home)).toBe(path.join(home, '.gemini'));
        expect(getGlobalRulesPath(home)).toBe(path.join(home, '.gemini', 'GEMINI.md'));
    });

    it('reports missing file cleanly without creating directories', () => {
        const home = makeTmpHome();
        const st = readGlobalRulesStatus({ homedir: home });
        expect(st).toEqual({
            path: path.join(home, '.gemini', 'GEMINI.md'),
            exists: false,
            sizeBytes: 0,
            content: '',
            tooLarge: false,
        });
        expect(fs.existsSync(path.join(home, '.gemini'))).toBe(false);
    });

    it('detects existing rules in all four locations with a deterministic editor order', () => {
        const home = makeTmpHome();
        const geminiDir = getGlobalRulesDir(home);
        fs.mkdirSync(path.join(geminiDir, 'config'), { recursive: true });
        for (const relative of ['GEMINI.md', 'AGENTS.md', 'config/GEMINI.md', 'config/AGENTS.md']) {
            const target = path.join(geminiDir, relative);
            fs.writeFileSync(target, relative, 'utf8');
            expect(readGlobalRulesStatus({ homedir: home })).toMatchObject({ path: target, content: relative, exists: true });
            expect(validateGlobalRulesRevealTarget({ homedir: home })).toMatchObject({ ok: true, rulesPath: target, isDirectory: false });
        }
        expect(getMaskedGlobalRulesPath('C:\\Users\\Someone\\.gemini\\config\\AGENTS.md')).toBe('~/.gemini/config/AGENTS.md');
    });

    it('uses the existing unified config directory to reveal and create a new AGENTS.md', () => {
        const home = makeTmpHome();
        const configDir = path.join(getGlobalRulesDir(home), 'config');
        const target = path.join(configDir, 'AGENTS.md');
        fs.mkdirSync(configDir, { recursive: true });
        expect(readGlobalRulesStatus({ homedir: home })).toMatchObject({ path: target, exists: false });
        expect(validateGlobalRulesRevealTarget({ homedir: home })).toMatchObject({
            resolvedPath: fs.realpathSync.native(configDir), isDirectory: true, exists: false,
        });
        const pathAlias = '~/.gemini/config/AGENTS.md';
        const saved = writeGlobalRulesFile('# 中文 Rules', home, { createOnly: true, expectedPath: pathAlias });
        expect(saved).toMatchObject({ path: target, sizeBytes: Buffer.byteLength('# 中文 Rules') });
        expect(() => writeGlobalRulesFile('conflict', home, { createOnly: true, expectedPath: pathAlias })).toThrow(/already exists/);
        expect(fs.readFileSync(target, 'utf8')).toBe('# 中文 Rules');
        expect(fs.readdirSync(configDir)).toEqual(['AGENTS.md']);
    });

    it('rejects stale edits and stale creation when the detected rules path or existence changes', () => {
        const home = makeTmpHome();
        const legacy = getGlobalRulesPath(home);
        const legacyAlias = '~/.gemini/GEMINI.md';
        const configDir = path.join(getGlobalRulesDir(home), 'config');
        fs.mkdirSync(configDir, { recursive: true });
        expect(() => writeGlobalRulesFile('stale draft', home, { createOnly: true, expectedPath: legacyAlias })).toThrow(/target changed/);
        expect(fs.readdirSync(configDir)).toEqual([]);
        fs.writeFileSync(legacy, 'legacy');
        const target = path.join(configDir, 'AGENTS.md');
        fs.writeFileSync(target, 'new rule');
        expect(() => writeGlobalRulesFile('stale edit', home, { expectedPath: legacyAlias })).toThrow(/target changed/);
        expect(validateGlobalRulesRevealTarget({ homedir: home, expectedPath: legacyAlias })).toMatchObject({ ok: false, statusCode: 409, errorCode: 'TARGET_CHANGED' });
        expect(fs.readFileSync(target, 'utf8')).toBe('new rule');
        expect(fs.readFileSync(legacy, 'utf8')).toBe('legacy');
        fs.unlinkSync(target);
        fs.unlinkSync(legacy);
        expect(() => writeGlobalRulesFile('stale edit', home, { expectedPath: '~/.gemini/config/AGENTS.md' })).toThrow(/target changed/);
        expect(fs.readdirSync(configDir)).toEqual([]);
    });

    it('reports a non-file priority candidate instead of editing a different rules file', () => {
        const home = makeTmpHome();
        const geminiDir = getGlobalRulesDir(home);
        const preferred = path.join(geminiDir, 'config', 'AGENTS.md');
        fs.mkdirSync(preferred, { recursive: true });
        fs.writeFileSync(path.join(geminiDir, 'GEMINI.md'), 'legacy');
        expect(readGlobalRulesStatus({ homedir: home })).toMatchObject({ path: preferred, error: 'NOT_FILE', exists: false });
        expect(validateGlobalRulesRevealTarget({ homedir: home })).toMatchObject({ ok: false, errorCode: 'NOT_FILE' });
        expect(() => writeGlobalRulesFile('update', home)).toThrow(/not a regular file/);
    });

    it('writes atomically, creates ~/.gemini, reads round-trip, and leaves no temp files', () => {
        const home = makeTmpHome();
        const body = '# Global Rules\n\n- 中文规则测试 $& $$ $1\n- Keep diffs small.\n';
        const written = writeGlobalRulesFile(body, home);
        expect(written.exists).toBe(true);
        expect(written.tooLarge).toBe(false);
        expect(written.sizeBytes).toBe(Buffer.byteLength(body, 'utf8'));
        expect(written.content).toBe(body);

        const files = fs.readdirSync(path.join(home, '.gemini'));
        expect(files).toEqual(['GEMINI.md']);

        const full = readGlobalRulesStatus({ homedir: home, includeContent: true });
        expect(full.exists).toBe(true);
        expect(full.content).toBe(body);
        expect(full.sizeBytes).toBe(Buffer.byteLength(body, 'utf8'));

        const metaOnly = readGlobalRulesStatus({ homedir: home, includeContent: false });
        expect(metaOnly.exists).toBe(true);
        expect(metaOnly.sizeBytes).toBe(Buffer.byteLength(body, 'utf8'));
        expect(metaOnly.content).toBe('');
    });

    it('rejects oversized writes BEFORE mutating disk and flags oversized files on read', () => {
        const home = makeTmpHome();
        const oversize = '中'.repeat(Math.ceil((GLOBAL_RULES_MAX_BYTES + 30) / 3));
        expect(Buffer.byteLength(oversize, 'utf8')).toBeGreaterThan(GLOBAL_RULES_MAX_BYTES);

        // Missing dir must NOT be created when write is rejected
        expect(() => writeGlobalRulesFile(oversize, home)).toThrow(/too large/i);
        expect(fs.existsSync(path.join(home, '.gemini'))).toBe(false);

        // Existing content must stay intact on rejected oversize write
        writeGlobalRulesFile('initial safe rules', home);
        expect(() => writeGlobalRulesFile(oversize, home)).toThrow(/too large/i);
        expect(readGlobalRulesStatus({ homedir: home }).content).toBe('initial safe rules');

        // Direct oversized file on disk -> tooLarge: true and empty content
        const rulesPath = getGlobalRulesPath(home);
        fs.writeFileSync(rulesPath, 'x'.repeat(GLOBAL_RULES_MAX_BYTES + 128), 'utf8');
        const st = readGlobalRulesStatus({ homedir: home, includeContent: true });
        expect(st.exists).toBe(true);
        expect(st.tooLarge).toBe(true);
        expect(st.content).toBe('');
        expect(st.sizeBytes).toBe(GLOBAL_RULES_MAX_BYTES + 128);
    });

    it('rejects escaping symlinks, dangling symlinks, and non-file targets on read/write/reveal', () => {
        const home = makeTmpHome();
        const outsideDir = makeTmpHome('acm-outside-');
        const secretFile = path.join(outsideDir, 'secret.txt');
        fs.writeFileSync(secretFile, 'TOP_SECRET_DATA', 'utf8');

        const geminiDir = getGlobalRulesDir(home);
        fs.mkdirSync(geminiDir, { recursive: true });
        const rulesPath = getGlobalRulesPath(home);

        // Windows may disallow file symlinks. Directory junctions still exercise the
        // reparse-point guard on that host without requesting elevated privileges.
        function link(file: string, directory: string) {
            try {
                fs.symlinkSync(file, rulesPath);
            } catch (error) {
                const code = (error as NodeJS.ErrnoException).code;
                if (process.platform !== 'win32' || (code !== 'EPERM' && code !== 'EACCES')) { throw error; }
                fs.symlinkSync(directory, rulesPath, 'junction');
            }
        }
        link(secretFile, outsideDir);
        const readEsc = readGlobalRulesStatus({ homedir: home, includeContent: true });
        expect(readEsc.exists).toBe(false);
        expect(readEsc.content).toBe('');
        expect(readEsc.error).toBe('SYMLINK_ESCAPE');

        expect(() => writeGlobalRulesFile('overwrite attempt', home)).toThrow(/symlink/i);
        expect(fs.readFileSync(secretFile, 'utf8')).toBe('TOP_SECRET_DATA');

        const revEsc = validateGlobalRulesRevealTarget({ homedir: home });
        expect(revEsc.ok).toBe(false);
        expect(revEsc.statusCode).toBe(403);

        // 2. Broken / dangling symlink
        fs.unlinkSync(rulesPath);
        link(path.join(outsideDir, 'nonexistent.md'), path.join(outsideDir, 'missing'));
        expect(readGlobalRulesStatus({ homedir: home }).error).toBe('SYMLINK_ESCAPE');
        expect(() => writeGlobalRulesFile('dangling write', home)).toThrow(/symlink/i);
        expect(validateGlobalRulesRevealTarget({ homedir: home }).statusCode).toBe(403);

        // 3. ANY symlink at GEMINI.md (even pointing to a sibling inside ~/.gemini/ like config.json) is REJECTED
        fs.unlinkSync(rulesPath);
        const inDirTarget = path.join(geminiDir, 'config.json');
        fs.writeFileSync(inDirTarget, '{"secret":"token"}', 'utf8');
        const siblingDir = path.join(geminiDir, 'sibling');
        fs.mkdirSync(siblingDir);
        link(inDirTarget, siblingDir);
        const inDirStatus = readGlobalRulesStatus({ homedir: home, includeContent: true });
        expect(inDirStatus.exists).toBe(false);
        expect(inDirStatus.content).toBe('');
        expect(inDirStatus.error).toBe('SYMLINK_ESCAPE');
        expect(() => writeGlobalRulesFile('overwrite sibling', home)).toThrow(/symlink/i);
        expect(fs.readFileSync(inDirTarget, 'utf8')).toBe('{"secret":"token"}');
        const inDirReveal = validateGlobalRulesRevealTarget({ homedir: home });
        expect(inDirReveal.ok).toBe(false);
        expect(inDirReveal.statusCode).toBe(403);

        // 4. Directory at GEMINI.md is rejected
        fs.unlinkSync(rulesPath);
        fs.mkdirSync(rulesPath);
        expect(readGlobalRulesStatus({ homedir: home }).exists).toBe(false);
        expect(() => writeGlobalRulesFile('dir target', home)).toThrow(/regular file/i);
        expect(validateGlobalRulesRevealTarget({ homedir: home }).statusCode).toBe(403);
    });

    it('validateGlobalRulesRevealTarget allows ~/.gemini/ ONLY when GEMINI.md is missing', () => {
        const home = makeTmpHome();
        // Neither ~/.gemini nor GEMINI.md exists -> 404
        const missingDir = validateGlobalRulesRevealTarget({ homedir: home });
        expect(missingDir.ok).toBe(false);
        expect(missingDir.statusCode).toBe(404);

        // ~/.gemini exists, GEMINI.md missing -> allows directory reveal
        const geminiDir = getGlobalRulesDir(home);
        fs.mkdirSync(geminiDir, { recursive: true });
        const dirOnly = validateGlobalRulesRevealTarget({ homedir: home });
        expect(dirOnly.ok).toBe(true);
        expect(dirOnly.isDirectory).toBe(true);
        expect(dirOnly.exists).toBe(false);
        expect(dirOnly.resolvedPath).toBe(fs.realpathSync.native(geminiDir));

        // GEMINI.md exists -> reveals file directly
        writeGlobalRulesFile('# Rules\n', home);
        const fileTarget = validateGlobalRulesRevealTarget({ homedir: home });
        expect(fileTarget.ok).toBe(true);
        expect(fileTarget.isDirectory).toBe(false);
        expect(fileTarget.exists).toBe(true);
        expect(fileTarget.resolvedPath).toBe(fs.realpathSync.native(getGlobalRulesPath(home)));
    });

    it('enforces SDK-only scope & privacy-safe metadata contract in Sidecar runtime', async () => {
        for (const cmd of ['readGlobalRulesFile', 'saveGlobalRulesFile', 'openGlobalRulesFile', 'revealGlobalRulesFile'] as const) {
            expect(SDK_ONLY_ACTION_COMMANDS.has(cmd)).toBe(true);
            expect(isCommandAllowedForScope('standalone', cmd)).toBe(false);
            expect(isCommandAllowedForScope('sdk', cmd)).toBe(true);
        }

        const home = makeTmpHome();
        const statePath = path.join(home, 'state-v1.json');
        const revealed: Array<{ target: string; isDir: boolean }> = [];
        const opened: string[] = [];
        let capturedDocParams: SidecarDocumentParams | null = null;

        const configDir = path.join(getGlobalRulesDir(home), 'config');
        fs.mkdirSync(configDir, { recursive: true });
        const maskedPath = '~/.gemini/config/AGENTS.md';
        writeGlobalRulesFile('PRIVATE_GEMINI_RULES_SECRET_LINE', home, { createOnly: true, expectedPath: maskedPath });

        const provider = createSidecarRuntimeProvider({
            statePath,
            autoStart: false,
            disableCliScan: true,
            enableAutoUpdateCheck: false,
            renderDocument: (params) => {
                capturedDocParams = params;
                return '<html><body>ok</body></html>';
            },
            deps: {
                homedir: () => home,
                discoverLS: async () => null,
                revealInOs: async (target, isDir) => { revealed.push({ target, isDir }); },
                openFileInOs: async (target) => { opened.push(target); },
            },
        });
        providers.push(provider);
        const handler = createSidecarHandler(provider, { isSidecarEnv: true });
        const panel = { authScope: 'sdk' as const, subject: { verifiedPrincipalId: 'fixture', sessionId: 'rules-session', boundWindowId: 'win-gr' } };
        const action = async (payload: Record<string, unknown>) => {
            const { body, status } = await handler.handleActionPayload(payload, panel);
            return { ...body, statusCode: status };
        };
        const target = path.join(configDir, 'AGENTS.md');

        // Initial render & snapshot MUST pass metadata-only (NEVER leak private file content!)
        expect((await handler.renderPage('aux', '/', panel.subject, panel.authScope)).status).toBe(200);
        expect(capturedDocParams).not.toBeNull();
        expect(capturedDocParams!.globalRules).toMatchObject({
            path: maskedPath,
            maskedPath,
            exists: true,
            tooLarge: false,
            content: '',
        });
        const snap = await handler.handleSnapshotQuery({ viewMode: 'aux' }, undefined, panel);
        expect(snap.body).toMatchObject({ unchanged: false, snapshot: { data: { globalRules: {
            path: maskedPath,
            exists: true,
            content: '',
        } } } });
        expect(JSON.stringify(snap)).not.toContain('PRIVATE_GEMINI_RULES_SECRET_LINE');
        expect(JSON.stringify(snap)).not.toContain(home);

        // Explicit readGlobalRulesFile loads content on demand (redacting path while masked)
        for (const command of ['readGlobalRulesFile', 'saveGlobalRulesFile', 'openGlobalRulesFile', 'revealGlobalRulesFile']) {
            for (const context of [{ authScope: 'sdk' as const }, { ...panel, authScope: 'standalone' as const }]) {
                const denied = await handler.handleActionPayload({ command, expectedRulesPath: maskedPath, content: 'unauthorized' }, context);
                expect(denied).toMatchObject({ status: 403, body: { ok: false } });
                expect(JSON.stringify(denied)).not.toContain('PRIVATE_GEMINI_RULES_SECRET_LINE');
            }
        }
        expect([opened, revealed]).toEqual([[], []]);
        expect(fs.readFileSync(target, 'utf8')).toBe('PRIVATE_GEMINI_RULES_SECRET_LINE');
        const readRes = await action({ command: 'readGlobalRulesFile' });
        expect(readRes.ok).toBe(true);
        expect(readRes.result).toMatchObject({
            path: maskedPath,
            exists: true,
            content: 'PRIVATE_GEMINI_RULES_SECRET_LINE',
        });
        expect(readRes.messages?.[0]).toMatchObject({
            command: 'globalRulesFileContent',
            ok: true,
            content: 'PRIVATE_GEMINI_RULES_SECRET_LINE',
        });

        // Oversized save rejected with 413
        const bigRes = await action({
            command: 'saveGlobalRulesFile',
            content: 'a'.repeat(GLOBAL_RULES_MAX_BYTES + 10),
        });
        expect(bigRes.ok).toBe(false);
        expect(bigRes.statusCode).toBe(413);

        const staleRes = await action({
            command: 'saveGlobalRulesFile', expectedRulesPath: '~/.gemini/GEMINI.md', content: 'stale edit',
        });
        expect(staleRes.statusCode).toBe(409);
        expect(staleRes.result).toMatchObject({ errorCode: 'TARGET_CHANGED', path: maskedPath });
        expect(fs.readFileSync(target, 'utf8')).toBe('PRIVATE_GEMINI_RULES_SECRET_LINE');

        // Valid save commits atomically
        const saveRes = await action({
            command: 'saveGlobalRulesFile',
            expectedRulesPath: maskedPath,
            content: '# Updated Rules\n',
        });
        expect(saveRes.ok).toBe(true);
        expect(fs.readFileSync(target, 'utf8')).toBe('# Updated Rules\n');
        expect(saveRes.messages?.[0]).toMatchObject({
            command: 'globalRulesSaveResult',
            ok: true,
            path: maskedPath,
            exists: true,
            content: '',
        });

        // Reveal existing file
        const revealRes = await action({ command: 'revealGlobalRulesFile', expectedRulesPath: maskedPath });
        expect(revealRes.ok).toBe(true);
        expect(revealRes.result).toMatchObject({ path: maskedPath, revealed: maskedPath });
        expect(revealed).toHaveLength(1);
        expect(revealed[0].isDir).toBe(false);
        expect(revealed[0].target).toBe(fs.realpathSync.native(target));

        // Remove GEMINI.md -> openGlobalRulesFile creates starter template & opens it
        fs.unlinkSync(target);
        const revealDirRes = await action({ command: 'revealGlobalRulesFile', expectedRulesPath: maskedPath });
        expect(revealDirRes.ok).toBe(true);
        expect(revealDirRes.result).toMatchObject({ path: maskedPath, revealed: '~/.gemini/config/' });
        expect(revealed[1]).toEqual({
            target: fs.realpathSync.native(configDir),
            isDir: true,
        });

        const openRes = await action({ command: 'openGlobalRulesFile', windowId: 'win-gr', expectedRulesPath: maskedPath });
        expect(openRes.ok).toBe(true);
        expect((openRes.result as { ok?: boolean }).ok).toBe(true);
        expect(fs.readFileSync(target, 'utf8')).toBe(DEFAULT_GLOBAL_RULES_TEMPLATE);
        expect(opened).toEqual([fs.realpathSync.native(target)]);

        // Unmask explicit window reveals real path on read (while missing windowId stays fail-closed masked!)
        expect(await action({ command: 'setPrivacyMask', windowId: 'win-gr', masked: false })).toMatchObject({ ok: true, statusCode: 200 });
        const unmaskedRead = await action({ command: 'readGlobalRulesFile', windowId: 'win-gr' });
        expect(unmaskedRead.ok).toBe(true);
        expect((unmaskedRead.result as { path: string }).path).toBe(target);
        expect(await handler.handleActionPayload({ command: 'readGlobalRulesFile' })).toMatchObject({ status: 403, body: { ok: false } });
        const noWinRead = await provider.handleAction({ command: 'readGlobalRulesFile' });
        expect(noWinRead.ok).toBe(true);
        expect((noWinRead.result as { path: string }).path).toBe(maskedPath);
    });

    it('enforces 4-path selector, EREADONLY <repo>/AGENTS.md guard, EBLANKSAVE Blank-Save Guard, ECONFLICT mtime/sha256 concurrency check, and HTML-escaped &lt;repo&gt;', () => {
        const home = makeTmpHome();
        expect(GLOBAL_RULES_CANDIDATE_PATHS).toEqual([
            '~/.gemini/config/AGENTS.md',
            '~/.gemini/config/GEMINI.md',
            '~/.gemini/AGENTS.md',
            '~/.gemini/GEMINI.md',
        ]);
        expect(resolveGlobalRulesRelativePath('r:0')).toBe('config/AGENTS.md');
        expect(resolveGlobalRulesRelativePath('r:1')).toBe('config/GEMINI.md');
        expect(resolveGlobalRulesRelativePath('r:2')).toBe('AGENTS.md');
        expect(resolveGlobalRulesRelativePath('r:3')).toBe('GEMINI.md');
        expect(() => resolveGlobalRulesRelativePath('r:repo')).toThrow(/read-only/i);
        expect(() => resolveGlobalRulesRelativePath('<repo>/AGENTS.md')).toThrow(/read-only/i);

        // 1. Blank-Save Guard blocks accidental blank wipe with EBLANKSAVE unless confirmBlank: true
        const written = writeGlobalRulesFile('# Initial Rules\n', home, {
            targetRelativePath: 'r:0',
            guardBlankSave: true,
            includeMetadata: true,
        });
        expect(written.selectedHandle).toBe('r:0');
        expect(written.contentSha256).toMatch(/^[0-9a-f]{64}$/);
        expect(typeof written.mtimeMs).toBe('number');

        expect(() => writeGlobalRulesFile('   \n\t  ', home, {
            targetRelativePath: 'r:0',
            guardBlankSave: true,
        })).toThrow(expect.objectContaining({ code: 'EBLANKSAVE' }));
        expect(readGlobalRulesStatus({ homedir: home, targetRelativePath: 'r:0' }).content).toBe('# Initial Rules\n');

        // 2. Optimistic mtime / sha256 conflict check blocks blind overwrite with ECONFLICT unless forceOverwrite: true
        fs.writeFileSync(path.join(home, '.gemini', 'config', 'AGENTS.md'), '# External Disk Edit\n', 'utf8');
        expect(() => writeGlobalRulesFile('# Stale Editor Draft\n', home, {
            targetRelativePath: 'r:0',
            expectedSha256: written.contentSha256,
        })).toThrow(expect.objectContaining({ code: 'ECONFLICT' }));
        expect(() => writeGlobalRulesFile('# Stale Editor Draft\n', home, {
            targetRelativePath: 'r:0',
            expectedMtimeMs: (written.mtimeMs ?? 0) - 60_000,
        })).toThrow(expect.objectContaining({ code: 'ECONFLICT' }));

        // Force overwrite succeeds cleanly
        const forced = writeGlobalRulesFile('# Forced Resolution\n', home, {
            targetRelativePath: 'r:0',
            expectedSha256: written.contentSha256,
            forceOverwrite: true,
            includeMetadata: true,
        });
        expect(forced.content).toBe('# Forced Resolution\n');

        // Intentional blank save succeeds when confirmBlank: true
        const blanked = writeGlobalRulesFile('', home, {
            targetRelativePath: 'r:0',
            guardBlankSave: true,
            confirmBlank: true,
        });
        expect(blanked.sizeBytes).toBe(0);

        // 3. Candidate listing & Settings HTML escapes <repo>/AGENTS.md as &lt;repo&gt;/AGENTS.md and preserves all 7 anchor IDs
        const candidates = listGlobalRulesCandidates({ homedir: home, includeRepoReference: true });
        expect(candidates).toHaveLength(5);
        expect(candidates[4]).toMatchObject({ handle: 'r:repo', maskedPath: '<repo>/AGENTS.md', readOnly: true });

        const settingsHtml = buildSettingsContent([], undefined, undefined, {
            surface: 'app-sidecar',
            globalRules: forced,
        });
        expect(settingsHtml).toContain('id="globalRulesPathSelect"');
        expect(settingsHtml).toContain('&lt;repo&gt;/AGENTS.md');
        expect(settingsHtml).not.toContain('<repo>');
        for (const anchorId of [
            'updatesSettingsCard',
            'settings-cdp-card',
            'appOverlaysCard',
            'globalRulesCard',
            'storageHealthCard',
            'costCurrencyHistoryCard',
            'quotaNotifyInput',
        ]) {
            expect(settingsHtml).toContain(`id="${anchorId}"`);
        }
    });
});
