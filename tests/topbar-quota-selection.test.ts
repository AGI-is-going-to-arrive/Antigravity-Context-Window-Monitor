import { describe, expect, it } from 'vitest';
import {
    selectOverlayQuota, selectTopBarQuota, type CdpOverlayQuotaPoolItem, type TopBarQuotaScope,
} from '../src/client/browser/cdp-overlay-types';

const gemini = {
    poolKey: 'gemini', isCurrentSessionModel: true, windowTag: '5h', remainingPct: 96,
    weeklyRemainingPct: 10, fiveHourCompactValueText: '$95', weeklyCompactValueText: '$12',
};
const premium = { poolKey: 'premium', windowTag: '5h', remainingPct: 20, weeklyRemainingPct: 83 };
const legacy = {
    quotaPools: [gemini, premium], sessionQuota5hPct: 96, sessionQuotaWeeklyPct: 10,
    tightestQuotaPct: 10, tightestQuotaWindowTag: '7d', tightestQuotaPoolKey: 'gemini',
};
function dual(scope: TopBarQuotaScope, pools: CdpOverlayQuotaPoolItem[] = legacy.quotaPools) {
    return selectTopBarQuota({
        ...legacy, quotaPools: pools, cdpOverlayTopBarQuotaMode: 'dual', cdpOverlayTopBarQuotaScope: scope,
    }, '5h');
}

describe('Top bar quota selection', () => {
    it('retains the original single-window preferences and independently minimizes each dual horizon', () => {
        const original = structuredClone(legacy);
        for (const mode of ['5h', '7d', 'tightest'] as const) {
            expect(selectTopBarQuota(legacy, mode)).toEqual({
                scope: 'all', dual: false, fiveHour: null, weekly: null, primary: selectOverlayQuota(legacy, mode),
            });
        }
        const result = dual('all');
        expect(result.fiveHour).toMatchObject({ rem: 20, poolKey: 'premium' });
        expect(result.weekly).toMatchObject({ rem: 10, poolKey: 'gemini', valueText: '$12' });
        expect(result.primary).toBe(result.weekly);
        expect(dual('current').fiveHour).toMatchObject({ rem: 96, pool: gemini });
        expect(dual('premium').primary).toMatchObject({ rem: 20, pool: premium });
        expect(legacy).toEqual(original);
    });

    it('uses canonical keys only, ignores lookalike labels and never substitutes the session or global minimum', () => {
        const impostor = { poolKey: 'model:gemini', label: 'Gemini', windowTag: '5h', remainingPct: 1 };
        expect(dual('gemini', [impostor, premium]).primary).toBeNull();
        expect(dual('premium', [{ ...premium, poolKey: 'claude' }]).primary).toBeNull();
        expect(dual('gemini', [impostor, { ...gemini, poolKey: ' GEMINI ' }]).fiveHour?.rem).toBe(96);
        expect(dual('current', [premium]).primary).toBeNull();
        expect(dual('current', [gemini, { ...premium, isCurrentSessionModel: true }]).primary).toBeNull();
        expect(dual('all', [impostor]).primary?.poolKey).toBeUndefined();
        const follow = { ...legacy, cdpOverlayTopBarQuotaScope: 'premium' } as const;
        expect(selectTopBarQuota(follow, '7d').primary?.rem).toBe(83);
        expect(selectTopBarQuota(follow, 'tightest').primary?.rem).toBe(20);
        expect(selectTopBarQuota({ ...follow, quotaPools: [{ ...premium, remainingPct: null }] }, '5h').primary).toBeNull();
    });

    it('keeps explicit zeros, rejects invalid percentages and breaks limiting-window ties in favor of 5h', () => {
        for (const invalid of [null, undefined, NaN, Infinity, -1, 100.01]) {
            const result = dual('gemini', [{ ...gemini, remainingPct: invalid, weeklyRemainingPct: 0 }]);
            expect(result.fiveHour).toBeNull();
            expect(result.primary).toMatchObject({ win: '7d', rem: 0 });
        }
        const tie = dual('all', [{ ...gemini, weeklyRemainingPct: 100, remainingPct: 100 }]);
        expect(tie.primary).toMatchObject({ win: '5h', rem: 100 });
    });

    it('does not rebrand untagged picker or unknown periods as 5h, or borrow across an explicit null', () => {
        const picker = { ...gemini, windowTag: undefined, weeklyRemainingPct: undefined };
        expect(selectTopBarQuota({ quotaPools: [picker] }, '5h').primary?.rem).toBe(96);
        expect(dual('all', [picker, { ...picker, windowTag: 'daily' }]).primary).toBeNull();
        for (const windowTag of ['7d', 'weekly', 'wk']) {
            const row = { ...picker, windowTag };
            expect(dual('current', [row])).toMatchObject({ fiveHour: null, weekly: { win: '7d', rem: 96 } });
            expect(dual('current', [{ ...row, weeklyRemainingPct: null }]).primary).toBeNull();
        }
    });
});
