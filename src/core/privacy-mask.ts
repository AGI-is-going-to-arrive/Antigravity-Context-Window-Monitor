import type { ModelConfig } from '../models';
import type {
    AgyUsageCliUiStatus,
    QuotaCapPoolUiSummary,
    QuotaCapUiSummary,
    QuotaCapWindowUiSummary,
} from '../monitor-overview';
import type { PinnedQuotaCapBaseline } from './quota-cap-estimator';

const UNVERIFIED_CLI_KEY = 'unverified_cli';

/** Remote workspaces can use a different path syntax than the UI host. */
export function addSensitivePathVariants(paths: Set<string>, raw?: string | null): void {
    let value = typeof raw === 'string' ? raw.trim() : '';
    if (value.length < 3) { return; }
    paths.add(value);
    if (/^file:\/\//i.test(value)) {
        try {
            const uri = new URL(value);
            value = (uri.hostname ? '//' + uri.hostname : '') + decodeURIComponent(uri.pathname);
            if (value.length >= 3) { paths.add(value); }
        } catch { return; }
    }
    if (/^\/?[a-z]:[\\/]|^(?:\\\\|\/\/)/i.test(value)) {
        const win = value.replace(/^\/([a-z]:)/i, '$1').replace(/\//g, '\\');
        paths.add(win);
        paths.add(win.replace(/\\/g, '/'));
        paths.add(win.replace(/\\/g, '\\\\'));
    }
}

export function maskAccountText(text: string): string {
    return text.includes('@')
        ? text.replace(/[\w.%+-]+@[\w-]+(?:\.[\w-]+)*/g, '****@redacted')
        : text;
}

export function maskedControlHandle(value: string | undefined, fallback: string): string {
    return value && /^acct(?:_[a-z0-9_]+|-(?:active|\d+|[0-9a-f]{8,64}))$/i.test(value) ? value : fallback;
}

export function maskedOutputKeys(keys: Iterable<string>, redact = maskAccountText): (key: string) => string {
    const labels = Array.from(new Set(keys), key => [key, redact(key)] as const);
    const used = new Set(labels.filter(([key, label]) => key === label).map(([key]) => key));
    const aliases = new Map<string, string>();
    const nextSuffix = new Map<string, number>();
    for (const [key, label] of labels) {
        if (key === label) { continue; }
        let alias = label;
        let suffix = nextSuffix.get(label) ?? 2;
        while (used.has(alias)) { alias = `${label} #${suffix++}`; }
        nextSuffix.set(label, suffix);
        aliases.set(key, alias);
        used.add(alias);
    }
    return key => aliases.get(key) ?? redact(key);
}

export function maskModelConfigOutput(configs: readonly ModelConfig[]): ModelConfig[] {
    const key = maskedOutputKeys(configs.flatMap(config => [config.model, config.label, config.modelId ?? '']));
    return configs.map(config => ({
        ...config,
        model: key(config.model),
        label: key(config.label),
        ...(config.modelId ? { modelId: key(config.modelId) } : {}),
        ...(config.tagTitle ? { tagTitle: maskAccountText(config.tagTitle) } : {}),
        ...(config.tagDescription ? { tagDescription: maskAccountText(config.tagDescription) } : {}),
    }));
}

function redactQuotaCapSummaryPure(
    summary: QuotaCapUiSummary,
    options: {
        accountHandle: string;
        displayAccount?: string;
        redactFn: (text: string) => string;
    },
): QuotaCapUiSummary {
    const redactText = options.redactFn;
    const isRealAccount = summary.account !== 'default' && summary.account !== UNVERIFIED_CLI_KEY;
    const safeAccount = isRealAccount ? (options.accountHandle || '****@redacted') : summary.account;
    const safeDisplay = options.displayAccount
        ? redactText(options.displayAccount)
        : redactText(summary.displayAccount);

    const redactPin = (pin: PinnedQuotaCapBaseline | null | undefined): PinnedQuotaCapBaseline | null => {
        if (!pin) { return null; }
        return {
            ...pin,
            ...(pin.dominantModel ? { dominantModel: redactText(pin.dominantModel) } : {}),
            ...(pin.label ? { label: redactText(pin.label) } : {}),
        };
    };

    const redactWin = (w: QuotaCapWindowUiSummary, originalSeriesKey: string): QuotaCapWindowUiSummary => {
        const proj = w.projection;
        const origParts = typeof originalSeriesKey === 'string' ? originalSeriesKey.split('|') : [];
        const resetTail = origParts.length >= 4 ? `|${origParts.slice(3).join('|')}` : '';
        const safeComparison = proj.comparison
            ? {
                ...proj.comparison,
                baselineDominantModel: proj.comparison.baselineDominantModel
                    ? redactText(proj.comparison.baselineDominantModel)
                    : null,
                subjectDominantModel: proj.comparison.subjectDominantModel
                    ? redactText(proj.comparison.subjectDominantModel)
                    : null,
            }
            : proj.comparison;
        const safeProj = {
            ...proj,
            account: safeAccount,
            displayAccount: safeDisplay,
            seriesKey: `${safeAccount}|${proj.pool}|${proj.window}${resetTail}`,
            pinnedBaseline: redactPin(proj.pinnedBaseline),
            comparison: safeComparison,
        };
        const safeActive = w.activeCycle
            ? {
                ...w.activeCycle,
                seenCallIds: [],
                compactedCallIds: [],
                compactedCallMeta: undefined,
                ledgerEntries: {},
                dominantModelHint: w.activeCycle.dominantModelHint
                    ? redactText(w.activeCycle.dominantModelHint)
                    : null,
                modelCosts: Object.fromEntries(
                    Object.entries(w.activeCycle.modelCosts || {}).map(([k, v]) => [redactText(k), v]),
                ),
            }
            : null;
        return {
            ...w,
            projection: safeProj,
            activeCycle: safeActive,
            ...('pinnedBaseline' in w ? { pinnedBaseline: redactPin((w as { pinnedBaseline?: PinnedQuotaCapBaseline | null }).pinnedBaseline) } : {}),
            mixShiftNote: w.mixShiftNote ? redactText(w.mixShiftNote) : '',
            activeDominantModelLabel: w.activeDominantModelLabel ? redactText(w.activeDominantModelLabel) : null,
            settledCycles: (w.settledCycles || []).map(sc => ({
                ...sc,
                callIds: undefined,
                callCosts: undefined,
                dominantModel: sc.dominantModel ? redactText(sc.dominantModel) : null,
                dominantModelLabel: redactText(sc.dominantModelLabel),
            })),
        };
    };

    const redactedPools: Record<string, QuotaCapPoolUiSummary> = {};
    for (const [rawPoolKey, pool] of Object.entries(summary.pools)) {
        const fiveHour = redactWin(pool.fiveHour, pool.fiveHour.projection.seriesKey);
        const weekly = redactWin(pool.weekly, pool.weekly.projection.seriesKey);
        const primary = pool.primaryWindow === '7d' ? weekly : fiveHour;
        redactedPools[rawPoolKey] = {
            ...pool,
            label: redactText(pool.label),
            fiveHour,
            weekly,
            primary,
        };
    }

    const cli = summary.agyUsageCliStatus;
    const safeCli: AgyUsageCliUiStatus | null = cli
        ? {
            ...cli,
            lastError: cli.lastError ? redactText(cli.lastError) : null,
            ...(cli.statusText ? { statusText: redactText(cli.statusText) } : {}),
            ...(cli.isolatedQuotaText ? { isolatedQuotaText: redactText(cli.isolatedQuotaText) } : {}),
        }
        : null;

    return {
        ...summary,
        account: safeAccount,
        displayAccount: safeDisplay,
        pools: redactedPools,
        tightestPool: summary.tightestPool ? (redactedPools[summary.tightestPool.pool] ?? null) : null,
        agyUsageCliStatus: safeCli,
    };
}

export function maskQuotaCapOutput(summary: QuotaCapUiSummary, options?: {
    accountHandle?: string;
    displayAccount?: string;
    redactFn?: (text: string) => string;
}): QuotaCapUiSummary {
    const hostRedact = options?.redactFn;
    const redact = hostRedact ? (text: string) => maskAccountText(hostRedact(text)) : maskAccountText;
    const poolKey = maskedOutputKeys(Object.keys(summary.pools), redact);
    const modelKey = maskedOutputKeys(
        Object.values(summary.pools).flatMap(pool =>
            [pool.fiveHour, pool.weekly].flatMap(window => Object.keys(window.activeCycle?.modelCosts ?? {})),
        ),
        redact,
    );
    const safe = redactQuotaCapSummaryPure(summary, {
        accountHandle: maskedControlHandle(options?.accountHandle ?? summary.account, '****@redacted'),
        displayAccount: options?.displayAccount,
        redactFn: redact,
    });
    const maskWindow = (window: QuotaCapWindowUiSummary, pool: string): QuotaCapWindowUiSummary => {
        const origParts = typeof window.projection.seriesKey === 'string'
            ? window.projection.seriesKey.split('|')
            : [];
        const resetTail = origParts.length >= 4 ? `|${origParts.slice(3).join('|')}` : '';
        return {
            ...window,
            projection: {
                ...window.projection,
                pool,
                seriesKey: `${window.projection.account}|${pool}|${window.projection.window}${resetTail}`,
            },
            activeCycle: window.activeCycle && {
                ...window.activeCycle,
                modelCosts: Object.fromEntries(
                    Object.entries(window.activeCycle.modelCosts).map(([key, cost]) => [modelKey(key), cost]),
                ),
            },
        };
    };
    const pools = Object.fromEntries(Object.entries(safe.pools).map(([rawKey, pool]) => {
        const key = poolKey(rawKey);
        const fiveHour = maskWindow(pool.fiveHour, key);
        const weekly = maskWindow(pool.weekly, key);
        return [key, {
            ...pool,
            pool: key,
            fiveHour,
            weekly,
            primary: pool.primaryWindow === '7d' ? weekly : fiveHour,
        }];
    }));
    const tightest = summary.tightestPool?.pool;
    return {
        ...safe,
        privacyMasked: true,
        pools,
        tightestPool: tightest ? (pools[poolKey(tightest)] ?? null) : null,
    };
}

export function maskQuotaChipOutput(
    chips: Record<string, string>,
    redact = maskAccountText,
): Record<string, string> {
    const nonEmptyEntries = Object.entries(chips).filter(
        ([pool, value]) => typeof pool === 'string' && pool.trim().length > 0 && typeof value === 'string' && value.trim().length > 0,
    );
    const key = maskedOutputKeys(nonEmptyEntries.map(([pool]) => pool), redact);
    return Object.fromEntries(
        nonEmptyEntries.map(([pool, value]) => [key(pool), maskAccountText(redact(value))]),
    );
}
