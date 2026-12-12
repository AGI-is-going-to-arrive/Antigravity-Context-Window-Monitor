import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildPublishedMonitorObservation } from '../src/core/context-display';
import { getCopyRegister, getLanguage, setCopyRegisterInMemory, setLanguageInMemory } from '../src/i18n-core';
import { groupModelQuotas } from '../src/model-quota';
import type { ModelConfig, QuotaWindowSummary, UserQuotaSummary } from '../src/models';
import { buildQuotaCapUiSummary, formatQuotaLevelPercent, formatQuotaWindowPercent } from '../src/monitor-overview';
import { buildAccountStatusPanel, type AccountSnapshot } from '../src/webview-account-popover';
import { buildLowQuotaWarningBannerHtml, buildQuotaCard, evaluateLowQuotaWarning } from '../src/webview-overview-tab';
import { buildModelQuotaGrid } from '../src/webview-profile-tab';
import {
    buildMonitorDocumentHtml, buildMonitorTabsPayload, buildNativeHudHtml, CANONICAL_MAIN_TABS,
} from '../src/webview-document';

const lang = getLanguage();
const register = getCopyRegister();
beforeEach(() => setLanguageInMemory('en'));
afterEach(() => {
    setLanguageInMemory(lang);
    setCopyRegisterInMemory(register);
});

const now = Date.UTC(2030, 4, 20, 12);
const base = { usage: null, modelConfigs: [], now };
const subject = {
    subjectCascadeId: 'active', backendEpoch: 1, windowId: 'local', dataRevision: 2, selectionRevision: 1,
};

function windows(short: number | null, weekly: number | null, reset = true): UserQuotaSummary {
    const win = (window: string, remainingFraction: number | null, hours: number): QuotaWindowSummary => {
        const resetAt = reset ? now + hours * 3_600_000 : null;
        return { window, bucketId: window, displayName: window, remainingFraction, resetAt,
            resetTime: resetAt ? new Date(resetAt).toISOString() : null };
    };
    return { groups: [{ pool: 'gemini', displayName: 'Gemini', buckets: [],
        fiveHour: win('5h', short, 4), weekly: win('weekly', weekly, 42) }] };
}

function chip(html: string, metric: string) {
    const button = html.split('data-hud-metric="' + metric + '"')[1]?.split('</button>')[0];
    expect(button, metric).toBeDefined();
    return button;
}

