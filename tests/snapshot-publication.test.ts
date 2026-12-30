import { describe, expect, it, vi } from 'vitest';
import { createSidecarHandler, createFallbackSidecarProvider, computeSnapshotHash, computeSnapshotValidatorEtag, type SnapshotValidatorContext } from '../src/app/sidecar-server';
import { isPublishedSnapshot, publishSnapshot, snapshotContentHash, withCanonicalTabs, withPollCount } from '../src/app/snapshot-publication';
import { inPanelScope, projectionWindowId, snapshotDimensions, type SidecarActionRequest } from '../src/app/sidecar-types';
import { createSidecarRuntimeProvider } from '../src/app/sidecar-runtime';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

const subject = { verifiedPrincipalId: 'reader', sessionId: 'session', boundWindowId: 'window' };
const context: SnapshotValidatorContext = {
    authScope: 'sdk', viewMode: 'sidebar', effectiveLanguage: 'en', includeHtml: false, subject,
};

describe('Published snapshot content', () => {
    it('only strips identical HTML aliases and does not memoize mutable providers', () => {
        const tabs = { requests: 'a', gm: 'a', gmdata: 'b', chats: 'c', models: false, quotas: false, nativeHud: 'h' };
        const mutable = { tabs };
        const published = publishSnapshot(mutable);
        const expected = { requests: 'a', gmdata: 'b', chats: 'c', models: false, quotas: false, nativeHud: 'h' };
        const view = withCanonicalTabs(published);
        expect(view.tabs).toEqual(expected);
        expect(Object.isFrozen(view.tabs)).toBe(true);
        expect(Object.isFrozen(view)).toBe(true);
        expect(withCanonicalTabs(mutable).tabs).toEqual(expected);
        tabs.requests = 'b';
        expect(withCanonicalTabs(mutable).tabs).toMatchObject({ requests: 'b', gm: 'a' });
        expect(withCanonicalTabs(published).tabs).toEqual(expected);
        expect(published.tabs?.gm).toBe('a');
    });

    it('keeps the canonical key order and exact JSON escaping on changed views', () => {
        const payload = { z: [undefined, { b: 'a"b', a: '雪' }], hidden: undefined, meta: { pollCount: 7, dataRevision: 4 }, 2: true, 10: false };
        const canonical = String.raw`{"10":false,"2":true,"meta":{"dataRevision":4},"z":[null,{"a":"雪","b":"a\"b"}]}`;
        expect(computeSnapshotHash(publishSnapshot(payload))).toBe(createHash('sha256').update(canonical).digest('hex').slice(0, 32));
    });

    it('detaches live values and reuses only the content digest across polling ticks', () => {
        const data = [{ tokens: 1 }];
        const source = { data, meta: { pollCount: 1, dataRevision: 1 } };
        const snapshot = publishSnapshot(source);
        const compute = vi.fn(computeSnapshotHash);
        const digest = snapshotContentHash(snapshot, compute);
        data[0].tokens++;
        const tick = withPollCount(snapshot, 2);
        expect(tick.meta?.pollCount).toBe(2);
        expect(snapshot.meta?.pollCount).toBe(1);
        expect(tick.data).toEqual([{ tokens: 1 }]);
        expect(Object.isFrozen((tick.data as typeof data)[0])).toBe(true);
        expect(snapshotContentHash(tick, compute)).toBe(digest);
        expect(compute).toHaveBeenCalledTimes(1);
        expect(computeSnapshotHash(tick)).toBe(digest);
        expect(snapshotContentHash(publishSnapshot(source), compute)).not.toBe(digest);
    });

    it('never trusts a mutable provider, even if its outer object is frozen', () => {
        const data = { tokens: 1 };
        const payload = Object.freeze({ data });
        const before = computeSnapshotValidatorEtag(payload, context);
        data.tokens++;
        expect(computeSnapshotValidatorEtag(payload, context)).not.toBe(before);
    });

    it('hashes the exact response when a live provider exposes dynamic properties', async () => {
        let reads = 0;
        const handler = createSidecarHandler({
            ...createFallbackSidecarProvider({ version: 'test' }),
            getSnapshot: () => ({ get time() { return String(++reads); } }),
        }, { isSidecarEnv: true });
        const result = await handler.handleSnapshotQuery(
            { viewMode: context.viewMode, lang: context.effectiveLanguage }, undefined, { ...context, transport: 'http' },
        );
        expect(result.status).toBe(200);
        expect(reads).toBe(1);
    });

    it('does not reuse a digest when a tick introduces a previously missing metadata object', () => {
        const payload = publishSnapshot({ time: 'tick' });
        const previous = snapshotContentHash(payload, computeSnapshotHash);
        const tick = withPollCount(payload, 1);
        expect(snapshotContentHash(tick, computeSnapshotHash)).not.toBe(previous);
        expect(snapshotContentHash(tick, computeSnapshotHash)).toBe(computeSnapshotHash(tick));
    });

    it('still binds validators to the request and every published representation', () => {
        const snapshot = publishSnapshot({ data: [1], privacyMasked: true });
        const etag = computeSnapshotValidatorEtag(snapshot, context);
        expect(computeSnapshotValidatorEtag({ ...snapshot }, context)).toBe(etag);
        expect(computeSnapshotValidatorEtag(snapshot, { ...context, effectiveLanguage: 'zh' })).not.toBe(etag);
        expect(computeSnapshotValidatorEtag(snapshot, { ...context, viewMode: 'aux' })).not.toBe(etag);
        expect(computeSnapshotValidatorEtag(snapshot, { ...context, includeHtml: true })).not.toBe(etag);
        expect(computeSnapshotValidatorEtag(publishSnapshot({ ...snapshot, privacyMasked: false }), context)).not.toBe(etag);
        expect(computeSnapshotValidatorEtag(snapshot, { ...context, includeTabs: false })).not.toBe(etag);
        expect(computeSnapshotValidatorEtag(snapshot, { ...context, canonicalTabs: true })).not.toBe(etag);
        expect(computeSnapshotValidatorEtag(snapshot, { ...context, copyRegister: 'technical' })).not.toBe(etag);
        for (const field of ['sessionId', 'verifiedPrincipalId', 'boundWindowId']) {
            const other = { ...subject, [field]: 'different' };
            expect(computeSnapshotValidatorEtag(snapshot, { ...context, subject: other })).not.toBe(etag);
        }
    });

    it('preserves the symbol-keyed dimensions and isolates selected accounts', () => {
        const dimensions = {
            ...context, subject, stateRevision: 1, dataRevision: 1, selectionRevision: 1,
            includeTabs: true, privacyMasked: true, language: 'en', copyRegister: 'plain' as const,
            effectivePollIntervalMs: 1000, selectedAccountKey: 'first',
        };
        const payload = { [snapshotDimensions]: dimensions, meta: { dataRevision: 1 } };
        const original = computeSnapshotValidatorEtag(payload, context);
        const snapshot = publishSnapshot(payload);
        dimensions.selectedAccountKey = 'second';
        expect(computeSnapshotValidatorEtag(withPollCount(snapshot, 2), context)).toBe(original);
        expect(computeSnapshotValidatorEtag(publishSnapshot(payload), context)).not.toBe(original);
    });
});

