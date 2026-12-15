// Consolidated Gate Suite #7: i18n Parity, Glossary, Core, Persistence & Backend Status Localization
import * as fs from 'fs';
import * as path from 'path';
import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import * as vscode from 'vscode';
import { type StateBucket } from '../src/durable-state';
import {
    CORE_TRANSLATIONS,
    DEFAULT_COMPACT_BREAKPOINT_PX,
    detectHostLocaleLanguage,
    type EffectiveDisplayLanguage,
    formatClockTime,
    formatNumber,
    getLanguage,
    getLanguagePreference,
    initI18nFromState,
    isEffectiveDisplayLanguage,
    isLanguage,
    isLanguagePreference,
    type Language,
    type LanguagePreference,
    normalizeLocaleTag,
    PHASE3_TRANSLATIONS,
    resolvePerViewEffectiveLanguage,
    resolveStoredLanguagePreference,
    setDefaultHostLocaleHints,
    setLanguageInMemory,
    setLanguagePreferenceInMemory,
    setLanguagePreferenceToState,
    setLanguageToState,
    t,
    tBi,
    tBiHtml,
    tHtml,
    translations,
} from '../src/i18n-core';
import * as i18nWrapper from '../src/i18n';
import {
    getIdeLocaleSources,
    getVscodeLanguage,
    initI18n,
    initI18nForIde,
    setLanguage,
    setLanguagePreference,
} from '../src/i18n';
import * as os from 'os';
import { StatusBarManager } from '../src/statusbar';
import { createFastDurableState } from './helpers/factories';

