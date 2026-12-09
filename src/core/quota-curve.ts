// ─── D05 7-State Ordered OLS Quota Runway & Valid SVG Burn Curve Engine ──────
// Pure TypeScript math & SVG builder — zero VS Code, DOM, or external npm dependencies.
//
// Enforces ARCHITECTURE_DEV_SPEC.md §5.2 & D05 (`CC-33`):
// - Units: timestamps `t` in integer `ms`, `y = remainingPct` in `[0, 100]`, slopes in `pct / ms`.
// - `extractActiveBurnSegment(pts)`: backwards walk from `n - 1` down to `1` using exact decimal-scaled
//   integer comparison `stepDropE8 = Math.round((pts[i - 1].y - pts[i].y) * 1e8)` vs `dtMs`,
//   including `pts[i - 1]` while `stepDropE8 > 0 && stepDropE8 >= dtMs` and stopping at the first
//   plateau / non-burn step (retaining `[pts[n - 2], pts[n - 1]]` when trailing step is shallow).
// - Dual-horizon slope `m = Math.min(m_cycle, m_recent)` (`2h` trailing window when qualified);
//   `tZero = Math.round(t_last + y_last / (-m))` computed ONLY when `m < -1e-9` (`null` otherwise).
// - Strict top-down 7-state precedence:
//   1. `reset_pending` (`resetAtMs > 0 && nowMs >= resetAtMs`)
//   2. `exhausted` (`remainingPct <= 0`)
//   3. `insufficient_samples` (`< 3` distinct pts [default], short span, `S_xx <= 1e-6`, stale `>30m`, or `tZero <= nowMs && remainingPct > 5`)
//   4. `reset_time_unknown` (`!Number.isFinite(resetAtMs) || resetAtMs <= 0`)
//   5. `depletes_before_reset` (`nowMs < tZero < resetAtMs` — strictly before any `<= 5%` stale check!)
//   6. `stale_projection_reanchoring` (`tZero <= nowMs` with `0 < remainingPct <= 5`)
//   7. `safe_until_reset`
// - Inclusive exact-decimal pace deadband `[-5%, +5%]` (`Math.round((usedPct - elapsedPct) * 1e6) / 1e6`).
// - Valid double-quoted SVG burn curve builder with 3-axis labels & PlainCopyLint-safe ARIA.

// ─── Constants & Types ───────────────────────────────────────────────────────

export const OLS_NEGATIVE_SLOPE_FLOOR = -1e-9;           // pct per ms
export const PACE_DEADBAND_PCT = 5;                      // inclusive [-5%, +5%] on 0..100 scale
export const STALE_TAIL_REANCHOR_MAX_PCT = 5;            // (0, 5%] remainingPct
export const DEFAULT_MAX_SAMPLE_STALENESS_MS = 1_800_000; // 30 minutes
export const RECENT_BURN_WINDOW_MS = 7_200_000;          // 2 hours

export type OlsQuotaRunwayState =
    | 'reset_pending'
    | 'exhausted'
    | 'insufficient_samples'
    | 'reset_time_unknown'
    | 'depletes_before_reset'
    | 'stale_projection_reanchoring'
    | 'safe_until_reset';

export type QuotaPaceStatus = 'ahead_of_pace' | 'on_pace' | 'behind_pace' | 'unavailable';

export interface QuotaCurveSamplePoint {
    timestampMs: number;
    /** Remaining quota fraction in `[0, 1]` (optional if `remainingPct` is supplied). */
    remainingFraction?: number;
    /** Remaining quota percentage in `[0, 100]` (optional if `remainingFraction` is supplied). */
    remainingPct?: number;
}

export interface NormalizedQuotaPoint {
    t: number;
    /** Remaining percentage in `[0, 100]`. */
    y: number;
}

export interface EvaluateOlsQuotaRunwayInput {
    samples: readonly QuotaCurveSamplePoint[];
    nowMs: number;
    resetAtMs?: number | null;
    windowKind?: '5h' | '7d' | 'custom';
    currentRemainingFraction?: number | null;
    currentRemainingPct?: number | null;
    /** Minimum distinct sample points required (default `3` per ARCH §5.2; overrideable e.g. `2`). */
    minDistinctSamples?: number;
    /** Minimum cycle sample span in ms (default `3_600_000` for `'5h'`, `86_400_000` for `'7d'`, `10_000` if `0`/custom). */
    minSpanMs?: number;
    /** Maximum allowed staleness `nowMs - t_last` before reporting `insufficient_samples` (default `1_800_000` = 30m). */
    maxSampleStalenessMs?: number;
    windowDurationMs?: number | null;
}

