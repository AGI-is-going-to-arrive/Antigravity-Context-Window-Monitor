/** Local App overlay preferences shared with the IDE settings panel. */
export const TOP_BAR_QUOTA_OPTIONS = {
    cdpOverlayTopBarQuotaMode: ['follow', 'dual'],
    cdpOverlayTopBarQuotaScope: ['all', 'current', 'gemini', 'premium'],
} as const;

export type TopBarQuotaSettings = {
    [K in keyof typeof TOP_BAR_QUOTA_OPTIONS]: typeof TOP_BAR_QUOTA_OPTIONS[K][number];
};

export const DEFAULT_TOP_BAR_QUOTA_SETTINGS: Readonly<TopBarQuotaSettings> = {
    cdpOverlayTopBarQuotaMode: 'follow',
    cdpOverlayTopBarQuotaScope: 'all',
};

export function isTopBarQuotaKey(key: string): key is keyof TopBarQuotaSettings {
    return Object.hasOwn(TOP_BAR_QUOTA_OPTIONS, key);
}

export function isTopBarQuotaValue<K extends keyof TopBarQuotaSettings>(key: K, value: unknown): value is TopBarQuotaSettings[K] {
    return TOP_BAR_QUOTA_OPTIONS[key].some(choice => choice === value);
}

export function topBarQuotaSettings(raw: { [K in keyof TopBarQuotaSettings]?: unknown }): TopBarQuotaSettings {
    const { cdpOverlayTopBarQuotaMode: mode, cdpOverlayTopBarQuotaScope: scope } = raw;
    return {
        cdpOverlayTopBarQuotaMode: isTopBarQuotaValue('cdpOverlayTopBarQuotaMode', mode) ? mode : DEFAULT_TOP_BAR_QUOTA_SETTINGS.cdpOverlayTopBarQuotaMode,
        cdpOverlayTopBarQuotaScope: isTopBarQuotaValue('cdpOverlayTopBarQuotaScope', scope) ? scope : DEFAULT_TOP_BAR_QUOTA_SETTINGS.cdpOverlayTopBarQuotaScope,
    };
}
