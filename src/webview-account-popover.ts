/**
 * Standalone Account Switcher & Multi-Pool Quota Popover Builder (`src/webview-account-popover.ts`).
 *
 * Extracted cleanly from `src/activity-panel.ts` so Wave 2B can cut over `webview-document.ts`,
 * `webview-profile-tab.ts`, and `webview-panel.ts` without importing legacy `activity-panel.ts`.
 * Enforces pre-DOM string redaction (`[已打码]` / `[Masked]`, zero CSS `filter: blur()`).
 */

import { formatNumber, tBi, tReg } from './i18n-core';
import { esc, richTipAttrs, tBiHtml, toSafeTipKey } from './webview-helpers';
import { ICON } from './webview-icons';
import { currentAICredits, formatCreditTypeLabel } from './account-credits';
import { maskAccountText, maskedControlHandle, maskQuotaCapOutput, maskQuotaChipOutput } from './core/privacy-mask';
import type { CurrencyInput } from './core/currency';
import type { QuotaCapEstimator, QuotaCapPersistedState } from './core/quota-cap-estimator';
import { buildQuotaCapUiSummary, type QuotaCapUiSummary } from './monitor-overview';
import type { QuotaDirectionMode, QuotaWindowMode } from './quota-runway';
import { formatResetCountdown, parseResetDate } from './reset-time';
import { getDaysUntilBillingDay } from './billing-day';

/** A quota reset pool — models sharing the same reset time. */
export interface ResetPool {
    /** ISO timestamp when this pool resets */
    resetTime: string;
    /** Model labels in this pool (e.g. ["Claude 3.5 Sonnet", "GPT-4o"]) */
    modelLabels: string[];
    /** Model IDs in this pool (for stable language-independent matching) */
    modelIds: string[];
    /** Whether at least one model in this pool has consumed quota (remainingFraction < 1.0) */
    hasUsage?: boolean;
    /** Minimum remaining quota percentage across all models in this pool (0–100). undefined = unknown */
    remainingPercent?: number;
    /** Optional canonical pool key (`'gemini' | 'premium'`). */
    pool?: string;
    /** Optional preformatted implied `$` value text for this pool. */
    impliedQuotaValueText?: string;
}

/** Snapshot of an account's key status, cached per-email for multi-account display. */
export interface AccountSnapshot {
    /** Account email — natural unique key (redacted when privacy mask is ON) */
    email: string;
    /** Opaque per-session account handle used in DOM attributes & actions instead of plaintext email */
    accountHandle?: string;
    /** Display name */
    name: string;
    /** Plan tier name (e.g. "Pro", "Free") */
    planName: string;
    /** Tier display name */
    tierName: string;
    /** Earliest quota reset time ISO across all models (the soonest expiring pool) */
    earliestResetTime: string;
    /** All distinct reset times across model pools (for multi-pool visibility) */
    allResetTimes: string[];
    /** Per-pool breakdown: each pool has a resetTime and the model labels sharing it */
    resetPools: ResetPool[];
    /** Whether this is the currently active (logged-in) account */
    isActive: boolean;
    /** Last time this snapshot was updated (ISO timestamp) */
    lastSeen: string;
    /** Available credit balances (e.g. Google One AI credits) */
    credits?: { creditType: string; creditAmount: number | null }[];
    /** Optional per-pool implied quota value summary keyed by pool (`gemini`, `premium`). */
    quotaCapsByPool?: Record<string, string>;
}

export interface AccountStatusPanelOptions {
    /** When true, mask account names/emails, use opaque popover keys, and never emit plaintext `data-email`. */
    privacyMasked?: boolean;
    /** Optional pre-projected implied quota cap summary for the active account. */
    quotaCapSummary?: QuotaCapUiSummary | null;
    /** Optional raw `QuotaCapEstimator` or persisted state for per-account pool cap lookup. */
    quotaCapEstimator?: QuotaCapEstimator | QuotaCapPersistedState | null;
    displayCurrency?: CurrencyInput;
    quotaWindowMode?: QuotaWindowMode;
    quotaDirectionMode?: QuotaDirectionMode;
}