export interface OlsQuotaRunwayResult {
    state: OlsQuotaRunwayState;
    remainingFraction: number | null;
    remainingPct: number | null;
    resetAtMs: number | null;
    timeToResetMs: number | null;
    /** Effective forecast slope `m = min(m_cycle, m_recent)` in percentage points (`0..100`) per ms (`< 0` when burning). */
    slopePctPerMs: number | null;
    /** Effective forecast slope in fraction (`0..1`) per ms (`< 0` when burning). */
    slopeFractionPerMs: number | null;
    /** Burn rate in percentage points (`0..100`) per hour (`>= 0`). */
    burnRatePctPerHour: number | null;
    /** Projected integer UTC timestamp (ms) where linear forecast crosses `0%` (`null` unless `m < -1e-9`). */
    tZeroMs: number | null;
    /** Estimated ms from `nowMs` until `0%` (`null` when `tZeroMs === null` or `tZeroMs <= nowMs`). */
    estTimeToZeroMs: number | null;
    activeSampleCount: number;
    /** Signed difference `usedPct - elapsedPct` rounded to `1e-6` (`[-5, +5]` => `'on_pace'`). */
    paceDeltaPct: number | null;
    /** Signed difference in `[0, 1]` fraction units (`[-0.05, +0.05]` => `'on_pace'`). */
    paceDeltaFraction: number | null;
    paceStatus: QuotaPaceStatus;
}

export interface QuotaBurnCurveSvgOptions {
    samples: readonly QuotaCurveSamplePoint[];
    nowMs: number;
    cycleStartMs?: number | null;
    resetAtMs?: number | null;
    windowKind?: '5h' | '7d' | 'custom';
    windowDurationMs?: number;
    impliedCapFormatted?: string | null;
    width?: number;
    height?: number;
    poolLabel?: string;
    minDistinctSamples?: number;
    minSpanMs?: number;
}

// ─── Normalization, Active-Segment Extraction & Pace Deadband ────────────────

function clampPct100(v: number): number {
    if (!Number.isFinite(v)) { return 0; }
    if (v <= 0) { return 0; }
    if (v >= 100) { return 100; }
    return v;
}

export function normalizeQuotaCurvePoints(
    rawSamples: readonly (QuotaCurveSamplePoint | NormalizedQuotaPoint)[],
): NormalizedQuotaPoint[] {
    const mapped: NormalizedQuotaPoint[] = [];
    for (const s of rawSamples) {
        if (!s) { continue; }
        if ('t' in s && 'y' in s && typeof s.t === 'number' && Number.isFinite(s.t) && typeof s.y === 'number' && Number.isFinite(s.y)) {
            mapped.push({ t: Math.round(s.t), y: clampPct100(s.y) });
            continue;
        }
        const sample = s as QuotaCurveSamplePoint;
        if (!Number.isFinite(sample.timestampMs)) { continue; }
        let y: number | null = null;
        if (typeof sample.remainingPct === 'number' && Number.isFinite(sample.remainingPct)) {
            y = clampPct100(sample.remainingPct);
        } else if (typeof sample.remainingFraction === 'number' && Number.isFinite(sample.remainingFraction)) {
            y = clampPct100(sample.remainingFraction * 100);
        }
        if (y === null) { continue; }
        mapped.push({ t: Math.round(sample.timestampMs), y });
    }
    mapped.sort((a, b) => a.t - b.t);

    // Deduplicate identical timestamps (monotonic lower remainingPct wins)
    const deduped: NormalizedQuotaPoint[] = [];
    for (const pt of mapped) {
        const prev = deduped.length > 0 ? deduped[deduped.length - 1] : null;
        if (prev && prev.t === pt.t) {
            prev.y = Math.min(prev.y, pt.y);
        } else {
            deduped.push({ ...pt });
        }
    }
    return deduped;
}

