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
    t,
    tBi,
    tHtml,
} from './i18n-core';
import {
    buildQuotaCapUiSummary,
    formatQuotaWindowPercent,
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
import { groupModelQuotas, type QuotaEffort } from './model-quota';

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

/**
 * Computes quota bar color and tone STRICTLY from `usedPct = 100 - remainingPct`
 * regardless of `Remaining First` vs `Used %` display direction:
 * - `usedPct < 65%`  -> Graphite (`var(--ed-chrome-fill)`, `is-healthy`)
 * - `65% <= usedPct < 85%` -> Amber (`var(--ed-warn)`, `is-warn`, `acm-pat-warn-hatch`)
 * - `usedPct >= 85%` -> Vermilion (`var(--ed-danger)`, `is-attention`, `acm-pat-danger-cross`, `.hanko-alert`)
 */
export function resolveQuotaUsedBarVisual(remainingPct: number | null): QuotaUsedBarVisual {
    if (remainingPct === null || !Number.isFinite(remainingPct)) {
        return {
            usedPct: null,
            barTone: '',
            barColor: '',
            patternId: 'acm-pat-solid',
            showHankoAlert: false,
        };
    }
    const clampedRem = Math.max(0, Math.min(100, remainingPct));
    const usedPct = Math.max(0, Math.min(100, Number((100 - clampedRem).toFixed(8))));
    if (usedPct >= 85) {
        return {
            usedPct,
            barTone: 'is-attention',
            barColor: 'var(--ed-danger)',
            patternId: 'acm-pat-danger-cross',
            showHankoAlert: true,
        };
    }
    if (usedPct >= 65) {
        return {
            usedPct,
            barTone: 'is-warn',
            barColor: 'var(--ed-warn)',
            patternId: 'acm-pat-warn-hatch',
            showHankoAlert: false,
        };
    }
    return {
        usedPct,
        barTone: 'is-healthy',
        barColor: 'var(--ed-chrome-fill)',
        patternId: 'acm-pat-solid',
        showHankoAlert: false,
    };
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
        const defaultColor = qIdx === 0 ? 'var(--c1)' : qIdx === 1 ? 'var(--c2)' : 'var(--c3)';
        const strokeCol = (100 - qLeftVal) >= 85 ? 'var(--ed-danger-text)' : (q.color || defaultColor);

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
        + `<line data-now-ref="1" x1="${selNowX.toFixed(1)}" y1="${pT}" x2="${selNowX.toFixed(1)}" y2="${H - pB}" stroke="var(--ed-chrome-fill)" stroke-width="1.2" stroke-dasharray="2 2"></line>`
        + `<text data-axis-now="1" x="${Math.min(W - pR - 48, selNowX + 4).toFixed(1)}" y="${pT + 10}" font-size="11.5" fill="var(--ed-ink)" font-weight="600" class="tnum">${esc(nowLabel)}</text>`
        + `<line x1="${W - pR}" y1="${pT}" x2="${W - pR}" y2="${H - pB}" stroke="var(--ed-ink-muted)" stroke-width="1.3"></line>`
        + `<line id="quotaCrosshairLine" x1="${crossX.toFixed(1)}" y1="${pT}" x2="${crossX.toFixed(1)}" y2="${H - pB}" stroke="var(--ed-accent)" stroke-width="1.2"${crossVisAttr}></line>`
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
        ? tBi('Empirical Gemini Shared-Pool Weights & Non-Official Valuation Disclaimer:', 'Gemini 共享池实测扣额权重与非官方经验估值声明：')
        : tBi('Empirical Shared-Pool Valuation Note (Community reference, non-official USD billing):', '实测共享池换算说明（社区经验参考，非官方美元账单承诺）：');
    const body = isTech
        ? tBi(
            'Shared Gemini pool (calibrated 7d ≈ 4.000× 5h from 3.99996× paired sample): Carbon w=3.0 (4× Neon per token; Argon = 3.0× prior; Orchestrator inherits mapped base weight w=3/w=1), Neon/Hydrogen w=1.0, prompt-input-only cold-cache penalty = 20×. C_pool is a non-official empirical estimator; <=0% AI-credit overage multipliers remain explicitly unverified.',
            'Gemini 4 Carbon ($4/$0.20/$20) 与 Neon ($3/$0.15/$15)、Hydrogen ($1.50/$0.075/$7.50) 共享配额池（实测校准 7d ≈ 4.000× 5h，样本比 3.99996×）；Carbon 池内权重 w=3.0，提示词输入缓存未命中惩罚为 20×。池容量折算属社区实测经验模型而非官方计费承诺；<=0% 后 AI 积分抵扣倍率保持未证实标记。',
        )
        : tBi(
            'Gemini 4 models share one pool (calibrated 7d ≈ 4.000× 5h): Carbon burns ~3× its own 1× API price in pool units (4× Neon per token), and 0% cold-cache misses burn 20× more pool quota on prompt input tokens than 95%-discounted warm reads (excluding output tokens). Dollar figures are empirical API-tariff equivalents rather than official USD guarantees; post-0% AI-credit overage ratios remain unverified.',
            'Gemini 4 各模型共享同一配额池（实测校准 7 天池约为 5 小时池的 4.000 倍）：旗舰 Carbon 每消耗 $1 接口价约扣减 $3 池基准配额（每词元约为 Neon 的 4 倍）；0% 缓存未命中时，提示词输入词元扣额为 95% 缓存复用的 20 倍（不含输出词元）。所有美元折算基于公开接口单价反推，不代表官方承诺配额；配额归零后 AI 积分超额抵扣倍率尚未经实测证实。',
        );
    return `<div class="card-2 px-3.5 py-2.5 text-xs space-y-1" data-quota-empirical-disclaimer="true" style="border-color:var(--ed-control-border);">
        <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="font-semibold">${esc(heading)}</span>
            <span class="px-1.5 py-0.5 rounded tnum font-medium" style="background:var(--accent-soft);color:var(--ed-ink);">7d = 4.000× 5h · Carbon ~3× · Neon 1×</span>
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
        ['pool', tBi('Pool / Account', '配额池 / 账号')],
        ['used', tBi('5h Window (w/ Tick)', '5 小时窗口 (含刻度)')],
        ['7d', tBi('7d Window (4× 5h)', '7 天窗口 (4× 5h)')],
        ['cap', tBi('Valued Capacity / Credits', '折算满池容量 / 积分')],
    ];

    const theadHtml = cols.map(([colId, label]) => {
        const active = sortCol === colId && sortDir !== 'none';
        const arrow = !active ? '↕' : (sortDir === 'asc' ? '↑' : '↓');
        return `<th scope="col"><button type="button" data-qsort="${colId}" data-qsort-dir="${active ? sortDir : 'none'}" class="inline-flex items-center gap-1 font-semibold cursor-pointer" style="color:${active ? 'var(--ed-ink)' : 'var(--ed-ink-muted)'};">${esc(label)} <span>${arrow}</span></button></th>`;
    }).join('');

    const renderWinCell = (win: { remainingPct: number; elapsedPct?: number | null } | null | undefined): string => {
        if (!win) { return '<span style="color:var(--ed-ink-muted);">—</span>'; }
        const vis = resolveQuotaUsedBarVisual(win.remainingPct);
        const shownPct = isLeft ? win.remainingPct : (vis.usedPct ?? 0);
        const hasElapsed = typeof win.elapsedPct === 'number' && Number.isFinite(win.elapsedPct);
        const tickLeft = hasElapsed ? (isLeft ? (100 - Number(win.elapsedPct)) : Number(win.elapsedPct)) : null;
        const pace = evaluateQuotaPaceDeadband(vis.usedPct ?? 0, win.elapsedPct ?? null);
        const deltaTxt = pace.deltaPct === null
            ? '—'
            : `${pace.deltaPct > 0 ? '+' : ''}${Math.round(pace.deltaPct)}%`;
        const patFill = (cbPatOn && vis.usedPct !== null && vis.usedPct > 0)
            ? `<svg width="100%" height="100%" class="block w-full h-full pointer-events-none" aria-hidden="true"><rect width="100%" height="100%" fill="url(#${vis.patternId})"/></svg>`
            : '';
        return `<div class="space-y-1 min-w-[140px]">
            <div class="flex justify-between"><strong>${esc(`${isLeft ? tBi('Left ', '剩 ') : tBi('Used ', '用 ')}${Math.round(shownPct)}%`)}</strong><span style="color:var(--ed-ink-muted);">(${esc(deltaTxt)})</span></div>
            <div class="quota-bar-wrap relative h-1.5 rounded-full" style="background:var(--ed-border);">
                <div class="quota-bar ${vis.barTone}" style="width:${Math.max(0, Math.min(100, shownPct)).toFixed(1)}%;background:${vis.barColor};">${patFill}</div>
                ${tickLeft !== null ? `<div class="q-elapsed" style="left:${Math.max(0, Math.min(100, tickLeft)).toFixed(1)}%;"></div>` : ''}
            </div>
        </div>`;
    };

    const tbodyHtml = ordered.map((r, rIdx) => {
        const safeAcc = mask ? (r.accountAlias || `Account #${rIdx + 1}`) : maskEmailForDisplay(r.account);
        const cap5h = resolveCap5h(r);
        const cap7d = resolveCap7d(r);
        const cap5hTxt = cap5h === null ? tBi('Unavailable', '不可用') : formatCurrencyAmount(cap5h, currencyCfg);
        const cap7dTxt = cap7d !== null ? ` · 7d ${formatCurrencyAmount(cap7d, currencyCfg)}` : '';
        const forecastTxt = tBi(r.forecastTextEn || 'Safe until reset', r.forecastTextZh || '重置前充裕');
        return `<tr tabindex="0" data-aligned-quota-row="${esc(r.id)}" data-qpick="${esc(r.id)}">
            <td><div class="font-semibold">${esc(tBi(r.poolEn, r.poolZh))}</div><div class="text-xs" style="color:var(--ed-ink-muted);">${esc(r.tierLabel ? `${safeAcc} · ${r.tierLabel}` : safeAcc)}</div></td>
            <td class="tnum">${renderWinCell(r.window5h)}</td>
            <td class="tnum">${renderWinCell(r.window7d)}</td>
            <td class="tnum" data-valued-cap-basis="${basis}"><div><strong>5h ${esc(cap5hTxt)}</strong>${esc(cap7dTxt)}</div>${r.otherCredits ? `<div style="color:var(--ed-ink-muted);">${esc(r.otherCredits)}</div>` : ''}</td>
            <td class="font-medium" style="color:${r.forecastTone || 'var(--ed-ink-secondary)'};">${esc(forecastTxt)}</td>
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

function creditExpiryHtml(days: number | null): string {
    if (days === null || !Number.isFinite(days) || days < 0) {
        return tBiHtml('Expiry date not set', '未设置到期日');
    }
    if (days === 0) {
        return tBiHtml('Expires today', '今日到期');
    }
    return tBiHtml(days === 1 ? 'Expires in 1 day' : `Expires in ${days} days`, `${days} 天后到期`);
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
            <section class="card empty">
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
    const expiryHtml = creditExpiryHtml(getDaysUntilBillingDay(day));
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
        'Monthly Credits Expiry Day',
        '每月积分到期日',
        'A local day-of-month reminder (1–31) used by this monitor to calculate the expiry countdown.',
        '由你手动设置的本地到期日提醒（每月 1–31 日），仅用于在本监控内计算倒计时。',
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
            <label class="billing-day-label" for="profileBillingDayInput"${billingDayTip}>${tBiHtml('Monthly credits expiry day', '每月积分到期日')}</label>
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

function quotaResetLabel(resetTime: string, precise = false): string {
    const now = Date.now();
    const countdown = Date.parse(resetTime) > now ? formatResetCountdown(resetTime, now) : '';
    const absolute = formatResetAbsolute(resetTime, { includeSeconds: precise });
    return countdown ? `${countdown} · ${absolute}` : absolute;
}

function quotaPercentage(fraction: number): string {
    return new Intl.NumberFormat(getLanguage() === 'zh' ? 'zh-CN' : 'en-US', { maximumFractionDigits: 8 }).format(fraction * 100);
}

function formatProjectedPct(pct: number | null): string {
    if (pct === null || !Number.isFinite(pct)) { return tBi('Unknown', '未知'); }
    return formatQuotaWindowPercent(Math.max(0, Math.min(1, pct / 100)));
}

function renderQuotaCapBarControlsHtml(
    poolKey: string,
    horizon: '5h' | '7d',
    winCap: QuotaCapWindowUiSummary | undefined,
): string {
    if (!winCap) { return ''; }
    const pinBtnHtml = winCap.isPinned
        ? `<button type="button" class="action-btn quota-cap-pin-btn is-pinned" data-action="unpinQuotaCapBaseline" data-pool="${esc(poolKey)}" data-window="${horizon}" aria-pressed="true"><span>${tHtml('quota.action.unpinBaseline')}</span></button>`
        : `<button type="button" class="action-btn quota-cap-pin-btn" data-action="pinQuotaCapBaseline" data-pool="${esc(poolKey)}" data-window="${horizon}" aria-pressed="false"${winCap.canPin ? '' : ' disabled'}><span>${tHtml('quota.action.pinBaseline')}</span></button>`;
    const deltaHtml = winCap.baselineBadgeText
        ? `<span class="quota-cap-delta-badge is-${winCap.baselineTone}" data-quota-cap-baseline="${esc(winCap.projection.comparison.status)}">${esc(winCap.compactBaselineBadgeText || winCap.baselineBadgeText)}</span>`
        : '';
    const notes = [winCap.mixShiftNote, winCap.partialUnpricedNote, winCap.overageFrozenNote].filter(Boolean);
    const notesHtml = notes.length > 0
        ? `<p class="quota-cap-subnote" data-quota-cap-note="${horizon}">${esc(notes.join(' · '))}</p>`
        : '';
    return `<div class="quota-cap-bar-meta" data-quota-cap-window="${horizon}">
            <span class="quota-cap-value" data-quota-cap-value="${horizon}">${esc(winCap.valueText)}</span>
            <span class="quota-cap-badges">
                <span class="quota-cap-prov-pill is-${winCap.provenanceTone}" data-quota-cap-provenance="${esc(winCap.projection.provenance)}" data-quota-cap-confidence="${esc(winCap.projection.confidence)}">${esc(winCap.provenanceLabel)}</span>
                ${deltaHtml}
                ${pinBtnHtml}
            </span>
        </div>${notesHtml}`;
}

function renderPoolCycleHistoryDetailsHtml(poolKey: string, poolCap: QuotaCapPoolUiSummary | undefined): string {
    if (!poolCap) { return ''; }
    const h5 = poolCap.fiveHour;
    const h7 = poolCap.weekly;
    const combinedCycles = [
        ...h5.settledCycles.map(c => ({ ...c, winLabel: '5h' as const })),
        ...h7.settledCycles.map(c => ({ ...c, winLabel: '7d' as const })),
    ].sort((a, b) => (b.settledAtMs || b.resetEpoch) - (a.settledAtMs || a.resetEpoch)).slice(0, 12);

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

    const tableHtml = combinedCycles.length > 0
        ? `<div class="quota-cycle-table-wrap"><table class="quota-cycle-table">
            <thead><tr>
                <th>${tBiHtml('Settled At', '结算时间')}</th>
                <th>${tBiHtml('Win', '窗口')}</th>
                <th>${tHtml('quota.estApiEqvCap')}</th>
                <th>${tBiHtml('Burn', '消耗')}</th>
                <th>${tBiHtml('Cache Hit', '缓存命中')}</th>
                <th>${tBiHtml('Dominant Model', '主力模型')}</th>
            </tr></thead>
            <tbody>${combinedCycles.map(c => `<tr data-cycle-window="${c.winLabel}"${c.contaminated ? ' data-cycle-contaminated="true"' : ''}>
                <td class="quota-cycle-mono">${esc(c.settledTimeText)}</td>
                <td class="quota-cycle-mono">${c.winLabel}</td>
                <td class="quota-cycle-mono"><strong>${esc(c.formattedCap)}</strong></td>
                <td class="quota-cycle-mono">${esc(c.burnPctText)}</td>
                <td class="quota-cycle-mono">${esc(c.cacheHitText)}</td>
                <td>${esc(c.dominantModelLabel)}</td>
            </tr>`).join('')}</tbody>
        </table></div>`
        : `<p class="quota-cycle-empty">${tHtml('quota.insufficientHistory')}</p>`;

    return `
        <details class="model-quota-details quota-cycle-history-details" id="quota-cycle-history-${esc(slugKey(poolKey))}" data-state-key="quota-cycle-history:${esc(poolKey)}" data-pool="${esc(poolKey)}">
            <summary><span>${tHtml('quota.cycleHistoryTitle')}</span></summary>
            <div class="quota-cycle-history-body">
                <div class="quota-cycle-ref-row">${refItems.join('')}</div>
                ${mixHtml}
                ${tableHtml}
                <p class="quota-cap-disclaimer">${tHtml('quota.capDisclaimer')}</p>
            </div>
        </details>`;
}

function renderDualWindowBar(
    groupKey: string,
    groupLabel: string,
    kind: '5h' | 'weekly',
    win: QuotaWindowSummary,
    scopePrefix: string,
    directionMode: QuotaDirectionMode = 'remaining',
    isActiveFocusWindow = false,
    rawPoolKey = groupKey,
    winCap?: QuotaCapWindowUiSummary,
    poolCap?: QuotaCapPoolUiSummary,
    nowMs = Date.now(),
    a11yPatternOverlay = false,
): string {
    const horizon: '5h' | '7d' = kind === '5h' ? '5h' : '7d';
    const proj = projectQuotaDisplay({
        windowMode: horizon,
        directionMode,
        window5h: horizon === '5h' ? { remainingFraction: win.remainingFraction } : undefined,
        window7d: horizon === '7d' ? { remainingFraction: win.remainingFraction } : undefined,
    });
    const labelHtml = kind === '5h' ? tHtml('quota.window5h') : tHtml('quota.window7d');
    const labelPlain = kind === '5h' ? tBi('5-hour window', '5 小时窗口') : tBi('Weekly window', '每周窗口');
    const dirLabelHtml = tBiHtml(proj.directionLabelEn, proj.directionLabelZh);
    const remPct = proj.remainingPct;
    const dispPct = proj.displayPct;
    const barVis = resolveQuotaUsedBarVisual(remPct);
    const barTone = barVis.barTone;
    const barColor = barVis.barColor;
    const elapsedPct = computeQuotaWindowElapsedPct(win.resetTime, kind, nowMs);
    const tickLeftPct = elapsedPct !== null
        ? (directionMode === 'used' ? elapsedPct : (100 - elapsedPct))
        : null;
    const hankoHtml = barVis.showHankoAlert && barVis.usedPct !== null
        ? ` <span class="hanko-alert">${esc(tBi(`Used ${Math.round(barVis.usedPct)}% ≥85%`, `已用 ${Math.round(barVis.usedPct)}% ≥85%`))}</span>`
        : '';
    const cbPatternHtml = (a11yPatternOverlay && dispPct !== null && dispPct > 0)
        ? `<svg width="100%" height="100%" class="block w-full h-full pointer-events-none" aria-hidden="true"><rect width="100%" height="100%" fill="url(#${barVis.patternId})"/></svg>`
        : '';
    const pctEn = proj.isUnavailable
        ? 'Unknown'
        : `${formatProjectedPct(dispPct)} ${proj.directionLabelEn}`;
    const pctZh = proj.isUnavailable
        ? '未知'
        : `${formatProjectedPct(dispPct)} ${proj.directionLabelZh}`;
    const pctPlain = proj.isUnavailable
        ? tBi('Unknown', '未知')
        : `${formatProjectedPct(dispPct)} ${tBi(proj.directionLabelEn, proj.directionLabelZh)}`;
    const pctHtml = proj.isUnavailable
        ? `<span class="is-unknown">${tBiHtml('Unknown', '未知')}</span>`
        : `<span class="quota-dual-pct-val">${esc(formatProjectedPct(dispPct))}</span> <span class="quota-dir-tag" data-quota-window-tag="${horizon}" data-quota-direction="${directionMode}">${dirLabelHtml}</span>`;
    const parsedReset = win.resetTime ? Date.parse(win.resetTime) : Number.NaN;
    const resetHtml = win.resetTime && Number.isFinite(parsedReset) && parsedReset > 0
        ? `${tBiHtml('Reset', '重置')} ${esc(quotaResetLabel(win.resetTime))}`
        : tBiHtml('Reset time unavailable', '暂无重置时间');
    const bothWinEn = poolCap
        ? `Both 5h and 7d rolling windows apply. ${QUOTA_CAP_DISCLAIMER_EN}`
        : 'Both 5h and 7d rolling windows apply; whichever hits 0% remaining pauses this pool.';
    const bothWinZh = poolCap
        ? `5h 与 7d 双窗口同时生效。${QUOTA_CAP_DISCLAIMER_ZH}`
        : '5h 与 7d 双窗口同时生效，任一归零即暂停。';
    const deltaSuffix = winCap && winCap.projection.pairedBurnFraction > 0
        ? `, Δ ${winCap.pairedCostFormatted}/${winCap.pairedBurnPctText}`
        : '';
    const capSuffixEn = winCap
        ? ` · ${formatQuotaCapValueText(winCap.projection, { lang: 'en' })} (${formatQuotaCapProvenanceLabel(winCap.projection.provenance, winCap.projection.confidence, 'en')}${deltaSuffix})`
        : '';
    const capSuffixZh = winCap
        ? ` · ${formatQuotaCapValueText(winCap.projection, { lang: 'zh' })}（${formatQuotaCapProvenanceLabel(winCap.projection.provenance, winCap.projection.confidence, 'zh')}${deltaSuffix}）`
        : '';
    const winTip = richTipAttrs(
        `${scopePrefix}-win-${slugKey(groupKey)}-${kind === '5h' ? '5h' : 'weekly'}`,
        `${groupLabel} · ${horizon} (${proj.directionLabelEn})`,
        `${groupLabel} · ${horizon} 配额窗口（${proj.directionLabelZh}）`,
        `${kind === '5h' ? 'Short-term 5h' : 'Weekly 7d'} shared quota (${pctEn}) for ${groupLabel}.${capSuffixEn}`,
        `${groupLabel} 配额池共用的 ${horizon} 配额（${pctZh}）。${capSuffixZh}`,
        bothWinEn,
        bothWinZh,
    );
    const capControlsHtml = renderQuotaCapBarControlsHtml(rawPoolKey, horizon, winCap);
    return `
        <div class="quota-dual-item${isActiveFocusWindow ? ' is-primary-window' : ''}" data-quota-window="${kind}" data-quota-horizon="${horizon}" data-quota-direction="${directionMode}"${winTip}>
            <div class="quota-dual-head">
                <span class="quota-dual-label">${labelHtml}${hankoHtml}</span>
                <span class="quota-dual-pct">${pctHtml}</span>
            </div>
            <div class="quota-bar-wrap${dispPct === null ? ' is-unknown' : ''}" role="progressbar" aria-label="${esc(`${groupLabel} ${labelPlain} ${tBi(proj.directionLabelEn, proj.directionLabelZh)}`)}"
                aria-valuemin="0" aria-valuemax="100"${dispPct === null ? '' : ` aria-valuenow="${dispPct}"`} aria-valuetext="${esc(pctPlain)}">
                ${dispPct === null ? '' : `<div class="quota-bar ${barTone}" style="width:${dispPct}%;background:${barColor}">${cbPatternHtml}</div>`}
                ${tickLeftPct !== null ? `<div class="q-elapsed" data-elapsed-pct="${elapsedPct!.toFixed(1)}" style="left:${Math.max(0, Math.min(100, tickLeftPct)).toFixed(1)}%;"></div>` : ''}
            </div>
            ${capControlsHtml}
            <div class="model-card-meta"><span class="model-card-reset">${resetHtml}</span></div>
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

    const cards = groups.map((group, gIdx) => {
        const groupSlug = `${gIdx}-${slugKey(group.key)}`;
        const minimum = group.minimum;
        const primaryProj = projectQuotaDisplay({
            windowMode,
            directionMode,
            window5h: group.fiveHourQuota
                ? { remainingFraction: group.fiveHourQuota.remainingFraction }
                : (minimum !== null ? { remainingFraction: minimum } : undefined),
            window7d: group.weeklyQuota
                ? { remainingFraction: group.weeklyQuota.remainingFraction }
                : undefined,
        });
        const remPct = minimum === null ? null : Number((minimum * 100).toFixed(8));
        const pct = primaryProj.displayPct;
        const singleBarVis = resolveQuotaUsedBarVisual(remPct);
        const barTone = singleBarVis.barTone;
        const barColor = singleBarVis.barColor;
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
        const precisionNotice = group.quotaDiffers && lowLabel === highLabel
            ? `<p class="model-quota-notice">${tBiHtml('Differences are below displayed precision.', '差异小于显示精度。')}</p>` : '';
        const resetLabelHtml = group.resetDiffers ? tBiHtml('Reset times differ', '重置时间不同')
            : group.resetTime ? `${tBiHtml('Reset', '重置')} ${esc(quotaResetLabel(group.resetTime))}`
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
                <details class="model-quota-details">
                    <summary><span>${tBiHtml('Readings by effort', '各档位读数')}</span></summary>
                    <ul>${group.readings.map(reading => `
                        <li><span>${esc(reading.effort ? `${reading.familyLabel} (${quotaEffortLabel(reading.effort)})` : reading.label)}</span>
                            <span>${reading.remaining === null ? tBiHtml('Unknown', '未知') : `${esc(quotaPercentage(displayFrac(reading.remaining)))}% (${tBiHtml(primaryProj.directionLabelEn, primaryProj.directionLabelZh)})`}</span>
                            <span class="model-quota-reading-reset">${reading.resetTime
            ? `${tBiHtml('Reset', '重置')} ${esc(quotaResetLabel(reading.resetTime, true))}`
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
                ? 'All models listed in this card draw from one shared quota pool (5-hour and weekly limits apply across every member).'
                : 'Independent model quota tracked separately from the main shared pools.',
            group.pool
                ? '该卡片下所有模型共用同一个配额池（5 小时与每周限额对池内全部成员共同生效）。'
                : '独立计量的模型配额，不与主共享配额池混算。',
            names ? `Included models: ${names}` : undefined,
            names ? `包含模型：${names}` : undefined,
        );
        const rawPoolKey = (group.pool || group.key).toLowerCase();
        const canonicalPoolKey = getQuotaPoolKey(group.pool || group.key) ?? rawPoolKey;
        const poolCap = resolvedCapSummary?.pools[canonicalPoolKey] ?? resolvedCapSummary?.pools[rawPoolKey];
        const hasDualWindow = Boolean(group.fiveHourQuota || group.weeklyQuota);
        const dualHeaderSummary = hasDualWindow
            ? `<span class="model-card-pct${primaryProj.isUnavailable ? ' is-unknown' : ''}" data-quota-projected="true">${winBadgeHtml}${primaryProj.isUnavailable ? '' : ` <span class="model-card-pct-val">${esc(formatProjectedPct(primaryProj.displayPct))}</span>`}</span>`
            : `<span class="model-card-pct${pct === null ? ' is-unknown' : ''}">${percentageHtml}</span>`;
        const singleBarCapControls = !hasDualWindow && poolCap
            ? renderQuotaCapBarControlsHtml(rawPoolKey, poolCap.primaryWindow, poolCap.primary)
            : '';
        const refRenderNowMs = typeof options.nowMs === 'number' && Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
        const cbPatOverlay = Boolean(options.a11yPatternOverlay);
        const singleElapsedPct = !hasDualWindow ? computeQuotaWindowElapsedPct(group.resetTime, '5h', refRenderNowMs) : null;
        const singleTickLeft = singleElapsedPct !== null
            ? (directionMode === 'used' ? singleElapsedPct : (100 - singleElapsedPct))
            : null;
        const singleCbPatHtml = (cbPatOverlay && pct !== null && pct > 0)
            ? `<svg width="100%" height="100%" class="block w-full h-full pointer-events-none" aria-hidden="true"><rect width="100%" height="100%" fill="url(#${singleBarVis.patternId})"/></svg>`
            : '';
        const metersHtml = hasDualWindow
            ? `<div class="quota-dual-row">
                    ${group.fiveHourQuota ? renderDualWindowBar(groupSlug, group.label, '5h', group.fiveHourQuota, scopePrefix, directionMode, primaryProj.effectiveWindow === '5h', rawPoolKey, poolCap?.fiveHour, poolCap, refRenderNowMs, cbPatOverlay) : ''}
                    ${group.weeklyQuota ? renderDualWindowBar(groupSlug, group.label, 'weekly', group.weeklyQuota, scopePrefix, directionMode, primaryProj.effectiveWindow === '7d', rawPoolKey, poolCap?.weekly, poolCap, refRenderNowMs, cbPatOverlay) : ''}
                </div>`
            : `<div class="quota-bar-wrap${pct === null ? ' is-unknown' : ''}" role="progressbar" aria-label="${esc(`${group.label} ${tBi(primaryProj.windowLabelEn, primaryProj.windowLabelZh)} ${tBi(primaryProj.directionLabelEn, primaryProj.directionLabelZh)}`)}"
                    aria-valuemin="0" aria-valuemax="100"${pct === null ? '' : ` aria-valuenow="${pct}"`} aria-valuetext="${esc(`${percentagePlain} ${tBi(primaryProj.directionLabelEn, primaryProj.directionLabelZh)}`)}">
                    ${pct === null ? '' : `<div class="quota-bar ${barTone}" style="width:${pct}%;background:${barColor}">${singleCbPatHtml}</div>`}
                    ${singleTickLeft !== null ? `<div class="q-elapsed" data-elapsed-pct="${singleElapsedPct!.toFixed(1)}" style="left:${Math.max(0, Math.min(100, singleTickLeft)).toFixed(1)}%;"></div>` : ''}
                </div>
                ${singleBarCapControls}
                <div class="model-card-meta"><span class="model-card-reset">${resetLabelHtml}</span></div>`;
        const cycleHistoryHtml = renderPoolCycleHistoryDetailsHtml(rawPoolKey, poolCap);
        return `
            <div class="model-card" data-quota-family="${esc(group.key)}" data-quota-pool="${esc(rawPoolKey)}" data-quota-window-mode="${esc(windowMode)}" data-quota-direction="${esc(directionMode)}">
                <div class="model-card-header">
                    <span class="model-card-name">
                        <span class="model-card-name-text"${groupNameTip}>${esc(group.label)}</span>${tagBadge}
                    </span>
                    ${dualHeaderSummary}
                </div>
                ${members}
                ${metersHtml}
                ${details}
                ${cycleHistoryHtml}
            </div>`;
    }).join('');

    const cliInFlight = Boolean(cliStatus?.inFlight);
    const cooldownMs = cliStatus && typeof cliStatus.cooldownRemainingMs === 'number' && Number.isFinite(cliStatus.cooldownRemainingMs)
        ? Math.max(0, Math.round(cliStatus.cooldownRemainingMs))
        : 0;
    const cliCooldown = cooldownMs > 0;
    const refNowMs = typeof options.nowMs === 'number' && Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
    const cooldownDataAttrs = cliCooldown
        ? ` data-agy-cooldown-ms="${cooldownMs}" data-agy-cooldown-until="${Math.round(refNowMs + cooldownMs)}"`
        : '';
    const cliDisabledAttr = cliInFlight || cliCooldown
        ? ` disabled${cliInFlight ? ' aria-busy="true"' : ''}${cooldownDataAttrs}`
        : '';
    const cliStatusTone = cliStatus?.lastStatus === 'ok'
        ? ' is-good'
        : (cliStatus?.lastStatus === 'binary_not_found' || cliStatus?.lastError
            ? ' is-warn'
            : '');
    const isolatedQuotaHtml = cliStatus?.isolatedQuotaText
        ? `<span id="agyUsageIsolatedReading" class="quota-cli-isolated" data-agy-isolated-quota="true">${tBiHtml(`CLI: ${cliStatus.isolatedQuotaText}`, `CLI 读数：${cliStatus.isolatedQuotaText}`)}</span>`
        : '';
    const calibrateBarHtml = showCalibrateBar
        ? `<div class="model-quota-calibrate-bar" data-agy-calibrate-bar="true">
                <button type="button" class="action-btn quota-calibrate-btn${cliInFlight ? ' is-busy' : ''}" id="calibrateAgyUsageBtn" data-action="calibrateAgyUsage"${cliDisabledAttr}${richTipAttrs(
                    'models-quota-agy-calibrate',
                    'Calibrate via agy usage',
                    '通过 agy usage 校准配额',
                    'Runs official agy usage --json locally (single-flight, 15s cap) to sync exact 5h & 7d server quota fractions.',
                    '在本机运行官方 agy usage --json（单并发防抖，15 秒超时），同步精确的 5h 与 7d 服务端配额比例。',
                )}>${ICON.refresh} <span>${cliInFlight ? tHtml('quota.agyUsage.calibrating') : tHtml('quota.agyUsage.calibrate')}</span></button>
                <span id="agyUsageCalibrateStatus" class="quota-cli-status${cliStatusTone}" role="status" data-agy-cli-status="${esc(String(cliStatus?.lastStatus ?? (cliInFlight ? 'running' : 'idle')))}">${cliStatus?.statusText ? esc(cliStatus.statusText) : ''}</span>${isolatedQuotaHtml}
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
                <button type="button" data-qv="table" aria-pressed="${quotaView === 'table'}">${esc(tBi('Sortable Aligned Table (5h / 7d / Other)', '周期对齐排序表 (5h / 7d / 其他)'))}</button>
            </div>
            <div class="btn-seg" role="group" aria-label="${esc(tBi('Quota valuation basis', '容量折算口径'))}">
                <button type="button" data-qpb="actual_api_1x" aria-pressed="${valuationBasis === 'actual_api_1x'}">${esc(tBi('1× API-$', '按实测接口价 (1×)'))}</button>
                <button type="button" data-qpb="pool_baseline_weighted" aria-pressed="${valuationBasis === 'pool_baseline_weighted'}">${esc(tBi('Pool-Baseline (Neon 1× Eqv)', '按池基准配额 (Neon 等效)'))}</button>
            </div>
        </div>`
        : '';
    const disclaimerHtml = options.showEmpiricalDisclaimer
        ? buildEmpiricalQuotaPoolDisclaimerHtml(options.copyRegister ?? 'plain')
        : '';
    const alignedRows: QuotaAlignedTableRow[] = groups.map((g, gi) => {
        const pKey = (g.pool || g.key).toLowerCase();
        const pCap = resolvedCapSummary?.pools[pKey];
        const cap5h1x = pCap?.fiveHour.projection.impliedCapUsd ?? null;
        const cap7d1x = pCap?.weekly.projection.impliedCapUsd ?? null;
        const weightMult = pKey === 'gemini' ? 2.1 : 1.0;
        return {
            id: `${gi}-${slugKey(g.key)}`,
            poolEn: g.label,
            poolZh: g.label,
            account: options.account || 'acct-active',
            accountAlias: `Account #${gi + 1}`,
            window5h: g.fiveHourQuota && g.fiveHourQuota.remainingFraction !== null
                ? {
                    remainingPct: Number((g.fiveHourQuota.remainingFraction * 100).toFixed(2)),
                    elapsedPct: computeQuotaWindowElapsedPct(g.fiveHourQuota.resetTime, '5h', refNowMs),
                }
                : (g.minimum !== null ? { remainingPct: Number((g.minimum * 100).toFixed(2)), elapsedPct: computeQuotaWindowElapsedPct(g.resetTime, '5h', refNowMs) } : null),
            window7d: g.weeklyQuota && g.weeklyQuota.remainingFraction !== null
                ? {
                    remainingPct: Number((g.weeklyQuota.remainingFraction * 100).toFixed(2)),
                    elapsedPct: computeQuotaWindowElapsedPct(g.weeklyQuota.resetTime, 'weekly', refNowMs),
                }
                : null,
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
                <h2 id="model-quota-heading" tabindex="-1">${ICON.bolt} <span>${tBiHtml('Model Quota', '模型配额')}</span></h2>
                ${calibrateBarHtml}
            </div>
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
