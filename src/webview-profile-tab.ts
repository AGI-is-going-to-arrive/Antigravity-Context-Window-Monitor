// ─── Profile Tab Content Builder ─────────────────────────────────────────────

import { currentAICredits } from './account-credits';
import { maskedControlHandle, maskAccountText, maskModelConfigOutput, maskQuotaCapOutput } from './core/privacy-mask';
import { formatCurrencyAmount, resolveCurrencyConfig, type CurrencyCode, type CurrencyInput } from './core/currency';
import {
    QUOTA_CAP_DISCLAIMER_EN,
    QUOTA_CAP_DISCLAIMER_ZH,
    type QuotaCapEstimator,
    type QuotaCapPersistedState,
} from './core/quota-cap-estimator';
import {
    formatNumber,
    formatQuotaCapProvenanceLabel,
    formatQuotaCapValueText,
    getLanguage,
    getCopyRegister,
    t,
    tBi,
    tHtml,
} from './i18n-core';
import {
    buildQuotaCapUiSummary,
    formatQuotaLevelPercent,
    sanitizeQuotaSummaryForPrivacy,
    type AgyUsageCliUiStatus,
    type QuotaCapPoolUiSummary,
    type QuotaCapUiSummary,
    type QuotaCapWindowUiSummary,
} from './monitor-overview';
import { ModelConfig, UserStatusInfo, getQuotaPoolKey, resolveModelId, type QuotaWindowSummary, type UserQuotaSummary } from './models';
import {
    projectQuotaDisplay,
    type QuotaDirectionMode,
    type QuotaWindowMode,
} from './quota-runway';
import { formatResetAbsolute, formatResetCountdown } from './reset-time';
import { ICON } from './webview-icons';
import { esc, fritschCarlsonPath, richTipBiAttrs as richTipAttrs, slugKey, tBiHtml } from './webview-helpers';
import { getDaysUntilBillingDay } from './billing-day';
import { groupModelQuotas, summarizeQuotaReadings, type ModelQuotaGroup, type QuotaEffort } from './model-quota';
import { parsePositivePoolResetMs } from './pool-utils';

export type QuotaValuationBasis = 'actual_api_1x' | 'pool_baseline_weighted';
export type QuotaAlignedTableSortCol = 'pool' | 'used' | '7d' | 'cap';
export type QuotaAlignedTableSortDir = 'none' | 'desc' | 'asc';
export type QuotaPaceDeadbandStatus =
    | 'on_pace'
    | 'under_pace'
    | 'over_pace'
    | 'critical_over_pace'
    | 'reset_time_unknown';

export type QuotaOlsStatus =
    | 'reset_pending'
    | 'exhausted'
    | 'insufficient_samples'
    | 'reset_time_unknown'
    | 'depletes_before_reset'
    | 'stale_projection_reanchoring'
    | 'safe_until_reset';

export interface QuotaBurnSamplePoint {
    tsMs?: number;
    tMs?: number;
    t?: number;
    tFrac?: number;
    remPct?: number;
    remainingPct?: number;
    y?: number;
}

export interface QuotaBurnPoolInput {
    id: string;
    nameEn: string;
    nameZh?: string;
    windowKind?: '5h' | '7d' | 'custom';
    windowMinutes?: number;
    remainingPct: number;
    elapsedPct?: number | null;
    cycleStartMs?: number | null;
    resetAtMs?: number | null;
    resetTime?: string | null;
    nowMs?: number | null;
    resetPending?: boolean;
    color?: string;
    dash?: string;
    samples?: readonly QuotaBurnSamplePoint[];
    account?: string;
    accountAlias?: string;
    capUsd1x?: number | null;
    capUsdPoolBaseline?: number | null;
    otherCreditsText?: string;
}

export interface QuotaPoolOlsResult {
    status: QuotaOlsStatus;
    slope: number;
    slopePerMs: number;
    tZeroMs: number | null;
    endFrac: number;
    endRem: number;
    etaTimeEn: string | null;
    etaTimeZh: string | null;
    resetTimeUnknown: boolean;
}

export interface QuotaAlignedTableRow {
    id: string;
    poolEn: string;
    poolZh: string;
    account: string;
    accountAlias?: string;
    tierLabel?: string;
    window5h?: { remainingPct: number; elapsedPct?: number | null } | null;
    window7d?: { remainingPct: number; elapsedPct?: number | null } | null;
    expired5h?: boolean;
    expired7d?: boolean;
    capUsd1x?: number | null;
    capUsdPoolBaseline?: number | null;
    cap7dUsd1x?: number | null;
    cap7dUsdPoolBaseline?: number | null;
    otherCredits?: string;
    forecastTextEn?: string;
    forecastTextZh?: string;
    forecastTone?: string;
}

export interface QuotaUsedBarVisual {
    usedPct: number | null;
    barTone: '' | 'is-healthy' | 'is-warn' | 'is-attention';
    barColor: string;
    patternId: string;
    showHankoAlert: boolean;
}

/** Severity follows consumption even when the bar shows what is left. */
export function resolveQuotaUsedBarVisual(remainingPct: number | null, horizon: '5h' | '7d' = '5h'): QuotaUsedBarVisual {
    const usedPct = remainingPct !== null && Number.isFinite(remainingPct) && remainingPct >= 0 && remainingPct <= 100
        ? 100 - remainingPct : null;
    const danger = usedPct !== null && usedPct >= 85;
    const warn = usedPct !== null && usedPct >= 65;
    return {
        usedPct,
        barTone: danger ? 'is-attention' : warn ? 'is-warn' : usedPct === null ? '' : 'is-healthy',
        barColor: danger ? 'var(--ed-danger)' : warn ? 'var(--ed-warn)' : usedPct === null ? ''
            : horizon === '7d' ? 'var(--ed-week)' : 'var(--ed-short)',
        patternId: danger ? 'acm-pat-danger-cross' : warn ? 'acm-pat-warn-hatch' : 'acm-pat-solid',
        showHankoAlert: danger,
    };
}

/** Project only the live reading. Keep the original summary, reset and history intact. */
export function quotaGroupAt(group: ModelQuotaGroup, now: number) {
    // resetAt is a derived cache. Never borrow a picker time for an explicit window.
    const windowAt = (win?: QuotaWindowSummary) => {
        const at = parsePositivePoolResetMs(win?.resetTime);
        const expired = at !== null && at <= now;
        return { expired, reading: win && {
            ...win, resetTime: at === null ? null : win.resetTime,
            remainingFraction: expired ? null : win.remainingFraction,
        } };
    };
    if (group.fiveHourQuota || group.weeklyQuota) {
        const short = windowAt(group.fiveHourQuota);
        const week = windowAt(group.weeklyQuota);
        return { ...group, fiveHourQuota: short.reading, weeklyQuota: week.reading,
            expired5h: short.expired, expired7d: week.expired };
    }

    // Legacy picker rows can have different resets. Recompute the range from
    // current siblings and leave all original effort rows available for detail.
    const current = group.readings.filter(r => !(r.resetAt != null && r.resetAt > 0 && r.resetAt <= now));
    const summary = current.length === group.readings.length ? group : summarizeQuotaReadings(current);
    const expired5h = group.readings.length
        ? current.length < group.readings.length && summary.minimum === null
        : (parsePositivePoolResetMs(group.resetTime) ?? Infinity) <= now;
    return { ...group, expired5h, expired7d: false,
        minimum: expired5h ? null : summary.minimum, maximum: expired5h ? null : summary.maximum,
        resetTime: summary.missingReset ? null : summary.resetTime };
}

export function computeQuotaWindowElapsedPct(
    resetTime: string | null | undefined,
    kind: '5h' | 'weekly' | 'custom',
    nowMs = Date.now(),
    windowMinutes?: number,
): number | null {
    if (!resetTime || !resetTime.trim()) {
        return null;
    }
    const resetAtMs = Date.parse(resetTime);
    if (!Number.isFinite(resetAtMs) || resetAtMs <= 0) {
        return null;
    }
    const winMin = typeof windowMinutes === 'number' && Number.isFinite(windowMinutes) && windowMinutes > 0
        ? windowMinutes
        : (kind === '5h' ? 300 : 10_080);
    const winMs = winMin * 60_000;
    const cycleStartMs = resetAtMs - winMs;
    const refNow = Number.isFinite(nowMs) ? nowMs : Date.now();
    const rawPct = ((refNow - cycleStartMs) / winMs) * 100;
    return Math.max(0, Math.min(100, Number(rawPct.toFixed(4))));
}

/**
 * Symmetric inclusive `[-5%, +5%]` (`1e-6` rounded) pace deadband evaluator.
 */
export function evaluateQuotaPaceDeadband(
    usedPct: number,
    elapsedPct: number | null | undefined,
): {
    status: QuotaPaceDeadbandStatus;
    deltaPct: number | null;
    tone: string;
    labelEn: string;
    labelZh: string;
} {
    if (elapsedPct === null || elapsedPct === undefined || !Number.isFinite(elapsedPct) || !Number.isFinite(usedPct)) {
        return {
            status: 'reset_time_unknown',
            deltaPct: null,
            tone: 'var(--ed-ink-muted)',
            labelEn: 'Pace unavailable',
            labelZh: '节奏未知',
        };
    }
    const deltaPct = Math.round((usedPct - elapsedPct) * 1e6) / 1e6;
    if (Math.abs(deltaPct) <= 5) {
        return {
            status: 'on_pace',
            deltaPct,
            tone: 'var(--ed-ink-secondary)',
            labelEn: 'On pace',
            labelZh: '节奏均衡',
        };
    }
    if (deltaPct < -5) {
        return {
            status: 'under_pace',
            deltaPct,
            tone: 'var(--ed-good-text)',
            labelEn: 'Comfortable pace',
            labelZh: '消耗偏慢',
        };
    }
    if (deltaPct > 15) {
        return {
            status: 'critical_over_pace',
            deltaPct,
            tone: 'var(--ed-danger-text)',
            labelEn: `Fast burn (+${Math.round(deltaPct)}%)`,
            labelZh: `消耗过快 (+${Math.round(deltaPct)}%)`,
        };
    }
    return {
        status: 'over_pace',
        deltaPct,
        tone: 'var(--ed-warn-text)',
        labelEn: `Ahead of pace (+${Math.round(deltaPct)}%)`,
        labelZh: `略快于时间 (+${Math.round(deltaPct)}%)`,
    };
}

export function extractActiveQuotaBurnSegment<T extends { tMs: number; remPct: number }>(
    pts: readonly T[],
): { segment: T[]; segStart: number } {
    const n = Array.isArray(pts) ? pts.length : 0;
    if (n <= 2) {
        return { segment: Array.isArray(pts) ? [...pts] : [], segStart: 0 };
    }
    let segStart = n - 1;
    for (let i = n - 1; i >= 1; i--) {
        const dtMs = pts[i].tMs - pts[i - 1].tMs;
        const stepDropE8 = Math.round((pts[i - 1].remPct - pts[i].remPct) * 1e8);
        if (dtMs > 0 && stepDropE8 > 0 && stepDropE8 >= dtMs) {
            segStart = i - 1;
        } else {
            break;
        }
    }
    if (segStart === n - 1 && n >= 2) {
        segStart = n - 2;
    }
    return { segment: pts.slice(segStart), segStart };
}

function resolveQuotaBurnClock(pool: QuotaBurnPoolInput): {
    rawPts: readonly QuotaBurnSamplePoint[];
    winMin: number;
    winMs: number;
    hasKnownReset: boolean;
    hasRawElapsed: boolean;
    elapsedVal: number;
    cycleStartMs: number;
    resetAtMs: number | null;
    nowMs: number;
    nowFrac: number;
} {
    const rawPts = Array.isArray(pool.samples) ? pool.samples : [];
    const winMin = Math.max(
        60,
        (typeof pool.windowMinutes === 'number' && Number.isFinite(pool.windowMinutes) && pool.windowMinutes > 0)
            ? pool.windowMinutes
            : (pool.windowKind === '7d' ? 10_080 : 300),
    );
    const winMs = winMin * 60_000;

    let parsedResetMs: number | null = null;
    if (typeof pool.resetAtMs === 'number' && Number.isFinite(pool.resetAtMs) && pool.resetAtMs > 0) {
        parsedResetMs = pool.resetAtMs;
    } else if (typeof pool.resetTime === 'string' && pool.resetTime.trim()) {
        const parsed = Date.parse(pool.resetTime);
        if (Number.isFinite(parsed) && parsed > 0) {
            parsedResetMs = parsed;
        }
    }

    const hasRawElapsed = typeof pool.elapsedPct === 'number' && Number.isFinite(pool.elapsedPct);
    const elapsedPct = hasRawElapsed ? Math.max(0, Math.min(100, Number(pool.elapsedPct))) : null;

    let firstExplicitMs: number | null = null;
    let lastExplicitMs: number | null = null;
    for (const p of rawPts) {
        if (!p) { continue; }
        const pMs = typeof p.tsMs === 'number' && Number.isFinite(p.tsMs)
            ? p.tsMs
            : (typeof p.tMs === 'number' && Number.isFinite(p.tMs)
                ? p.tMs
                : (typeof p.t === 'number' && Number.isFinite(p.t) ? p.t : null));
        if (pMs !== null) {
            if (firstExplicitMs === null || pMs < firstExplicitMs) { firstExplicitMs = pMs; }
            if (lastExplicitMs === null || pMs > lastExplicitMs) { lastExplicitMs = pMs; }
        }
    }

    const hasExplicitCycleStart = typeof pool.cycleStartMs === 'number' && Number.isFinite(pool.cycleStartMs);
    const hasKnownReset = parsedResetMs !== null || hasRawElapsed || hasExplicitCycleStart;

    let cycleStartMs = 0;
    if (hasExplicitCycleStart) {
        cycleStartMs = Number(pool.cycleStartMs);
    } else if (parsedResetMs !== null) {
        cycleStartMs = parsedResetMs - winMs;
    } else if (typeof pool.nowMs === 'number' && Number.isFinite(pool.nowMs) && elapsedPct !== null) {
        cycleStartMs = pool.nowMs - (elapsedPct / 100) * winMs;
    } else if (firstExplicitMs !== null) {
        cycleStartMs = firstExplicitMs;
    }
    cycleStartMs = Math.round(cycleStartMs * 1000) / 1000;

    const resetAtMs = hasKnownReset
        ? Math.round(((parsedResetMs !== null ? parsedResetMs : (cycleStartMs + winMs))) * 1000) / 1000
        : null;

    const rawNowMs = (typeof pool.nowMs === 'number' && Number.isFinite(pool.nowMs))
        ? pool.nowMs
        : (elapsedPct !== null
            ? (cycleStartMs + (elapsedPct / 100) * winMs)
            : (lastExplicitMs !== null ? lastExplicitMs : cycleStartMs));
    const nowMs = Math.round(rawNowMs * 1000) / 1000;
    const nowFrac = winMs > 0 ? Math.max(0, Math.min(1, (nowMs - cycleStartMs) / winMs)) : 0;

    return {
        rawPts,
        winMin,
        winMs,
        hasKnownReset,
        hasRawElapsed,
        elapsedVal: elapsedPct !== null ? elapsedPct : (nowFrac * 100),
        cycleStartMs,
        resetAtMs,
        nowMs,
        nowFrac,
    };
}