/**
 * Extract the trailing contiguous active-burn segment by walking backwards from `n - 1` down to `1`
 * using exact decimal-scaled integer comparison `stepDropE8 = Math.round((pts[i - 1].y - pts[i].y) * 1e8)`
 * against `dtMs` (`>= 1e-8 pct/ms` = `0.036%/h` = `0.144%/4h`), retaining `[pts[n - 2], pts[n - 1]]`
 * when the trailing step itself has `stepDropE8 < dtMs`.
 */
export function extractActiveBurnSegment(
    rawSamples: readonly (QuotaCurveSamplePoint | NormalizedQuotaPoint)[],
): NormalizedQuotaPoint[] {
    const pts = normalizeQuotaCurvePoints(rawSamples);
    const n = pts.length;
    if (n <= 2) {
        return pts;
    }

    let startIdx = n - 1;
    for (let i = n - 1; i >= 1; i--) {
        const dtMs = Math.round(pts[i].t - pts[i - 1].t);
        if (dtMs <= 0) { break; }
        const stepDropE8 = Math.round((pts[i - 1].y - pts[i].y) * 1e8);
        if (stepDropE8 > 0 && stepDropE8 >= dtMs) {
            startIdx = i - 1;
        } else {
            break;
        }
    }

    if (startIdx === n - 1) {
        return [pts[n - 2], pts[n - 1]];
    }
    return pts.slice(startIdx);
}

function extractPostInitialPlateauCyclePoints(pts: readonly NormalizedQuotaPoint[]): NormalizedQuotaPoint[] {
    if (pts.length <= 2) { return [...pts]; }
    // Strip leading 100% untouched plateau points while keeping the last 100% anchor right before the first drop
    let firstIdx = 0;
    while (firstIdx + 1 < pts.length && pts[firstIdx].y >= 99.9999 && pts[firstIdx + 1].y >= 99.9999) {
        firstIdx += 1;
    }
    return pts.slice(firstIdx);
}

function fitOlsSlopePctPerMs(pts: readonly NormalizedQuotaPoint[]): { slope: number; sxx: number } {
    const n = pts.length;
    if (n < 2) { return { slope: 0, sxx: 0 }; }
    let sumT = 0;
    let sumY = 0;
    for (const p of pts) {
        sumT += p.t;
        sumY += p.y;
    }
    const tBar = sumT / n;
    const yBar = sumY / n;
    let num = 0;
    let sxx = 0;
    for (const p of pts) {
        const dt = p.t - tBar;
        num += dt * (p.y - yBar);
        sxx += dt * dt;
    }
    if (sxx <= 1e-6) {
        return { slope: 0, sxx };
    }
    return { slope: num / sxx, sxx };
}

/**
 * Inclusive exact-decimal `[-5%, +5%]` pace deadband evaluator (`ARCH` §5.2.1):
 * `cleanDiff = Math.round((Number(usedPct) - Number(elapsedPct)) * 1e6) / 1e6`
 * keeps `32.2 - 27.2 = 5.0` and `3.3 - 8.3 = -5.0` inside `'on_pace'` while `±5.1` is outside!
 */
export function evaluateQuotaPaceDelta(params: {
    remainingFraction?: number | null;
    remainingPct?: number | null;
    usedPct?: number | null;
    elapsedPct?: number | null;
    nowMs?: number;
    resetAtMs?: number | null;
    windowDurationMs?: number | null;
}): {
    paceDeltaPct: number | null;
    paceDeltaFraction: number | null;
    paceStatus: QuotaPaceStatus;
} {
    let usedPct: number | null = null;
    if (typeof params.usedPct === 'number' && Number.isFinite(params.usedPct)) {
        usedPct = clampPct100(params.usedPct);
    } else if (typeof params.remainingPct === 'number' && Number.isFinite(params.remainingPct)) {
        usedPct = 100 - clampPct100(params.remainingPct);
    } else if (typeof params.remainingFraction === 'number' && Number.isFinite(params.remainingFraction)) {
        usedPct = 100 - clampPct100(params.remainingFraction * 100);
    }

    let elapsedPct: number | null = null;
    if (typeof params.elapsedPct === 'number' && Number.isFinite(params.elapsedPct)) {
        elapsedPct = clampPct100(params.elapsedPct);
    } else if (
        typeof params.nowMs === 'number' && Number.isFinite(params.nowMs)
        && typeof params.resetAtMs === 'number' && Number.isFinite(params.resetAtMs) && params.resetAtMs > 0
        && typeof params.windowDurationMs === 'number' && Number.isFinite(params.windowDurationMs) && params.windowDurationMs > 0
    ) {
        const cycleStartMs = params.resetAtMs - params.windowDurationMs;
        elapsedPct = clampPct100(((params.nowMs - cycleStartMs) / params.windowDurationMs) * 100);
    }

    if (usedPct === null || elapsedPct === null) {
        return { paceDeltaPct: null, paceDeltaFraction: null, paceStatus: 'unavailable' };
    }

    const cleanDiffPct = Math.round((Number(usedPct) - Number(elapsedPct)) * 1e6) / 1e6;
    const cleanDiffFrac = Math.round((cleanDiffPct / 100) * 1e8) / 1e8;

    if (Math.abs(cleanDiffPct) <= PACE_DEADBAND_PCT) {
        return { paceDeltaPct: cleanDiffPct, paceDeltaFraction: cleanDiffFrac, paceStatus: 'on_pace' };
    }
    return {
        paceDeltaPct: cleanDiffPct,
        paceDeltaFraction: cleanDiffFrac,
        paceStatus: cleanDiffPct > PACE_DEADBAND_PCT ? 'ahead_of_pace' : 'behind_pace',
    };
}