describe('[i18n-parity-and-glossary]', () => {
    class MemoryBucket implements StateBucket {
        readonly store = new Map<string, unknown>();

        constructor(initial?: Record<string, unknown>) {
            if (initial) {
                for (const [k, v] of Object.entries(initial)) {
                    this.store.set(k, v);
                }
            }
        }

        get<T>(key: string, defaultValue: T): T {
            return this.store.has(key) ? this.store.get(key) as T : defaultValue;
        }

        async update(key: string, value: unknown): Promise<void> {
            if (value === undefined) {
                this.store.delete(key);
                return;
            }
            this.store.set(key, value);
        }
    }


    function makeExtensionContext(bucket: StateBucket = new MemoryBucket()): vscode.ExtensionContext {
        return { globalState: bucket } as unknown as vscode.ExtensionContext;
    }


    describe('Translation coverage and host language selection', () => {
        const initialLang = getLanguage();
        const initialPref = getLanguagePreference();

        afterEach(() => {
            setDefaultHostLocaleHints(undefined);
            setLanguageInMemory(initialLang);
            if (initialPref === 'auto') {
                setLanguagePreferenceInMemory('auto', { hostLocale: initialLang === 'zh' ? 'zh-CN' : 'en-US' });
            }
            setLanguageInMemory(initialLang);
        });

        it('keeps every label translated, with no collisions or duplicate bilingual text', () => {
            const keys = [...Object.keys(CORE_TRANSLATIONS), ...Object.keys(PHASE3_TRANSLATIONS)];
            expect(Object.keys(translations).sort()).toEqual(keys.sort());

            for (const [key, { en, zh }] of Object.entries(translations)) {
                for (const lang of ['en', 'zh'] as const) {
                    const text = t(key, lang);
                    expect(text, key).toMatch(/^\S(?:[\s\S]*\S)?$/);
                    expect(text, key).not.toBe(key);
                    expect(text, key).toBe(lang === 'en' ? en : zh);
                    expect(tHtml(key, lang), key).toBeTruthy();
                }
                expect(t(key, 'both'), key).toBe(en === zh ? en : en + ' / ' + zh);
                expect(zh, key).not.toMatch(/账户|额度|令牌|锁定主智能体|编排器模型|执行器模型|反重力/);
            }
        });

        it('distinguishes estimated costs and predicted cache expiry from measured outcomes', () => {
            expect(t('usage.planRoiDisclaimer', 'zh')).toMatch(/非实际账单/);
            expect(t('cache.ttlColdPredicted', 'zh')).toContain('冷启动');
            expect(t('cache.ttlColdPredicted', 'zh')).not.toContain('实测');
            expect(t('cache.measuredMiss', 'zh')).toContain('实测缓存未命中');
            expect(t('telemetry.cacheState.cold', 'zh')).not.toContain('冷启动');
            expect(t('surface.antigravityApp', 'both')).toBe('Antigravity App');
            expect(t('surface.antigravityIde', 'both')).toBe('Antigravity IDE');
        });

        describe('Host locale normalization & first-boot priority (detectHostLocaleLanguage)', () => {
            it('normalizes zh-Hant, zh-TW, zh-HK, zh_CN.UTF-8, en-US, empty/null, C, POSIX, and Accept-Language lists', () => {
                // Chinese variants -> 'zh'
                for (const tag of [
                    'zh',
                    'zh-CN',
                    'zh-Hans',
                    'zh-Hant',
                    'zh-TW',
                    'zh-HK',
                    'zh-Hant-HK',
                    'zh_SG',
                    'zh_CN.UTF-8',
                    'zh_TW.Big5@euro',
                    'ZH-HANT',
                    'zh-Hant-TW,zh;q=0.9,en;q=0.8',
                    'zh-Hans-CN\nen-US',
                ]) {
                    expect(detectHostLocaleLanguage({ hostLocale: tag }), `expected zh for ${JSON.stringify(tag)}`).toBe('zh');
                }

                // English, non-Chinese, empty, null, C, POSIX -> 'en'
                for (const tag of [
                    'en',
                    'en-US',
                    'en_GB.UTF-8',
                    'ja-JP',
                    'fr-FR',
                    '',
                    '   ',
                    null,
                    undefined,
                    'C',
                    'C.UTF-8',
                    'c.utf8',
                    'POSIX',
                    'posix',
                    'und',
                    'en-US,en;q=0.9,zh-CN;q=0.8',
                    'en-US\nzh-Hans-CN',
                    '!!!invalid!!!',
                ]) {
                    expect(detectHostLocaleLanguage({ envLocale: tag }), `expected en for ${JSON.stringify(tag)}`).toBe('en');
                }

                expect(normalizeLocaleTag('zh_CN.UTF-8')).toBe('zh-cn');
                expect(normalizeLocaleTag('zh-Hant')).toBe('zh-hant');
                expect(normalizeLocaleTag('C')).toBeNull();
                expect(normalizeLocaleTag('C.UTF-8')).toBeNull();
                expect(normalizeLocaleTag('POSIX')).toBeNull();
                expect(normalizeLocaleTag('')).toBeNull();
                expect(normalizeLocaleTag(null)).toBeNull();
            });

            it('strictly follows priority: vscodeLanguage -> hostLocale -> intlLocale -> envLocale', () => {
                // IDE vscodeLanguage overrides hostLocale/intlLocale/envLocale in both directions
                expect(detectHostLocaleLanguage({
                    vscodeLanguage: 'en-US',
                    hostLocale: 'zh-CN',
                    intlLocale: 'zh-TW',
                    envLocale: 'zh_CN.UTF-8',
                })).toBe('en');

                expect(detectHostLocaleLanguage({
                    vscodeLanguage: 'zh-Hant',
                    hostLocale: 'en-US',
                    intlLocale: 'en-US',
                    envLocale: 'C',
                })).toBe('zh');

                // Non-Chinese valid IDE language (e.g. de-DE) still wins over Chinese hostLocale -> 'en'
                expect(detectHostLocaleLanguage({
                    vscodeLanguage: 'de-DE',
                    hostLocale: 'zh-CN',
                })).toBe('en');

                // Empty / C / POSIX in higher slots safely fall through to lower valid slots
                expect(detectHostLocaleLanguage({
                    vscodeLanguage: '',
                    hostLocale: 'zh-HK',
                    intlLocale: 'en-US',
                })).toBe('zh');

                expect(detectHostLocaleLanguage({
                    vscodeLanguage: 'C',
                    hostLocale: 'POSIX',
                    intlLocale: 'zh-TW',
                    envLocale: 'en_US.UTF-8',
                })).toBe('zh');

                expect(detectHostLocaleLanguage({
                    vscodeLanguage: null,
                    hostLocale: '',
                    intlLocale: 'C.UTF-8',
                    envLocale: 'zh_CN.UTF-8',
                })).toBe('zh');

                expect(detectHostLocaleLanguage({})).toBe('en');
            });
        });

        describe('Persisted languagePreference vs per-view effectiveLanguage (D3 / 479/480/481px isolation)', () => {
            it('validates LanguagePreference and EffectiveDisplayLanguage type guards', () => {
                for (const p of ['auto', 'en', 'zh', 'both'] as LanguagePreference[]) {
                    expect(isLanguagePreference(p)).toBe(true);
                }
                expect(isLanguagePreference('fr')).toBe(false);
                expect(isLanguagePreference(undefined)).toBe(false);

                for (const e of ['en', 'zh', 'both'] as EffectiveDisplayLanguage[]) {
                    expect(isEffectiveDisplayLanguage(e)).toBe(true);
                }
                expect(isEffectiveDisplayLanguage('auto')).toBe(false);
                expect(DEFAULT_COMPACT_BREAKPOINT_PX).toBe(480);
            });

            it('compacts "both" at 479px and 480px strictly for that view while preserving "both" at 481px and 960px', () => {
                // Chinese host locale: <= 480px -> 'zh', >= 481px -> 'both'
                expect(resolvePerViewEffectiveLanguage('both', { hostLocale: 'zh-Hant', viewportWidthPx: 479 })).toBe('zh');
                expect(resolvePerViewEffectiveLanguage('both', { hostLocale: 'zh-Hant', viewportWidthPx: 480 })).toBe('zh');
                expect(resolvePerViewEffectiveLanguage('both', { hostLocale: 'zh-Hant', viewportWidthPx: 481 })).toBe('both');
                expect(resolvePerViewEffectiveLanguage('both', { hostLocale: 'zh-Hant', viewportWidthPx: 960 })).toBe('both');

                // English / C / POSIX host locale: <= 480px -> 'en', >= 481px -> 'both'
                expect(resolvePerViewEffectiveLanguage('both', { envLocale: 'C', viewportWidthPx: 479 })).toBe('en');
                expect(resolvePerViewEffectiveLanguage('both', { envLocale: 'POSIX', viewportWidthPx: 480 })).toBe('en');
                expect(resolvePerViewEffectiveLanguage('both', { envLocale: 'POSIX', viewportWidthPx: 481 })).toBe('both');

                // Unknown / unmeasured / zero / NaN viewport preserves 'both'
                expect(resolvePerViewEffectiveLanguage('both', { hostLocale: 'zh-CN', viewportWidthPx: null })).toBe('both');
                expect(resolvePerViewEffectiveLanguage('both', { hostLocale: 'zh-CN', viewportWidthPx: undefined })).toBe('both');
                expect(resolvePerViewEffectiveLanguage('both', { hostLocale: 'zh-CN', viewportWidthPx: 0 })).toBe('both');
                expect(resolvePerViewEffectiveLanguage('both', { hostLocale: 'zh-CN', viewportWidthPx: Number.NaN })).toBe('both');

                // Zoomed CSS pixel widths (e.g., 600px physical pane at 125% zoom = 480 CSS px -> compact; at 120% = 500 CSS px -> both)
                expect(resolvePerViewEffectiveLanguage('both', { hostLocale: 'zh_CN.UTF-8', viewportWidthPx: 600 / 1.25 })).toBe('zh');
                expect(resolvePerViewEffectiveLanguage('both', { hostLocale: 'zh_CN.UTF-8', viewportWidthPx: 600 / 1.2 })).toBe('both');

                // Custom compactBreakpointPx
                expect(resolvePerViewEffectiveLanguage('both', { hostLocale: 'zh-CN', viewportWidthPx: 400, compactBreakpointPx: 400 })).toBe('zh');
                expect(resolvePerViewEffectiveLanguage('both', { hostLocale: 'zh-CN', viewportWidthPx: 401, compactBreakpointPx: 400 })).toBe('both');

                // Explicit single-language preferences never change with viewport width or locale
                for (const width of [320, 479, 480, 481, 960, null]) {
                    expect(resolvePerViewEffectiveLanguage('en', { hostLocale: 'zh-CN', viewportWidthPx: width })).toBe('en');
                    expect(resolvePerViewEffectiveLanguage('zh', { hostLocale: 'en-US', viewportWidthPx: width })).toBe('zh');
                }

                // 'auto' / missing / null always resolves to detected primary language
                expect(resolvePerViewEffectiveLanguage('auto', { hostLocale: 'zh-TW', viewportWidthPx: 960 })).toBe('zh');
                expect(resolvePerViewEffectiveLanguage(null, { hostLocale: 'zh-TW', viewportWidthPx: 960 })).toBe('zh');
                expect(resolvePerViewEffectiveLanguage(undefined, { envLocale: 'C', viewportWidthPx: 960 })).toBe('en');
            });

            it('is strictly pure: resizing a 479px AUX_PANE never mutates a 960px SIDEBAR, global state, or persisted StateBucket', async () => {
                const bucket = new MemoryBucket();
                await setLanguagePreferenceToState('both', bucket, { hostLocale: 'zh-CN', intlLocale: null, envLocale: null });

                expect(getLanguagePreference()).toBe('both');
                expect(getLanguage()).toBe('both');

                const auxPaneLang = resolvePerViewEffectiveLanguage(getLanguagePreference(), {
                    hostLocale: 'zh-CN',
                    viewportWidthPx: 479,
                });
                const sidebarLang = resolvePerViewEffectiveLanguage(getLanguagePreference(), {
                    hostLocale: 'zh-CN',
                    viewportWidthPx: 960,
                });
                const ideHostLang = resolvePerViewEffectiveLanguage(resolveStoredLanguagePreference(bucket), {
                    vscodeLanguage: 'en-US',
                    viewportWidthPx: 800,
                });

                expect(auxPaneLang).toBe('zh');
                expect(sidebarLang).toBe('both');
                expect(ideHostLang).toBe('both');

                // Global state and persisted bucket remain untouched ('both')
                expect(getLanguagePreference()).toBe('both');
                expect(getLanguage()).toBe('both');
                expect(bucket.get('displayLanguage', undefined)).toBe('both');
                expect(bucket.get('languagePreference', undefined)).toBe('both');
            });

            it('separates missing preference (auto) from explicitly persisted "both" in StateBucket & appSettings', () => {
                // Missing / unset -> 'auto'
                expect(resolveStoredLanguagePreference(new MemoryBucket())).toBe('auto');
                expect(resolveStoredLanguagePreference(new MemoryBucket({ displayLanguage: 'invalid' }))).toBe('auto');
                expect(resolveStoredLanguagePreference(new MemoryBucket({ appSettings: { languagePreference: 'auto' } }))).toBe('auto');

                // Explicitly persisted 'both' via legacy displayLanguage MUST survive even if appSettings.languagePreference is default 'auto'
                const legacyBothWithAppSettings = new MemoryBucket({
                    displayLanguage: 'both',
                    appSettings: { languagePreference: 'auto' },
                });
                expect(resolveStoredLanguagePreference(legacyBothWithAppSettings)).toBe('both');

                // Explicitly persisted 'both' via appSettings.languagePreference alone
                const appSettingsBoth = new MemoryBucket({
                    appSettings: { languagePreference: 'both' },
                });
                expect(resolveStoredLanguagePreference(appSettingsBoth)).toBe('both');

                // Explicitly persisted 'zh' via appSettings.languagePreference
                const appSettingsZh = new MemoryBucket({
                    appSettings: { languagePreference: 'zh' },
                });
                expect(resolveStoredLanguagePreference(appSettingsZh)).toBe('zh');
            });

            it('prioritizes vscode.env.language on IDE first boot and retains the hint across initI18nFromState', async () => {
                expect(getVscodeLanguage({ env: { language: 'zh-tw' } })).toBe('zh-tw');
                expect(getVscodeLanguage({ env: { language: '  ' } })).toBeUndefined();

                const emptyGlobal = new MemoryBucket();
                const emptyDurable = new MemoryBucket();
                const ctx = makeExtensionContext(emptyGlobal);

                // First boot in IDE with zh-tw UI language -> 'auto' resolves to 'zh' over en-US/C fallbacks
                const ideBootLang = initI18n(ctx, {
                    vscodeLanguage: 'zh-tw',
                    hostLocale: 'en-US',
                    intlLocale: 'en-US',
                    envLocale: 'C',
                });
                expect(ideBootLang).toBe('zh');
                expect(getLanguagePreference()).toBe('auto');
                expect(getLanguage()).toBe('zh');

                // Subsequent initI18nFromState(durableGlobalState) (like extension.ts startup) keeps vscodeLanguage priority
                const afterDurable = initI18nFromState(emptyDurable);
                expect(afterDurable).toBe('zh');
                expect(getLanguagePreference()).toBe('auto');

                // Switching vscodeLanguage to 'en' with empty state overrides Chinese hostLocale -> 'en'
                expect(getIdeLocaleSources({ vscodeLanguage: 'en', hostLocale: 'zh-CN' }).vscodeLanguage).toBe('en');
                const enBoot = initI18nForIde(ctx, emptyDurable, {
                    vscodeLanguage: 'en',
                    hostLocale: 'zh-CN',
                    intlLocale: 'zh-CN',
                });
                expect(enBoot).toBe('en');

                // Explicitly persisted 'both' in DurableState is preserved even when vscodeLanguage is 'en'
                const durableWithBoth = new MemoryBucket({ displayLanguage: 'both' });
                const preservedBoth = initI18nForIde(ctx, durableWithBoth, { vscodeLanguage: 'en' });
                expect(preservedBoth).toBe('both');
                expect(getLanguagePreference()).toBe('both');

                // Explicit setLanguagePreference('auto', ...) clears displayLanguage and re-resolves from vscodeLanguage
                const switchedAuto = await setLanguagePreference('auto', ctx, durableWithBoth, {
                    vscodeLanguage: 'zh-cn',
                    hostLocale: 'en-US',
                    intlLocale: 'en-US',
                });
                expect(switchedAuto).toBe('zh');
                expect(getLanguagePreference()).toBe('auto');
                expect(durableWithBoth.get('languagePreference', undefined)).toBe('auto');
                expect(durableWithBoth.get('displayLanguage', undefined)).toBeUndefined();

            });
        });
    });
});