describe('B35 shared shell', () => {
    it.each(['ide', 'app-sidecar'] as const)('embeds the complete icons and seven keyboard tabs on %s', surface => {
        setLanguageInMemory('both');
        for (const lockToMainAgent of [false, true]) {
            const html = buildMonitorDocumentHtml({ surface, now, primaryCompactLang: 'zh', initialTab: 'about',
                showPanelHoverTooltips: false, lockToMainAgent });
            const header = html.split('<div class="panel-topbar">')[1].split('<div class="native-hud-host"')[0];
            expect(header).not.toMatch(/\b(?:undefined|NaN)\b|\stitle="/);
            expect(html).toContain('data-hide-hover-tips="true"');
            for (const id of ['refreshBtn', 'topbarAboutBtn', 'lockMainBtn', 'displayPrivacyToggle', 'acctPopoverTrigger']) {
                const button = header.split('id="' + id + '"')[1].split('</button>')[0];
                expect(button, id).toMatch(/<svg [^>]*aria-hidden="true"[^>]*><path d="M[^"]+" fill="none" stroke="currentColor"/);
                expect(button).toContain('data-tip-body="');
            }
            expect(header).toContain('data-action="toggleLockMain" aria-pressed="' + lockToMainAgent + '"');
            expect(header).toContain('data-utility-view="about" aria-pressed="true"');
            expect(header.match(/role="tab"/g)).toHaveLength(7);
            const buttons = [...header.matchAll(/<button[^>]*role="tab"[^>]*>[\s\S]*?<\/button>/g)].map(m => m[0]);
            for (const [idx, id] of CANONICAL_MAIN_TABS.entries()) {
                expect(buttons[idx]).toContain('aria-controls="tab-' + id + '"');
                expect(buttons[idx]).toContain('tabindex="' + (idx ? -1 : 0) + '"');
                expect(buttons[idx]).toContain('data-popover-key="nav:tab:' + id + '"');
                expect(buttons[idx]).toContain('data-tip-body="');
                expect(buttons[idx]).toMatch(/class="tab-label-short" aria-hidden="true">[\u4e00-\u9fff]+</);
            }
        }
    });

    it('uses the panel register, pattern and clock for quota SSR, updates and the client', () => {
        setCopyRegisterInMemory('technical');
        const input = { now, surface: 'ide' as const, quotaSummary: windows(.84, .08),
            settings: { copyRegister: 'plain' as const, a11yPatternOverlay: true, ideShowNativeHudBar: true,
                quotaWindowMode: '7d' as const, quotaDirectionMode: 'used' as const } };
        const html = buildMonitorDocumentHtml(input);
        const tabs = buildMonitorTabsPayload(input);
        expect(tabs.models).toContain('>Check latest quota</span>');
        expect(tabs.models).toContain('data-elapsed-pct="75.0" style="left:75.0%"');
        expect(tabs.models).toContain('fill="url(#acm-pat-danger-cross)"');
        expect(tabs.models).not.toContain('class="q-pattern-off"');
        expect(html).toContain('"quotaCopyRegister":"plain"');
        expect(html).toContain('id="acm-pat-danger-cross"');
        expect(html).toContain('data-a11y-pattern="true"');
        expect(chip(tabs.nativeHud, 'quota')).toContain('data-quota-horizon="7d"');
        expect(getCopyRegister()).toBe('technical');
    });
});

describe('Quota levels across the shell', () => {
    it('retains exact boundaries, unknowns and the original fractional formatter', () => {
        for (const value of [null, undefined, NaN, -1, 0, .2, 15, 35, 65, 85, 99.37, 100, 101]) {
            const expected = formatQuotaWindowPercent(value == null ? null : value / 100);
            expect(formatQuotaLevelPercent(value, false)).toBe(expected);
            expect(formatQuotaLevelPercent(value, true)).toBe(expected);
        }
        expect(formatQuotaWindowPercent(.351)).toBe('35%');
        expect(formatQuotaLevelPercent(35.1, true)).toBe('35%');
        expect(formatQuotaLevelPercent(64.9, false)).toBe('65%');
    });

    it.each(['remaining', 'used'] as const)('formats %s for both periods, the account panel and accessible values', quotaDirectionMode => {
        const left = quotaDirectionMode === 'remaining';
        const values = left ? ['35.1%', '15.1%', '&gt;35%', '&gt;15%'] : ['64.9%', '84.9%', '&lt;65%', '&lt;85%'];
        const snapshot: AccountSnapshot = {
            email: 'account@example.invalid', name: 'Account', tierName: '', planName: '', isActive: true, lastSeen: '',
            earliestResetTime: '', allResetTimes: [], resetPools: [35.1, 15.1, 35.001, 15.001].map(remainingPercent => ({
                modelLabels: ['Test'], modelIds: [], resetTime: '', remainingPercent,
            })),
        };
        const panel = buildAccountStatusPanel([snapshot], {}, { quotaDirectionMode, privacyMasked: true });
        const direction = left ? 'Remaining' : 'Used';
        for (const value of values) {
            expect(panel).toContain('>' + value + '</span>');
            expect(panel).toContain('data-tip-title="' + direction + ' ' + value + '"');
        }
        for (const n of [0, 2]) {
            const quotaSummary = n === 0 ? windows(.351, .151) : windows(.35001, .15001);
            const overview = buildQuotaCard(groupModelQuotas([], quotaSummary), { now, quotaDirectionMode });
            const render = (quotaView: 'cards' | 'table') => buildModelQuotaGrid([], { quotaSummary, quotaView, nowMs: now, quotaDirectionMode });
            const cards = render('cards');
            const table = render('table');
            for (const value of values.slice(n, n + 2)) {
                expect(overview).toContain('<strong>' + value + '</strong>');
                expect(overview).toContain('aria-valuetext="' + value + '"');
                expect(cards).toContain('class="quota-dual-pct-val">' + value + '</span>');
                expect(cards).toContain('aria-valuetext="' + value + ' ' + direction + '"');
                expect(table).toContain('aria-valuetext="' + direction + ' ' + value + '"');
            }
            expect(cards).toContain('aria-valuenow="' + (left ? (n ? '35.001' : '35.1') : (n ? '64.999' : '64.9')) + '"');
            expect(cards).toContain('var(--ed-short)');
            expect(cards).toContain('var(--ed-warn)');
            expect(cards).not.toContain('var(--ed-danger)');
        }
    });
});

describe('B35 native HUD', () => {
    it.each([
        ['5h', 'remaining', '5h', 'left 84%', '16', 20],
        ['7d', 'used', '7d', 'used 63%', '63', 75],
        ['tightest', 'remaining', '7d', 'left 37%', '63', 75],
    ] as const)('ties the %s %s chip, consumption label, track and tick to the same window',
        (quotaWindowMode, quotaDirectionMode, window, value, width, elapsed) => {
            const hud = buildNativeHudHtml({ ...base, quotaSummary: windows(.84, .37), quotaWindowMode, quotaDirectionMode });
            const q = chip(hud, 'quota');
            expect(q).toContain(value);
            expect(q).toContain('data-quota-horizon="' + window + '"');
            expect(q).toContain('style="width:' + width + '%"');
            expect(q).toContain('used ' + width + '%');
            expect(q).toContain('class="q-elapsed" style="left:' + elapsed + '%"');
            expect(q).toContain('time elapsed ' + elapsed + '%');
            expect(q).toContain('Gemini');
            for (const key of ['speed', 'ttft', 'cache', 'context', 'team', 'quota', 'cost']) {
                expect(chip(hud, key)).toContain('data-navigate-tab="');
            }
            expect(hud).not.toContain('tabindex="0"');
        });

    it('keeps missing, zero and isolated readings distinct, without borrowing a reset', () => {
        const quota = (short: number | null, weekly: number | null, reset = true, custom = false) =>
            chip(buildNativeHudHtml({ ...base, quotaSummary: windows(short, weekly, reset),
                quotaWindowMode: '7d', isCustomModelActive: custom }), 'quota');
        expect(quota(.8, null)).toContain('>—</span>');
        expect(quota(.8, null)).not.toContain('quota-fill');
        expect(quota(.8, 0)).toContain('left 0%');
        expect(quota(.8, 1)).toContain('width:0%');
        expect(quota(.8, .6, false)).not.toContain('q-elapsed');
        expect(quota(.8, .6, true, true)).not.toContain('quota-fill');
    });

    it('does not relabel the picker as a 5-hour reading when only a weekly window was reported', () => {
        const quotaSummary = windows(null, .68);
        delete quotaSummary.groups[0].fiveHour;
        const modelConfigs: ModelConfig[] = [{
            model: 'MODEL_PLACEHOLDER_M535', label: 'Gemini', supportsImages: false,
            allowedTiers: [], mimeTypeCount: 0, isRecommended: false, supportedMimeTypes: [],
            quotaInfo: { remainingFraction: .351, resetTime: new Date(now + 3600000).toISOString() },
        }];
        const params = { ...base, quotaSummary, modelConfigs };
        expect(chip(buildNativeHudHtml(params), 'quota')).toContain('>—</span>');
        const tightest = chip(buildNativeHudHtml({ ...params, quotaWindowMode: 'tightest' }), 'quota');
        expect(tightest).toContain('Week left 68%');
        expect(tightest).toContain('data-quota-horizon="7d"');
        expect(chip(buildNativeHudHtml({ ...base, modelConfigs }), 'quota')).toContain('5h left 35.1%');
    });

    it('selects the lowest pool and evaluates unrounded thresholds', () => {
        const quotaSummary = windows(.95, .5);
        const premium = { ...windows(.35001, .1).groups[0], pool: 'premium' as const };
        quotaSummary.groups.push(premium);
        const hud = () => buildNativeHudHtml({ ...base, quotaSummary });
        expect(chip(hud(), 'quota')).toContain('Claude / GPT');
        for (const [remaining, tone] of [[.35001, 'good'], [.35, 'warn'], [.15001, 'warn'], [.15, 'danger']] as const) {
            premium.fiveHour!.remainingFraction = remaining;
            expect(hud()).toContain('class="native-hud-chip is-' + tone + '" data-hud-metric="quota"');
        }
    });

    it.each([[.351, '35.1%', '64.9%'], [.151, '15.1%', '84.9%'], [.35001, '&gt;35%', '&lt;65%']] as const)(
        'avoids rounding %s across an alert boundary', (rem, left, used) => {
            const params = { ...base, quotaSummary: windows(rem, null) };
            const q = chip(buildNativeHudHtml(params), 'quota');
            expect(q).toContain('left ' + left);
            expect(q).toContain('used ' + used);
            expect(chip(buildNativeHudHtml({ ...params, quotaDirectionMode: 'used' }), 'quota')).toContain('used ' + used);
        });

    it('does not treat a missing reset as evidence of a new cycle or another group as the active team', () => {
        const summary = windows(.42, .81);
        summary.groups[0].weekly!.resetTime = null;
        const hud = buildNativeHudHtml({ ...base, activeCascadeId: 'one', quotaSummary: summary, quotaWindowMode: '7d',
            swarmOverview: { rootId: 'two', members: [{ cascadeId: 'other', memberName: 'Helper' }] } });
        expect(chip(hud, 'quota')).toContain('left 81%');
        expect(chip(hud, 'quota')).not.toContain('q-elapsed');
        expect(chip(hud, 'team')).toContain('Not reported');
    });

    it('shows the measured basis and a separate auto-summary warning, keeping root and helper counts distinct', () => {
        const observation = buildPublishedMonitorObservation({ ...subject, measuredModel: 'Measured',
            compactionLimit: 100000, nativeLimit: 400000, usedTokens: 90000, requestedBasis: 'native' });
        const hud = buildNativeHudHtml({ ...base, observation, todayCostUsd: 77, sessionCostUsd: 888,
            copyRegister: 'plain', swarmOverview: { rootId: 'active', members: [
                { cascadeId: 'active', memberName: 'Root' }, { cascadeId: 'sub', memberName: 'Helper' }] } });
        expect(chip(hud, 'context')).toContain('22.5%');
        expect(chip(hud, 'context')).toContain('Auto-summary 90%');
        expect(hud).toContain('data-compaction-warning="critical"');
        expect(hud).toContain('data-hud-team-count="1"');
        expect(hud).toContain('>Measured</span>');
        expect(chip(hud, 'cost')).toContain('>—</span>');
        expect(hud).not.toContain('$888');
    });

    it('never reuses the previous subject’s speed, cache or cost for a fresh or incomplete observation', () => {
        for (const isZeroStepFresh of [false, true]) {
            const observation = buildPublishedMonitorObservation({ ...subject, isZeroStepFresh, isIncomplete: !isZeroStepFresh });
            const hud = buildNativeHudHtml({ ...base, observation, todayCostUsd: 355, sessionCostUsd: 75,
                speedSample: { displaySpeed: null, rawSpeed: 94, isShortSample: true, isWaitingTtft: false } });
            expect(chip(hud, 'context')).toContain(isZeroStepFresh ? '>0%</span>' : '>—</span>');
            for (const key of ['speed', 'cache', 'cost']) { expect(chip(hud, key)).toContain('>—</span>'); }
            expect(hud).not.toContain('94.0 tok/s');
        }
    });
});

describe('Quota cycles at render time', () => {
    const past = now - 60_000;
    const iso = (ms: number) => new Date(ms).toISOString();
    function expire(win: QuotaWindowSummary, at = past) {
        win.resetAt = at;
        win.resetTime = iso(at);
    }
    function picker(left: number, resetTime: string): ModelConfig {
        return { model: 'MODEL_PLACEHOLDER_M535', label: 'Gemini', supportsImages: false,
            allowedTiers: [], mimeTypeCount: 0, isRecommended: false, supportedMimeTypes: [],
            quotaInfo: { remainingFraction: left, resetTime } };
    }
    const modes = ['remaining', 'used'] as const;
    it.each(modes)('retires an exhausted short window before comparing either horizon in %s mode', quotaDirectionMode => {
        const quotaSummary = windows(0, .72);
        expire(quotaSummary.groups[0].fiveHour!);
        const modelConfigs = [picker(0, iso(past))];
        const original = JSON.stringify({ quotaSummary, modelConfigs });
        const params = { ...base, modelConfigs, quotaSummary, quotaDirectionMode, surface: 'app-sidecar' as const,
            backendStatus: 'connected' as const, settings: { quotaNotificationThreshold: 20 } };
        const tabs = buildMonitorTabsPayload(params);
        const q = chip(tabs.nativeHud, 'quota');
        expect(q).toContain('Awaiting update');
        expect(q).not.toMatch(/Exhausted|left 0%|used 100%|quota-fill|q-elapsed/);
        expect(tabs.nativeHud).not.toMatch(/5-hour quota (?:remaining 0|used 100)%/);
        expect(tabs.overview).not.toContain('id="lowQuotaBanner"');
        expect(tabs.overview).toContain('Awaiting update');
        expect(tabs.models).toContain('Awaiting update');
        expect(tabs.models).not.toContain('Used ≥85%');
        const tight = buildMonitorTabsPayload({ ...params, quotaWindowMode: 'tightest' });
        expect(chip(tight.nativeHud, 'quota')).toContain('data-quota-horizon="7d"');
        expect(chip(tight.nativeHud, 'quota')).toContain(quotaDirectionMode === 'used' ? 'used 28%' : 'left 72%');
        expect(tight.overview).toContain('data-quota-win-tag="7d"');
        expect(tight.overview).not.toContain('· Tighter');
        expect(tight.models).toContain('data-quota-effective-window="7d"');
        expect(JSON.stringify({ quotaSummary, modelConfigs })).toBe(original);
    });

    it('keeps last-cycle zero, current zero and missing data separate for a fixed week', () => {
        const quotaSummary = windows(.4, 0);
        const weekly = quotaSummary.groups[0].weekly!;
        const render = () => chip(buildNativeHudHtml({ ...base, quotaSummary, quotaWindowMode: '7d' }), 'quota');
        expect(render()).toContain('Exhausted');
        expire(weekly, now);
        expect(render()).toContain('Awaiting update');
        expect(render()).not.toMatch(/Exhausted|40%|left 0%|quota-fill/);
        setLanguageInMemory('zh');
        expect(render()).toContain('等待读取');
        setLanguageInMemory('en');
        expect(chip(buildNativeHudHtml({ ...base, quotaSummary, quotaWindowMode: 'tightest' }), 'quota')).toContain('5h left 40%');
        expire(weekly, now + 60_000);
        expect(render()).toContain('Exhausted');
        weekly.remainingFraction = null;
        expect(render()).not.toMatch(/Awaiting update|Exhausted/);
    });

    it('skips expired groups and hides their old alert, value and elapsed tick from cards and the table', () => {
        const quotaSummary = windows(.01, .02);
        expire(quotaSummary.groups[0].fiveHour!);
        expire(quotaSummary.groups[0].weekly!);
        quotaSummary.groups.push({ ...windows(.64, .8).groups[0], pool: 'premium' });
        const opts = { quotaSummary, quotaWindowMode: 'tightest' as const, nowMs: now };
        const hud = buildNativeHudHtml({ ...base, ...opts });
        expect(chip(hud, 'quota')).toContain('Claude / GPT');
        expect(hud).toContain('Gemini');
        expect(hud).toContain('Awaiting update');
        for (const quotaView of ['cards', 'table'] as const) {
            const grid = buildModelQuotaGrid([], { ...opts, quotaView });
            expect(grid).toContain('Awaiting update');
            expect(grid).not.toMatch(/aria-valuenow="[12]"|Used ≥85%/);
            expect(grid.match(/class="q-elapsed"/g)).toHaveLength(2);
        }
    });

    it.each([null, '', '0', 'not-a-date', '1970-01-01T00:00:00Z', '2029-02-30T12:00:00Z'])(
        'does not borrow the expired picker time for an explicit reading with reset %s', resetTime => {
            const quotaSummary = windows(0, .75);
            Object.assign(quotaSummary.groups[0].fiveHour!, { resetTime, resetAt: 0 });
            const modelConfigs = [picker(0, iso(past))];
            const q = chip(buildNativeHudHtml({ ...base, modelConfigs, quotaSummary, quotaWindowMode: 'tightest' }), 'quota');
            expect(q).toContain('5h left 0%');
            expect(q).toContain('Exhausted');
            expect(q).toContain('Reset time unavailable');
            expect(q).not.toMatch(/Awaiting update|q-elapsed/);
            const grid = buildModelQuotaGrid(modelConfigs, { quotaSummary, nowMs: now });
            expect(grid).toContain('aria-valuenow="0"');
            expect(grid).toContain('Reset time unavailable');
        });

    it('expires the old single window without discarding a current sibling or inventing a reset', () => {
        const modelConfigs = [picker(0, iso(past))];
        const render = () => chip(buildNativeHudHtml({ ...base, modelConfigs }), 'quota');
        expect(render()).toContain('Awaiting update');
        expect(buildQuotaCard(groupModelQuotas(modelConfigs), { now })).not.toContain('aria-valuenow="0"');
        modelConfigs.push(picker(.76, ''));
        expect(render()).toContain('left 76%');
        expect(render()).not.toMatch(/Exhausted|q-elapsed/);
        const grid = buildModelQuotaGrid(modelConfigs, { nowMs: now });
        expect(grid).toContain('aria-valuenow="76"');
        expect(grid).not.toContain('Used ≥85%');
        expect(grid).not.toContain('class="q-elapsed"');
    });

    it('separates missing readings, passed resets, measured zero and zero without a reset', () => {
        const quotaSummary = windows(null, null);
        const win = quotaSummary.groups[0].fiveHour!;
        const render = () => chip(buildNativeHudHtml({ ...base, quotaSummary }), 'quota');
        expect(render()).toContain('>—</span>');
        expect(render()).not.toMatch(/Awaiting update|Exhausted|q-elapsed/);
        win.remainingFraction = 0;
        expire(win);
        expect(render()).toContain('Awaiting update');
        expect(render()).not.toMatch(/left 0%|Exhausted|q-elapsed/);
        expire(win, now + 60_000);
        expect(render()).toContain('left 0%');
        expect(render()).toContain('Exhausted');
        expect(render()).toContain('q-elapsed');
        win.resetTime = null;
        win.resetAt = null;
        expect(render()).toContain('Exhausted');
        expect(render()).toContain('Reset time unavailable');
        expect(render()).not.toMatch(/Awaiting update|q-elapsed/);
    });

    it('does not reintroduce an expired low reading through picker fallback or precomputed alerts', () => {
        const quotaSummary = windows(0, 0);
        expire(quotaSummary.groups[0].fiveHour!);
        expire(quotaSummary.groups[0].weekly!);
        const groups = groupModelQuotas([picker(.02, iso(now + 3600000))], quotaSummary);
        expect(evaluateLowQuotaWarning(groups, 20, false, now)).toBeNull();
        expect(buildLowQuotaWarningBannerHtml({ threshold: 20, pools: [
            { poolKey: 'gemini', label: 'Gemini', remainingPct: 0, resetTime: iso(past) },
        ] }, now)).toBe('');
        expire(quotaSummary.groups[0].weekly!, now + 1000);
        expect(evaluateLowQuotaWarning(groups, 20, false, now)?.pools[0].remainingPct).toBe(0);
    });

    it('does not imply a current amount from an expired cap and preserves reference controls and settled history', () => {
        const quotaSummary = windows(0, .8);
        expire(quotaSummary.groups[0].fiveHour!);
        const quotaCapSummary = buildQuotaCapUiSummary(null, { quotaSummary });
        const cap = quotaCapSummary.pools.gemini.fiveHour;
        cap.compactValueText = cap.valueText = 'old-cycle-value';
        cap.settledCycles = [{
            resetEpoch: past, settledAtMs: past, settledTimeText: '04/01', pairedCostUsd: 1, pairedBurnFraction: .1,
            burnPctText: '10%', impliedCapUsd: 10, formattedCap: '~$10', formattedPairedCost: '$1',
            confidence: 'calibrated', cacheHitPct: null, cacheHitText: '—', outputSharePct: null,
            dominantModel: null, dominantModelLabel: 'Archive', contaminated: null,
        }];
        const opts = { now, quotaSummary, quotaCapSummary };
        const models = buildModelQuotaGrid([], { ...opts, nowMs: now });
        expect(models).toContain('data-cycle-window="5h"');
        expect(models).toContain('data-action="pinQuotaCapBaseline"');
        for (const html of [models, buildNativeHudHtml({ ...base, ...opts }),
            buildQuotaCard(groupModelQuotas([], quotaSummary), opts)]) {
            expect(html).toContain('Awaiting update');
            expect(html).not.toContain('old-cycle-value');
        }
        expect(cap.compactValueText).toBe('old-cycle-value');
    });
});