// ─── D05 7-State Strict-Precedence OLS Classifier ────────────────────────────

export function evaluateOlsQuotaRunway(input: EvaluateOlsQuotaRunwayInput): OlsQuotaRunwayResult {
    const nowMs = Math.round(input.nowMs);
    const hasValidReset = typeof input.resetAtMs === 'number'
        && Number.isFinite(input.resetAtMs)
        && input.resetAtMs > 0;
    const resetAtMs = hasValidReset ? Math.round(input.resetAtMs!) : null;
    const timeToResetMs = resetAtMs !== null ? Math.max(0, resetAtMs - nowMs) : null;

    const pts = normalizeQuotaCurvePoints(input.samples);
    const latestPt = pts.length > 0 ? pts[pts.length - 1] : null;

    let remainingPct: number | null = null;
    if (typeof input.currentRemainingPct === 'number' && Number.isFinite(input.currentRemainingPct)) {
        remainingPct = clampPct100(input.currentRemainingPct);
    } else if (typeof input.currentRemainingFraction === 'number' && Number.isFinite(input.currentRemainingFraction)) {
        remainingPct = clampPct100(input.currentRemainingFraction * 100);
    } else if (latestPt) {
        remainingPct = latestPt.y;
    }
    const remainingFraction = remainingPct !== null ? remainingPct / 100 : null;

    const defaultWinDuration = input.windowDurationMs !== undefined
        ? input.windowDurationMs
        : (input.windowKind === '7d' ? 7 * 86_400_000 : (input.windowKind === '5h' ? 5 * 3_600_000 : null));
    const pace = evaluateQuotaPaceDelta({
        remainingPct,
        nowMs,
        resetAtMs,
        windowDurationMs: defaultWinDuration,
    });

    const emptyResult = (state: OlsQuotaRunwayState): OlsQuotaRunwayResult => ({
        state,
        remainingFraction,
        remainingPct,
        resetAtMs,
        timeToResetMs: state === 'reset_pending' ? 0 : timeToResetMs,
        slopePctPerMs: null,
        slopeFractionPerMs: null,
        burnRatePctPerHour: null,
        tZeroMs: state === 'exhausted' ? nowMs : null,
        estTimeToZeroMs: state === 'exhausted' ? 0 : null,
        activeSampleCount: pts.length,
        paceDeltaPct: pace.paceDeltaPct,
        paceDeltaFraction: pace.paceDeltaFraction,
        paceStatus: pace.paceStatus,
    });

    // ── Precedence #1: `reset_pending` (`resetAtMs > 0 && nowMs >= resetAtMs`) ──
    if (resetAtMs !== null && nowMs >= resetAtMs) {
        return emptyResult('reset_pending');
    }

    // ── Precedence #2: `exhausted` (`remainingPct <= 0`) ──
    if (remainingPct !== null && remainingPct <= 0) {
        return {
            ...emptyResult('exhausted'),
            remainingFraction: 0,
            remainingPct: 0,
        };
    }

    // ── Precedence #3: `insufficient_samples` ──
    const minDistinct = typeof input.minDistinctSamples === 'number' && input.minDistinctSamples >= 2
        ? Math.floor(input.minDistinctSamples)
        : 3;
    const defaultMinSpan = input.windowKind === '7d'
        ? 24 * 3_600_000
        : (input.windowKind === '5h' ? 3_600_000 : 10_000);
    const minSpanMs = typeof input.minSpanMs === 'number' && input.minSpanMs >= 0
        ? input.minSpanMs
        : defaultMinSpan;
    const maxStalenessMs = typeof input.maxSampleStalenessMs === 'number' && input.maxSampleStalenessMs >= 0
        ? input.maxSampleStalenessMs
        : DEFAULT_MAX_SAMPLE_STALENESS_MS;

    if (remainingPct === null || pts.length < minDistinct || !latestPt) {
        return emptyResult('insufficient_samples');
    }

    const totalCycleSpanMs = pts[pts.length - 1].t - pts[0].t;
    if (totalCycleSpanMs < minSpanMs) {
        return emptyResult('insufficient_samples');
    }
    if (maxStalenessMs > 0 && (nowMs - latestPt.t) > maxStalenessMs) {
        return emptyResult('insufficient_samples');
    }

    const cyclePts = extractPostInitialPlateauCyclePoints(pts);
    const activeSeg = extractActiveBurnSegment(pts);
    const cycleFit = fitOlsSlopePctPerMs(cyclePts);
    if (cycleFit.sxx <= 1e-6 && activeSeg.length < 2) {
        return emptyResult('insufficient_samples');
    }

    // Check trailing 2h recent window qualification per ARCH §5.2.2
    const tLast = latestPt.t;
    const yLast = remainingPct;
    const recent2hPts = pts.filter(p => (tLast - p.t) <= RECENT_BURN_WINDOW_MS);
    const recent2hSpan = recent2hPts.length >= 2 ? (recent2hPts[recent2hPts.length - 1].t - recent2hPts[0].t) : 0;
    const recent2hDrop = recent2hPts.length >= 2 ? (recent2hPts[0].y - recent2hPts[recent2hPts.length - 1].y) : 0;
    const recent2hQualifies = recent2hPts.length >= 3
        && recent2hSpan >= 15 * 60_000
        && recent2hDrop >= 2
        && (input.windowKind !== '5h' || totalCycleSpanMs < 3_600_000 || recent2hSpan >= 3_600_000);

    const recentFit = recent2hQualifies
        ? fitOlsSlopePctPerMs(recent2hPts)
        : fitOlsSlopePctPerMs(activeSeg);

    if (cycleFit.sxx <= 1e-6 && recentFit.sxx <= 1e-6) {
        return emptyResult('insufficient_samples');
    }

    // Govern slope: when trailing step explicitly flattened out at comfortable remaining quota (`yLast > 10%`
    // and `activeSeg.length === 2` with `stepDropE8 < dtMs`), allow shallow pause to govern unless low-remaining;
    // otherwise take conservative `m = Math.min(m_cycle, m_recent)`!
    const trailingDt = pts.length >= 2 ? Math.round(pts[pts.length - 1].t - pts[pts.length - 2].t) : 0;
    const trailingDropE8 = pts.length >= 2 ? Math.round((pts[pts.length - 2].y - pts[pts.length - 1].y) * 1e8) : 0;
    const trailingStepPaused = trailingDt > 0 && trailingDropE8 < trailingDt;

    let mPctPerMs: number;
    if (trailingStepPaused && yLast > 10 && !recent2hQualifies) {
        mPctPerMs = recentFit.slope;
    } else {
        mPctPerMs = Math.min(cycleFit.slope, recentFit.slope);
    }

    const slopeFractionPerMs = mPctPerMs / 100;
    const burnRatePctPerHour = mPctPerMs < 0 ? Math.max(0, -mPctPerMs * 3_600_000) : 0;

    // Compute `tZero` ONLY when `m < -1e-9` (`tZero = Math.round(t_last + y_last / (-m))`)!
    let tZeroMs: number | null = null;
    if (mPctPerMs < OLS_NEGATIVE_SLOPE_FLOOR) {
        const rawTZero = tLast + (yLast / (-mPctPerMs));
        if (Number.isFinite(rawTZero)) {
            tZeroMs = Math.round(rawTZero);
        }
    }

    // Stale pre-sleep projection check (`tZero <= nowMs && remainingPct > 5` -> `insufficient_samples` #3!)
    if (tZeroMs !== null && tZeroMs <= nowMs && remainingPct > STALE_TAIL_REANCHOR_MAX_PCT) {
        return emptyResult('insufficient_samples');
    }

    const estTimeToZeroMs = tZeroMs !== null && tZeroMs > nowMs ? tZeroMs - nowMs : null;

    const buildWithState = (state: OlsQuotaRunwayState): OlsQuotaRunwayResult => ({
        state,
        remainingFraction,
        remainingPct,
        resetAtMs,
        timeToResetMs,
        slopePctPerMs: mPctPerMs,
        slopeFractionPerMs,
        burnRatePctPerHour,
        tZeroMs,
        estTimeToZeroMs: state === 'stale_projection_reanchoring' ? null : estTimeToZeroMs,
        activeSampleCount: activeSeg.length,
        paceDeltaPct: pace.paceDeltaPct,
        paceDeltaFraction: pace.paceDeltaFraction,
        paceStatus: pace.paceStatus,
    });

    // ── Precedence #4: `reset_time_unknown` (`!Number.isFinite(resetAtMs) || resetAtMs <= 0`) ──
    if (resetAtMs === null) {
        return buildWithState('reset_time_unknown');
    }

    // ── Precedence #5: `depletes_before_reset` (`nowMs < tZeroMs < resetAtMs`) ──
    if (tZeroMs !== null && nowMs < tZeroMs && tZeroMs < resetAtMs) {
        return buildWithState('depletes_before_reset');
    }

    // ── Precedence #6: `stale_projection_reanchoring` (`tZeroMs <= nowMs` with `0 < remainingPct <= 5`) ──
    if (tZeroMs !== null && tZeroMs <= nowMs && remainingPct > 0 && remainingPct <= STALE_TAIL_REANCHOR_MAX_PCT) {
        return buildWithState('stale_projection_reanchoring');
    }

    // ── Precedence #7: `safe_until_reset` ──
    return buildWithState('safe_until_reset');
}