describe('[i18n-core]', () => {
    describe('Language wrappers and formatting', () => {
        const initialLang = getLanguage();

        afterEach(() => {
            setLanguageInMemory(initialLang);
        });

        it('re-exports all core helpers from src/i18n.ts and shares live language state', async () => {
            const store = new Map<string, unknown>();
            const bucket = {
                get<T>(k: string, d: T): T { return store.has(k) ? store.get(k) as T : d; },
                async update(k: string, v: unknown): Promise<void> { store.set(k, v); },
            };

            await setLanguageToState('en', bucket);
            expect(i18nWrapper.getLanguage()).toBe('en');
            expect(i18nWrapper.t('context.dotMatrix')).toBe('Dot Matrix');
            expect(i18nWrapper.formatClockTime).toBe(formatClockTime);
            expect(i18nWrapper.translations).toBe(translations);

            store.set('displayLanguage', 'zh');
            initI18nFromState(bucket);
            expect(getLanguage()).toBe('zh');
            expect(i18nWrapper.getLanguage()).toBe('zh');
        });

        it('supports explicit per-call language overrides without mutating global state', () => {
            setLanguageInMemory('zh');
            expect(t('action.copyHandoffPrompt', 'en')).toBe('Copy Handoff Prompt');
            expect(tBi('Measured', '实测', ' / ', 'en')).toBe('Measured');
            expect(tBiHtml('Measured', '实测', ' / ', 'both')).toBe(
                '<span class="bi-en">Measured</span><span class="bi-sep"> / </span><span class="bi-zh" lang="zh-CN">实测</span>',
            );
            expect(formatNumber(12345, undefined, 'en')).toBe('12,345');
            expect(getLanguage()).toBe('zh');
        });

        it('formats deterministic 24-hour HH:MM:SS clock times via formatClockTime regardless of host locale', () => {
            const midnight = new Date(2026, 10, 22, 0, 5, 9);
            const afternoon = new Date(2026, 10, 22, 14, 30, 45);
            const lateNight = new Date(2026, 10, 22, 23, 59, 59);

            for (const lang of ['en', 'zh', 'both'] as Language[]) {
                expect(formatClockTime(midnight, lang)).toBe('00:05:09');
                expect(formatClockTime(afternoon, lang)).toBe('14:30:45');
                expect(formatClockTime(lateNight, lang)).toBe('23:59:59');
            }

            expect(formatClockTime(new Date('not-a-date'), 'en')).toBe('--:--:--');
            expect(isLanguage('en')).toBe(true);
            expect(isLanguage('fr')).toBe(false);
        });
    });
});