/**
 * 7-State Strict-Precedence Active-Segment OLS Quota Forecast Engine (`ISS-017`):
 * 1. `reset_pending`
 * 2. `exhausted`
 * 3. `insufficient_samples`
 * 4. `reset_time_unknown`
 * 5. `depletes_before_reset`
 * 6. `stale_projection_reanchoring`
 * 7. `safe_until_reset`
 */
export function computeQuotaPoolOls(pool: QuotaBurnPoolInput): QuotaPoolOlsResult {
    const clk = resolveQuotaBurnClock(pool);
    const remNow = Number.isFinite(pool.remainingPct) ? Number(pool.remainingPct) : Number.NaN;
    const resetTimeUnknown = !clk.hasKnownReset || clk.resetAtMs === null;

    // 1. reset_pending
    const resetReached = Boolean(
        pool.resetPending
        || (clk.hasRawElapsed && clk.elapsedVal >= 100)
        || (clk.resetAtMs !== null && Number.isFinite(clk.nowMs) && clk.nowMs >= clk.resetAtMs),
    );
    if (resetReached) {
        return {
            status: 'reset_pending',
            slope: 0,
            slopePerMs: 0,
            tZeroMs: null,
            endFrac: 1,
            endRem: Number.isFinite(remNow) ? Math.max(0, Math.min(100, remNow)) : 0,
            etaTimeEn: null,
            etaTimeZh: null,
            resetTimeUnknown: false,
        };
    }

    // 2. exhausted
    if (!Number.isFinite(remNow) || remNow <= 0) {
        return {
            status: 'exhausted',
            slope: 0,
            slopePerMs: 0,
            tZeroMs: null,
            endFrac: clk.nowFrac,
            endRem: 0,
            etaTimeEn: 'Exhausted',
            etaTimeZh: '已耗尽',
            resetTimeUnknown,
        };
    }

    const seenT = new Set<string>();
    const pts: Array<{ tMs: number; tFrac: number; remPct: number }> = [];
    for (const p of clk.rawPts) {
        if (!p) { continue; }
        const pRem = Number.isFinite(p.remPct)
            ? Number(p.remPct)
            : (Number.isFinite(p.remainingPct)
                ? Number(p.remainingPct)
                : (Number.isFinite(p.y) ? Number(p.y) : Number.NaN));
        const rawPTMs = Number.isFinite(p.tsMs)
            ? Number(p.tsMs)
            : (Number.isFinite(p.tMs)
                ? Number(p.tMs)
                : (Number.isFinite(p.t)
                    ? Number(p.t)
                    : (Number.isFinite(p.tFrac) ? (clk.cycleStartMs + Number(p.tFrac) * clk.winMs) : Number.NaN)));
        const pTMs = Number.isFinite(rawPTMs) ? (Math.round(rawPTMs * 1000) / 1000) : Number.NaN;
        if (Number.isFinite(pTMs) && Number.isFinite(pRem)) {
            const tk = pTMs.toFixed(3);
            if (!seenT.has(tk)) {
                seenT.add(tk);
                const normFrac = Number.isFinite(p.tFrac)
                    ? Math.max(0, Math.min(1, Number(p.tFrac)))
                    : (clk.winMs > 0 ? Math.max(0, Math.min(1, (pTMs - clk.cycleStartMs) / clk.winMs)) : 0);
                pts.push({ tMs: pTMs, tFrac: normFrac, remPct: pRem });
            }
        }
    }
    pts.sort((a, b) => a.tMs - b.tMs);

    // 3. insufficient_samples
    if (pts.length < 3) {
        return {
            status: 'insufficient_samples',
            slope: 0,
            slopePerMs: 0,
            tZeroMs: null,
            endFrac: 1,
            endRem: remNow,
            etaTimeEn: null,
            etaTimeZh: null,
            resetTimeUnknown,
        };
    }
    const spanMs = Math.round((pts[pts.length - 1].tMs - pts[0].tMs) * 1000) / 1000;
    const minSpanMs = clk.winMin > 360 ? (24 * 3600 * 1000) : (3600 * 1000);
    const stalenessMs = Math.max(0, Math.round((clk.nowMs - pts[pts.length - 1].tMs) * 1000) / 1000);
    if (spanMs < minSpanMs || stalenessMs > 1_800_000) {
        return {
            status: 'insufficient_samples',
            slope: 0,
            slopePerMs: 0,
            tZeroMs: null,
            endFrac: 1,
            endRem: remNow,
            etaTimeEn: null,
            etaTimeZh: null,
            resetTimeUnknown,
        };
    }

    const fitSegmentStats = (seg: ReadonlyArray<{ tMs: number; remPct: number }>): { slopePerMs: number; sxx: number; sxy: number } | null => {
        const sn = seg.length;
        if (sn < 2) { return null; }
        let ssx = 0;
        let ssy = 0;
        for (const sp of seg) {
            ssx += sp.tMs;
            ssy += sp.remPct;
        }
        const smx = ssx / sn;
        const smy = ssy / sn;
        let ssxx = 0;
        let ssxy = 0;
        for (const sp of seg) {
            const sdx = sp.tMs - smx;
            ssxx += sdx * sdx;
            ssxy += sdx * (sp.remPct - smy);
        }
        return ssxx > 1e-6 ? { slopePerMs: ssxy / ssxx, sxx: ssxx, sxy: ssxy } : null;
    };

    const cycFit = fitSegmentStats(pts);
    if (!cycFit) {
        return {
            status: 'insufficient_samples',
            slope: 0,
            slopePerMs: 0,
            tZeroMs: null,
            endFrac: 1,
            endRem: remNow,
            etaTimeEn: null,
            etaTimeZh: null,
            resetTimeUnknown,
        };
    }

    let chosenFit = cycFit;
    const lastPt = pts[pts.length - 1];
    const recentPts = pts.filter(p => (lastPt.tMs - p.tMs) <= 7_200_000);
    let usedTrailing2h = false;
    const minRecentSpanMs = (clk.winMin <= 360 && spanMs >= 3_600_000) ? 3_600_000 : 900_000;
    if (recentPts.length >= 3) {
        const rSpanMs = Math.round((recentPts[recentPts.length - 1].tMs - recentPts[0].tMs) * 1000) / 1000;
        const rDrop = recentPts[0].remPct - recentPts[recentPts.length - 1].remPct;
        if (rSpanMs >= minRecentSpanMs && rDrop >= 2 - 1e-6) {
            const fitted2h = fitSegmentStats(recentPts);
            if (fitted2h !== null) {
                if (fitted2h.slopePerMs < chosenFit.slopePerMs) {
                    chosenFit = fitted2h;
                }
                usedTrailing2h = true;
            }
        }
    }
    if (!usedTrailing2h) {
        const activeInfo = extractActiveQuotaBurnSegment(pts);
        const fittedActive = fitSegmentStats(activeInfo.segment);
        if (fittedActive !== null && fittedActive.slopePerMs < chosenFit.slopePerMs) {
            chosenFit = fittedActive;
        }
    }

    const mMs = chosenFit.slopePerMs;
    const isDepletingSlope = mMs < -1e-9 && chosenFit.sxy < 0;
    const mCycleFrac = isDepletingSlope ? (mMs * clk.winMs) : 0;
    const tZeroMs = isDepletingSlope
        ? Math.round(lastPt.tMs + (lastPt.remPct * chosenFit.sxx) / (-chosenFit.sxy))
        : null;

    // 3b. Stale pre-sleep crossing with remainingPct > 5 -> insufficient_samples
    if (tZeroMs !== null && tZeroMs <= clk.nowMs && remNow > 5) {
        return {
            status: 'insufficient_samples',
            slope: 0,
            slopePerMs: mMs,
            tZeroMs,
            endFrac: 1,
            endRem: remNow,
            etaTimeEn: null,
            etaTimeZh: null,
            resetTimeUnknown,
        };
    }

    // 4. reset_time_unknown (strictly evaluated before depletes_before_reset / safe_until_reset when reset clock is absent!)
    if (resetTimeUnknown || clk.resetAtMs === null) {
        return {
            status: 'reset_time_unknown',
            slope: mCycleFrac,
            slopePerMs: mMs,
            tZeroMs,
            endFrac: 1,
            endRem: isDepletingSlope && tZeroMs !== null && tZeroMs > clk.nowMs ? 0 : remNow,
            etaTimeEn: 'Reset time unknown',
            etaTimeZh: '重置时间未知',
            resetTimeUnknown: true,
        };
    }

    // 5. depletes_before_reset
    if (tZeroMs !== null && tZeroMs > clk.nowMs && tZeroMs < clk.resetAtMs) {
        const tZeroFrac = clk.winMs > 0
            ? Math.max(clk.nowFrac, Math.min(1, (tZeroMs - clk.cycleStartMs) / clk.winMs))
            : clk.nowFrac;
        const depDt = new Date(tZeroMs);
        const hh = String(depDt.getHours()).padStart(2, '0');
        const mm = String(depDt.getMinutes()).padStart(2, '0');
        const clockStr = `${hh}:${mm}`;
        return {
            status: 'depletes_before_reset',
            slope: mCycleFrac,
            slopePerMs: mMs,
            tZeroMs,
            endFrac: tZeroFrac,
            endRem: 0,
            etaTimeEn: clockStr,
            etaTimeZh: clockStr,
            resetTimeUnknown: false,
        };
    }

    // 6. stale_projection_reanchoring (tZero <= nowMs with 0 < remainingPct <= 5)
    if (tZeroMs !== null && tZeroMs <= clk.nowMs) {
        const clampedFrac = Math.max(
            clk.nowFrac,
            Math.min(1, clk.winMs > 0 ? ((tZeroMs - clk.cycleStartMs) / clk.winMs) : clk.nowFrac),
        );
        return {
            status: 'stale_projection_reanchoring',
            slope: mCycleFrac,
            slopePerMs: mMs,
            tZeroMs,
            endFrac: clampedFrac,
            endRem: 0,
            etaTimeEn: 'Imminent',
            etaTimeZh: '即将耗尽',
            resetTimeUnknown: false,
        };
    }

    // 7. safe_until_reset
    const endRem = Math.max(
        0,
        Math.min(100, remNow + (isDepletingSlope ? (mMs * Math.max(0, clk.resetAtMs - clk.nowMs)) : 0)),
    );
    return {
        status: 'safe_until_reset',
        slope: mCycleFrac,
        slopePerMs: mMs,
        tZeroMs,
        endFrac: 1,
        endRem,
        etaTimeEn: null,
        etaTimeZh: null,
        resetTimeUnknown: false,
    };
}

/**
 * Renders `#quotaBurnSvg` with 100% valid double-quoted XML/SVG attributes (`ISS-052`),
 * rendered 3-axis labels (`100% / 50% / 0%` Y-axis, `Start 0%` / `Reset ↻` X-axis, `Now` vertical line & label),
 * `0.15` flat wash beneath `data-even-pace-ref="1"`, `#quotaCrosshairLine`, `#quotaCrosshairDot`,
 * and PlainCopyLint-safe `aria-label` (zero `"OLS"` in plain register).
 */
