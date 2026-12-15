import { describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import {
    CDP_ACTION_BINDING_NAME, getComposerOverlayCss, getTopBarOverlayCss,
} from '../src/app/cdp-overlay-assets';
import {
    serializeBoundedOverlayEnvelope, validateCompactFallbackEnvelope, type CdpOverlayExtendedPayload,
} from '../src/app/cdp-injector';
import { decodeCompactFallbackEnvelope, quotaHealth, selectOverlayQuota } from '../src/client/browser/cdp-overlay-types';
import {
    buildPrimaryQuotaBarSvg, buildStatusBarHoverSvgs, resolveStatusBarTheme,
} from '../src/core/statusbar-svg';
import { MONITOR_COLORS } from '../src/core/monitor-colors';
import { QuotaCapEstimator } from '../src/core/quota-cap-estimator';
import { StatusBarManager } from '../src/statusbar';
import { getLanguage, setLanguageInMemory } from '../src/i18n-core';
import { formatQuotaLevelPercent, formatQuotaWindowPercent } from '../src/quota-runway';
import * as overview from '../src/monitor-overview';

const sample: CdpOverlayExtendedPayload = {
    updatedAt: '2026-12-12T10:00:00Z', language: 'both', theme: 'auto', autoThemePair: 'paper-ink',
    modelName: '体'.repeat(2400), privacyMasked: true, highContrast: true, fontSizePreset: 'large',
    contextUsedTokens: 84000, contextEffectiveLimit: 200000, contextPct: 42, compactionCount: 12,
    outputSpeedTps: null, avgOutputSpeedTps: null, isShortSample: false, ttftMs: null,
    recentCacheHitPct: null, avgCacheHitPct: null, turnCacheState: 'unknown', estCostUsd: null,
    inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, totalTokens: 0, cumulativeRecordedTokens: 0,
    sessionQuota5hPct: 84, sessionQuotaWeeklyPct: 37, quotaWindowMode: '5h', quotaDirectionMode: 'remaining',
    tightestQuotaPct: 37, tightestQuotaWindowTag: '7d', showPanelHoverTooltips: false,
    quotaPools: [{ poolKey: 'a', label: 'A', isCurrentSessionModel: true, modelChips: [],
        remainingPct: 84, weeklyRemainingPct: 37 }],
};

describe('B35 ambient readings and bounds', () => {
    it('keeps the pure formatters compatible and exposes both sides of each raw threshold', () => {
        expect(overview.formatQuotaWindowPercent).toBe(formatQuotaWindowPercent);
        expect(overview.formatQuotaLevelPercent).toBe(formatQuotaLevelPercent);
        for (const [remaining, left, spent, tone] of [
            [0, '0%', '100%', 'danger'], [0.001, '<1%', '99.9%', 'danger'],
            [15, '15%', '85%', 'danger'], [15.001, '>15%', '<85%', 'warn'],
            [15.1, '15.1%', '84.9%', 'warn'], [18, '18%', '82%', 'warn'],
            [35, '35%', '65%', 'warn'], [35.001, '>35%', '<65%', 'good'],
            [35.1, '35.1%', '64.9%', 'good'], [39, '39%', '61%', 'good'],
            [99.999, '99.9%', '<1%', 'good'], [100, '100%', '0%', 'good'],
        ] as const) {
            expect(formatQuotaLevelPercent(remaining, false)).toBe(left);
            expect(formatQuotaLevelPercent(100 - remaining, true)).toBe(spent);
            expect(quotaHealth(100 - remaining)).toBe(tone);
        }
    });

    it('does not send picker values or their reset to the estimator beside a dedicated window', () => {
        const resetTime = '2099-01-01T00:00:00Z';
        const configs = [{ model: 'MODEL_PLACEHOLDER_M535', label: 'Gemini', supportsImages: false, allowedTiers: [],
            mimeTypeCount: 0, supportedMimeTypes: [], isRecommended: false, quotaInfo: { remainingFraction: .351, resetTime } }];
        const weekly = { window: 'weekly', bucketId: 'w', displayName: 'Week', remainingFraction: .68,
            resetTime: null, resetAt: null };
        const estimator = new QuotaCapEstimator();
        const project = vi.spyOn(estimator, 'project');
        for (const short of [undefined, null, 0, .82]) {
            project.mockClear();
            const fiveHour = short === undefined ? undefined
                : { ...weekly, window: '5h', bucketId: 's', displayName: 'Short', remainingFraction: short };
            const { pools } = overview.buildQuotaCapUiSummary(estimator, {
                configs, quotaWindowMode: 'tightest', quotaSummary: { groups: [
                    { pool: 'gemini', displayName: 'Gemini', weekly, fiveHour, buckets: [] },
                ] },
            });
            expect(project).toHaveBeenCalledWith(expect.objectContaining({ window: '5h' }),
                expect.objectContaining({ remainingFraction: short ?? null, resetEpoch: null }));
            expect(pools.gemini.fiveHour.projection.remainingFraction).toBe(short ?? null);
            expect(pools.gemini.primaryWindow).toBe(short === 0 ? '5h' : '7d');
        }
        project.mockClear();
        overview.buildQuotaCapUiSummary(estimator, { configs });
        expect(project).toHaveBeenCalledWith(expect.objectContaining({ window: '5h' }),
            expect.objectContaining({ remainingFraction: .351, resetEpoch: Date.parse(resetTime) }));
        project.mockRestore();
    });

    it.each(['remaining', 'used'] as const)('uses only supported IDE windows and resets in %s mode', quotaDirectionMode => {
        const oldLanguage = getLanguage();
        setLanguageInMemory('en');
        const create = vi.spyOn(vscode.window, 'createStatusBarItem');
        const bar = new StatusBarManager();
        const item = create.mock.results[0].value as vscode.StatusBarItem;
        const used = quotaDirectionMode === 'used';
        const model = 'MODEL_PLACEHOLDER_M535';
        const bucket = (window: string, remainingFraction: number | null, resetTime: string | null = null) => ({
            window, bucketId: window, displayName: window, remainingFraction, resetTime, resetAt: resetTime ? Date.parse(resetTime) : null,
        });
        const read = (quotaWindowMode: '5h' | '7d' | 'tightest') => {
            bar.setQuotaDisplayModes({ quotaWindowMode, quotaDirectionMode });
            bar.showNoConversation('1M', model);
            return item.text;
        };
        try {
            bar.setModelConfigs([{ model, label: 'Gemini', supportsImages: false, allowedTiers: [], mimeTypeCount: 0,
                supportedMimeTypes: [], isRecommended: false,
                quotaInfo: { remainingFraction: .351, resetTime: '2099-01-01T00:00:00Z' } }]);
            const legacy = used ? '64.9%' : '35.1%';
            expect(read('5h')).toContain(legacy);
            expect(bar.buildRichTooltip()).toContain('**' + legacy + '**');
            expect(read('7d')).not.toContain('$(layers)');
            const weekly = bucket('weekly', .68);
            const weeklyLabel = used ? '32%' : '68%';
            for (const fiveHour of [undefined, bucket('5h', null), bucket('5h', 0, '2022-01-01T00:00:00Z')]) {
                bar.setQuotaSummary({ groups: [{ pool: 'gemini', displayName: 'Gemini', fiveHour, weekly, buckets: [] }] });
                expect(read('5h')).not.toMatch(/\$\((layers|clock)\)/);
                expect(read('tightest')).toContain('Weekly quota ' + quotaDirectionMode + ' ' + weeklyLabel);
                expect(read('7d')).toContain(weeklyLabel);
                expect(item.text).not.toContain('$(clock)');
                const md = bar.buildRichTooltip();
                expect(md).not.toContain(legacy);
                expect(md).toContain('**' + weeklyLabel + '**');
                const encoded = md.match(/data:image\/svg\+xml;base64,([A-Za-z0-9+/=]+)/)?.[1];
                const chart = Buffer.from(encoded ?? '', 'base64').toString();
                expect(chart).toContain('M41 3h6');
                expect(chart).toContain('M1 11h');
            }
            for (const [fraction, left, spent] of [[.00001, '<1%', '99.9%'], [.15001, '>15%', '<85%'],
                [.151, '15.1%', '84.9%'], [.99999, '99.9%', '<1%'], [0, '0%', '100%']] as const) {
                const fiveHour = bucket('5h', fraction);
                bar.setQuotaSummary({ groups: [{ pool: 'gemini', displayName: 'Gemini', fiveHour, weekly, buckets: [] }] });
                const label = used ? spent : left;
                expect(read('5h')).toContain(label);
                expect(item.text).not.toContain('$(clock)');
                expect(bar.buildRichTooltip()).toContain('**' + label + '**');
                expect(read('tightest')).toContain(fraction < .68 ? label : weeklyLabel);
            }
        } finally {
            bar.dispose();
            create.mockRestore();
            setLanguageInMemory(oldLanguage);
        }
    });

    it('treats legacy weekly tags as weekly and untagged legacy single slots as short', () => {
        for (const windowTag of ['wk', '7d', 'weekly']) {
            const p = { quotaPools: [{ windowTag, remainingPct: 71 }] };
            expect(selectOverlayQuota(p, '5h').rem).toBeNull();
            expect(selectOverlayQuota(p, '7d').rem).toBe(71);
            expect(selectOverlayQuota(p, 'tightest').win).toBe('7d');
        }
        expect(selectOverlayQuota({ quotaPools: [{ remainingPct: 71 }] }, '5h').rem).toBe(71);
    });

    it.each(['remaining', 'used'] as const)('preserves the fixed and limiting windows across owner removal in %s mode', quotaDirectionMode => {
        const payload: CdpOverlayExtendedPayload = {
            ...sample, modelName: '', quotaWindowMode: '7d', quotaDirectionMode,
            sessionQuota5hPct: 7, sessionQuotaWeeklyPct: null, tightestQuotaPct: 7, tightestQuotaWindowTag: '5h',
            quotaPools: [{ poolKey: 'a', label: 'A', modelChips: [], isCurrentSessionModel: true, remainingPct: 7 },
                { poolKey: 'b', label: 'B'.repeat(400), modelChips: [], remainingPct: null, weeklyRemainingPct: 71 }],
            bridgeBinding: CDP_ACTION_BINDING_NAME, bridgeToken: 'b'.repeat(64), bridgeUrl: 'http://127.0.0.1:59999',
        };
        const { quotaPools, ...rest } = payload;
        const padding = 1739 - Buffer.byteLength(JSON.stringify({ ...rest, quotaPoolsTrimmed: true }));
        payload.modelName = 'M'.repeat(padding);
        expect(selectOverlayQuota(payload, '7d').rem).toBe(71);
        for (const cap of [1843, 700]) {
            const wire = serializeBoundedOverlayEnvelope(payload, cap);
            expect(Buffer.byteLength(JSON.stringify(wire))).toBeLessThanOrEqual(640);
            expect(decodeCompactFallbackEnvelope(wire)).toMatchObject({
                quotaMode: '7d', quotaDir: quotaDirectionMode, quotaPrimaryPct: quotaDirectionMode === 'used' ? 29 : 71,
                quotaUsedPct: 93, tightestWin: '5h', bridgeBinding: CDP_ACTION_BINDING_NAME, authMode: 'bridge',
            });
        }
        expect(quotaPools).toHaveLength(2);
    });

    it('shares identical quota sources only, preserving per-pool comparisons and missing sources', () => {
        const bar = new StatusBarManager();
        try {
            bar.setModelConfigs(['MODEL_PLACEHOLDER_M535', 'MODEL_PLACEHOLDER_M401'].map((model, i) => ({
                model, label: model, supportsImages: true, allowedTiers: [], mimeTypeCount: 0,
                supportedMimeTypes: [], isRecommended: false,
                quotaInfo: { remainingFraction: i ? 0.60 : 0.72, resetTime: '' },
            })));
            bar.showNoConversation();
            const render = (source?: string) => {
                bar.setQuotaCapProjections({
                    gemini: { provenanceText: 'Cycle', baselineBadgeText: '-25%' },
                    premium: { provenanceText: source, baselineBadgeText: '+12%' },
                });
                return bar.buildRichTooltip();
            };
            const shared = render('Cycle');
            expect(shared.match(/`Cycle`/g)).toHaveLength(1);
            expect(shared).toMatch(/-25%.*72%/);
            expect(shared).toMatch(/\+12%.*60%/);
            expect(render('History')).toMatch(/`History`.*\+12%/);
            const partial = render();
            expect(partial).toMatch(/`Cycle`.*-25%/);
            expect(partial).not.toMatch(/`Cycle`.*\+12%/);
        } finally {
            bar.dispose();
        }
    });

    it('keeps the current model separate from the tightest pool and refuses to infer a missing window', () => {
        const pools = [...sample.quotaPools, { remainingPct: 60, weeklyRemainingPct: 20, poolKey: 'b' }];
        const p = { ...sample, quotaPools: pools, tightestQuotaPct: 20, tightestQuotaPoolKey: 'b' };
        expect(selectOverlayQuota(p, '5h')).toMatchObject({ win: '5h', rem: 84, pool: { poolKey: 'a' } });
        expect(selectOverlayQuota(p, '7d')).toMatchObject({ win: '7d', rem: 37 });
        expect(selectOverlayQuota(p, 'tightest')).toMatchObject({ win: '7d', rem: 20, pool: { poolKey: 'b' } });
        expect(selectOverlayQuota({ ...p, tightestQuotaPct: null }, 'tightest')).toMatchObject({ win: '7d', rem: 20 });
        expect(selectOverlayQuota({ tightestQuotaPct: 37 }, 'tightest')).toEqual({ rem: 37, win: null, pool: null });
        expect(selectOverlayQuota({ tightestQuotaPct: 37 }, '5h').rem).toBeNull();
        expect(selectOverlayQuota({ sessionQuotaWeeklyPct: 0 }, 'tightest')).toMatchObject({ win: '7d', rem: 0 });
        expect(selectOverlayQuota({ sessionQuota5hPct: -1, sessionQuotaWeeklyPct: NaN }, 'tightest').rem).toBeNull();
    });

    it.each([
        ['5h', 'remaining', 84], ['5h', 'used', 16], ['7d', 'remaining', 37],
        ['7d', 'used', 63], ['tightest', 'used', 63], ['tightest', 'remaining', 37],
    ] as const)('bounds %s %s separately from outer consumption', (quotaWindowMode, quotaDirectionMode, display) => {
        for (const bridge of [{}, { bridgeUrl: 'http://127.0.0.1:59999', bridgeBinding: CDP_ACTION_BINDING_NAME,
            bridgeToken: 'a'.repeat(64) }] as const) {
            const env = serializeBoundedOverlayEnvelope({ ...sample, ...bridge, quotaWindowMode, quotaDirectionMode });
            expect(Buffer.byteLength(JSON.stringify(env))).toBeLessThanOrEqual(640);
            expect(validateCompactFallbackEnvelope(env)).toMatchObject({
                compactFallback: true, quotaPrimaryPct: display, quotaUsedPct: 63, tightestWin: '7d',
                pair: 'paper-ink', hc: true, noHover: true, size: 'large', compactionCount: 12,
            });
            expect(decodeCompactFallbackEnvelope(env)).toEqual(env);
        }
    });

    it('retains the selected fixed-window owner while shedding oversized detail rows', () => {
        const original = {
            ...sample, modelName: 'M', sessionQuota5hPct: null, tightestQuotaPct: 7,
            quotaPools: [
                { poolKey: 'a', label: '长'.repeat(750), modelChips: [], remainingPct: 82, weeklyRemainingPct: 7 },
                { poolKey: 'b', label: 'B', modelChips: [], remainingPct: 71, weeklyRemainingPct: 31 },
            ],
        };
        const wire = serializeBoundedOverlayEnvelope(original);
        expect(Buffer.byteLength(JSON.stringify(wire))).toBeLessThan(1843);
        expect(wire).toMatchObject({ quotaPoolsTrimmed: true, quotaPools: [{ poolKey: 'b', remainingPct: 71 }] });
        expect(original.quotaPools).toHaveLength(2);
    });

    it('rejects invalid compact origins and preserves known zero, missing data and health', () => {
        const env = serializeBoundedOverlayEnvelope({ ...sample, quotaWindowMode: '7d', sessionQuotaWeeklyPct: 0,
            tightestQuotaPct: 0, contextPct: 81, healthStatus: 'high_pressure' } satisfies CdpOverlayExtendedPayload);
        expect(env).toMatchObject({ quotaPrimaryPct: 0, quotaUsedPct: 100, contextSeverity: 'critical' });
        const missing = serializeBoundedOverlayEnvelope({ ...sample, quotaPools: [], sessionQuota5hPct: null,
            tightestQuotaWindowTag: undefined, isIncomplete: true, contextPct: 0 });
        expect(missing).toMatchObject({ quotaPrimaryPct: null, contextPct: null, quotaUsedPct: 63 });
        expect(missing).not.toHaveProperty('tightestWin');
        for (const invalid of [{ tightestWin: 'day' }, { quotaMode: 'all' }, { quotaPrimaryPct: -1 }, { quotaUsedPct: 101 }]) {
            expect(() => validateCompactFallbackEnvelope({ ...env, ...invalid })).toThrow();
            expect(decodeCompactFallbackEnvelope({ ...env, ...invalid })).toBeNull();
        }
    });

    it.each(['light', 'dark'] as const)('uses the %s data colors and mirrors time independently of usage', themeMode => {
        const c = MONITOR_COLORS[themeMode];
        const rows = { width: 102, primary: { remainingPct: 84, elapsedPct: 55 }, secondary: { remainingPct: 37, elapsedPct: 60 } };
        const options = { themeMode, paletteView: { base: 'neon', activeId: 'neon', rev: 1, light: {}, dark: {} } };
        const svg = buildStatusBarHoverSvgs({ usedTokens: 42, limitTokens: 100, width: 102 }, rows, options);
        expect(svg.context.svgXml).toContain(`M1 1h42v8H1z" fill="${c.meter}`);
        expect(svg.quota.svgXml).toContain(`M1 1h84v4H1z" fill="${c.short}`);
        expect(svg.quota.svgXml).toContain(`M1 11h37v4H1z" fill="${c.week}`);
        expect(svg.quota.svgXml).toContain('M46 0v6M41 10v6');
        const used = buildPrimaryQuotaBarSvg({ ...rows, directionMode: 'used' }, options).svgXml;
        expect(used).toContain('M1 1h16v4');
        expect(used).toContain('M1 11h63v4');
        expect(used).toContain('M56 0v6M61 10v6');
        expect(svg.quota.hasTimeMark).toBe(true);
        expect(buildPrimaryQuotaBarSvg({ primary: { remainingPct: 84 } }).hasTimeMark).toBe(false);
        const alerts = buildPrimaryQuotaBarSvg({ primary: { remainingPct: 35 }, secondary: { remainingPct: 15 } }, options).svgXml;
        expect(alerts).toContain(c.warning);
        expect(alerts).toContain(c.critical);
        for (const css of [getComposerOverlayCss(), getTopBarOverlayCss()]) {
            for (const key of ['meter', 'short', 'week', 'track'] as const) {
                expect(css).toContain(`--ed-${key}:${c[key]}`);
            }
        }
    });

    it('preserves both alert patterns under the two combined SVG caps, including high contrast', () => {
        for (const explicitTheme of ['paper', 'ink', 'light', 'dark', 'hc-dark', 'hc-light'] as const) {
            const t = resolveStatusBarTheme({ explicitTheme, a11yPatternOverlay: true });
            const x = buildStatusBarHoverSvgs({ usedTokens: 310000, limitTokens: 1000000, width: 96, compactionLimit: 512000,
                partitions: { chat: 40, skills: 30, rules: 20, tool_results: 80, tool_calls: 15, system: 10, thinking: 8 } },
            { width: 88, primary: { remainingPct: 22, elapsedPct: 50 }, secondary: { remainingPct: 8, elapsedPct: 40 } }, t);
            expect(x.quota.svgXml).toContain('url(#w)');
            expect(x.quota.svgXml).toContain('url(#x)');
            expect(x.totalRawB64Chars).toBeLessThanOrEqual(2400);
            expect(x.totalDataUriChars).toBeLessThanOrEqual(3200);
            expect(x.withinBudget).toBe(true);
        }
        const missing = buildPrimaryQuotaBarSvg({ primary: { remainingPct: null } });
        const zero = buildPrimaryQuotaBarSvg({ primary: { remainingPct: 0 } });
        expect(missing.svgXml).not.toEqual(zero.svgXml);
    });
});