describe('[i18n-persistence]', () => {
    class InMemoryStateBucket implements StateBucket {
        private readonly values = new Map<string, unknown>();

        get<T>(key: string, defaultValue: T): T {
            return this.values.has(key) ? this.values.get(key) as T : defaultValue;
        }

        async update(key: string, value: unknown): Promise<void> {
            if (value === undefined) {
                this.values.delete(key);
                return;
            }
            this.values.set(key, value);
        }
    }


    function makeContext(globalState: StateBucket = new InMemoryStateBucket()): vscode.ExtensionContext {
        return { globalState } as vscode.ExtensionContext;
    }


    function readStateFile(filePath: string): Record<string, unknown> {
        return JSON.parse(fs.readFileSync(filePath, 'utf8')) as Record<string, unknown>;
    }


    describe('i18n DurableState persistence', () => {
        let tempDir: string;

        beforeEach(() => {
            setDefaultHostLocaleHints(undefined);
            tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-i18n-persistence-'));
        });

        afterEach(async () => {
            setDefaultHostLocaleHints(undefined);
            await setLanguage('both', makeContext());
            fs.rmSync(tempDir, { recursive: true, force: true });
        });

        function statePath(name: string): string {
            return path.join(tempDir, name);
        }

        it('round-trips display language through DurableState', async () => {
            const filePath = statePath('round-trip.json');
            const state = createFastDurableState(filePath);

            await state.globalBucket().update('displayLanguage', 'en');

            const reloaded = createFastDurableState(filePath);
            expect(reloaded.globalBucket().get('displayLanguage', 'both')).toBe('en');
        });

        it('dual-writes to fallback only when fallback bucket is provided', async () => {
            const fallback = new InMemoryStateBucket();
            const dualWritePath = statePath('dual-write.json');

            await createFastDurableState(dualWritePath)
                .globalBucket(fallback)
                .update('displayLanguage', 'zh');

            expect((readStateFile(dualWritePath).global as Record<string, unknown>).displayLanguage).toBe('zh');
            expect(fallback.get('displayLanguage', 'both')).toBe('zh');

            const mainOnlyPath = statePath('main-only.json');
            await createFastDurableState(mainOnlyPath)
                .globalBucket()
                .update('displayLanguage', 'en');

            expect((readStateFile(mainOnlyPath).global as Record<string, unknown>).displayLanguage).toBe('en');
            expect(fallback.get('displayLanguage', 'both')).toBe('zh');
        });

        it('restores language from DurableState after the webview setLanguage path writes it', async () => {
            const filePath = statePath('webview-language.json');
            const durableState = createFastDurableState(filePath);
            const ctx = makeContext();

            await setLanguage('en', ctx, durableState.globalBucket());
            await setLanguage('both', makeContext());

            const reloaded = createFastDurableState(filePath);
            initI18nFromState(reloaded.globalBucket());

            expect(getLanguage()).toBe('en');
            expect(getLanguagePreference()).toBe('en');
        });

        it('permanently preserves an explicitly persisted "both" preference across reload', async () => {
            const filePath = statePath('explicit-both.json');
            const durableState = createFastDurableState(filePath);
            await durableState.globalBucket().update('displayLanguage', 'both');

            const reloaded = createFastDurableState(filePath);
            expect(resolveStoredLanguagePreference(reloaded.globalBucket())).toBe('both');
            initI18nFromState(reloaded.globalBucket(), { vscodeLanguage: 'en-US', hostLocale: 'zh-CN' });

            expect(getLanguagePreference()).toBe('both');
            expect(getLanguage()).toBe('both');
        });

        it('does not write to DurableState when setLanguage is called without a state bucket', async () => {
            const filePath = statePath('negative-control.json');
            const ctx = makeContext();

            await setLanguage('en', ctx);

            expect(fs.existsSync(filePath)).toBe(false);
            expect(fs.existsSync(filePath) && fs.readFileSync(filePath, 'utf8').includes('en')).toBe(false);
        });

        it('defaults to auto (host-locale single language) when the DurableState file is missing', async () => {
            const state = createFastDurableState(statePath('missing.json'));

            await setLanguage('both', makeContext());
            expect(resolveStoredLanguagePreference(state.globalBucket())).toBe('auto');

            initI18nFromState(state.globalBucket(), { hostLocale: 'zh-CN', intlLocale: null, envLocale: null });
            expect(getLanguagePreference()).toBe('auto');
            expect(getLanguage()).toBe('zh');

            initI18nFromState(state.globalBucket(), { hostLocale: 'en-US', intlLocale: null, envLocale: null });
            expect(getLanguagePreference()).toBe('auto');
            expect(getLanguage()).toBe('en');
        });

        it('defaults to auto without throwing for malformed JSON', async () => {
            const filePath = statePath('malformed.json');
            fs.writeFileSync(filePath, '{not json', 'utf8');

            const state = createFastDurableState(filePath);
            const fallback = new InMemoryStateBucket();
            await fallback.update('languagePreference', 'zh');

            await setLanguage('both', makeContext());
            expect(() => initI18nFromState(state.globalBucket(fallback), { envLocale: 'C', intlLocale: null })).not.toThrow();
            expect(getLanguagePreference()).toBe('auto');
            expect(getLanguage()).toBe('en');
            expect(fs.readFileSync(filePath, 'utf8')).toBe('{not json');
            expect(state.hasPendingWrites()).toBe(false);
            state.dispose();
        });

        it('defaults to auto for unsupported DurableState versions', async () => {
            const filePath = statePath('unsupported-version.json');
            fs.writeFileSync(filePath, JSON.stringify({
                version: 2,
                global: { displayLanguage: 'en' },
                workspaces: {},
            }), 'utf8');

            const state = createFastDurableState(filePath);

            await setLanguage('both', makeContext());
            initI18nFromState(state.globalBucket(), { hostLocale: 'zh-Hant', intlLocale: null, envLocale: null });

            expect(getLanguagePreference()).toBe('auto');
            expect(getLanguage()).toBe('zh');
            expect(readStateFile(filePath).version).toBe(2);
            expect(state.getCommitStatus()).toMatchObject({committed: false, errorCode: 'EINVALIDSTATE'});
            state.dispose();
        });

        it('persists explicit "auto" preference via setLanguagePreferenceToState without retaining stale displayLanguage', async () => {
            const filePath = statePath('pref-auto.json');
            const state = createFastDurableState(filePath);
            await setLanguage('both', makeContext(), state.globalBucket());
            expect(resolveStoredLanguagePreference(state.globalBucket())).toBe('both');

            const effective = await setLanguagePreferenceToState('auto', state.globalBucket(), {
                hostLocale: 'zh_CN.UTF-8',
                intlLocale: null,
                envLocale: null,
            });
            expect(effective).toBe('zh');

            const reloaded = createFastDurableState(filePath);
            expect(resolveStoredLanguagePreference(reloaded.globalBucket())).toBe('auto');
        });

        it('recognizes only supported language values', () => {
            expect(isLanguage('zh')).toBe(true);
            expect(isLanguage('en')).toBe(true);
            expect(isLanguage('both')).toBe(true);
            expect(isLanguage('xx')).toBe(false);
            expect(isLanguage('')).toBe(false);
            expect(isLanguage(null)).toBe(false);
            expect(isLanguage(undefined)).toBe(false);
            expect(isLanguage(123)).toBe(false);
        });

        it('keeps distinct missing DurableState files isolated within one process', async () => {
            const first = createFastDurableState(statePath('first.json'));
            const second = createFastDurableState(statePath('second.json'));

            await first.globalBucket().update('displayLanguage', 'en');

            expect(second.globalBucket().get('displayLanguage', 'both')).toBe('both');
            expect(resolveStoredLanguagePreference(second.globalBucket())).toBe('auto');
        });
    });
});