function getPlanClass(planOrTier: string | undefined): string {
    const s = (planOrTier || '').toLowerCase();
    if (s.includes('ultra')) {
        return 'acct-plan-ultra';
    }
    if (s.includes('team') || s.includes('enterprise')) {
        return 'acct-plan-team';
    }
    if (s.includes('pro') || s.includes('plus') || s.includes('standard')) {
        return 'acct-plan-pro';
    }
    return 'acct-plan-free';
}

function formatCreditLabelHtml(creditType: string): string {
    const localized = formatCreditTypeLabel(creditType);
    return esc(localized);
}

function maskDisplayName(name: string | undefined, index: number): string {
    if (!name || !name.trim()) {
        return `${tReg('privacy.maskedToken')} #${index + 1}`;
    }
    return `${tReg('privacy.maskedToken')} #${index + 1}`;
}

function maskDisplayEmail(email: string | undefined): string {
    if (!email || !email.trim()) {
        return tReg('privacy.maskedToken');
    }
    return maskAccountText(email);
}

/**
 * Detect whether any account has a quota pool that is "Ready" (expired reset time with usage).
 * Used to show a ready indicator on the account popover trigger button.
 */
export function hasAccountReadyPool(snapshots: AccountSnapshot[]): boolean {
    const nowMs = Date.now();
    for (const snap of snapshots) {
        for (const pool of snap.resetPools || []) {
            if (pool.hasUsage === false) {
                continue;
            }
            const resetDate = parseResetDate(pool.resetTime);
            if (resetDate && resetDate.getTime() - nowMs <= 0) {
                return true;
            }
        }
    }
    return false;
}

/**
 * Build the account status panel HTML for the global floating popover.
 * Note: quota meter bars follow v2.1 Graphite `< 65%` used (`>= 36%` remaining) calm tone,
 * switching to warm amber (`65–84%` used / `16–35%` remaining) and terracotta (`>= 85%` used / `<= 15%` remaining).
 */