export function buildQuotaBurnCurveSvg(
    pools: readonly QuotaBurnPoolInput[],
    options: {
        selectedPoolId?: string;
        directionMode?: QuotaDirectionMode;
        copyRegister?: 'plain' | 'technical';
        widthPx?: number;
        crosshairFrac?: number | null;
    } = {},
): string {
    if (!Array.isArray(pools) || pools.length === 0) {
        return '';
    }
    const isLeft = (options.directionMode ?? 'remaining') !== 'used';
    const isTech = options.copyRegister === 'technical';
    const W = Math.round(Math.max(276, Math.min(740, options.widthPx ?? 640)));
    const H = 184;
    const pL = 44;
    const pR = 16;
    const pT = 18;
    const pB = 30;
    const pW = W - pL - pR;
    const pH = H - pT - pB;
    const yPct = (v: number): number => pT + pH - (Math.max(0, Math.min(100, v)) / 100) * pH;
    const xFrac = (f: number): number => pL + Math.max(0, Math.min(1, f)) * pW;

    const selPool = pools.find(p => p.id === options.selectedPoolId) ?? pools[0];
    let curveAreas = '';
    const curveLines = pools.map((q, qIdx) => {
        const ols = computeQuotaPoolOls(q);
        const selected = q.id === selPool.id;
        const qClk = resolveQuotaBurnClock(q);
        const qLeftVal = Number.isFinite(q.remainingPct) ? Math.max(0, Math.min(100, q.remainingPct)) : 0;
        const pts = qClk.rawPts.map(sp => {
            const spRem = Number.isFinite(sp.remPct)
                ? Number(sp.remPct)
                : (Number.isFinite(sp.remainingPct)
                    ? Number(sp.remainingPct)
                    : (Number.isFinite(sp.y) ? Number(sp.y) : qLeftVal));
            const spTs = Number.isFinite(sp.tsMs)
                ? Number(sp.tsMs)
                : (Number.isFinite(sp.tMs)
                    ? Number(sp.tMs)
                    : (Number.isFinite(sp.t) ? Number(sp.t) : qClk.cycleStartMs));
            const spFrac = Number.isFinite(sp.tFrac)
                ? Math.max(0, Math.min(1, Number(sp.tFrac)))
                : (qClk.winMs > 0 ? Math.max(0, Math.min(1, (spTs - qClk.cycleStartMs) / qClk.winMs)) : 0);
            const val = isLeft ? spRem : (100 - spRem);
            return { x: xFrac(spFrac), y: yPct(val), tFrac: spFrac, val };
        }).sort((a, b) => a.tFrac - b.tFrac);

        const fc = pts.length > 0 ? fritschCarlsonPath(pts, yPct(isLeft ? 0 : 100)) : { line: '', area: '' };
        const lastObsPt = pts.length > 0 ? pts[pts.length - 1] : null;
        const anchorFrac = lastObsPt ? lastObsPt.tFrac : qClk.nowFrac;
        const anchorVal = lastObsPt ? lastObsPt.val : (isLeft ? qLeftVal : (100 - qLeftVal));
        const endFrac = ols.endFrac;
        const endVal = isLeft ? ols.endRem : (100 - ols.endRem);
        const visual = resolveQuotaUsedBarVisual(q.remainingPct, q.windowKind === '7d' ? '7d' : '5h');
        const defaultColor = q.windowKind === '5h' || q.windowKind === '7d'
            ? visual.barColor : qIdx === 0 ? 'var(--c1)' : qIdx === 1 ? 'var(--c2)' : 'var(--c3)';
        // Only series tokens can override a healthy curve. Never pass arbitrary SVG paint to the panel.
        const series = typeof q.color === 'string' && /^var\(--(?:c[1-9]|ed-(?:short|week|bar|selected))\)$/.test(q.color)
            ? q.color : defaultColor;
        const strokeCol = visual.barTone === 'is-healthy'
            ? series
            : visual.barColor || 'var(--ed-unknown)';

        if (selected && fc.area) {
            curveAreas += `<path d="${fc.area}" fill="${esc(strokeCol)}" fill-opacity="0.15"></path>`;
        }
        const showForecast = ols.status === 'depletes_before_reset'
            || ols.status === 'safe_until_reset'
            || ols.status === 'stale_projection_reanchoring';
        const dashAttr = q.dash && q.dash !== 'none' ? ` stroke-dasharray="${esc(q.dash)}"` : '';
        const linePath = fc.line
            ? `<path d="${fc.line}" fill="none" stroke="${esc(strokeCol)}" stroke-width="${selected ? '2.6' : '1.35'}"${dashAttr} stroke-linecap="round" data-quota-series="${esc(q.id)}" data-ols-status="${ols.status}"></path>`
            : '';
        const forecastLine = showForecast
            ? `<line data-quota-forecast="1" data-ols-status="${ols.status}" x1="${xFrac(anchorFrac).toFixed(1)}" y1="${yPct(anchorVal).toFixed(1)}" x2="${xFrac(endFrac).toFixed(1)}" y2="${yPct(endVal).toFixed(1)}" stroke="var(--ed-ink-muted)" stroke-width="${selected ? '2.0' : '1.15'}" stroke-dasharray="4 3"></line>`
            : '';
        const dotEl = `<circle data-quota-anchor="${esc(q.id)}" data-ols-status="${ols.status}" cx="${xFrac(anchorFrac).toFixed(1)}" cy="${yPct(anchorVal).toFixed(1)}" r="${selected ? '4.2' : '2.6'}" fill="${esc(strokeCol)}" stroke="var(--ed-surface)" stroke-width="1.3"></circle>`;
        return `${linePath}${forecastLine}${dotEl}`;
    }).join('');

    const selClk = resolveQuotaBurnClock(selPool);
    const selOls = computeQuotaPoolOls(selPool);
    const selNowX = xFrac(selClk.nowFrac);
    const hasCross = typeof options.crosshairFrac === 'number' && Number.isFinite(options.crosshairFrac);
    const crossFrac = hasCross ? Math.max(0, Math.min(1, Number(options.crosshairFrac))) : selClk.nowFrac;
    const crossX = xFrac(crossFrac);
    const selRem = Number.isFinite(selPool.remainingPct) ? Math.max(0, Math.min(100, selPool.remainingPct)) : 0;
    const crossY = yPct(isLeft ? selRem : (100 - selRem));
    const crossVisAttr = hasCross ? '' : ' visibility="hidden"';

    const chartAria = isTech
        ? tBi('Active-Segment OLS quota burn forecast chart', '活跃段 OLS 配额燃尽回归预测曲线')
        : tBi('Quota burn trend and depletion forecast chart', '配额消耗走势与耗尽时间预测图');

    const nowLabel = tBi('Now', '当前');
    const resetXAxisLabel = selOls.resetTimeUnknown
        ? tBi('Elapsed →', '已耗时 →')
        : tBi('Reset ↻', '重置 ↻');

    return `<svg id="quotaBurnSvg" viewBox="0 0 ${W} ${H}" class="w-full h-auto block cursor-pointer" tabindex="0" role="img" data-selected-pool="${esc(selPool.id)}" data-ols-status="${selOls.status}" aria-label="${esc(chartAria)}">`
        + curveAreas
        + `<line x1="${pL}" y1="${yPct(100).toFixed(1)}" x2="${W - pR}" y2="${yPct(100).toFixed(1)}" stroke="var(--ed-border)"></line>`
        + `<line x1="${pL}" y1="${yPct(50).toFixed(1)}" x2="${W - pR}" y2="${yPct(50).toFixed(1)}" stroke="var(--ed-border)"></line>`
        + `<line x1="${pL}" y1="${yPct(0).toFixed(1)}" x2="${W - pR}" y2="${yPct(0).toFixed(1)}" stroke="var(--ed-border)"></line>`
        + `<line data-even-pace-ref="1" x1="${pL}" y1="${yPct(isLeft ? 100 : 0).toFixed(1)}" x2="${W - pR}" y2="${yPct(isLeft ? 0 : 100).toFixed(1)}" stroke="var(--ed-ink-muted)" stroke-width="1.25" stroke-dasharray="5 4"></line>`
        + `<line data-now-ref="1" x1="${selNowX.toFixed(1)}" y1="${pT}" x2="${selNowX.toFixed(1)}" y2="${H - pB}" stroke="var(--ed-ink)" stroke-width="1.2" stroke-dasharray="2 2"></line>`
        + `<text data-axis-now="1" x="${Math.min(W - pR - 48, selNowX + 4).toFixed(1)}" y="${pT + 10}" font-size="11.5" fill="var(--ed-ink)" font-weight="600" class="tnum">${esc(nowLabel)}</text>`
        + `<line x1="${W - pR}" y1="${pT}" x2="${W - pR}" y2="${H - pB}" stroke="var(--ed-ink-muted)" stroke-width="1.3"></line>`
        + `<line id="quotaCrosshairLine" x1="${crossX.toFixed(1)}" y1="${pT}" x2="${crossX.toFixed(1)}" y2="${H - pB}" stroke="var(--ed-selected)" stroke-width="1.2"${crossVisAttr}></line>`
        + curveLines
        + `<circle id="quotaCrosshairDot" cx="${crossX.toFixed(1)}" cy="${crossY.toFixed(1)}" r="4.5" fill="var(--ed-surface)" stroke="var(--ed-ink)" stroke-width="1.8"${crossVisAttr}></circle>`
        + `<text data-axis-y="100" x="${pL - 6}" y="${(yPct(100) + 4).toFixed(1)}" text-anchor="end" font-size="11.5" fill="var(--ed-ink-muted)" class="tnum">100%</text>`
        + `<text data-axis-y="50" x="${pL - 6}" y="${(yPct(50) + 4).toFixed(1)}" text-anchor="end" font-size="11.5" fill="var(--ed-ink-muted)" class="tnum">50%</text>`
        + `<text data-axis-y="0" x="${pL - 6}" y="${(yPct(0) + 4).toFixed(1)}" text-anchor="end" font-size="11.5" fill="var(--ed-ink-muted)" class="tnum">0%</text>`
        + `<text data-axis-x="start" x="${pL}" y="${H - 7}" text-anchor="start" font-size="11.5" fill="var(--ed-ink-muted)">${esc(tBi('Start 0%', '起点 0%'))}</text>`
        + (W >= 440
            ? `<text data-axis-x="mid" x="${((pL + W - pR) / 2).toFixed(1)}" y="${H - 7}" text-anchor="middle" font-size="11.5" fill="var(--ed-ink-muted)">${esc(tBi('Fine dash: even ref · Bold dash: active-burn forecast', '细虚线：均匀参考 · 粗虚线：活跃段消耗外推'))}</text>`
            : '')
        + `<text data-axis-x="end" x="${W - pR}" y="${H - 7}" text-anchor="end" font-size="11.5" fill="var(--ed-ink-muted)">${esc(resetXAxisLabel)}</text>`
        + `</svg>`;
}

export function buildEmpiricalQuotaPoolDisclaimerHtml(copyRegister: 'plain' | 'technical' = 'plain'): string {
    const isTech = copyRegister === 'technical';
    const heading = isTech
        ? tBi('Gemini quota weights and valuation', 'Gemini 共享配额权重与估值')
        : tBi('How Gemini estimates work', 'Gemini 配额如何估算');
    const body = isTech
        ? tBi(
            'Shared Gemini pool (calibrated 7d ≈ 4.000× 5h from 3.99996× paired sample): Carbon w=3.0 (4× Neon per token; Argon = 3.0× prior; Orchestrator inherits mapped base weight w=3/w=1), Neon/Hydrogen w=1.0, prompt-input-only cold-cache penalty = 20×. C_pool is a non-official empirical estimator; <=0% AI-credit overage multipliers remain explicitly unverified.',
            'Gemini 4 Carbon ($4/$0.20/$20) 与 Neon ($3/$0.15/$15)、Hydrogen ($1.50/$0.075/$7.50) 共享配额池（实测校准 7d ≈ 4.000× 5h，样本比 3.99996×）；Carbon 池内权重 w=3.0，提示词输入缓存未命中惩罚为 20×。池容量折算属社区实测经验模型而非官方计费承诺；<=0% 后 AI 积分抵扣倍率保持未证实标记。',
        )
        : tBi(
            'We measure changes in shared Gemini 4 quota. Amounts are estimates based on API rates. Carbon uses about 3× its own rate or 4× Neon per token. Uncached input uses 20× the quota of cached input (95% discount). This excludes output. The AI credit rate after quota runs out is unverified.',
            'Gemini 4 各模型共享配额。实测的是配额变动，金额按接口单价估算，不代表余额或账单。Carbon 按自身单价约 3 倍折算，每个词元约消耗 Neon 的 4 倍。输入命中缓存可节省 95%，未命中时约消耗 20 倍，此比例不适用于输出。配额用完后的 AI 积分抵扣比例尚未核实。',
        );
    return `<div class="card-2 px-3.5 py-2.5 text-xs space-y-1" data-quota-empirical-disclaimer="true" style="border-color:var(--ed-control-border);">
        <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="font-semibold">${esc(heading)}</span>
            <span class="px-1.5 py-0.5 rounded tnum font-medium" style="background:var(--ed-soft);color:var(--ed-ink);">7d ≈ 4× 5h · Carbon ~3× · Neon 1×</span>
        </div>
        <p style="color:var(--ed-ink-secondary);">${esc(body)}</p>
    </div>`;
}