// ─── Valid Double-Quoted SVG Quota Burn Curve Builder ────────────────────────

function escapeXmlAttr(raw: string): string {
    return raw
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

function fmtCoord(n: number): string {
    if (!Number.isFinite(n)) { return '0'; }
    return (Math.round(n * 100) / 100).toString();
}

export function buildQuotaBurnCurveSvg(options: QuotaBurnCurveSvgOptions): {
    svg: string;
    ols: OlsQuotaRunwayResult;
} {
    const width = typeof options.width === 'number' && options.width >= 120 ? Math.round(options.width) : 360;
    const height = typeof options.height === 'number' && options.height >= 80 ? Math.round(options.height) : 132;
    const padLeft = 36;
    const padRight = options.impliedCapFormatted ? 56 : 16;
    const padTop = 14;
    const padBottom = 24;
    const plotW = Math.max(40, width - padLeft - padRight);
    const plotH = Math.max(30, height - padTop - padBottom);

    const ols = evaluateOlsQuotaRunway({
        samples: options.samples,
        nowMs: options.nowMs,
        resetAtMs: options.resetAtMs,
        windowKind: options.windowKind,
        windowDurationMs: options.windowDurationMs,
        minDistinctSamples: options.minDistinctSamples,
        minSpanMs: options.minSpanMs,
    });

    const winMs = typeof options.windowDurationMs === 'number' && options.windowDurationMs > 0
        ? options.windowDurationMs
        : (options.windowKind === '7d' ? 7 * 86_400_000 : 5 * 3_600_000);
    const tEnd = ols.resetAtMs ?? (options.nowMs + Math.round(winMs * 0.5));
    const normPts = normalizeQuotaCurvePoints(options.samples);
    const tStart = typeof options.cycleStartMs === 'number' && Number.isFinite(options.cycleStartMs)
        ? options.cycleStartMs
        : (ols.resetAtMs !== null
            ? ols.resetAtMs - winMs
            : (normPts[0]?.t ?? (options.nowMs - 3_600_000)));
    const tSpan = Math.max(1000, tEnd - tStart);

    const xOf = (t: number): number => {
        const ratio = Math.max(0, Math.min(1, (t - tStart) / tSpan));
        return padLeft + ratio * plotW;
    };
    const yOfPct = (pct: number): number => padTop + (1 - clampPct100(pct) / 100) * plotH;

    const polyPoints = normPts
        .map(p => `${fmtCoord(xOf(p.t))},${fmtCoord(yOfPct(p.y))}`)
        .join(' ');

    const nowX = fmtCoord(xOf(options.nowMs));
    const latestPct = ols.remainingPct ?? 100;
    const nowY = fmtCoord(yOfPct(latestPct));

    let projectionLineSvg = '';
    if (
        ols.slopePctPerMs !== null
        && ols.slopePctPerMs < OLS_NEGATIVE_SLOPE_FLOOR
        && ols.resetAtMs !== null
        && options.nowMs < ols.resetAtMs
    ) {
        const projEndT = ols.tZeroMs !== null && ols.tZeroMs > options.nowMs && ols.tZeroMs < ols.resetAtMs
            ? ols.tZeroMs
            : ols.resetAtMs;
        const anchorT = normPts.length > 0 ? normPts[normPts.length - 1].t : options.nowMs;
        const projEndPct = clampPct100(latestPct + ols.slopePctPerMs * (projEndT - anchorT));
        projectionLineSvg = `<line class="qc-ols-proj" x1="${nowX}" y1="${nowY}" x2="${fmtCoord(xOf(projEndT))}" y2="${fmtCoord(yOfPct(projEndPct))}" stroke-dasharray="4 3" />`;
    }

    const poolName = escapeXmlAttr((options.poolLabel || 'Quota pool').trim());
    const remPctLabel = ols.remainingPct !== null ? `${Math.round(ols.remainingPct)}%` : 'unavailable';
    const ariaLabel = `${poolName} burn curve, ${remPctLabel} remaining`;

    const rightAxisSvg = options.impliedCapFormatted
        ? `<text class="qc-axis-val" x="${fmtCoord(width - 4)}" y="${fmtCoord(padTop + 8)}" text-anchor="end">${escapeXmlAttr(options.impliedCapFormatted)}</text>`
            + `<text class="qc-axis-val" x="${fmtCoord(width - 4)}" y="${fmtCoord(padTop + plotH)}" text-anchor="end">$0</text>`
        : '';

    const svg = [
        `<svg class="quota-burn-curve-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="${ariaLabel}">`,
        `<line class="qc-grid-line" x1="${padLeft}" y1="${padTop}" x2="${padLeft + plotW}" y2="${padTop}" />`,
        `<line class="qc-grid-line" x1="${padLeft}" y1="${fmtCoord(padTop + plotH / 2)}" x2="${padLeft + plotW}" y2="${fmtCoord(padTop + plotH / 2)}" />`,
        `<line class="qc-grid-line" x1="${padLeft}" y1="${padTop + plotH}" x2="${padLeft + plotW}" y2="${padTop + plotH}" />`,
        `<line class="qc-pace-ref" x1="${padLeft}" y1="${padTop}" x2="${padLeft + plotW}" y2="${padTop + plotH}" stroke-dasharray="2 3" />`,
        polyPoints ? `<polyline class="qc-history-line" fill="none" points="${polyPoints}" />` : '',
        projectionLineSvg,
        `<circle class="qc-now-dot" cx="${nowX}" cy="${nowY}" r="3" />`,
        `<text class="qc-axis-pct" x="${padLeft - 6}" y="${padTop + 4}" text-anchor="end">100%</text>`,
        `<text class="qc-axis-pct" x="${padLeft - 6}" y="${fmtCoord(padTop + plotH / 2 + 3)}" text-anchor="end">50%</text>`,
        `<text class="qc-axis-pct" x="${padLeft - 6}" y="${padTop + plotH}" text-anchor="end">0%</text>`,
        `<text class="qc-axis-time" x="${padLeft}" y="${height - 6}" text-anchor="start">Start</text>`,
        `<text class="qc-axis-time" x="${nowX}" y="${height - 6}" text-anchor="middle">Now</text>`,
        `<text class="qc-axis-time" x="${padLeft + plotW}" y="${height - 6}" text-anchor="end">Reset</text>`,
        rightAxisSvg,
        '</svg>',
    ].filter(Boolean).join('');

    return { svg, ols };
}