describe('Provider response isolation', () => {
    const request = { ...context, transport: 'http' as const };
    const query = { viewMode: context.viewMode, lang: context.effectiveLanguage };
    it('separates projected windows even when all public IDs and strict display settings agree', async () => {
        const dir = mkdtempSync(join(tmpdir(), 'acm-views-'));
        const runtime = createSidecarRuntimeProvider({
            statePath: join(dir, 'state-v1.json'), autoStart: false, disableCliScan: true,
            enableAutoUpdateCheck: false, enableAgyUsageAutoFallback: false,
            deps: { homedir: () => dir, discoverLS: async () => null },
        });
        try {
            const read = (scope: 'sdk' | 'standalone') => runtime.getSnapshot({
                subject: inPanelScope(subject, scope), authScope: 'sdk', privacyMasked: true, includeTabs: false,
            });
            const first = await read('sdk');
            const second = await read('standalone');
            expect(first.meta?.windowId).toBe(projectionWindowId(inPanelScope(subject, 'sdk')));
            expect(second.meta?.windowId).toBe(projectionWindowId(inPanelScope(subject, 'standalone')));
            expect(isPublishedSnapshot(first)).toBe(true);
            expect(await read('sdk')).toBe(first);
        } finally {
            await runtime.dispose();
            rmSync(dir, { recursive: true, force: true });
        }
    });

    it('keeps a reopened page and its first full snapshot in sync after an external rules change', async () => {
        const dir = mkdtempSync(join(tmpdir(), 'acm-reopen-'));
        const runtime = createSidecarRuntimeProvider({
            statePath: join(dir, 'state.json'), standaloneProcess: true, autoStart: false, disableCliScan: true,
            enableAutoUpdateCheck: false, enableAgyUsageAutoFallback: false, deps: { homedir: () => dir },
        });
        try {
            const handler = createSidecarHandler(runtime, { isSidecarEnv: false });
            const scope = { subject, authScope: 'standalone' as const, transport: 'http' as const };
            const page = () => handler.renderPage('standalone', '/?lang=en', subject, 'standalone', true);
            const read = (etag?: string) => handler.handleSnapshotQuery({ viewMode: 'standalone', lang: 'en' }, etag, scope);
            expect((await page()).body).toContain('data-gr-exists="false"');
            const before = await read();
            expect(before.body).toMatchObject({ snapshot: { data: { globalRules: { exists: false } } } });
            // A second panel keeps its own representation. Unchanged metadata
            // must leave that publication and its cached digest intact.
            const peer = () => runtime.getSnapshot({
                subject: inPanelScope({ ...subject, sessionId: 'peer' }, 'sdk'), authScope: 'sdk', includeTabs: false,
            });
            const warm = await peer();
            await page();
            expect(await peer()).toBe(warm);
            mkdirSync(join(dir, '.gemini'), { recursive: true });
            writeFileSync(join(dir, '.gemini', 'GEMINI.md'), 'synthetic');
            expect((await page()).body).toContain('data-gr-exists="true"');
            const full = await read();
            expect(full.body).toMatchObject({ snapshot: { data: { globalRules: { exists: true, sizeBytes: 9, content: '' } } } });
            expect(await peer()).toMatchObject({ data: { globalRules: { exists: true, sizeBytes: 9 } } });
            expect((await read(before.headers.ETag)).status).toBe(200);
            expect((await read(full.headers.ETag)).status).toBe(304);
        } finally {
            await runtime.dispose();
            rmSync(dir, { recursive: true, force: true });
        }
    });

    it('captures reused sync provider data before the next session can reveal it', async () => {
        const data = { label: '' };
        const handler = createSidecarHandler({
            ...createFallbackSidecarProvider({ version: 'test' }),
            getSnapshot(q) {
                data.label = q.privacyMasked ? 'masked' : 'other-session';
                return { privacyMasked: !!q.privacyMasked, data };
            },
        }, { isSidecarEnv: true });
        const [first, second] = await Promise.all([
            handler.handleSnapshotQuery({ ...query, privacyMasked: '1' }, undefined, request),
            handler.handleSnapshotQuery(query, undefined, { ...request, subject: { ...subject, sessionId: 'second' } }),
        ]);
        expect(first.body).toMatchObject({ snapshot: { privacyMasked: true, data: { label: 'masked' } } });
        expect(second.body).toMatchObject({ snapshot: { privacyMasked: false, data: { label: 'other-session' } } });
    });

    it('binds POST validators to the single captured snapshot', async () => {
        let reads = 0;
        const handler = createSidecarHandler({
            ...createFallbackSidecarProvider({ version: 'test' }),
            handleAction: () => ({ ok: true, get snapshot() { return { language: 'en' as const, data: { reads: ++reads } }; } }),
        }, { isSidecarEnv: true });
        const { body } = await handler.handleActionPayload({ command: 'getSnapshot', viewMode: context.viewMode }, request);
        expect(body.ok).toBe(true);
        expect(body.hash).toBe(computeSnapshotValidatorEtag(body.snapshot!, context));
        expect(reads).toBe(1);
    });

    it('keeps nested reads stable through serialization and conditional reads', async () => {
        let reads = 0;
        const handler = createSidecarHandler({
            ...createFallbackSidecarProvider({ version: 'test' }),
            getSnapshot: () => ({ data: { get tokens() { return ++reads; } } }),
        }, { isSidecarEnv: true });
        const { body } = await handler.handleSnapshotQuery(query, undefined, request);
        if (!body || body.unchanged) { throw Error('Missing snapshot'); }
        const wire = JSON.parse(JSON.stringify(body.snapshot));
        expect(body.hash).toBe(computeSnapshotValidatorEtag(wire, context));
        expect(reads).toBe(1);
    });

    it('never serves an explicitly bound publication to a different session or scope', async () => {
        const snapshot = publishSnapshot({
            data: { label: 'session-only' },
            [snapshotDimensions]: {
                ...context, stateRevision: 1, dataRevision: 2, selectionRevision: 3, selectedAccountKey: 'account',
                effectivePollIntervalMs: 1000, includeTabs: true, privacyMasked: true, language: 'en', copyRegister: 'plain',
            },
        });
        const handler = createSidecarHandler({
            ...createFallbackSidecarProvider({ version: 'test' }),
            getSnapshot: () => snapshot,
            handleAction: () => ({ ok: true, snapshot }),
        }, { isSidecarEnv: true });
        const valid = await handler.handleSnapshotQuery(query, undefined, request);
        expect(valid.status).toBe(200);
        const hit = await handler.handleSnapshotQuery(query, valid.headers.ETag, request);
        expect(hit).toMatchObject({ status: 304, body: null });
        const sdk = await handler.handleSnapshotQuery(query, valid.headers.ETag, { ...request, transport: 'sdk' });
        expect(sdk).toMatchObject({ status: 200, body: { unchanged: true, hash: valid.body?.hash } });
        const post = await handler.handleActionPayload({ command: 'getSnapshot', viewMode: query.viewMode }, request);
        expect(post.body.hash).toBe(valid.body?.hash);
        for (const other of [
            { ...request, subject: { ...subject, sessionId: 'different' } },
            { ...request, authScope: 'standalone' as const },
        ]) {
            const get = await handler.handleSnapshotQuery(query, valid.headers.ETag, other);
            expect(get).toMatchObject({ status: 403, body: null });
            const post = await handler.handleActionPayload({ command: 'getSnapshot', viewMode: query.viewMode }, other);
            expect(post.status).toBe(403);
            expect(post.body.snapshot).toBeUndefined();
        }
    });

    it('reuses the canonical action snapshot and its digest on subsequent polls, including pollCount ticks', async () => {
        let snapshot = publishSnapshot({ language: 'en', tabs: { requests: 'rows', gm: 'rows' }, meta: { pollCount: 1 } });
        const handleAction = vi.fn((_action: SidecarActionRequest) => ({ ok: true, snapshot }));
        const handler = createSidecarHandler({
            ...createFallbackSidecarProvider({ version: 'test' }),
            getSnapshot: () => snapshot,
            handleAction,
        }, { isSidecarEnv: true });
        const legacy = await handler.handleSnapshotQuery(query, undefined, request);
        const canonical = { ...query, canonicalTabs: '1' };
        const post = await handler.handleActionPayload({ command: 'switchTab', tab: 'requests', ...canonical }, request);
        expect(handleAction.mock.calls[0][0]).not.toHaveProperty('canonicalTabs');
        expect(post.body.snapshot?.tabs).toEqual({ requests: 'rows' });
        expect(post.body.hash).not.toBe(legacy.body?.hash);
        expect((await handler.handleSnapshotQuery(canonical, post.body.hash, request)).status).toBe(304);
        expect((await handler.handleSnapshotQuery(canonical, post.body.hash, { ...request, transport: 'sdk' })).body)
            .toEqual({ unchanged: true, hash: post.body.hash });
        const withoutTabs = await handler.handleSnapshotQuery({ ...canonical, includeTabs: '0' }, post.body.hash, request);
        expect(withoutTabs.body).toMatchObject({ unchanged: false, snapshot: { language: 'en' } });
        expect(withoutTabs.body).not.toHaveProperty('snapshot.tabs');
        expect((await handler.handleSnapshotQuery({ ...query, includeTabs: '0' }, withoutTabs.headers.ETag, request)).status).toBe(304);
        const legacyPost = await handler.handleActionPayload({ command: 'switchTab', tab: 'requests', ...query, canonicalTabs: '0' }, request);
        expect(legacyPost.body.snapshot?.tabs).toEqual(snapshot.tabs);
        expect(legacyPost.body.hash).toBe(legacy.body?.hash);

        snapshot = withPollCount(snapshot, 2);
        // Before the next GET, the POST digest must still be available on the new tick.
        const compute = vi.fn(computeSnapshotHash);
        const digest = snapshotContentHash(withCanonicalTabs(snapshot), compute);
        expect(compute).not.toHaveBeenCalled();
        const tick = await handler.handleSnapshotQuery(canonical, legacy.headers.ETag, request);
        if (!tick.body || tick.body.unchanged) { throw Error('Missing canonical snapshot'); }
        expect(tick.body.snapshot.meta?.pollCount).toBe(2);
        expect(tick.body.snapshot.tabs).toBe(post.body.snapshot?.tabs);
        expect(tick.body.hash).toBe(post.body.hash);
        expect(digest).toBe(computeSnapshotHash(tick.body.snapshot));
        expect((await handler.handleSnapshotQuery(query, legacy.headers.ETag, request)).status).toBe(304);
    });

    it('keeps canonical HTML separate from the original publication and rejects cross-session requests', async () => {
        const snapshot = publishSnapshot({
            [snapshotDimensions]: {
                ...context, stateRevision: 1, dataRevision: 2, selectionRevision: 3, selectedAccountKey: 'account',
                effectivePollIntervalMs: 1000, includeTabs: true, privacyMasked: true, language: 'en', copyRegister: 'plain',
            },
            tabs: { requests: 'rows', gm: 'rows' }, html: '<html><head></head><body>panel</body></html>',
        });
        const handler = createSidecarHandler({
            ...createFallbackSidecarProvider({ version: 'test' }),
            getSnapshot: () => snapshot,
            handleAction: () => ({ ok: true, snapshot }),
        }, { isSidecarEnv: true });
        const get = { ...query, canonicalTabs: '1', includeHtml: '1' };
        const { body } = await handler.handleSnapshotQuery(get, undefined, request);
        if (!body || body.unchanged) { throw Error('Missing snapshot'); }
        expect(body.snapshot.tabs).toEqual({ requests: 'rows' });
        expect(body.snapshot).not.toHaveProperty('html');
        expect(body.html).toContain('panel');
        expect(body.hash).toBe(computeSnapshotValidatorEtag({ ...body.snapshot, html: body.html }, {
            ...context, canonicalTabs: true, includeHtml: true,
        }));
        const other = { ...request, subject: { ...subject, sessionId: 'other' } };
        expect((await handler.handleSnapshotQuery(get, body.hash, other)).status).toBe(403);
        expect((await handler.handleActionPayload({ command: 'getSnapshot', ...get }, other)).status).toBe(403);
        expect(snapshot.tabs).toEqual({ requests: 'rows', gm: 'rows' });
    });

    it('rejects a failed forced mask before rendering or returning any body', async () => {
        const renderHtml = vi.fn(() => 'unexpected');
        const handler = createSidecarHandler({
            ...createFallbackSidecarProvider({ version: 'test' }), renderHtml,
            getSnapshot: () => publishSnapshot({ privacyMasked: false, data: { label: 'revealed' } }),
        }, { isSidecarEnv: true });
        const result = await handler.handleSnapshotQuery({ ...query, privacyMasked: '1', includeHtml: '1' }, undefined, request);
        expect(result).toMatchObject({ status: 403, body: null });
        expect(renderHtml).not.toHaveBeenCalled();
    });

    it('preserves the 2.0.0 wire order on changed reads without reordering the publication', async () => {
        const tabs = { overview: '<p>data</p>' };
        const snapshot = publishSnapshot({ tabs, time: 'now', data: { tokens: 42 } });
        const handler = createSidecarHandler({
            ...createFallbackSidecarProvider({ version: 'test' }), getSnapshot: () => snapshot,
        }, { isSidecarEnv: true });
        const { body, headers } = await handler.handleSnapshotQuery(query, undefined, request);
        if (!body || body.unchanged) { throw Error('Missing snapshot'); }
        expect(JSON.stringify(body.snapshot)).toBe(JSON.stringify({ time: 'now', data: { tokens: 42 }, tabs }));
        expect(Object.keys(snapshot)).toEqual(['tabs', 'time', 'data']);
        expect((await handler.handleSnapshotQuery(query, headers.ETag, request)).status).toBe(304);
    });

    it('hashes only the delivered tabs and injected HTML, even after priming the full digest', async () => {
        const snapshot = publishSnapshot({ html: '<html><head></head><body>panel</body></html>', tabs: { overview: 'tab' }, time: 'now' });
        const full = computeSnapshotValidatorEtag(snapshot, context);
        const handler = createSidecarHandler({
            ...createFallbackSidecarProvider({ version: 'test' }), getSnapshot: () => snapshot,
        }, { isSidecarEnv: true });
        const get = (html: string) => handler.handleSnapshotQuery({ ...query, includeTabs: '0', includeHtml: html }, full, request);
        for (const includeHtml of [false, true]) {
            const { body } = await get(includeHtml ? '1' : '0');
            if (!body || body.unchanged) { throw Error('Missing snapshot'); }
            expect(body.snapshot).toEqual({ time: 'now' });
            if (includeHtml) { expect(body.html).toContain('panel'); }
            const expected = includeHtml ? { time: 'now', html: body.html } : { time: 'now' };
            expect(body.hash).toBe(computeSnapshotValidatorEtag(expected, { ...context, includeTabs: false, includeHtml }));
        }
        expect(computeSnapshotValidatorEtag(snapshot, context)).toBe(full);
    });

    it('never caches a dynamic JSON projection', () => {
        let tokens = 1;
        const payload = { data: { toJSON: () => ({ tokens }) } };
        const result = publishSnapshot(payload);
        expect(isPublishedSnapshot(result)).toBe(false);
        tokens++;
        expect(JSON.parse(JSON.stringify(result))).toEqual({ data: { tokens: 2 } });
    });
});