export function buildAlignedQuotaCycleTableHtml(
    rows: readonly QuotaAlignedTableRow[],
    options: {
        directionMode?: QuotaDirectionMode;
        valuationBasis?: QuotaValuationBasis;
        sortCol?: QuotaAlignedTableSortCol;
        sortDir?: QuotaAlignedTableSortDir;
        displayCurrency?: CurrencyInput;
        privacyMasked?: boolean;
        a11yPatternOverlay?: boolean;
    } = {},
): string {
    const isLeft = (options.directionMode ?? 'remaining') !== 'used';
    const basis = options.valuationBasis ?? 'actual_api_1x';
    const sortCol = options.sortCol ?? 'used';
    const sortDir = options.sortDir ?? 'none';
    const currencyCfg = resolveCurrencyConfig(options.displayCurrency);
    const mask = Boolean(options.privacyMasked);
    const cbPatOn = Boolean(options.a11yPatternOverlay);

    const resolveCap5h = (r: QuotaAlignedTableRow): number | null =>
        basis === 'pool_baseline_weighted'
            ? (r.capUsdPoolBaseline ?? r.capUsd1x ?? null)
            : (r.capUsd1x ?? null);

    const resolveCap7d = (r: QuotaAlignedTableRow): number | null =>
        basis === 'pool_baseline_weighted'
            ? (r.cap7dUsdPoolBaseline ?? r.cap7dUsd1x ?? null)
            : (r.cap7dUsd1x ?? null);

    const ordered = [...rows];
    if (sortDir !== 'none') {
        const dir = sortDir === 'asc' ? 1 : -1;
        ordered.sort((a, b) => {
            if (sortCol === 'pool') {
                return tBi(a.poolEn, a.poolZh).localeCompare(tBi(b.poolEn, b.poolZh)) * dir;
            }
            if (sortCol === '7d') {
                const aUsed = a.window7d ? (100 - a.window7d.remainingPct) : -1;
                const bUsed = b.window7d ? (100 - b.window7d.remainingPct) : -1;
                return (aUsed - bUsed) * dir;
            }
            if (sortCol === 'cap') {
                return ((resolveCap5h(a) ?? -1) - (resolveCap5h(b) ?? -1)) * dir;
            }
            const a5 = a.window5h ? (100 - a.window5h.remainingPct) : -1;
            const b5 = b.window5h ? (100 - b.window5h.remainingPct) : -1;
            return (a5 - b5) * dir;
        });
    }

    const cols: ReadonlyArray<readonly [QuotaAlignedTableSortCol, string]> = [
        ['pool', tBi('Group / Account', '模型组 / 账号')],
        ['used', t('quota.window5h')],
        ['7d', t('quota.window7d')],
        ['cap', tBi('Estimated value / Credits', '估算总值 / 积分')],
    ];

    const theadHtml = cols.map(([colId, label]) => {
        const active = sortCol === colId && sortDir !== 'none';
        const arrow = !active ? '↕' : (sortDir === 'asc' ? '↑' : '↓');
        return `<th scope="col" aria-sort="${active ? sortDir === 'asc' ? 'ascending' : 'descending' : 'none'}"><button type="button" data-qsort="${colId}" data-qsort-dir="${active ? sortDir : 'none'}" class="inline-flex items-center gap-1 font-semibold cursor-pointer" style="color:${active ? 'var(--ed-ink)' : 'var(--ed-ink-muted)'};">${esc(label)} <span>${arrow}</span></button></th>`;
    }).join('');

    const renderWinCell = (win: QuotaAlignedTableRow['window5h'], horizon: '5h' | '7d'): string => {
        const rem = win?.remainingPct ?? null;
        const vis = resolveQuotaUsedBarVisual(rem, horizon);
        if (vis.usedPct === null) { return `<span class="is-unknown">${tBiHtml('Unknown', '未知')}</span>`; }
        const shown = isLeft ? rem : vis.usedPct;
        const elapsed = win?.elapsedPct ?? null;
        const delta = evaluateQuotaPaceDeadband(vis.usedPct, elapsed).deltaPct;
        const label = isLeft ? tBi('Remaining', '剩余') : tBi('Used', '已用');
        const text = `${label} ${formatQuotaLevelPercent(shown, !isLeft)}`;
        return `<strong>${esc(text)}</strong> ${delta === null ? '—' : `(${delta > 0 ? '+' : ''}${Math.round(delta)}%)`}
            ${quotaMeter(vis, shown, elapsed, isLeft, horizon, text, cbPatOn)}`;
    };

    const tbodyHtml = ordered.map((r, rIdx) => {
        const safeAcc = mask ? (r.accountAlias || `Account #${rIdx + 1}`) : maskEmailForDisplay(r.account);
        const cap5h = resolveCap5h(r);
        const cap7d = resolveCap7d(r);
        const cap5hTxt = cap5h === null ? tBi('Unavailable', '不可用') : formatCurrencyAmount(cap5h, currencyCfg);
        const cap7dTxt = cap7d !== null ? ` · 7d ${formatCurrencyAmount(cap7d, currencyCfg)}` : '';
        const forecastTxt = tBi(r.forecastTextEn || 'Unknown', r.forecastTextZh || '未知');
        const tone = !r.forecastTextEn && !r.forecastTextZh ? 'var(--ed-unknown)'
            : typeof r.forecastTone === 'string' && /^var\(--ed-(?:ink(?:-secondary|-muted)?|(?:warn|danger|good)-text|ok|retry|fail|unknown)\)$/.test(r.forecastTone)
                ? r.forecastTone : 'var(--ed-ink-secondary)';
        return `<tr tabindex="0" data-aligned-quota-row="${esc(r.id)}" data-qpick="${esc(r.id)}">
            <td><div class="font-semibold">${esc(tBi(r.poolEn, r.poolZh))}</div><div class="text-xs" style="color:var(--ed-ink-muted);">${esc(r.tierLabel ? `${safeAcc} · ${r.tierLabel}` : safeAcc)}</div></td>
            <td class="tnum">${r.expired5h ? tBiHtml('Awaiting update', '等待读取') : renderWinCell(r.window5h, '5h')}</td>
            <td class="tnum">${r.expired7d ? tBiHtml('Awaiting update', '等待读取') : renderWinCell(r.window7d, '7d')}</td>
            <td class="tnum" data-valued-cap-basis="${basis}"><div><strong>5h ${esc(cap5hTxt)}</strong>${esc(cap7dTxt)}</div>${r.otherCredits ? `<div style="color:var(--ed-ink-muted);">${esc(r.otherCredits)}</div>` : ''}</td>
            <td class="font-medium" style="color:${esc(tone)};">${esc(forecastTxt)}</td>
        </tr>`;
    }).join('');

    return `<div class="card-2 overflow-hidden" data-quota-aligned-table="true" data-quota-valuation-basis="${basis}">
        <div class="tbl-wrap" role="region" tabindex="0" aria-label="${esc(tBi('Multi-account sortable aligned quota table', '多账号配额周期对齐排序表'))}">
            <table>
                <thead><tr>${theadHtml}<th scope="col">${esc(tBi('Forecast', '消耗预测'))}</th></tr></thead>
                <tbody>${tbodyHtml}</tbody>
            </table>
        </div>
    </div>`;
}

export interface ModelQuotaGridOptions {
    quotaSummary?: UserQuotaSummary | null;
    /** Active quota horizon window mode (`'5h' | '7d' | 'tightest'`). Default: `'tightest'`. */
    quotaWindowMode?: QuotaWindowMode;
    /** Active quota display direction (`'remaining' | 'used'`). Default: `'remaining'`. */
    quotaDirectionMode?: QuotaDirectionMode;
    /** v1.18.4: Optional pre-projected per-pool `5h` & `7d` implied quota cap summary. */
    quotaCapSummary?: QuotaCapUiSummary | null;
    /** v1.18.4: Optional raw `QuotaCapEstimator` or persisted state (auto-projected when `quotaCapSummary` omitted). */
    quotaCapEstimator?: QuotaCapEstimator | QuotaCapPersistedState | null;
    /** v1.18.4: Optional `agy usage` CLI calibration status. */
    agyUsageCliStatus?: Partial<AgyUsageCliUiStatus> | null;
    displayCurrency?: CurrencyInput;
    customFxRate?: number | null;
    customFxCurrency?: CurrencyCode | string | null;
    privacyMasked?: boolean;
    account?: string | null;
    isCustomModelActive?: boolean;
    viewportWidthPx?: number | null;
    /** Render the 1-click `Calibrate via agy usage` action bar on the quota section header. */
    showAgyCalibrate?: boolean;
    /** Optional reference epoch ms for deterministic `data-agy-cooldown-until` rendering. */
    nowMs?: number;
    /** v2.0: Quota valuation basis (`'actual_api_1x'` default vs `'pool_baseline_weighted'`). */
    quotaValuationBasis?: QuotaValuationBasis;
    /** v2.0: Quota layout view (`'cards'` default vs `'table'`). */
    quotaView?: 'cards' | 'table';
    /** v2.0: 3-state sort column for aligned cycle table. */
    quotaSortCol?: QuotaAlignedTableSortCol;
    /** v2.0: 3-state sort direction for aligned cycle table. */
    quotaSortDir?: QuotaAlignedTableSortDir;
    /** v2.0: Optional quota curve series for `#quotaBurnSvg` OLS forecast chart. */
    quotaCurves?: readonly QuotaBurnPoolInput[];
    /** v2.0: Active selected curve ID in `#quotaBurnSvg`. */
    selectedQuotaCurveId?: string;
    /** v2.0: Copy register (`'plain'` default vs `'technical'`). */
    copyRegister?: 'plain' | 'technical';
    /** v2.0: Orthogonal `+CB` colorblind-safe SVG pattern overlay. */
    a11yPatternOverlay?: boolean;
    /** v2.0: Render empirical shared-pool weight disclaimer card. */
    showEmpiricalDisclaimer?: boolean;
}

export interface ProfileContentOptions {
    /** When true (default, fail-closed), plaintext name/email are NEVER emitted into `data-real` attributes in HTML. */
    privacyMasked?: boolean;
    /** Opaque account handle bound to `#profileBillingDayInput` instead of plaintext `data-email`. */
    accountHandle?: string;
}

/**
 * Mask an email address safely for UI display, including 1-character local parts
 * (e.g. `a@sentinel-secret.example` -> `****@sentinel-secret.example`,
 * `secret.alice@example.com` -> `se****@example.com`, already-masked `****@redacted` -> unchanged).
 */
export function maskEmailForDisplay(email: string): string {
    const trimmed = (email || '').trim();
    if (!trimmed) { return '***'; }
    const atIdx = trimmed.indexOf('@');
    if (atIdx < 0) { return '***'; }
    const local = trimmed.slice(0, atIdx);
    const domain = trimmed.slice(atIdx); // includes '@'
    if (/^\*+$/.test(local)) { return `${local}${domain}`; }
    if (local.length <= 2) {
        return `****${domain}`;
    }
    return `${local.slice(0, 2)}****${domain}`;
}

/** Mask a display name for privacy mode without leaking full identity. */
export function maskNameForDisplay(name: string): string {
    const trimmed = (name || '').trim();
    if (!trimmed) { return '***'; }
    if (/^\*+$/.test(trimmed) || /^Account\s+#\d+$/i.test(trimmed)) {
        return trimmed;
    }
    return `${trimmed.charAt(0)}***`;
}

function buildModelTagRichTipAttrs(
    key: string,
    rawTitle: string,
    targetLabel: string,
    tagDescription?: string,
): string {
    const tag = formatModelTagTitle(rawTitle);
    const desc = tagDescription?.trim();
    const defaults: Record<string, readonly [string, string, string, string]> = {
        Notice: [
            'Official notice from the model catalog (such as scheduled deprecation or availability limits).',
            '来自模型目录的官方提示（例如即将下线、能力变更或使用限制说明）。',
            `Applies to ${targetLabel}; check availability before relying on this model.`,
            `适用于 ${targetLabel}，请关注模型可用性或迁移指引。`,
        ],
        Fast: [
            'Optimized for lower latency and quicker turn-around.',
            '针对更低延迟与更快响应速度进行了优化。',
            `Catalog tag for ${targetLabel}.`,
            `${targetLabel} 的目录标签。`,
        ],
        New: [
            'Recently added model or capability in your account catalog.',
            '账号目录中近期新增的模型或能力。',
            `Catalog tag for ${targetLabel}.`,
            `${targetLabel} 的目录标签。`,
        ],
        Preview: [
            'Early-access preview model whose behavior or limits may evolve.',
            '抢先体验预览版模型，行为表现或限额可能随更新调整。',
            `Catalog tag for ${targetLabel}.`,
            `${targetLabel} 的目录标签。`,
        ],
        Beta: [
            'Beta-stage model still undergoing active updates.',
            '测试阶段模型，功能与限额仍可能调整。',
            `Catalog tag for ${targetLabel}.`,
            `${targetLabel} 的目录标签。`,
        ],
        'Limited time': [
            'Temporarily available promotion or limited-window model access.',
            '限时开放的活动或体验模型权限。',
            `Catalog tag for ${targetLabel}.`,
            `${targetLabel} 的目录标签。`,
        ],
    };
    const tagZhMap: Record<string, string> = {
        New: '新模型',
        Notice: '提示',
        Fast: '高速',
        Preview: '预览',
        Beta: '测试版',
        'Limited time': '限时',
    };
    const tagEn = rawTitle;
    const tagZh = Object.hasOwn(tagZhMap, rawTitle) ? tagZhMap[rawTitle] : rawTitle;
    const fallback = Object.hasOwn(defaults, rawTitle) ? defaults[rawTitle] : undefined;
    if (desc) {
        const metaEn = rawTitle === 'Notice'
            ? `Official catalog notice for ${targetLabel}.`
            : `Reported catalog note for ${targetLabel} (${tagEn}).`;
        const metaZh = rawTitle === 'Notice'
            ? `${targetLabel} 的官方目录提示。`
            : `${targetLabel} 的目录附加说明（${tagZh}）。`;
        return ` data-popover-key="${esc(key)}" data-tip-title="${esc(tag.plain)}" data-tip-body="${esc(desc)}" data-tip-meta="${esc(tBi(metaEn, metaZh))}"`;
    }
    if (fallback) {
        return richTipAttrs(key, tagEn, tagZh, fallback[0], fallback[1], fallback[2], fallback[3]);
    }
    return richTipAttrs(
        key,
        tagEn,
        tagZh,
        `Catalog tag "${rawTitle}" reported for ${targetLabel}.`,
        `${targetLabel} 在模型目录中附带的「${tagZh}」标签。`,
    );
}

function formatCreditTypeLabelHtml(creditType: string): string {
    const key = creditType.trim().toUpperCase().replace(/^CREDIT_TYPE_/, '');
    const labelMap: Record<string, readonly [string, string]> = {
        GOOGLE_ONE_AI: ['Google AI credits', 'Google AI 积分'],
        GOOGLE_AI: ['Google AI credits', 'Google AI 积分'],
        GOOGLE_AI_STUDIO: ['Google AI Studio credits', 'Google AI Studio 积分'],
    };
    const mapped = Object.hasOwn(labelMap, key) ? labelMap[key] : undefined;
    if (mapped) { return tBiHtml(mapped[0], mapped[1]); }
    return key ? esc(key.replace(/_/g, ' ')) : tBiHtml('Balance', '余额');
}

function formatModelTagTitle(title: string): { plain: string; html: string } {
    const known: Record<string, readonly [string, string]> = {
        Fast: ['Fast', '快速'],
        New: ['New', '新'],
        Preview: ['Preview', '预览'],
        Beta: ['Beta', '测试'],
        'Limited time': ['Limited time', '限时'],
        Notice: ['Notice', '提示'],
    };
    const mapped = Object.hasOwn(known, title) ? known[title] : undefined;
    return mapped
        ? { plain: tBi(mapped[0], mapped[1]), html: tBiHtml(mapped[0], mapped[1]) }
        : { plain: title, html: esc(title) };
}

