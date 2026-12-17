import { describe, expect, it, vi } from 'vitest';
import { createSidecarHandler, createFallbackSidecarProvider, computeSnapshotHash, computeSnapshotValidatorEtag, type SnapshotValidatorContext } from '../src/app/sidecar-server';
import { publishSnapshot, snapshotContentHash, withPollCount } from '../src/app/snapshot-publication';
import { snapshotDimensions } from '../src/app/sidecar-types';

const subject = { verifiedPrincipalId: 'reader', sessionId: 'session', boundWindowId: 'window' };
const context: SnapshotValidatorContext = {
    authScope: 'sdk', viewMode: 'sidebar', effectiveLanguage: 'en', includeHtml: false, subject,
};

describe('Published snapshot content', () => {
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