export function buildAccountStatusPanel(
    snapshots: AccountSnapshot[],
    billingDays: Record<string, number> = {},
    options?: AccountStatusPanelOptions,
): string {
    const privacyMasked = Boolean(options?.privacyMasked);
    const nowMs = Date.now();
    const sorted = [...snapshots].sort((a, b) => {
        if (a.isActive !== b.isActive) {
            return a.isActive ? -1 : 1;
        }
        return b.lastSeen.localeCompare(a.lastSeen);
    });

    const cards = sorted
        .map((snap, si) => {
            const opaqueHandle = maskedControlHandle(snap.accountHandle, `acct-${si}`);
            const acctKey = privacyMasked
                ? `${toSafeTipKey(opaqueHandle)}-${si}`
                : `${toSafeTipKey(snap.email || 'acct')}-${si}`;
            const indicatorClass = snap.isActive ? 'acct-indicator-active' : 'acct-indicator-cached';
            const planClass = getPlanClass(snap.planName || snap.tierName);
            const planLabelHtml =
                snap.tierName || snap.planName
                    ? esc(
                          privacyMasked
                              ? maskAccountText(snap.tierName || snap.planName)
                              : snap.tierName || snap.planName,
                      )
                    : tBiHtml('Standard', '标准版');

            const pools = snap.resetPools || [];
            let resetHtml = '';

            if (pools.length > 0) {
                const poolRows = pools
                    .map((pool, pi) => {
                        const resetDate = parseResetDate(pool.resetTime);
                        if (!resetDate) {
                            return '';
                        }
                        const diffMs = resetDate.getTime() - nowMs;

                        const maxShow = 3;
                        const labels = privacyMasked
                            ? pool.modelLabels.map(maskAccountText)
                            : pool.modelLabels;
                        const shown = labels.slice(0, maxShow);
                        const hiddenLabels = labels.slice(maxShow);
                        const extra = hiddenLabels.length;
                        const modelChips = shown
                            .map(
                                (l, mi) =>
                                    `<span class="acct-pool-model" ${richTipAttrs(
                                        `acct-pool-model-${acctKey}-${pi}-${mi}`,
                                        l,
                                        tBi('Shared quota reset pool', '共享同一重置周期的配额池'),
                                        tBi(`${labels.length} models in pool`, `该配额池共 ${labels.length} 个模型`),
                                    )}>${esc(l)}</span>`,
                            )
                            .join('');
                        const extraChip =
                            extra > 0
                                ? `<span class="acct-pool-more" ${richTipAttrs(
                                      `acct-pool-more-${acctKey}-${pi}`,
                                      tBi(`${extra} More Models in Pool`, `此配额池另外 ${extra} 个模型`),
                                      hiddenLabels.join(', '),
                                      tBi(
                                          `Total ${labels.length} models share this reset timer`,
                                          `共 ${labels.length} 个模型共享此配额窗口`,
                                      ),
                                  )} tabindex="0">+${extra}</span>`
                                : '';

                        const buildQuotaBar = (remPct: number | undefined): string => {
                            if (remPct === undefined || !Number.isFinite(remPct)) {
                                const unkTip = richTipAttrs(
                                    `acct-pool-quota-${acctKey}-${pi}`,
                                    tBi('Quota Not Reported', '未上报剩余配额'),
                                    tBi('Host has not reported a remaining percentage for this pool yet.', '宿主尚未上报此配额池的剩余百分比。'),
                                );
                                return `<span class="acct-quota-wrap" ${unkTip} tabindex="0"><span class="acct-quota-bar"></span><span class="acct-quota-pct is-unknown">—</span></span>`;
                            }
                            const rem = Math.max(0, Math.min(100, Math.round(remPct)));
                            const used = 100 - rem;
                            // v2.1 SANROK Graphite rule: <65% used -> graphite, 65-84% -> warn, >=85% -> danger
                            const colorClass =
                                used >= 85
                                    ? 'acct-quota-danger'
                                    : used >= 65
                                      ? 'acct-quota-warn'
                                      : 'acct-quota-graphite';
                            const pctToneClass =
                                used >= 85 ? ' is-danger' : used >= 65 ? ' is-warn' : '';
                            const quotaTip = richTipAttrs(
                                `acct-pool-quota-${acctKey}-${pi}`,
                                tBi(`${rem}% Remaining`, `剩余配额 ${rem}%`),
                                tBi(
                                    `Lowest remaining quota across the ${labels.length} models sharing this pool.`,
                                    `该配额池内 ${labels.length} 个共享模型中当前的最低剩余配额。`,
                                ),
                                tBi(
                                    `Resets at ${resetDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
                                    `重置时间：${resetDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
                                ),
                            );
                            return `<span class="acct-quota-wrap" ${quotaTip} tabindex="0"><span class="acct-quota-bar"><span class="acct-quota-fill ${colorClass}" style="width:${rem}%"></span></span><span class="acct-quota-pct${pctToneClass}">${rem}%</span></span>`;
                        };

                        if (pool.hasUsage === false) {
                            const idleTip = richTipAttrs(
                                `acct-pool-state-${acctKey}-${pi}`,
                                tBi('Full Quota (Unused)', '满额未使用'),
                                tBi('No usage recorded in this pool during the current window.', '本周期内该配额池尚未产生消耗。'),
                            );
                            return `<div class="acct-pool-row acct-pool-idle"><div class="acct-pool-models">${modelChips}${extraChip}</div><span class="acct-reset-countdown acct-reset-idle" ${idleTip} tabindex="0">${tBiHtml('Full', '满额')}</span></div>`;
                        }

                        if (diffMs <= 0) {
                            const readyTip = richTipAttrs(
                                `acct-pool-state-${acctKey}-${pi}`,
                                tBi('Pool Reset Ready', '配额池已重置就绪'),
                                tBi('Reset timestamp has passed; fresh quota is ready on the next call.', '重置时刻已过，下次调用即可刷新满额配额。'),
                            );
                            return `<div class="acct-pool-row"><div class="acct-pool-models">${modelChips}${extraChip}</div><span class="acct-reset-countdown acct-reset-countdown-expired" ${readyTip} tabindex="0">${tBiHtml('Ready', '已就绪')}</span></div>`;
                        }

                        const countdown = formatResetCountdown(pool.resetTime, nowMs);
                        const warnClass = diffMs < 30 * 60 * 1000 ? ' acct-reset-countdown-warn' : '';
                        return `<div class="acct-pool-row"><div class="acct-pool-models">${modelChips}${extraChip}</div><span class="acct-reset-countdown${warnClass}">${esc(countdown)}</span> ${buildQuotaBar(pool.remainingPercent)}</div>`;
                    })
                    .filter(Boolean)
                    .join('');

                resetHtml = `<div class="acct-pools">${poolRows}</div>`;
            } else if (!snap.isActive) {
                const cachedResetTip = richTipAttrs(
                    `acct-reset-cached-${acctKey}`,
                    tBi('Cached Snapshot', '已缓存快照'),
                    tBi(
                        'Saved locally from when this account was last signed in; live quota updates resume when you switch back to it.',
                        '该账号当前未登录，此处显示的是上次在线时保存在本地的快照信息。',
                    ),
                );
                resetHtml = `<div class="acct-reset"><span class="acct-tag-cached" ${cachedResetTip} tabindex="0">${tBiHtml('Cached', '已缓存')}</span></div>`;
            }

            const statusTag = snap.isActive
                ? `<span class="acct-tag-active" ${richTipAttrs(
                      `acct-status-${acctKey}`,
                      tBi('Active Account', '当前在线账号'),
                      tBi('Currently signed-in Antigravity account being polled live.', '当前已登录且正在实时轮询配额与数据的 Antigravity 账号。'),
                  )}>${tBiHtml('Active', '在线')}</span>`
                : `<span class="acct-tag-cached" ${richTipAttrs(
                      `acct-status-${acctKey}`,
                      tBi('Cached Account', '已缓存账号'),
                      tBi('Previously signed-in account cached locally so you can track its reset timers while using another account.', '此前登录过并缓存在本地的账号快照，方便切号期间继续查看其重置倒计时。'),
                      snap.lastSeen ? tBi(`Last seen: ${snap.lastSeen}`, `上次同步：${snap.lastSeen}`) : undefined,
                  )} tabindex="0">${tBiHtml('Cached', '已缓存')}</span>`;

            const deleteAttrs = privacyMasked
                ? `data-account-handle="${esc(opaqueHandle)}"`
                : `data-account-handle="${esc(snap.accountHandle || snap.email)}"`;
            const deleteLink = !snap.isActive
                ? `<button type="button" class="acct-delete-link acct-delete-btn" ${deleteAttrs} ${richTipAttrs(
                      `acct-delete-${acctKey}`,
                      tBi('Remove Cached Account', '移除缓存账号'),
                      tBi('Deletes only the local cached snapshot for this inactive account; it does not sign out or affect your Google account.', '仅从本地缓存列表中移除此非活跃账号快照，不会退出登录或影响账号本身。'),
                  )}>${tBiHtml('Remove', '移除')}</button>`
                : '';

            const dedupedCredits =
                snap.credits && snap.credits.length > 0
                    ? currentAICredits(
                          snap.credits.map((c) => ({
                              creditType: c.creditType,
                              creditAmount: c.creditAmount,
                              minimumCreditAmountForUsage: 0,
                          })),
                      )
                    : [];
            const creditsChips = dedupedCredits
                .map((c) => {
                    const labelHtml = formatCreditLabelHtml(
                        privacyMasked ? maskAccountText(c.creditType) : c.creditType,
                    );
                    const valueHtml =
                        c.creditAmount !== null
                            ? `<b>${formatNumber(c.creditAmount)}</b>`
                            : `<span class="acct-credit-unknown">${tBiHtml('Not reported', '未上报')}</span>`;
                    return `<span class="acct-credit-chip"><span>${labelHtml}</span> ${valueHtml}</span>`;
                })
                .join('');
            const creditsRow = creditsChips ? `<div class="acct-credits">${creditsChips}</div>` : '';

            const billingDay =
                (snap.accountHandle ? billingDays[snap.accountHandle] : undefined) ??
                billingDays[snap.email] ??
                0;
            let expiryChip = '';
            if (billingDay >= 1 && billingDay <= 31) {
                const daysLeft = getDaysUntilBillingDay(billingDay);
                const expiryTip = richTipAttrs(
                    `acct-expiry-${acctKey}`,
                    tBi('Estimated Subscription Renewal', '订阅到期倒计时'),
                    tBi(
                        `Calculated locally from your saved monthly billing day (day ${billingDay} of each month) — not fetched from Google billing.`,
                        `根据你在本地设置的每月账单日（每月 ${billingDay} 日）推算，并非从 Google 账单服务器读取。`,
                    ),
                    tBi('Edit billing day in the Quotas tab', '可在「配额」页修改每月账单日'),
                );
                if (daysLeft === 0) {
                    expiryChip = `<span class="acct-credit-chip acct-expiry-chip is-today" ${expiryTip} tabindex="0"><span>${tBiHtml('Expires today', '今日到期')}</span></span>`;
                } else if (daysLeft !== null) {
                    expiryChip = `<span class="acct-credit-chip acct-expiry-chip" ${expiryTip} tabindex="0"><span>${tBiHtml(`${daysLeft}d until expiry`, `${daysLeft} 天后到期`)}</span></span>`;
                }
            }
            const expiryRow = expiryChip ? `<div class="acct-credits">${expiryChip}</div>` : '';

            let quotaCapRow = '';
            const canLookupEstimatorDirectly = Boolean(
                options?.quotaCapEstimator &&
                    (!privacyMasked ||
                        (!snap.quotaCapsByPool &&
                            snap.email.includes('@') &&
                            snap.email !== '****@redacted')),
            );
            const summaryAcct = (options?.quotaCapSummary?.account || '').trim().toLowerCase();
            const snapEmailLower = (snap.email || '').trim().toLowerCase();
            const snapHandleLower = (snap.accountHandle || '').trim().toLowerCase();
            const snapMatchesSummary = Boolean(
                options?.quotaCapSummary &&
                    summaryAcct &&
                    ((snapEmailLower &&
                        snapEmailLower !== '****@redacted' &&
                        snapEmailLower === summaryAcct) ||
                        (snapHandleLower && snapHandleLower === summaryAcct) ||
                        (summaryAcct === 'default' && snap.isActive)),
            );
            const acctCapSummary =
                snapMatchesSummary && options?.quotaCapSummary
                    ? options.quotaCapSummary
                    : canLookupEstimatorDirectly && options?.quotaCapEstimator
                      ? buildQuotaCapUiSummary(options.quotaCapEstimator, {
                            account: snap.email || snap.accountHandle || 'default',
                            displayCurrency: options.displayCurrency,
                            quotaWindowMode: options.quotaWindowMode,
                            quotaDirectionMode: options.quotaDirectionMode,
                            privacyMask: privacyMasked,
                        })
                      : null;
            const capChipItems: string[] = [];
            if (acctCapSummary) {
                const displayCaps = privacyMasked
                    ? maskQuotaCapOutput(acctCapSummary)
                    : acctCapSummary;
                for (const p of Object.values(displayCaps.pools)) {
                    if (p.primary.projection.isEstimated) {
                        capChipItems.push(
                            `<span class="acct-credit-chip acct-quota-cap-chip" data-acct-quota-pool="${esc(p.pool)}"><span>${esc(p.label)} (${esc(p.primaryWindow)})</span> <b>${esc(p.primary.compactValueText)}</b></span>`,
                        );
                    }
                }
            }
            if (capChipItems.length === 0 && snap.quotaCapsByPool) {
                const chips = privacyMasked
                    ? maskQuotaChipOutput(snap.quotaCapsByPool)
                    : snap.quotaCapsByPool;
                for (const [poolName, valText] of Object.entries(chips ?? {})) {
                    if (valText) {
                        const cleanKey = poolName.trim().toLowerCase();
                        const displayLabel =
                            cleanKey === 'gemini'
                                ? 'Gemini'
                                : cleanKey === 'premium'
                                  ? 'Claude / GPT'
                                  : poolName;
                        capChipItems.push(
                            `<span class="acct-credit-chip acct-quota-cap-chip" data-acct-quota-pool="${esc(poolName)}"><span>${esc(displayLabel)}</span> <b>${esc(valText)}</b></span>`,
                        );
                    }
                }
            }
            if (capChipItems.length > 0) {
                quotaCapRow = `<div class="acct-credits acct-quota-caps" data-acct-quota-caps="true">${capChipItems.join('')}</div>`;
            }

            const displayedName = privacyMasked
                ? maskDisplayName(snap.name, si)
                : snap.name || '—';
            const displayedEmail = privacyMasked
                ? maskDisplayEmail(snap.email)
                : snap.email;

            return `<div class="acct-card">
            <div class="acct-indicator ${indicatorClass}"></div>
            <div class="acct-identity">
                <span class="acct-name">${esc(displayedName)} ${statusTag}${deleteLink ? ` ${deleteLink}` : ''}</span>
                <span class="acct-email">${esc(displayedEmail)}</span>
                <span class="acct-plan ${planClass}">${planLabelHtml}</span>
                ${creditsRow}
                ${quotaCapRow}
                ${expiryRow}
            </div>
            ${resetHtml}
        </div>`;
        })
        .join('');

    return `<div class="acct-panel"><div class="acct-panel-header">${ICON.user} <span>${tBiHtml('Account Status', '账号状态')}</span> <span class="acct-panel-count">(${sorted.length})</span></div>${cards}</div>`;
}

export function getAccountPopoverStyles(): string {
    return `
    .acct-panel {
        margin-bottom: 16px;
        background: var(--ed-surface);
        border: 1px solid var(--ed-border);
        border-radius: var(--ed-radius-md);
        overflow: hidden;
    }
    .acct-panel-header {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 9px 14px;
        background: var(--ed-surface-well);
        border-bottom: 1px solid var(--ed-border);
        font-size: 0.8125rem;
        font-weight: 600;
        color: var(--ed-ink);
    }
    .acct-panel-header svg {
        width: 14px;
        height: 14px;
        color: var(--ed-accent);
        flex-shrink: 0;
    }
    .acct-panel-count {
        font-weight: 500;
        font-size: 0.75rem;
        color: var(--ed-ink-muted);
        font-variant-numeric: tabular-nums lining-nums;
    }
    .acct-card {
        display: flex;
        align-items: flex-start;
        gap: 10px;
        padding: 10px 14px;
        border-bottom: 1px solid var(--ed-border);
        font-size: 0.8125rem;
        min-width: 0;
    }
    .acct-card:last-child { border-bottom: none; }
    .acct-indicator {
        width: 8px;
        height: 8px;
        border-radius: var(--ed-radius-pill);
        flex-shrink: 0;
        margin-top: 5px;
    }
    .acct-indicator-active { background: var(--ed-good); }
    .acct-indicator-cached { background: var(--ed-ink-muted); }
    .acct-identity {
        display: flex;
        flex-direction: column;
        gap: 3px;
        min-width: 0;
        flex: 1;
    }
    .acct-name {
        font-weight: 600;
        color: var(--ed-ink);
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 6px;
        min-width: 0;
    }
    .acct-email {
        font-family: var(--ed-mono);
        font-size: 0.75rem;
        color: var(--ed-ink-muted);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
    .acct-plan {
        display: inline-flex;
        align-items: center;
        padding: 1px 8px;
        border-radius: var(--ed-radius-pill);
        font-size: 0.6875rem;
        font-weight: 600;
        line-height: 1.45;
        align-self: flex-start;
        width: fit-content;
        border: 1px solid var(--ed-border);
    }
    .acct-plan-pro,
    .acct-plan-ultra {
        background: var(--ed-accent-tint);
        color: var(--ed-accent);
        border-color: var(--ed-accent-border);
    }
    .acct-plan-free {
        background: var(--ed-surface-well);
        color: var(--ed-ink-muted);
        border-color: var(--ed-border);
    }
    .acct-plan-team {
        background: var(--ed-good-soft);
        color: var(--ed-good-text);
        border-color: var(--ed-good);
    }
    .acct-pools {
        flex-shrink: 0;
        display: flex;
        flex-direction: column;
        gap: 5px;
        min-width: 0;
    }
    .acct-pool-row {
        display: flex;
        align-items: center;
        gap: 8px;
        justify-content: flex-end;
    }
    .acct-pool-models {
        display: flex;
        flex-wrap: wrap;
        gap: 4px;
        align-items: center;
        justify-content: flex-end;
    }
    .acct-pool-model {
        display: inline-block;
        padding: 1px 6px;
        border-radius: var(--ed-radius-xs);
        font-size: 0.6875rem;
        line-height: 1.5;
        white-space: nowrap;
        background: var(--ed-surface-well);
        color: var(--ed-ink-secondary);
        border: 1px solid var(--ed-border);
        max-width: 150px;
        overflow: hidden;
        text-overflow: ellipsis;
    }
    .acct-pool-more {
        display: inline-block;
        padding: 0 4px;
        font-size: 0.6875rem;
        color: var(--ed-ink-muted);
    }
    .acct-reset-countdown {
        font-weight: 600;
        font-size: 0.78125rem;
        font-variant-numeric: tabular-nums lining-nums;
        color: var(--ed-ink);
        min-width: 4.5em;
        text-align: right;
        flex-shrink: 0;
    }
    .acct-reset-countdown-warn { color: var(--ed-warn-text); }
    .acct-reset-countdown-expired { color: var(--ed-good-text); font-weight: 650; }
    .acct-quota-bar {
        width: 54px;
        height: 6px;
        border-radius: var(--ed-radius-pill);
        background: var(--ed-border);
        flex-shrink: 0;
        overflow: hidden;
        position: relative;
    }
    .acct-quota-fill {
        position: absolute;
        top: 0;
        left: 0;
        height: 100%;
        border-radius: var(--ed-radius-pill);
    }
    .acct-quota-graphite { background: var(--ed-chrome-fill); }
    .acct-quota-ok { background: var(--ed-chrome-fill); }
    .acct-quota-warn { background: var(--ed-warn); }
    .acct-quota-danger { background: var(--ed-danger); }
    .acct-quota-wrap {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        flex-shrink: 0;
    }
    .acct-quota-pct {
        font-size: 0.6875rem;
        font-weight: 600;
        color: var(--ed-ink-secondary);
        font-variant-numeric: tabular-nums lining-nums;
        min-width: 2.6em;
        text-align: right;
    }
    .acct-quota-pct.is-warn { color: var(--ed-warn-text); }
    .acct-quota-pct.is-danger { color: var(--ed-danger-text); }
    .acct-quota-pct.is-unknown { color: var(--ed-ink-muted); font-weight: 500; }
    .acct-delete-link {
        font-size: 0.6875rem;
        font-weight: 550;
        color: var(--ed-danger-text);
        cursor: pointer;
        border: none;
        background: none;
        padding: 0 4px;
        border-radius: var(--ed-radius-xs);
        white-space: nowrap;
    }
    .acct-credits {
        display: flex;
        flex-wrap: wrap;
        gap: 5px;
        margin-top: 2px;
    }
    .acct-credit-chip {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 2px 8px;
        border-radius: var(--ed-radius-xs);
        font-size: 0.6875rem;
        line-height: 1.45;
        white-space: nowrap;
        background: var(--ed-surface-well);
        color: var(--ed-ink-secondary);
        border: 1px solid var(--ed-border);
    }
    .acct-credit-chip b {
        color: var(--ed-ink);
        font-weight: 650;
        font-variant-numeric: tabular-nums lining-nums;
    }
    `;
}