export function creditReminderHtml(days: number | null): string {
    if (days === null || !Number.isFinite(days) || days < 0) {
        return tBiHtml('Reminder off', '未设置提醒');
    }
    if (days === 0) {
        return tBiHtml('Reminder today', '今天是提醒日');
    }
    return tBiHtml(`Reminder in ${days}d`, `${days} 天后提醒`);
}


// ─── Public API ──────────────────────────────────────────────────────────────

/** Build the complete Profile tab HTML. */
export function buildProfileContent(
    userInfo: UserStatusInfo | null,
    billingDay?: number,
    options?: ProfileContentOptions,
): string {
    if (!userInfo) {
        return `
            <section class="card profile-wait" role="status">
                <h2>${ICON.user} <span>${tBiHtml('Profile', '账号')}</span></h2>
                <p class="empty-desc">${tBiHtml(
            'Waiting for user data from the local service...',
            '正在等待本地服务返回用户数据...',
        )}</p>
            </section>`;
    }

    const privacyMasked = options?.privacyMasked !== false;
    const accountHandle = options?.accountHandle || '';
    return `
        <div class="profile-page">
            <div class="profile-body-grid">
                ${buildAccountSection(userInfo, privacyMasked)}
                ${buildCreditSection(userInfo, billingDay, privacyMasked, accountHandle)}
            </div>
            <details id="profile-plan-details" class="profile-technical">
                <summary><span>${tBiHtml('Plan limits and capabilities', '计划限制与功能配置')}</span></summary>
                <div class="profile-technical-body">${buildLimitsSection(userInfo)}${buildFeatureAndTeamGrid(userInfo)}</div>
            </details>
        </div>`;
}

// ─── Model Sort ──────────────────────────────────────────────────────────────

export function sortModels(configs: ModelConfig[], sortOrder: string[]): ModelConfig[] {
    if (!sortOrder || sortOrder.length === 0) { return configs; }
    const orderMap = new Map(sortOrder.map((label, i) => [label, i]));
    return [...configs].sort((a, b) => {
        const aIdx = orderMap.get(a.label) ?? 999;
        const bIdx = orderMap.get(b.label) ?? 999;
        return aIdx - bIdx;
    });
}

// ─── Section Builders ────────────────────────────────────────────────────────

function buildAccountSection(userInfo: UserStatusInfo, privacyMasked = true): string {
    const name = userInfo.name || '';
    const email = userInfo.email || '';
    const maskedName = maskNameForDisplay(name);
    const maskedEmail = privacyMasked && email.includes('@') ? '****@redacted' : maskEmailForDisplay(email);
    const planNames = [userInfo.planName, userInfo.userTierName].filter(Boolean);
    const plan = [...new Set(privacyMasked ? planNames.map(maskAccountText) : planNames)].join(' · ');
    const nameNode = privacyMasked
        ? `<span class="account-name" data-masked="${esc(maskedName)}">${esc(maskedName)}</span>`
        : `<span class="account-name" data-real="${esc(name)}" data-masked="${esc(maskedName)}">${esc(name || maskedName)}</span>`;
    const emailNode = privacyMasked
        ? `<span class="account-email" data-masked="${esc(maskedEmail)}">${esc(maskedEmail)}</span>`
        : `<span class="account-email" data-real="${esc(email)}" data-masked="${esc(maskedEmail)}">${esc(email || maskedEmail)}</span>`;
    const btnCls = privacyMasked ? 'privacy-btn active' : 'privacy-btn';
    const ariaPressed = privacyMasked ? 'true' : 'false';
    return `
        <header class="profile-identity">
            <div>
                <h2>${tBiHtml('Account', '账号')}</h2>
                <div class="account-info">
                    ${nameNode}
                    ${emailNode}
                </div>
                ${plan ? `<p class="profile-plan-name">${esc(plan)}</p>` : ''}
                <div><a href="#model-quota-heading" data-scroll-to="model-quota-heading">${tBiHtml('View model quota above', '查看上方模型配额')}</a></div>
            </div>
            <button type="button" class="${btnCls}" id="privacyToggle" aria-pressed="${ariaPressed}">
                ${ICON.shield}<span>${tBiHtml('Privacy mask', '隐私遮罩')}</span>
            </button>
        </header>`;
}

function buildCreditSection(
    userInfo: UserStatusInfo,
    billingDay?: number,
    privacyMasked = true,
    accountHandle = '',
): string {
    const day = billingDay || 0;
    const credits = currentAICredits(userInfo.availableCredits || []);
    const readings = credits.length ? credits : [{ creditType: '', creditAmount: null }];
    const expiryHtml = creditReminderHtml(getDaysUntilBillingDay(day));
    const resolvedHandle = privacyMasked ? maskedControlHandle(accountHandle, 'acct-active') : accountHandle || userInfo.email || 'acct-active';
    const creditsHeadingTip = richTipAttrs(
        'profile-ai-credits-heading',
        'Account AI Credits',
        '账号 AI 积分',
        'Your account-level AI Credits balance — separate from the 5-hour and weekly shared model quota pools.',
        '当前账号的 AI 积分余额，与 5 小时 / 每周共享模型配额池相互独立。',
        'Used for eligible overage calls or credit-billed actions; distinct from per-call GM Credits in Calendar.',
        '可用于配额耗尽后的超额调用或按积分计费的操作；不同于日历页的单次 GM 调用积分。',
    );
    const billingDayTip = richTipAttrs(
        'profile-billing-day-label',
        'Monthly credit reminder',
        '每月积分提醒日',
        'Set a reminder for a day of the month (1–31).',
        '选择每月提醒的日期（1–31 日）。',
        'Stored locally only — does not change Google billing. Enter 0 to turn off the countdown.',
        '仅保存在本地，不会修改官方账单周期；填 0 可关闭倒计时。',
    );
    return `
        <section class="profile-ai" aria-labelledby="profile-ai-heading">
            <header class="profile-section-header">
                <h2 id="profile-ai-heading"${creditsHeadingTip}>${tBiHtml('AI credits', 'AI 积分')}</h2>
                <a class="profile-activity" data-action="openExternalUrl" data-url="https://antigravity.google/g1-activity" href="https://antigravity.google/g1-activity" target="_blank" rel="noopener noreferrer"><span>${tBiHtml('Credit activity', '积分记录')}</span> ${ICON.externalLink}</a>
            </header>
            <dl class="profile-credit-balances">
                ${readings.map(c => `<div class="profile-credit-balance">
                    <dt>${c.creditType ? formatCreditTypeLabelHtml(privacyMasked ? maskAccountText(c.creditType) : c.creditType) : tBiHtml('Balance', '余额')}</dt>
                    <dd class="gai-value${c.creditAmount === null ? ' is-unreported' : ''}">${c.creditAmount === null ? tBiHtml('Not reported', '未上报') : esc(formatNumber(c.creditAmount))}</dd>
                </div>`).join('')}
            </dl>
            <label class="billing-day-label" for="profileBillingDayInput"${billingDayTip}>${tBiHtml('Monthly credit reminder', '每月积分提醒日')}</label>
            <div class="billing-day-input-group">
                <div class="num-spinner">
                    <button type="button" class="num-spinner-btn decrement" aria-label="${esc(tBi('Decrease day', '减小日期'))}">−</button>
                    <input type="number" id="profileBillingDayInput" class="threshold-input"
                        data-account-handle="${esc(resolvedHandle)}" value="${day}" min="0" max="31" step="1" />
                    <button type="button" class="num-spinner-btn increment" aria-label="${esc(tBi('Increase day', '增大日期'))}">+</button>
                </div>
                <button type="button" class="action-btn" id="profileBillingDaySaveBtn"><span>${tBiHtml('Save', '保存')}</span></button>
            </div>
            <p class="profile-expiry">${expiryHtml} · ${tBiHtml('Local reminder for this account. Enter 0 to turn it off.', '仅设置当前账号的本地提醒，填 0 可关闭倒计时。')}</p>
            <span id="profileBillingDayFeedback" class="threshold-feedback" role="status"></span>
        </section>`;
}

function quotaEffortLabel(effort: QuotaEffort): string {
    return { low: tBi('Low', '低'), medium: tBi('Medium', '中'), high: tBi('High', '高'), xhigh: tBi('Extra High', '超高') }[effort];
}