describe('[backend-status-i18n]', () => {
    const context = {
        globalState: { update: async () => {} },
    } as unknown as vscode.ExtensionContext;

    const originalLanguage = getLanguage();


    afterEach(async () => {
        vi.restoreAllMocks();
        await setLanguage(originalLanguage, context);
    });


    describe('backend connection status localization', () => {
        it.each<Language>(['en', 'zh', 'both'])('localizes missing and lost backend in %s', async language => {
            await setLanguage(language, context);
            const create = vi.spyOn(vscode.window, 'createStatusBarItem');
            const manager = new StatusBarManager();
            const item = create.mock.results[0].value as vscode.StatusBarItem;
            manager.showDisconnected('LS not found');
            expect(item.text).toContain(language === 'en' ? 'Context: N/A' : '上下文：不可用');
            expect((item.tooltip as vscode.MarkdownString).value).toContain(language === 'zh' ? '未找到 Antigravity 后端' : 'Antigravity backend not found');
            expect((item.tooltip as vscode.MarkdownString).value).toContain('agy hub');
            manager.showDisconnected('LS connection lost');
            expect((item.tooltip as vscode.MarkdownString).value).toContain(language === 'zh' ? '重新连接' : 'Reconnecting');
            manager.dispose();
        });

        it('updates the disconnected label and tooltip immediately when language changes', async () => {
            await setLanguage('en', context);
            const create = vi.spyOn(vscode.window, 'createStatusBarItem');
            const manager = new StatusBarManager();
            const item = create.mock.results[0].value as vscode.StatusBarItem;
            manager.showDisconnected('LS not found');
            await setLanguage('zh', context);
            manager.refreshFromConfig();
            expect(item.text).toContain('上下文：不可用');
            expect((item.tooltip as vscode.MarkdownString).value).toContain('未找到 Antigravity 后端');
            expect(item.name).toBe('上下文窗口监控');
            manager.showInitializing();
            await setLanguage('en', context);
            manager.refreshFromConfig();
            expect(item.text).toContain('Context...');
            expect((item.tooltip as vscode.MarkdownString).value).toContain('Connecting to Antigravity');
            manager.dispose();
        });

        it('shows a recovery action for unexpected errors and clears stale state on recovery', () => {
            const create = vi.spyOn(vscode.window, 'createStatusBarItem');
            const manager = new StatusBarManager();
            const item = create.mock.results[0].value as vscode.StatusBarItem;
            manager.showDisconnected('RPC HTTP 503');
            expect((item.tooltip as vscode.MarkdownString).value).toMatch(/local backend|本地后端/);
            expect((item.tooltip as vscode.MarkdownString).value).not.toContain('RPC HTTP 503');
            manager.showNoConversation('256k', 'MODEL_PLACEHOLDER_M418');
            manager.refreshFromConfig();
            expect(item.text).not.toContain('debug-disconnect');
            expect(item.text).not.toMatch(/0k\//);
            expect(item.text).toContain('comment-discussion');
            manager.dispose();
        });
    });
});

describe('[cross-platform-i18n-helpers]', () => {
    const initialLanguage = getLanguage();

    const state = { get: <T>(_key: string, fallback: T) => fallback, update: async () => {} };


    beforeEach(async () => {
        vi.clearAllMocks();
        await setLanguageToState('both', state);
    });


    afterEach(async () => {
        await setLanguageToState(initialLanguage, state);
    });


    describe('i18n helpers and developer terminology', () => {
        it('never translates tokens as 令牌 and avoids duplicate bilingual units', async () => {
            for (const lang of ['en', 'zh', 'both'] as const) {
                await setLanguageToState(lang, state);
                expect(t('unit.tokens')).toBe('tokens');
                expect(t('unit.token')).toBe('Token');
                expect(t('tooltip.lastCheckpoint')).not.toContain('令牌');
            }
            await setLanguageToState('zh', state);
            expect(t('tooltip.lastCheckpoint')).toBe('最近检查点');

            // Verify all v1.17.3 Orchestrator, Quota Window, and Telemetry keys
            const newKeys = [
                'orchestrator.settings', 'orchestrator.model', 'orchestrator.executor',
                'orchestrator.planner', 'orchestrator.worker', 'orchestrator.crossPool',
                'quota.fiveHour', 'quota.weekly', 'quota.notice',
                'telemetry.totalLatency', 'telemetry.latestCall', 'telemetry.recentCalls',
                'telemetry.cost', 'telemetry.unpriced', 'telemetry.rateChange',
                'telemetry.retryWaste', 'telemetry.blendedInput',
            ];
            for (const lang of ['en', 'zh', 'both'] as const) {
                await setLanguageToState(lang, state);
                for (const key of newKeys) {
                    const val = t(key);
                    expect(val, `${lang}:${key}`).not.toBe(key);
                    expect(val, `${lang}:${key}`).not.toContain('令牌');
                }
            }
        });

        it('avoids dangling separators in tBi and structures bilingual HTML safely in tBiHtml', async () => {
            await setLanguageToState('both', state);
            expect(tBi('', ' 轮')).toBe(' 轮');
            expect(tBi('Turn', '')).toBe('Turn');
            expect(tBiHtml('Context & quota', '上下文与配额')).toBe(
                '<span class="bi-en">Context &amp; quota</span><span class="bi-sep"> / </span><span class="bi-zh" lang="zh-CN">上下文与配额</span>',
            );
            expect(tBiHtml('tokens', 'tokens')).toBe('tokens');
            expect(tBiHtml('<script>', '"安全"')).toBe(
                '<span class="bi-en">&lt;script&gt;</span><span class="bi-sep"> / </span><span class="bi-zh" lang="zh-CN">&quot;安全&quot;</span>',
            );

            await setLanguageToState('en', state);
            expect(tBiHtml('Context & quota', '上下文与配额')).toBe('Context &amp; quota');
            expect(formatNumber(14_701)).toBe('14,701');

            await setLanguageToState('zh', state);
            expect(tBiHtml('Context & quota', '上下文与配额')).toBe('上下文与配额');
            expect(formatNumber(14_701)).toBe('14,701');
        });
    });

    describe('v2.1 56-Key 4-Way Glossary, Dual-Layer ? Tips & Scoped PlainCopyLint (CC-52, CC-53)', () => {
        it('renders both terminology registers and switches languages without leaving stale labels', async () => {
            const i18nMod = await import('../src/i18n-core');
            const {
                V2_GLOSSARY_KEYS,
                V2_GLOSSARY,
                DUAL_LAYER_TIP_TOPICS,
                DUAL_LAYER_TIPS,
                tReg,
                tRegHtml,
                getShortNavLabel,
                setCopyRegisterInMemory,
                setDefaultHostLocaleHints,
                renderDualLayerTipCardInnerHtml,
                lintPlainCopy,
            } = i18nMod;

            expect(new Set(Object.keys(V2_GLOSSARY))).toEqual(new Set(V2_GLOSSARY_KEYS));
            for (const key of V2_GLOSSARY_KEYS) {
                for (const field of ['zhPlain', 'zhTechnical', 'enPlain', 'enTechnical'] as const) {
                    expect(V2_GLOSSARY[key][field].trim(), key + '.' + field).toBeTruthy();
                }
            }

            // Speed unit: 词元/秒 in zh plain, tok/s in technical & en (never 字/秒)
            expect(tReg('perf.speedUnit', { v: '84.2' }, 'plain', 'zh')).toBe('84.2 词元/秒');
            expect(tReg('perf.speedUnit', { v: '84.2' }, 'technical', 'zh')).toBe('84.2 tok/s');
            expect(tReg('perf.speedUnit', { v: '84.2' }, 'plain', 'en')).toBe('84.2 tok/s');
            expect(tReg('perf.speedUnit', { v: '84.2' }, 'technical', 'en')).toBe('84.2 tok/s');

            // Short 360px 7-tab labels + non-Chinese host (fr-FR) fallback to English
            expect(getShortNavLabel('context', 'zh')).toBe('空间');
            expect(getShortNavLabel('context', 'en')).toBe('Ctx');
            expect(getShortNavLabel('settings', 'both', { vscodeLanguage: 'fr-FR' })).toBe('Prefs');
            expect(getShortNavLabel('settings', 'both', { vscodeLanguage: 'zh-CN' })).toBe('设置');

            // Prose entries in 'both' mode fold to primary host language ('en' on fr-FR, 'zh' on zh-CN)
            setDefaultHostLocaleHints({ vscodeLanguage: 'fr-FR' });
            expect(tReg('quota.eta.safe', undefined, 'plain', 'both')).toBe(
                'Likely to last until reset',
            );
            expect(tReg('quota.eta.safe', undefined, 'technical', 'both')).toBe('Active/EWMA OLS: lasts past reset');
            setDefaultHostLocaleHints({ vscodeLanguage: 'zh-CN' });
            expect(tReg('quota.eta.safe', undefined, 'plain', 'both')).toBe(
                '按当前速度预计可用至重置',
            );
            expect(tReg('quota.eta.safe', undefined, 'technical', 'both')).toBe('Active/EWMA OLS：预计撑过重置');
            // Short labels in 'both' mode emit structured bilingual HTML
            expect(tRegHtml('nav.context', undefined, 'plain', 'both')).toContain('class="bi-zh"');

            // Post-action zh -> en switch leaves zero stale Chinese strings
            setCopyRegisterInMemory('plain');
            await setLanguageToState('zh', state);
            expect(tReg('ctx.cta.largest')).toBe('定位最大占用项 →');
            await setLanguageToState('en', state);
            const enRendered = V2_GLOSSARY_KEYS.map((k) =>
                tReg(k, { cap: '512K', n: 12, v: 90, ttft: '0.8s', p: 88, age: '6m', name: 'helper-1', time: '16:00' }),
            ).join('\n');
            expect(enRendered).not.toMatch(/[\u4e00-\u9fff]/);

            expect(new Set(Object.keys(DUAL_LAYER_TIPS))).toEqual(new Set(DUAL_LAYER_TIP_TOPICS));
            for (const topic of DUAL_LAYER_TIP_TOPICS) {
                const tip = DUAL_LAYER_TIPS[topic];
                expect(tip.techProvenanceZh.length).toBeGreaterThan(0);
                expect(tip.techProvenanceEn.length).toBeGreaterThan(0);
                const zhCard = renderDualLayerTipCardInnerHtml(topic, 'zh');
                const enCard = renderDualLayerTipCardInnerHtml(topic, 'en');
                expect(lintPlainCopy(zhCard), `zh tip ${topic}`).toEqual([]);
                expect(lintPlainCopy(enCard), `en tip ${topic}`).toEqual([]);
                expect(enCard).not.toMatch(/[\u4e00-\u9fff]/);
            }

            // Scoped PlainCopyLint positive & negative controls + rendered tab views
            expect(lintPlainCopy('<p>生成速度 85 字/秒 · Swarm OLS Treemap</p>').length).toBeGreaterThanOrEqual(4);
            expect(lintPlainCopy('<table><thead><tr><th>Tokens</th></tr></thead></table>')).toEqual([
                { ruleId: '<th>Tokens</th>', match: '<th>Tokens</th>' },
            ]);
            // Exempts [data-tooltip-layer="technical"] and <code> paths
            expect(
                lintPlainCopy(
                    '<div>生成速度 85 词元/秒 <code>/Applications/Antigravity (CDP).app</code><div data-tooltip-layer="technical">OLS Fritsch-Carlson Treemap TTFT</div></div>',
                ),
            ).toEqual([]);

            // Rendered Overview, Context, and About tabs in plain register pass PlainCopyLint
            const { buildAboutTabContent } = await import('../src/webview-about-tab');
            const { buildContextTabContent } = await import('../src/webview-context-tab');
            const { buildOverviewTabContent } = await import('../src/webview-overview-tab');

            setCopyRegisterInMemory('plain');
            await setLanguageToState('zh', state);
            expect(lintPlainCopy(buildAboutTabContent('2.0.0', { copyRegister: 'plain' }))).toEqual([]);
            expect(
                lintPlainCopy(
                    buildContextTabContent({
                        usedTokens: 164_000,
                        compactionLimitTokens: 512_000,
                        nativeLimitTokens: 1_000_000,
                        partitions: { chat: 80_000, tool_results: 64_000, system: 20_000 },
                        copyRegister: 'plain',
                    }),
                ),
            ).toEqual([]);
            expect(
                lintPlainCopy(
                    buildOverviewTabContent(
                        null,
                        [],
                        null,
                        0,
                        { state: 'empty' },
                        Date.now(),
                        { surface: 'app-sidecar', copyRegister: 'plain' },
                    ),
                ),
            ).toEqual([]);
        });
    });
});