function quotaEffortsHtml(efforts: QuotaEffort[]): string {
    return tBiHtml(
        efforts.map(e => ({ low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra High' })[e]).join(' · '),
        efforts.map(e => ({ low: '低', medium: '中', high: '高', xhigh: '超高' })[e]).join(' · '),
    );
}

function quotaResetLabel(resetTime: string, precise = false, now = Date.now()): string {
    const countdown = Date.parse(resetTime) > now ? formatResetCountdown(resetTime, now) : '';
    const absolute = formatResetAbsolute(resetTime, { includeSeconds: precise });
    return countdown ? `${tBi('Reset in', '距重置')} ${countdown} · ${absolute}`
        : `${tBi('Awaiting update', '等待读取')} · ${absolute}`;
}

function quotaPercentage(fraction: number): string {
    return new Intl.NumberFormat(getLanguage() === 'zh' ? 'zh-CN' : 'en-US', { maximumFractionDigits: 8 }).format(fraction * 100);
}

function quotaMeter(
    vis: QuotaUsedBarVisual, pct: number | null, elapsed: number | null,
    remaining: boolean, label: string, text: string, pattern: boolean,
): string {
    const tick = elapsed !== null && Number.isFinite(elapsed)
        ? Math.max(0, Math.min(100, remaining ? 100 - elapsed : elapsed)) : null;
    const width = pct === null ? null : Number(pct.toPrecision(14));
    // Solid SVG patterns use the first chart color and would cover the window color.
    const overlay = pct && vis.barTone !== 'is-healthy'
        ? `<svg width="100%" height="100%" aria-hidden="true"${pattern ? '' : ' class="q-pattern-off"'}><rect width="100%" height="100%" fill="url(#${vis.patternId})"/></svg>` : '';
    return `<div class="quota-bar-wrap${pct === null ? ' is-unknown' : ''}" role="progressbar" aria-label="${esc(label)}"
        aria-valuemin="0" aria-valuemax="100"${pct === null ? '' : ` aria-valuenow="${width}"`} aria-valuetext="${esc(text)}">
        ${pct === null ? '' : `<div class="quota-bar ${vis.barTone}" style="width:${width}%;background:${vis.barColor}">${overlay}</div>`}
        ${pct === null || tick === null || elapsed === null ? '' : `<div class="q-elapsed" data-elapsed-pct="${elapsed.toFixed(1)}" style="left:${tick.toFixed(1)}%"></div>`}
    </div>`;
}

function quotaWarning(vis: QuotaUsedBarVisual): string {
    return vis.showHankoAlert
        ? `<span class="hanko-alert">${tBiHtml('Used ≥85%', '已用 ≥85%')}</span>`
        : vis.barTone === 'is-warn' ? `<span class="q-warn">${tBiHtml('Used ≥65%', '已用 ≥65%')}</span>` : '';
}

function renderQuotaCapBarControlsHtml(
    poolKey: string, win: QuotaCapWindowUiSummary, technical: boolean, expired: boolean,
): string {
    const { window: horizon, projection: proj, isPinned } = win;
    const pinLabel = technical ? tHtml(isPinned ? 'quota.action.unpinBaseline' : 'quota.action.pinBaseline')
        : isPinned ? tBiHtml('Unpin reference', '取消固定参考值') : tBiHtml('Save as reference', '保存为参考值');
    const delta = win.baselineBadgeText
        ? `<span class="quota-cap-delta-badge is-${win.baselineTone}" data-quota-cap-baseline="${esc(proj.comparison.status)}">${esc(win.compactBaselineBadgeText || win.baselineBadgeText)}</span>`
        : '';
    const notes = [win.mixShiftNote, win.partialUnpricedNote, win.overageFrozenNote].filter(Boolean);
    const basis = !technical && proj.provenance === 'live_cycle' && proj.confidence !== 'preliminary'
        ? tBi('Estimated from this period', '按本周期记录估算') : win.provenanceLabel;
    const value = expired ? tBi('Awaiting update', '等待读取')
        : proj.isEstimated ? formatQuotaCapValueText(proj, { lang: getLanguage() }) : win.valueText;
    const paired = proj.pairedBurnFraction > 0
        ? `<span>${tBiHtml('Observed change', '实测变动')} ${esc(win.pairedBurnPctText)} · ${esc(win.pairedCostFormatted)}</span>` : '';
    return `<div class="quota-cap-bar-meta" data-quota-cap-window="${horizon}">
        <strong class="quota-cap-value" data-quota-cap-value="${horizon}" id="q-value-${slugKey(poolKey)}-${horizon}">${horizon}${value === basis ? '' : ` · ${esc(value)}`}</strong>
        <span class="quota-cap-badges">
            <span class="quota-cap-prov-pill is-${win.provenanceTone}" data-quota-cap-provenance="${esc(proj.provenance)}" data-quota-cap-confidence="${esc(proj.confidence)}">${esc(basis)}</span>
            ${delta}
        </span>
        ${paired}
        <button type="button" class="action-btn quota-cap-pin-btn${isPinned ? ' is-pinned' : ''}" data-action="${isPinned ? 'unpin' : 'pin'}QuotaCapBaseline" data-pool="${esc(poolKey)}" data-window="${horizon}" id="q-pin-${slugKey(poolKey)}-${horizon}" aria-describedby="q-value-${slugKey(poolKey)}-${horizon}" aria-pressed="${isPinned}"${isPinned || win.canPin ? '' : ' disabled'}><span>${pinLabel}</span></button>
        ${notes.length ? `<p class="quota-cap-subnote" data-quota-cap-note="${horizon}">${esc(notes.join(' · '))}</p>` : ''}
    </div>`;
}

function renderPoolCycleHistoryDetailsHtml(poolKey: string, label: string, poolCap: QuotaCapPoolUiSummary | undefined): string {
    if (!poolCap) { return ''; }
    const h5 = poolCap.fiveHour;
    const h7 = poolCap.weekly;
    const combinedCycles = [
        ...h5.settledCycles.map(c => ({ ...c, winLabel: '5h' as const })),
        ...h7.settledCycles.map(c => ({ ...c, winLabel: '7d' as const })),
    ].sort((a, b) => (b.settledAtMs || b.resetEpoch) - (a.settledAtMs || a.resetEpoch));

    const refItems: string[] = [
        `<span class="quota-cycle-ref-chip"><strong>${tHtml('quota.baseline.rollingMedian')}:</strong> 5h ${esc(h5.rollingMedianFormatted ?? '—')} · 7d ${esc(h7.rollingMedianFormatted ?? '—')}</span>`,
    ];
    if (h5.pinnedBaselineFormatted || h7.pinnedBaselineFormatted) {
        refItems.push(`<span class="quota-cycle-ref-chip is-pinned"><strong>${tHtml('quota.provenance.pinned')}:</strong> 5h ${esc(h5.pinnedBaselineFormatted ?? '—')} · 7d ${esc(h7.pinnedBaselineFormatted ?? '—')}</span>`);
    }
    const trends = [
        h5.baselineBadgeText ? `5h: ${h5.baselineBadgeText}` : '',
        h7.baselineBadgeText ? `7d: ${h7.baselineBadgeText}` : '',
    ].filter(Boolean);
    if (trends.length > 0) {
        refItems.push(`<span class="quota-cycle-ref-chip">${esc(trends.join(' · '))}</span>`);
    }
    const mixNote = h5.mixShiftNote || h7.mixShiftNote;
    const mixHtml = mixNote ? `<p class="quota-cap-mix-note" data-quota-mix-note="true">${esc(mixNote)}</p>` : '';

    const headings = [tBi('Settled at', '结算时间'), tBi('Window', '周期'), tBi('Estimated total', '估算总值'),
        tBi('Usage', '消耗'), tBi('Cache hit', '缓存命中'), tBi('Top model', '主力模型')];
    const tableHtml = combinedCycles.length > 0
        ? `<div class="quota-cycle-table-wrap"><table class="quota-cycle-table" aria-label="${esc(label)}">
            <thead><tr>${headings.map(h => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead>
            <tbody>${combinedCycles.map(c => `<tr data-cycle-window="${c.winLabel}"${c.contaminated ? ' data-cycle-contaminated="true"' : ''}>
                ${[c.settledTimeText, c.winLabel, c.formattedCap, c.burnPctText, c.cacheHitText, c.dominantModelLabel]
                    .map((v, i) => `<td data-label="${esc(headings[i])}">${esc(v)}</td>`).join('')}
            </tr>`).join('')}</tbody>
        </table></div>`
        : `<p class="quota-cycle-empty">${tHtml('quota.insufficientHistory')}</p>`;

    return `
        <details class="model-quota-details quota-cycle-history-details" id="quota-cycle-history-${esc(slugKey(poolKey))}" data-state-key="quota-cycle-history:${esc(poolKey)}" data-pool="${esc(poolKey)}">
            <summary id="q-history-${slugKey(poolKey)}">
                <span aria-hidden="true">${tBiHtml(`View ${label} history`, `查看 ${label} 历史`)}</span>
                <span class="sr-only">${esc(label)} · ${tHtml('quota.cycleHistoryTitle')}</span>
            </summary>
            <div class="quota-cycle-history-body">
                <div class="quota-cycle-ref-row">${refItems.join('')}</div>
                ${mixHtml}
                ${tableHtml}
                <p class="quota-cap-disclaimer">${tHtml('quota.capDisclaimer')}</p>
            </div>
        </details>`;
}

/** Keep the raw fraction for severity and geometry. The HUD projection rounds to two decimals. */
function windowPercent(win?: QuotaWindowSummary): number | null {
    const value = win?.remainingFraction;
    return typeof value === 'number' && value >= 0 && value <= 1 ? value * 100 : null;
}

function renderDualWindowBar(
    groupKey: string, label: string, kind: '5h' | 'weekly', win: QuotaWindowSummary | undefined,
    remaining: boolean, primary: boolean, cap: QuotaCapWindowUiSummary | undefined,
    nowMs: number, pattern: boolean, technical: boolean,
): string {
    const short = kind === '5h';
    const horizon = short ? '5h' : '7d';
    const rem = windowPercent(win);
    const vis = resolveQuotaUsedBarVisual(rem, horizon);
    const pct = remaining ? rem : vis.usedPct;
    const passed = (parsePositivePoolResetMs(win?.resetTime) ?? Infinity) <= nowMs;
    const value = passed ? tBi('Awaiting update', '等待读取')
        : pct === null ? tBi('Unknown', '未知') : formatQuotaLevelPercent(pct, !remaining);
    const period = technical ? t(short ? 'quota.window5h' : 'quota.window7d')
        : short ? tBi('5h', '5 小时') : tBi('Weekly', '每周');
    const dir = remaining ? t('quota.directionRemaining') : t('quota.directionUsed');
    const elapsed = computeQuotaWindowElapsedPct(win?.resetTime, kind, nowMs);
    const reset = win?.resetTime && elapsed !== null
        ? esc(passed ? formatResetAbsolute(win.resetTime) : quotaResetLabel(win.resetTime, false, nowMs))
        : tBiHtml('Reset time unavailable', '暂无重置时间');
    const suffix = (lang: 'en' | 'zh') => {
        if (!cap || passed) { return ''; }
        const proj = cap.projection;
        const source = !technical && proj.provenance === 'live_cycle' && proj.confidence === 'calibrated'
            ? lang === 'en' ? 'Current Cycle estimate' : '按当前周期估算'
            : formatQuotaCapProvenanceLabel(proj.provenance, proj.confidence, lang);
        const change = proj.pairedBurnFraction > 0 ? `, Δ ${cap.pairedCostFormatted}/${cap.pairedBurnPctText}` : '';
        return ` · ${formatQuotaCapValueText(proj, { lang })} (${source}${change})`;
    };
    const tip = richTipAttrs(
        `models-quota-win-${groupKey}-${kind}`,
        `${label} · ${horizon}`, `${label} · ${horizon}`,
        `${remaining ? 'Remaining' : 'Used'} ${value}${suffix('en')}`,
        `${remaining ? '剩余' : '已用'} ${value}${suffix('zh')}`,
        cap ? QUOTA_CAP_DISCLAIMER_EN : undefined, cap ? QUOTA_CAP_DISCLAIMER_ZH : undefined,
    );
    return `<div class="quota-dual-item${primary ? ' is-primary-window' : ''}" data-quota-window="${kind}" data-quota-horizon="${horizon}" data-quota-direction="${remaining ? 'remaining' : 'used'}"${tip}>
        <div class="quota-dual-head">
            <span class="quota-dual-label"><span aria-hidden="true">${short ? ICON.clock : ICON.usage}</span> ${esc(period)}</span>
            <span class="quota-dual-pct"><span class="${pct === null ? 'is-unknown' : 'quota-dual-pct-val'}">${esc(value)}</span></span>
        </div>
        ${quotaMeter(vis, pct, elapsed, remaining, `${label} ${period} ${dir}`, `${value} ${dir}`, pattern)}
        <div class="model-card-meta"><span class="model-card-reset">${reset}</span>${quotaWarning(vis)}</div>
    </div>`;
}

export function buildModelQuotaGrid(
    configs: ModelConfig[],
    options: ModelQuotaGridOptions = {},
): string {
    const displayConfigs = options.privacyMasked ? maskModelConfigOutput(configs) : configs;
    const quotaSummary = options.privacyMasked ? sanitizeQuotaSummaryForPrivacy(options.quotaSummary, maskAccountText) : options.quotaSummary;
    const groups = groupModelQuotas(displayConfigs, quotaSummary);
    const scopePrefix = 'models-quota';
    const windowMode: QuotaWindowMode = options.quotaWindowMode ?? 'tightest';
    const directionMode: QuotaDirectionMode = options.quotaDirectionMode ?? 'remaining';
    const rawCapSummary: QuotaCapUiSummary | null = options.quotaCapSummary !== undefined
        ? options.quotaCapSummary
        : (options.quotaCapEstimator !== undefined && options.quotaCapEstimator !== null
            ? buildQuotaCapUiSummary(options.quotaCapEstimator, {
                account: options.account,
                quotaGroups: options.privacyMasked ? groupModelQuotas(configs, options.quotaSummary) : groups,
                displayCurrency: options.displayCurrency,
                customFxRate: options.customFxRate,
                ...(Object.prototype.hasOwnProperty.call(options, 'customFxCurrency') ? { customFxCurrency: options.customFxCurrency } : {}),
                quotaWindowMode: windowMode,
                quotaDirectionMode: directionMode,
                privacyMask: options.privacyMasked,
                isCustomModelActive: options.isCustomModelActive,
                viewportWidthPx: options.viewportWidthPx,
                agyUsageCliStatus: options.agyUsageCliStatus,
            })
            : null);
    const resolvedCapSummary = rawCapSummary && options.privacyMasked ? maskQuotaCapOutput(rawCapSummary) : rawCapSummary;
    const rawCliStatus = resolvedCapSummary?.agyUsageCliStatus
        ?? (options.agyUsageCliStatus
            ? buildQuotaCapUiSummary(null, { agyUsageCliStatus: options.agyUsageCliStatus, viewportWidthPx: options.viewportWidthPx }).agyUsageCliStatus
            : null);
    const cliStatus = rawCliStatus && options.privacyMasked ? { ...rawCliStatus,
        lastStatus: rawCliStatus.lastStatus && maskAccountText(rawCliStatus.lastStatus),
        statusText: rawCliStatus.statusText && maskAccountText(rawCliStatus.statusText),
        isolatedQuotaText: rawCliStatus.isolatedQuotaText && maskAccountText(rawCliStatus.isolatedQuotaText),
    } : rawCliStatus;
    const showCalibrateBar = Boolean(options.showAgyCalibrate || resolvedCapSummary || options.agyUsageCliStatus !== undefined);

    // Index live tagDescription from raw ModelConfigs so Notice / catalog badges
    // surface the real backend note rather than repeating the badge text.
    const tagDescByKey = new Map<string, string>();
    for (const cfg of displayConfigs) {
        const desc = typeof cfg.tagDescription === 'string' ? cfg.tagDescription.trim() : '';
        if (!desc) { continue; }
        const rawModel = cfg.model?.trim();
        if (rawModel) {
            tagDescByKey.set(rawModel, desc);
            const resolved = resolveModelId(rawModel);
            if (resolved) { tagDescByKey.set(resolved, desc); }
        }
        const rawLabel = cfg.label?.trim();
        if (rawLabel) { tagDescByKey.set(`label:${rawLabel}`, desc); }
    }
    const lookupTagDescription = (readings: readonly { model: string; label: string }[]): string | undefined => {
        for (const r of readings) {
            const byModel = tagDescByKey.get(r.model);
            if (byModel) { return byModel; }
            const byLabel = tagDescByKey.get(`label:${r.label.trim()}`);
            if (byLabel) { return byLabel; }
        }
        return undefined;
    };

    const remaining = directionMode === 'remaining';
    const refNowMs = typeof options.nowMs === 'number' && Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
    const currentGroups = groups.map(group => quotaGroupAt(group, refNowMs));
    const pattern = Boolean(options.a11yPatternOverlay);
    const technical = (options.copyRegister ?? getCopyRegister()) === 'technical';
    const cards = options.quotaView === 'table' ? '' : currentGroups.map((group, gIdx) => {
        const groupSlug = `${gIdx}-${slugKey(group.key)}`;
        const minimum = group.minimum;
        const hasDualWindow = Boolean(group.fiveHourQuota || group.weeklyQuota);
        const primaryProj = projectQuotaDisplay({
            windowMode,
            directionMode,
            window5h: group.fiveHourQuota
                ? { remainingFraction: group.fiveHourQuota.remainingFraction }
                : (!hasDualWindow && minimum !== null ? { remainingFraction: minimum } : undefined),
            window7d: group.weeklyQuota
                ? { remainingFraction: group.weeklyQuota.remainingFraction }
                : undefined,
        });
        const remPct = primaryProj.isUnavailable || minimum === null ? null : minimum * 100;
        const singleBarVis = resolveQuotaUsedBarVisual(remPct);
        const pct = remaining ? remPct : singleBarVis.usedPct;
        const displayFrac = (frac: number) => directionMode === 'used' ? Math.max(0, 1 - frac) : frac;
        const lowLabel = minimum === null ? '' : quotaPercentage(displayFrac(directionMode === 'used' && group.maximum !== null ? group.maximum : minimum));
        const highLabel = group.maximum === null ? '' : quotaPercentage(displayFrac(directionMode === 'used' && minimum !== null ? minimum : group.maximum));
        const winBadgeHtml = `<span class="quota-mode-badge" data-quota-window-mode="${esc(windowMode)}" data-quota-effective-window="${esc(primaryProj.effectiveWindow ?? 'unknown')}" data-quota-direction="${esc(directionMode)}">${tBiHtml(primaryProj.metricLabelEn, primaryProj.metricLabelZh)}</span>`;
        const percentagePlain = pct === null ? tBi('Unknown', '未知') : group.quotaDiffers && lowLabel !== highLabel
            ? `${lowLabel}–${highLabel}%` : `${lowLabel}%`;
        const percentageHtml = pct === null
            ? tBiHtml('Unknown', '未知')
            : `${winBadgeHtml} <span class="model-card-pct-val">${esc(percentagePlain)}</span>`;
        // Compare raw readings in the helper; retain a notice when a genuine
        // difference is smaller than the precision useful in a quota card.
        const precisionNotice = minimum !== null && minimum !== group.maximum && lowLabel === highLabel
            ? `<p class="model-quota-notice">${tBiHtml('Differences are below displayed precision.', '差异小于显示精度。')}</p>` : '';
        const resetLabelHtml = group.expired5h ? tBiHtml('Awaiting update', '等待读取')
            : group.resetDiffers ? tBiHtml('Reset times differ', '重置时间不同')
            : group.resetTime ? esc(quotaResetLabel(group.resetTime, false, refNowMs))
                : tBiHtml('Reset time unavailable', '暂无重置时间');
        const buildEffortsTip = (key: string, label: string, efforts: QuotaEffort[]) => {
            const listEn = efforts.map(e => ({ low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra High' })[e]).join(' · ');
            const listZh = efforts.map(e => ({ low: '低', medium: '中', high: '高', xhigh: '超高' })[e]).join(' · ');
            return richTipAttrs(
                key,
                `${label} · Reasoning Effort Tiers`,
                `${label} · 推理档位`,
                'Available reasoning effort tiers for this model family (Low / Medium / High / Extra High). Higher tiers think deeper and typically use quota faster.',
                '该模型系列当前可用的推理档位（低 / 中 / 高 / 超高）。档位越高推理越深入，通常也会更快消耗配额。',
                `Available tiers: ${listEn} · All tiers share this pool's quota.`,
                `当前可用档位：${listZh} · 各档位共用该配额池配额。`,
            );
        };
        const members = group.pool && group.members.length ? `<ul class="model-quota-members">${group.members.map((member, mIdx) => {
            const memberSlug = `${groupSlug}-m${mIdx}-${slugKey(member.key)}`;
            const memberTag = member.tagTitle ? formatModelTagTitle(member.tagTitle) : null;
            const memberTagCls = member.tagTitle === 'Notice' ? 'model-tag-badge tag-notice' : 'model-tag-badge';
            const memberTagDesc = member.tagTitle ? lookupTagDescription(member.readings) : undefined;
            const memberTagHtml = memberTag
                ? ` <span class="${memberTagCls}"${buildModelTagRichTipAttrs(`${scopePrefix}-tag-${memberSlug}`, member.tagTitle!, member.label, memberTagDesc)}>${memberTag.html}</span>` : '';
            return `
            <li><span>${esc(member.label)}${memberTagHtml}</span>${member.efforts.length
                ? `<span class="model-card-efforts"${buildEffortsTip(`${scopePrefix}-efforts-${memberSlug}`, member.label, member.efforts)}>${quotaEffortsHtml(member.efforts)}</span>` : ''}</li>`;
        }).join('')}</ul>`
            : group.efforts.length ? `<div class="model-card-efforts"${buildEffortsTip(`${scopePrefix}-efforts-${groupSlug}`, group.label, group.efforts)}>${quotaEffortsHtml(group.efforts)}</div>` : '';
        const notices: string[] = [];
        if (group.quotaDiffers || group.resetDiffers) { notices.push(tBiHtml('Reported values differ', '上报数值不一致')); }
        if (group.missingQuota || group.missingReset) {
            notices.push(tBiHtml('Some quota or reset data is unavailable', '部分配额或重置数据缺失'));
        }
        const noticeTip = richTipAttrs(
            `${scopePrefix}-diff-${groupSlug}`,
            'Why Reported Values Differ',
            '为何上报数值不一致',
            'Backend quota readings across effort tiers or sibling models can be sampled slightly apart or return partial fields.',
            '同一配额池下不同档位或模型的后端读数可能存在轻微采样时间差，或部分字段暂未返回。',
            'Expand "Readings by effort" below to inspect each model\'s exact remaining % and reset time.',
            '展开下方「各档位读数」可查看每个模型的精确剩余比例与重置时间。',
        );
        const details = notices.length ? `
                <p class="model-quota-notice"${noticeTip}>${notices.join(' · ')}</p>
                <details class="model-quota-details" id="quota-readings-${scopePrefix}-${groupSlug}">
                    <summary id="q-effort-${groupSlug}"><span>${tBiHtml('Readings by effort', '各档位读数')}</span></summary>
                    <ul>${group.readings.map(reading => `
                        <li><span>${esc(reading.effort ? `${reading.familyLabel} (${quotaEffortLabel(reading.effort)})` : reading.label)}</span>
                            <span>${reading.remaining === null || (reading.resetAt !== null && reading.resetAt > 0 && reading.resetAt <= refNowMs) ? tBiHtml('Unknown', '未知') : `${esc(quotaPercentage(displayFrac(reading.remaining)))}% (${tBiHtml(primaryProj.directionLabelEn, primaryProj.directionLabelZh)})`}</span>
                            <span class="model-quota-reading-reset">${reading.resetTime
            ? esc(quotaResetLabel(reading.resetTime, true, refNowMs))
            : tBiHtml('Reset time unavailable', '暂无重置时间')}</span></li>`).join('')}
                    </ul>${precisionNotice}
                </details>` : '';
        const tag = group.tagTitle ? formatModelTagTitle(group.tagTitle) : null;
        const tagCls = group.tagTitle === 'Notice' ? 'model-tag-badge tag-notice' : 'model-tag-badge';
        const groupTagDesc = group.tagTitle ? lookupTagDescription(group.readings) : undefined;
        const tagBadge = tag
            ? `<span class="${tagCls}"${buildModelTagRichTipAttrs(`${scopePrefix}-tag-${groupSlug}`, group.tagTitle!, group.label, groupTagDesc)}>${tag.html}</span>` : '';
        const names = [...new Set(group.readings.map(reading => reading.label))].join(' · ');
        const groupNameTip = richTipAttrs(
            `${scopePrefix}-name-${groupSlug}`,
            group.pool ? `${group.label} · Shared Quota Pool` : group.label,
            group.pool ? `${group.label} · 共享配额池` : group.label,
            group.pool
                ? 'Models in the group share both limits.'
                : 'This model has its own quota.',
            group.pool
                ? '同组模型共用短时与每周配额。'
                : '该模型单独计算配额。',
            names ? `Included models: ${names}` : undefined,
            names ? `包含模型：${names}` : undefined,
        );
        const rawPoolKey = (group.pool || group.key).toLowerCase();
        const canonicalPoolKey = getQuotaPoolKey(group.pool || group.key) ?? rawPoolKey;
        const poolCap = resolvedCapSummary?.pools[canonicalPoolKey] ?? resolvedCapSummary?.pools[rawPoolKey];
        const effective = primaryProj.effectiveWindow;
        const meters = hasDualWindow
            ? `<div class="quota-dual-row">
                ${renderDualWindowBar(groupSlug, group.label, '5h', group.fiveHourQuota, remaining, effective === '5h', poolCap?.fiveHour, refNowMs, pattern, technical)}
                ${renderDualWindowBar(groupSlug, group.label, 'weekly', group.weeklyQuota, remaining, effective === '7d', poolCap?.weekly, refNowMs, pattern, technical)}
            </div>`
            : `<div class="q-single">
                <span class="model-card-pct${pct === null ? ' is-unknown' : ''}">${percentageHtml}</span>
                ${quotaMeter(singleBarVis, pct, computeQuotaWindowElapsedPct(group.resetTime, '5h', refNowMs), remaining,
                    `${group.label} ${tBi(primaryProj.metricLabelEn, primaryProj.metricLabelZh)}`, percentagePlain, pattern)}
                <div class="model-card-meta"><span class="model-card-reset">${resetLabelHtml}</span>${quotaWarning(singleBarVis)}</div>
            </div>`;
        const expand = Boolean(poolCap || (hasDualWindow && members));
        const row = `<span class="model-card-name">
            <span class="model-card-name-text"${groupNameTip}>${esc(group.label)}</span>${tagBadge}
            ${expand ? `<span class="q-action">${poolCap ? tBiHtml('Models & estimates', '模型与估算') : tBiHtml('Models', '适用模型')}</span>` : ''}
        </span>${meters}`;
        const caps = poolCap ? `${renderQuotaCapBarControlsHtml(rawPoolKey, poolCap.fiveHour, technical, group.expired5h)}
            ${renderQuotaCapBarControlsHtml(rawPoolKey, poolCap.weekly, technical, group.expired7d)}
            <p class="quota-cap-disclaimer">${tBiHtml(
                'We measure quota changes. Local rates give an estimated value, separate from your balance and actual charges.',
                '实测的是配额变动。金额按本地单价估算，不代表余额或实际扣费。',
            )}</p>` : '';
        const id = `quota-models-${group.pool || groupSlug}`;
        return `<div class="model-card" data-quota-family="${esc(group.key)}" data-quota-pool="${esc(rawPoolKey)}" data-quota-window-mode="${esc(windowMode)}" data-quota-direction="${esc(directionMode)}" data-quota-effective-window="${effective ?? 'unknown'}">
            ${expand ? `<details id="${id}">
                <summary class="q-row" id="${id}-toggle">${row}</summary>
                <div class="q-expand"><div>${members || tBiHtml('Model list unavailable', '暂未提供模型列表')}</div>${caps}</div>
            </details>` : `<div class="q-row">${row}</div>${members}`}
            ${details}
            ${renderPoolCycleHistoryDetailsHtml(rawPoolKey, group.label, poolCap)}
        </div>`;
    }).join('');

    const cliInFlight = Boolean(cliStatus?.inFlight);
    const cooldownMs = cliStatus && typeof cliStatus.cooldownRemainingMs === 'number' && Number.isFinite(cliStatus.cooldownRemainingMs)
        ? Math.max(0, Math.round(cliStatus.cooldownRemainingMs))
        : 0;
    const cliCooldown = cooldownMs > 0;
    const cooldownDataAttrs = cliCooldown
        ? ` data-agy-cooldown-ms="${cooldownMs}" data-agy-cooldown-until="${Math.round(refNowMs + cooldownMs)}"`
        : '';
    const cliDisabledAttr = cliInFlight || cliCooldown
        ? ` disabled${cliInFlight ? ' aria-busy="true"' : ''}${cooldownDataAttrs}`
        : '';
    const cliStatusTone = cliStatus?.accountVerified === false || cliStatus?.lastError || cliStatus?.lastStatus === 'binary_not_found'
        ? ' is-warn' : cliStatus?.lastStatus === 'ok' ? ' is-good' : '';
    const status = cliStatus?.statusText ?? '';
    const success = t('quota.agyUsage.calibrated', resolvedCapSummary?.effectiveLanguage);
    let statusLabel = status;
    if (!technical && status.startsWith(success)) {
        if (cliStatus?.accountVerified === false) {
            statusLabel = status === success ? t('quota.agyUsage.unverifiedAccount') : status.replace(`${success} · `, '');
        } else if (status === success) {
            statusLabel = tBi('Quota checked', '已核对');
        }
    }
    const checkHelp = tBi(
        'Runs agy usage --json locally to check both limits with the server. It updates readings without resetting quota or verifying estimates. The check times out after 15 seconds.',
        '点击后在本机运行 agy usage --json，向服务端核对两段配额，最多等待 15 秒。只更新读数，不重置配额，也不核准估算金额。',
    );
    const isolatedQuotaHtml = cliStatus?.isolatedQuotaText
        ? `<span id="agyUsageIsolatedReading" class="quota-cli-isolated" data-agy-isolated-quota="true">${tBiHtml(`CLI: ${cliStatus.isolatedQuotaText}`, `CLI 读数：${cliStatus.isolatedQuotaText}`)}</span>`
        : '';
    const calibrateBarHtml = showCalibrateBar
        ? `<div class="model-quota-calibrate-bar" data-agy-calibrate-bar="true">
                <button type="button" class="action-btn quota-calibrate-btn${cliInFlight ? ' is-busy' : ''}" id="calibrateAgyUsageBtn" data-action="calibrateAgyUsage"${cliDisabledAttr}${richTipAttrs(
                    'models-quota-agy-calibrate',
                    'Check latest quota', '核对最新配额', checkHelp, checkHelp,
                )}>${ICON.refresh} <span>${technical
                    ? tHtml(cliInFlight ? 'quota.agyUsage.calibrating' : 'quota.agyUsage.calibrate')
                    : cliInFlight ? tBiHtml('Checking…', '正在核对…') : tBiHtml('Check latest quota', '核对最新配额')}</span></button>
                <details id="q-check-help">
                    <summary id="q-check-info" aria-label="${esc(tBi('How the check works', '如何核对配额'))}">${ICON.help}</summary>
                    ${esc(checkHelp)}
                </details>
                <span id="agyUsageCalibrateStatus" class="quota-cli-status${cliStatusTone}" role="status" data-agy-cli-status="${esc(String(cliStatus?.lastStatus ?? (cliInFlight ? 'running' : 'idle')))}">${esc(statusLabel)}</span>${isolatedQuotaHtml}
            </div>`
        : '';

    const valuationBasis: QuotaValuationBasis = options.quotaValuationBasis ?? 'actual_api_1x';
    const quotaView = options.quotaView ?? 'cards';
    const hasV2Controls = Boolean(
        options.quotaValuationBasis !== undefined
        || options.quotaView !== undefined
        || options.showEmpiricalDisclaimer
        || (options.quotaCurves && options.quotaCurves.length > 0),
    );
    const v2ControlsHtml = hasV2Controls
        ? `<div class="quota-v2-toolbar flex flex-wrap items-center justify-between gap-2" data-quota-v2-controls="true">
            <div class="btn-seg" role="group" aria-label="${esc(tBi('Quotas view layout', '配额展示布局'))}">
                <button type="button" data-qv="cards" aria-pressed="${quotaView === 'cards'}">${esc(tBi('Cards', '卡片视图'))}</button>
                <button type="button" data-qv="table" aria-pressed="${quotaView === 'table'}">${esc(tBi('Sortable table', '排序表'))}</button>
            </div>
            <div class="btn-seg" role="group" aria-label="${esc(tBi('Quota valuation basis', '容量折算口径'))}">
                <button type="button" data-qpb="actual_api_1x" aria-pressed="${valuationBasis === 'actual_api_1x'}">${esc(tBi('API rates (1×)', '按接口单价 (1×)'))}</button>
                <button type="button" data-qpb="pool_baseline_weighted" aria-pressed="${valuationBasis === 'pool_baseline_weighted'}">${esc(tBi('Weighted (Neon 1×)', '按共享权重 (Neon 1×)'))}</button>
            </div>
        </div>`
        : '';
    const disclaimerHtml = options.showEmpiricalDisclaimer
        ? buildEmpiricalQuotaPoolDisclaimerHtml(options.copyRegister ?? 'plain')
        : '';
    const alignedRows: QuotaAlignedTableRow[] = quotaView !== 'table' ? [] : currentGroups.map((g, gi) => {
        const pKey = (g.pool || g.key).toLowerCase();
        const pCap = resolvedCapSummary?.pools[pKey];
        const cap5h1x = pCap?.fiveHour.projection.impliedCapUsd ?? null;
        const cap7d1x = pCap?.weekly.projection.impliedCapUsd ?? null;
        const weightMult = pKey === 'gemini' ? 2.1 : 1.0;
        const rem5 = g.fiveHourQuota || g.weeklyQuota ? windowPercent(g.fiveHourQuota)
            : g.minimum === null ? null : g.minimum * 100;
        const rem7 = windowPercent(g.weeklyQuota);
        return {
            id: `${gi}-${slugKey(g.key)}`,
            poolEn: g.label,
            poolZh: g.label,
            account: options.account || 'acct-active',
            accountAlias: `Account #${gi + 1}`,
            expired5h: g.expired5h,
            expired7d: g.expired7d,
            window5h: rem5 === null ? null : {
                remainingPct: rem5,
                elapsedPct: computeQuotaWindowElapsedPct(g.fiveHourQuota ? g.fiveHourQuota.resetTime : g.resetTime, '5h', refNowMs),
            },
            window7d: rem7 === null ? null : {
                remainingPct: rem7,
                elapsedPct: computeQuotaWindowElapsedPct(g.weeklyQuota?.resetTime, 'weekly', refNowMs),
            },
            capUsd1x: cap5h1x,
            capUsdPoolBaseline: cap5h1x !== null ? Number((cap5h1x * weightMult).toFixed(4)) : null,
            cap7dUsd1x: cap7d1x,
            cap7dUsdPoolBaseline: cap7d1x !== null ? Number((cap7d1x * weightMult).toFixed(4)) : null,
        };
    });
    const bodyHtml = quotaView === 'table' && alignedRows.length > 0
        ? buildAlignedQuotaCycleTableHtml(alignedRows, {
            directionMode,
            valuationBasis,
            sortCol: options.quotaSortCol,
            sortDir: options.quotaSortDir,
            displayCurrency: options.displayCurrency,
            privacyMasked: options.privacyMasked,
            a11yPatternOverlay: options.a11yPatternOverlay,
        })
        : (cards ? `<div class="model-grid">${cards}</div>` : `<p class="empty-msg">${tBiHtml('Waiting for model quota data.', '等待模型配额数据。')}</p>`);
    const burnCurveHtml = options.quotaCurves && options.quotaCurves.length > 0
        ? `<div class="card-2 p-3.5 space-y-2" data-quota-burn-card="true">${buildQuotaBurnCurveSvg(options.quotaCurves, {
            selectedPoolId: options.selectedQuotaCurveId,
            directionMode,
            copyRegister: options.copyRegister,
            widthPx: options.viewportWidthPx ?? undefined,
        })}</div>`
        : '';

    return `
        <section class="card model-quota-section" data-quota-window-mode="${esc(windowMode)}" data-quota-direction="${esc(directionMode)}" data-quota-valuation-basis="${esc(valuationBasis)}">
            <div class="model-quota-section-head">
                <h2 id="model-quota-heading" tabindex="-1">${remaining ? tBiHtml('Remaining quota', '剩余配额') : tBiHtml('Quota used', '已用配额')}</h2>
                ${calibrateBarHtml}
            </div>
            ${groups.some(g => g.fiveHourQuota || g.weeklyQuota) ? `<p class="q-note">${tBiHtml('The two limits apply separately.', '两段限制分别生效，比例不能相加。')} ${remaining ? tBiHtml('Ticks mark time left.', '刻度表示剩余时间。') : tBiHtml('Ticks mark elapsed time.', '刻度表示已过时间。')}</p>` : ''}
            ${v2ControlsHtml}
            ${disclaimerHtml}
            ${bodyHtml}
            ${burnCurveHtml}
        </section>`;
}

export function buildDefaultModelCard(userInfo: UserStatusInfo | null): string {
    if (!userInfo?.defaultModelLabel) { return ''; }
    const defaultTip = richTipAttrs(
        'models-default-model-label',
        'Default Model',
        '默认模型',
        `${userInfo.defaultModelLabel} is selected automatically when you start a new conversation unless you choose another model.`,
        `新建对话时默认选用 ${userInfo.defaultModelLabel}，除非你在界面中手动切换其他模型。`,
        'Reported by your signed-in account profile.',
        '数据来源：当前登录账号的默认模型配置。',
    );
    return `
        <section class="card default-model-card">
            <h2>${ICON.bolt} <span>${tBiHtml('Default Model', '默认模型')}</span></h2>
            <div class="default-model"><span>${tBiHtml('Current default', '当前默认')}:</span> <strong${defaultTip}>${esc(userInfo.defaultModelLabel)}</strong></div>
            ${userInfo.userTierDescription
            ? `<p class="raw-desc">${esc(userInfo.userTierDescription)}</p>`
            : ''}
        </section>`;
}

function buildLimitsSection(userInfo: UserStatusInfo): string {
    const pl = userInfo.planLimits;
    const limits = [
        { key: 'max-input', field: 'maxNumChatInputTokens', en: 'Chat input', zh: '聊天输入', unitEn: 'tokens', unitZh: 'tokens' },
        { key: 'premium-messages', field: 'maxNumPremiumChatMessages', en: 'Premium messages', zh: '高级消息数' },
        { key: 'custom-instructions', field: 'maxCustomChatInstructionCharacters', en: 'Custom instructions', zh: '自定义指令', unitEn: 'characters', unitZh: '字符' },
        { key: 'pinned-context', field: 'maxNumPinnedContextItems', en: 'Pinned context', zh: '固定上下文', unitEn: 'items', unitZh: '项' },
        { key: 'local-index', field: 'maxLocalIndexSize', en: 'Local index size', zh: '本地索引大小' },
        { key: 'flex-credits', field: 'monthlyFlexCreditPurchaseAmount', en: 'Monthly Flex credit purchase amount', zh: '每月 Flex 积分购买量' },
    ] satisfies { key: string; field: keyof UserStatusInfo['planLimits']; en: string; zh: string; unitEn?: string; unitZh?: string }[];
    const rows = limits.map(({ key, field, en, zh, unitEn, unitZh }) => {
        const value = pl?.[field];
        if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < -1) { return ''; }
        const amount = value === -1
            ? tBiHtml('No numeric limit (−1)', '未给定数值上限（−1）')
            : esc(formatNumber(value)) + (unitEn && unitZh ? ` ${tBiHtml(unitEn, unitZh)}` : '');
        const tip = richTipAttrs(`profile-limit-${key}`, en, zh,
            `Account configuration field: planInfo.${field}.`, `账号计划字段：planInfo.${field}。`);
        return `<div class="profile-metric-card" data-plan-limit="${key}"${tip}>
            <dt class="profile-metric-label">${tBiHtml(en, zh)}</dt>
            <dd class="profile-metric-value">${amount}</dd>
        </div>`;
    }).join('');
    return `<section class="profile-tech-section">
        <h3 class="profile-sub-heading">${ICON.shield} <span>${tBiHtml('Account plan parameters', '账号计划参数')}</span></h3>
        ${rows ? `<p class="spec-description">${tBiHtml(
            'Configuration reported by the host. For the current context window and remaining model quota, see Overview.',
            '以下为宿主返回的账号配置。当前会话的上下文窗口和模型剩余配额可在概览查看。',
        )}</p><dl class="profile-metric-grid">${rows}</dl>`
            : `<p class="empty-msg">${tBiHtml('The host has not reported plan parameters.', '宿主尚未上报计划参数。')}</p>`}
    </section>`;
}

function buildFeatureAndTeamGrid(userInfo: UserStatusInfo): string {
    interface CapabilityChip {
        id: string;
        labelEn: string;
        labelZh: string;
        descEn: string;
        descZh: string;
        enabled: boolean;
    }

    const renderChip = (prefix: string, f: CapabilityChip): string => {
        const stateEn = f.enabled ? 'Enabled' : 'Disabled';
        const stateZh = f.enabled ? '已启用' : '未启用';
        const ariaLabel = `${tBi(f.labelEn, f.labelZh)}: ${tBi(stateEn, stateZh)}`;
        const tip = richTipAttrs(
            `${prefix}-${f.id}`,
            f.labelEn,
            f.labelZh,
            f.descEn,
            f.descZh,
            `Account status: ${stateEn}.`,
            `当前账号状态：${stateZh}。`,
        );
        return `<span class="feature-tag${f.enabled ? ' enabled' : ''}" role="status" aria-label="${esc(ariaLabel)}" data-flag-state="${f.enabled ? 'enabled' : 'disabled'}"${tip}><span class="feature-tag-state" aria-hidden="true">${f.enabled ? '✓' : '×'}</span><span>${tBiHtml(f.labelEn, f.labelZh)}</span></span>`;
    };

    const allFeatures: CapabilityChip[] = [
        { id: 'web-search', labelEn: 'Web Search', labelZh: '网页搜索', descEn: 'Live web search for docs.', descZh: '允许智能体联网检索。', enabled: !!userInfo.cascadeWebSearchEnabled },
        { id: 'browser', labelEn: 'Browser', labelZh: '浏览器', descEn: 'Built-in browser subagent.', descZh: '允许内置浏览器子智能体。', enabled: !!userInfo.browserEnabled },
        { id: 'knowledge-base', labelEn: 'Knowledge Base', labelZh: '知识库', descEn: 'Cross-session workspace knowledge indexing.', descZh: '跨会话工作区知识库索引。', enabled: !!userInfo.knowledgeBaseEnabled },
        { id: 'commit-msg', labelEn: 'Commit Msg', labelZh: '提交信息', descEn: 'AI-generated Git commit messages.', descZh: '自动生成 Git 提交信息。', enabled: !!userInfo.canGenerateCommitMessages },
        { id: 'auto-run', labelEn: 'Auto Run', labelZh: '自动执行', descEn: 'Permits auto-running terminal commands.', descZh: '允许自动执行终端命令。', enabled: !!userInfo.cascadeCanAutoRunCommands },
        { id: 'background', labelEn: 'Background', labelZh: '后台', descEn: 'Allows background agent execution.', descZh: '允许后台运行任务。', enabled: !!userInfo.canAllowCascadeInBackground },
        { id: 'buy-credits', labelEn: 'Buy Credits', labelZh: '购买积分', descEn: 'Can purchase extra AI Credits.', descZh: '支持额外加购 AI 积分。', enabled: !!userInfo.canBuyMoreCredits },
        { id: 'fast-autocomplete', labelEn: 'Fast Autocomplete', labelZh: '快速补全', descEn: 'Low-latency inline autocomplete.', descZh: '低延迟行内代码补全。', enabled: !!userInfo.hasAutocompleteFastMode },
        { id: 'sticky-premium', labelEn: 'Sticky Premium', labelZh: '锁定高级', descEn: 'Keeps premium model across new chats.', descZh: '新建对话保持高级模型。', enabled: !!userInfo.allowStickyPremiumModels },
        { id: 'command-models', labelEn: 'Command Models', labelZh: '命令模型', descEn: 'Premium models for inline quick-edit.', descZh: '行内快捷编辑使用高级模型。', enabled: !!userInfo.allowPremiumCommandModels },
        { id: 'tab-jump', labelEn: 'Tab Jump', labelZh: 'Tab 跳转', descEn: 'Predicts next edit location on Tab.', descZh: '按 Tab 跳转下一编辑处。', enabled: !!userInfo.hasTabToJump },
        { id: 'custom-icon', labelEn: 'Custom Icon', labelZh: '自定义图标', descEn: 'Custom Antigravity app icon.', descZh: '允许自定义应用图标。', enabled: !!userInfo.canCustomizeAppIcon },
    ];
    const featureTags = allFeatures.map(f => renderChip('profile-flag', f)).join('');

    const tc = userInfo.teamConfig;
    const teamFeatures: CapabilityChip[] = [
        { id: 'mcp-servers', labelEn: 'MCP Servers', labelZh: 'MCP 服务', descEn: 'Org policy for external MCP tool servers.', descZh: '团队策略：允许外部 MCP 工具服务。', enabled: !!tc?.allowMcpServers },
        { id: 'auto-run-cmd', labelEn: 'Auto Run Cmd', labelZh: '自动执行命令', descEn: 'Org policy for auto shell commands.', descZh: '团队策略：允许自动执行命令。', enabled: !!tc?.allowAutoRunCommands },
        { id: 'browser-experimental', labelEn: 'Browser Experimental', labelZh: '浏览器实验', descEn: 'Org policy for experimental browser features.', descZh: '团队策略：允许实验性浏览器功能。', enabled: !!tc?.allowBrowserExperimentalFeatures },
    ];
    const teamTags = teamFeatures.map(f => renderChip('profile-team', f)).join('');

    return `
        <div class="profile-two-col">
            <section class="profile-tech-section profile-panel-card">
                <h3 class="profile-sub-heading">${ICON.bolt} <span>${tBiHtml('Feature Flags', '功能开关')}</span></h3>
                <div class="profile-chip-grid">${featureTags}</div>
            </section>
            <section class="profile-tech-section profile-panel-card">
                <h3 class="profile-sub-heading">${ICON.shield} <span>${tBiHtml('Team Config', '团队配置')}</span></h3>
                <div class="profile-chip-grid">${teamTags}</div>
            </section>
        </div>`;
}
