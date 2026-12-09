// ─── About Tab Content Builder ───────────────────────────────────────────────
// Streamlined About utility view: single-source version, update checks, 6-tab IA
// navigation, objective compliance summary, community credits, and disclaimer.

import { resolveRuntimeVersion } from './core/version';
import { getCopyRegister, tBi, tRegHtml, type CopyRegister } from './i18n-core';
import { buildUpdateStatusPillHtml, type UpdateStatusView } from './webview-settings-tab';
import { ICON } from './webview-icons';
import { esc, richTipBiAttrs as aboutRichTipAttrs, tBiHtml } from './webview-helpers';

export interface AboutTabOptions {
    surface?: 'ide' | 'app-sidecar' | 'app';
    updateStatus?: UpdateStatusView | null;
    now?: number;
    copyRegister?: CopyRegister;
}

const ABOUT_ICON = {
    overview: ICON.overview,
    requests: ICON.requests,
    sessions: ICON.sessions,
    context: ICON.context,
    usage: ICON.usage,
    quotas: ICON.quotas,
    settings: ICON.settings,
    grid: ICON.windows,
    alert: ICON.shield,
    shieldCheck: ICON.shield,
    heart: ICON.heart,
} as const;

interface FeatureCard {
    tabId: string;
    icon: string;
    titleHtml: string;
    descriptionHtml: string;
}

const AGENTS_INSTALL_PROMPT_EN =
    'Read AGENTS.md in https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor and install/upgrade Antigravity Context Monitor for my Antigravity App.';
const AGENTS_INSTALL_PROMPT_ZH =
    '请阅读 https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor 中的 AGENTS.md，为我的 Antigravity App 安装或升级 Antigravity Context Monitor。';

function getFeatureCards(register: CopyRegister): FeatureCard[] {
    const tech = register === 'technical';
    return [
        {
            tabId: 'overview',
            icon: ABOUT_ICON.overview,
            titleHtml: tRegHtml('nav.overview', undefined, register),
            descriptionHtml: tech
                ? tBiHtml(
                      'Live Mission Control: dual 512K/1M caps, 7+1 mineral bar, Swarm tracking strip, 5h/7d quota pools, and 3 briefs.',
                      '实时总控台：512K/1M 双基准、7+1 分区条、Swarm 跟踪条、5h/7d 配额池与 3 类诊断交接简报。',
                  )
                : tBiHtml(
                      'Live conversation status: auto-compact vs max capacity bar, 7-category space summary, parallel team strip, quota pools, and 3 copyable briefs.',
                      '当前对话实时状态：自动精简线与最大容量、7 类空间摘要、并行助手列表、配额池与 3 类一键复制简报。',
                  ),
        },
        {
            tabId: 'requests',
            icon: ABOUT_ICON.requests,
            titleHtml: tRegHtml('nav.requests', undefined, register),
            descriptionHtml: tech
                ? tBiHtml(
                      'Request ledger & 7-metric analytics: anomaly filters, Decode/E2E tok/s, TTFT, empirical cache, and 5-stage waterfall drawer.',
                      '请求台账与 7 维指标：异常筛选、Decode/E2E 速率、TTFT、实证缓存复用与 5 阶段耗时瀑布抽屉。',
                  )
                : tBiHtml(
                      'Per-request analytics: 7 switchable metrics, anomaly filters, output speed, first-token wait, cache reuse, and 5-step timing drawer.',
                      '逐次请求分析：7 项指标切换、异常筛选、生成速度、首字响应、上文复用率与 5 步耗时明细抽屉。',
                  ),
        },
        {
            tabId: 'sessions',
            icon: ABOUT_ICON.sessions,
            titleHtml: tRegHtml('nav.sessions', undefined, register),
            descriptionHtml: tech
                ? tBiHtml(
                      'Conversation & Swarm hierarchy tree, 9-category tool mix, Activity Bento, and non-modal Session Detail Drawer.',
                      '会话与 Swarm 层级树、9 类工具分布、Activity Bento 洞察与非模态会话详情抽屉。',
                  )
                : tBiHtml(
                      'Browse conversation & parallel helper trees, 9-category tool usage habits, active focus time, and local workspace links.',
                      '浏览对话与并行助手层级树、9 类工具使用习惯、连续专注时长及本地工作区目录快捷入口。',
                  ),
        },
        {
            tabId: 'context',
            icon: ABOUT_ICON.context,
            titleHtml: tRegHtml('nav.context', undefined, register),
            descriptionHtml: tech
                ? tBiHtml(
                      '2-level Squarified Treemap (share^0.35) <-> 400-Cell Hamilton Waffle, 4-facet health ring, ctxtext inspector, and simulator.',
                      '2 层 Squarified Treemap <-> 400 格 Hamilton 华夫图、4 维健康环、按需流式预览与压缩裁剪模拟器。',
                  )
                : tBiHtml(
                      'Interactive 7-category Area Map & 400-Cell Block Grid, 4-item session health check, live disk item inspector, and space-saving simulator.',
                      '交互式 7 类面积图与 400 格方格图、4 项对话健康体检、本地条目实时查看器与省空间建议模拟。',
                  ),
        },
        {
            tabId: 'usage',
            icon: ABOUT_ICON.usage,
            titleHtml: tRegHtml('nav.usage', undefined, register),
            descriptionHtml: tBiHtml(
                '53-week activity calendar, daily spend breakdown, 10-currency API reference pricing, workspace leaderboard, and CSV/Markdown/JSON exports.',
                '过去一年（53 周）活跃日历、每日花费拆分、10 币种接口参考估价、工作区排行与 CSV/Markdown/JSON 导出。',
            ),
        },
        {
            tabId: 'quotas',
            icon: ABOUT_ICON.quotas,
            titleHtml: tRegHtml('nav.quotas', undefined, register),
            descriptionHtml: tBiHtml(
                '5h & 7d shared pool burn pace with 2-tone elapsed-time tick, run-out forecast, model deduction weights, multi-account switcher, and model specs.',
                '5 小时与 7 天共享配额池进度（含双色时间刻度）、耗尽预测、模型扣额倍率说明、多账号状态与零日新模型参数。',
            ),
        },
        {
            tabId: 'settings',
            icon: ABOUT_ICON.settings,
            titleHtml: tRegHtml('nav.settings', undefined, register),
            descriptionHtml: tBiHtml(
                'Paper · Ink · Light · Dark + colorblind-safe print patterns, Plain/Developer language toggle, overlay enhancer setup, Global Rules editor, and local storage cleanup.',
                '宣纸 · 松烟 · 亮色 · 暗色与色觉友好纹理、通俗/开发者术语切换、悬浮增强启动器、全局规则编辑器与本地存储清理。',
            ),
        },
    ];
}

const ACK_PROJECTS_CATALOG = `dimitr-io/antigravity-desktop-context\thttps://github.com/dimitr-io/antigravity-desktop-context\tAUX_PANE workflow, dot-matrix & /context report ideas.\tAUX_PANE、点阵视图与 /context 报告灵感。
benedictusrey/Antigravity-Monitor\thttps://github.com/benedictusrey/Antigravity-Monitor\tQuota visualization reference.\t配额可视化参考。
elviscjn-cjn/antigravity-context-viewer\thttps://github.com/elviscjn-cjn/antigravity-context-viewer\tDesktop telemetry UX & turn/cache visualization.\t桌面端遥测交互与轮次/缓存可视化思路。
yuhuan-dev/antigravity-usage-monitor\thttps://github.com/yuhuan-dev/antigravity-usage-monitor\tZero-dep Sidecar & Lock to Main Agent concept.\t零依赖 Sidecar 与锁定主会话思路。
ahmetdotsh/agy-context\thttps://github.com/ahmetdotsh/agy-context\tDual-cap clarity, bar/matrix toggle & ETag ideas.\t双上限标注、条形/点阵切换与 ETag 灵感。
arthurcavallari/antigravity-context-monitor\thttps://github.com/arthurcavallari/antigravity-context-monitor\tLargest-items inspection & custom-* isolation.\t最大占用项排查与自定义模型隔离思路。
Lumidarin/agy-capsule\thttps://github.com/Lumidarin/agy-capsule\tCompact desktop capsule & composer ring inspiration.\t桌面胶囊与输入框悬浮环设计启发。
evenluo/agy-pulse\thttps://github.com/evenluo/agy-pulse\tMulti-period activity pulse heatmap inspiration.\t多周期活动热力图设计启发。
jule-x/antigravity-context-monitor\thttps://github.com/jule-x/antigravity-context-monitor\tCold/Partial/Warm cache classification & +Δ diagnostics.\t冷启动/部分/热缓存分类与净增量诊断思路。
bocai991/antigravity-quota-meter\thttps://github.com/bocai991/antigravity-quota-meter\tAUX_PANE + SIDEBAR mounting & quota runway.\t双入口挂载与配额续航预测思路。
@gitstq (PR #78)\thttps://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/78\tImplemented the Settings editor for viewing, locating and saving ~/.gemini/GEMINI.md in the App and IDE.\t实现了 App 与 IDE 的全局规则编辑器，可在设置中查看、定位和保存 ~/.gemini/GEMINI.md。
@GHTGXL (Issue #79)\thttps://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/79\tReported repeated Windows Sidecar out-of-memory crashes on a 2,500+ step conversation and an EBUSY update failure, with logs and suggested fixes.\t报告 Windows 上超过 2,500 步的会话触发 Sidecar 循环内存溢出及更新时的 EBUSY 错误，提供了日志和修复建议。`;

export function buildAboutTabContent(version = resolveRuntimeVersion(), options?: AboutTabOptions): string {
    const register: CopyRegister = options?.copyRegister ?? getCopyRegister();
    const cards = getFeatureCards(register);
    const normalizedVersion = typeof version === 'string' && version.trim() ? version.trim() : resolveRuntimeVersion();
    const versionTag = normalizedVersion.startsWith('v') ? normalizedVersion : `v${normalizedVersion}`;
    const { pillHtml } = buildUpdateStatusPillHtml(normalizedVersion, options?.updateStatus, 'about');

    const hero = `
    <header class="about-hero">
        <div class="about-hero-heading">
            <h2 class="about-hero-title">${tBiHtml('Antigravity Context Window Monitor', 'Antigravity 上下文窗口监控')}</h2>
            <span class="about-version-pill">${esc(versionTag)}</span>
            ${pillHtml}
            <button type="button" class="about-action-btn" data-navigate-tab="updates">${tBiHtml('Version & Updates', '版本与更新')}</button>
        </div>
        <p class="about-hero-subtitle">${tBiHtml(
        'Open-source read-only context, quota, parallel team, and request monitor for Antigravity IDE and Antigravity App.',
        '开源只读上下文、配额、并行多智能体与请求监控工具，支持 Antigravity IDE 与 Antigravity App。',
    )}</p>
        <div class="about-platform-chips" role="group" aria-label="${esc(tBi('Supported platforms', '支持的平台'))}">
            <span class="about-platform-chip about-platform-active" role="status" aria-label="${esc(tBi('Antigravity IDE: actively supported', 'Antigravity IDE：已支持'))}"${aboutRichTipAttrs('about-platform-ide', 'Antigravity IDE (VSIX)', 'Antigravity IDE（VSIX 扩展）', 'Standard VSIX extension with status bar and full 7-tab webview dashboard.', '标准 VSIX 扩展，提供底部状态栏监控与完整 7 标签面板。')}><span>${tBiHtml('Antigravity IDE', 'Antigravity IDE')}</span></span>
            <span class="about-platform-chip about-platform-active" role="status" aria-label="${esc(tBi('Antigravity App (Desktop 2.0+ Sidecar): actively supported', 'Antigravity App（桌面版 2.0+ 侧边插件）：已支持'))}"${aboutRichTipAttrs('about-platform-app', 'Antigravity App (Sidecar)', 'Antigravity App（侧边插件）', 'Official zero-patch Sidecar plugin (AUX_PANE + SIDEBAR + optional floating overlays).', '官方零魔改侧边插件，支持辅助栏、主侧栏与可选悬浮增强条。')}><span>${tBiHtml('Antigravity App (Desktop 2.0+ Sidecar)', 'Antigravity App（桌面版 2.0+ Sidecar）')}</span></span>
            <span class="about-platform-chip" role="status" aria-label="${esc(tBi('SDK: runtime plugin not supported', 'SDK：不支持运行时插件'))}"${aboutRichTipAttrs('about-platform-sdk', 'SDK (Not Supported)', 'SDK（暂不支持）', 'Programmatic SDK integrations have no monitor UI host.', 'SDK 属程序化接口产品线，无监控面板宿主。')}><span>SDK</span></span>
            <span class="about-platform-chip" role="status" aria-label="${esc(tBi('CLI: optional read-only statusLine & local CLI usage logs', 'CLI：支持可选只读终端状态行与本地 CLI 用量日志'))}"${aboutRichTipAttrs('about-platform-cli', 'CLI (Logs & Optional statusLine)', 'CLI（历史日志与可选终端状态行）', 'No standalone CLI UI plugin; Usage & Cost reads local CLI usage logs and bundles an opt-in read-only agy statusLine script.', '无独立 CLI 面板插件；「用量与费用」可读取本地 CLI 用量日志，并提供可选只读 agy statusLine 脚本。')}><span>CLI</span></span>
        </div>
        <p class="about-platform-note">${tBiHtml(
        'Supports Antigravity IDE (VSIX), Antigravity App (official Sidecar), and local CLI usage logs + opt-in read-only agy statusLine.',
        '支持 Antigravity IDE（VSIX）、Antigravity App（官方侧边插件），以及本地 CLI 用量日志与可选只读终端状态行。',
    )}</p>
    </header>`;

    const agentPromptSection = `
    <section class="about-section" data-about-agent-prompt="true">
        <h3 class="about-section-title">${ICON.copy} <span>${tBiHtml('One-Sentence AI Agent Install & Upgrade Prompt', '给任意 AI 智能体的一句话安装 / 升级提示词')}</span></h3>
        <div class="about-info-box">
            <p>${tBiHtml(
                'Paste this prompt into any AI coding agent to install or upgrade safely via official SHA-256 verified GitHub Releases without restarting your active session:',
                '复制以下一句话发送给任意 AI 编程智能体，即可通过 SHA-256 校验从 GitHub Releases 安全安装或升级（不中断当前会话）：',
            )}</p>
            <code class="about-agent-prompt-code" id="aboutAgentsOneLinerCode">${tBiHtml(AGENTS_INSTALL_PROMPT_EN, AGENTS_INSTALL_PROMPT_ZH)}</code>
            <div>
                <button type="button" class="about-action-btn" data-action="copyAgentsInstallPrompt" data-copy-en="${esc(AGENTS_INSTALL_PROMPT_EN)}" data-copy-zh="${esc(AGENTS_INSTALL_PROMPT_ZH)}">${ICON.copy} <span>${tBiHtml('Copy One-Sentence Prompt', '复制一句话提示词')}</span></button>
            </div>
        </div>
    </section>`;

    const cardItems = cards.map(c => `
        <button type="button" class="about-card" data-navigate-tab="${c.tabId}">
            <span class="about-card-icon">${c.icon}</span>
            <span class="about-card-body">
                <span class="about-card-title">${c.titleHtml}</span>
                <span class="about-card-desc">${c.descriptionHtml}</span>
            </span>
            <svg class="about-card-arrow" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path fill="currentColor" d="M4.646 1.646a.5.5 0 0 1 .708 0l6 6a.5.5 0 0 1 0 .708l-6 6a.5.5 0 0 1-.708-.708L10.293 8 4.646 2.354a.5.5 0 0 1 0-.708"/></svg>
        </button>`).join('');

    const nav = `
    <section class="about-section">
        <h3 class="about-section-title">${ABOUT_ICON.grid} <span>${tBiHtml('7-Tab Feature Navigation', '7 标签功能导航')}</span></h3>
        <div class="about-cards">${cardItems}</div>
    </section>`;

    const compliance = `
    <section class="about-section" data-about-compliance="true">
        <h3 class="about-section-title">${ABOUT_ICON.shieldCheck} <span>${tBiHtml('Architecture & Technical Boundaries', '架构与技术边界')}</span></h3>
        <div class="about-info-box about-info-compat">
            <p>${tBiHtml(
        'Zero host binary or app.asar modification; zero runtime npm dependencies; strictly read-only loopback telemetry; zero network interception, zero OAuth credential extraction, zero automatic prompt injection, and zero external telemetry upload.',
        '零宿主二进制或 app.asar 修改、零运行时外部 npm 依赖、严格本机回环只读遥测；零网络代理拦截、不提取 OAuth 凭据、不自动向对话注入文本、不向外网上传任何遥测数据。',
    )}</p>
            <p>${tBiHtml(
        `Runtime version ${versionTag} (resolved from single-source manifest). Optional floating overlays mount read-only Shadow DOM widgets only when the user explicitly launches with a local debugging port.`,
        `当前运行时版本 ${versionTag}（来自单一事实源清单）。可选窗口浮条与输入框进度环仅在用户显式开启本地调试端口时挂载只读 Shadow DOM 组件。`,
    )}</p>
            <a class="about-github-link" data-action="openExternalUrl" data-url="https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor" href="https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor" target="_blank" rel="noopener noreferrer">${ICON.externalLink} <span>${tBiHtml('GitHub Repository (MIT)', 'GitHub 开源仓库（MIT）')}</span></a>
        </div>
    </section>`;

    const ackItems = ACK_PROJECTS_CATALOG.split('\n').map(line => {
        const [label, href, en, zh] = line.split('\t');
        return `<li class="about-ack-item"><a class="about-ack-link" data-action="openExternalUrl" data-url="${esc(href)}" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a> — <span class="about-ack-desc">${tBiHtml(en, zh)}</span></li>`;
    }).join('');

    const acknowledgments = `
    <section class="about-section about-acks">
        <h3 class="about-section-title">${ABOUT_ICON.heart} <span>${tBiHtml('Acknowledgments', '致谢')}</span></h3>
        <div class="about-info-box about-info-acks">
            <p>${tBiHtml(
        'Thanks to the Antigravity community for implementation work, bug reports and design ideas.',
        '感谢 Antigravity 社区贡献代码、反馈问题并分享设计思路。',
    )}</p>
            <ul class="about-ack-list">${ackItems}</ul>
        </div>
    </section>`;

    const disclaimer = `
    <section class="about-section about-section-disclaimer">
        <h3 class="about-section-title">${ABOUT_ICON.alert} <span>${tBiHtml('Disclaimer', '免责声明')}</span></h3>
        <div class="about-info-box about-info-disclaimer">
            <p><strong class="about-disclaimer-lead">${tBiHtml(
        'Unofficial community project, not affiliated with or endorsed by Google.',
        '非官方社区开源项目，与 Google 无任何关联或官方背书。',
    )}</strong> ${tBiHtml(
        'Metrics come from local internal telemetry interfaces and represent best-effort approximations. USD API reference costs do not represent actual subscription billing.',
        '指标来自本地内部遥测接口，均为尽力计算的近似值；USD API 参考费用不代表实际订阅账单。',
    )}</p>
            <p><strong>${tBiHtml('Context Window Limitation:', '上下文窗口限制：')}</strong> ${tBiHtml(
        'Gemini 4 Neon, Carbon, Argon, and Hydrogen (incl. Extra High tiers) and Orchestrator Neon/Carbon/Argon use platform compaction limits (e.g. 512K) that may sit below the native model ceiling.',
        'Gemini 4 Neon、Carbon、Argon 与 Hydrogen（含 Extra High 档位）及 Orchestrator Neon/Carbon/Argon 存在平台自动压缩上限（如 512K），可能低于原生窗口上限。',
    )}</p>
        </div>
    </section>`;

    return `<div class="about-page">${hero}${agentPromptSection}${nav}${compliance}${acknowledgments}${disclaimer}</div>`;
}

// ─── Styles ──────────────────────────────────────────────────────────────────

export function getAboutTabStyles(): string {
    return `
/* ═══ About Tab (Studio Telemetry Ledger) ════════════════════════════════════ */

.about-page {
    max-width: 820px;
    display: flex;
    flex-direction: column;
    gap: 20px;
    padding-top: 6px;
    min-width: 0;
}

/* Hero */
.about-hero {
    text-align: start;
    padding: 4px 0 8px;
    min-width: 0;
}

.about-hero-heading {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 8px 10px;
    margin-bottom: 8px;
}

.about-hero-title {
    margin: 0;
    color: var(--ed-ink);
    font-size: 1.5rem;
    font-weight: 550;
    line-height: 1.24;
    letter-spacing: -0.02em;
    min-width: 0;
}

.about-version-pill {
    display: inline-flex;
    align-items: center;
    padding: 2px 8px;
    border-radius: var(--ed-radius-pill);
    font-family: var(--ed-mono);
    font-size: 11.5px;
    font-weight: 600;
    line-height: 1.4;
    background: var(--ed-surface-well);
    color: var(--ed-ink-secondary);
    border: 1px solid var(--ed-border);
    font-variant-numeric: tabular-nums lining-nums;
}

.about-hero-subtitle {
    font-size: 0.875rem;
    color: var(--ed-ink-secondary);
    margin: 0;
    max-width: 65ch;
    line-height: 1.54;
}

/* Platform chips */
.about-platform-chips {
    display: flex;
    align-items: center;
    justify-content: flex-start;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 14px;
}

.about-platform-chip {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 3px 10px;
    border-radius: var(--ed-radius-pill);
    font-size: 12px;
    font-weight: 550;
    border: 1px solid var(--ed-border);
    color: var(--ed-ink-muted);
    background: var(--ed-surface-well);
    opacity: 1;
}

.about-platform-chip svg {
    flex-shrink: 0;
}

.about-platform-active {
    border-color: var(--ed-accent-border);
    color: var(--ed-accent);
    background: var(--ed-accent-tint);
    font-weight: 600;
}

.about-platform-note {
    font-size: 12px;
    color: var(--ed-ink-muted);
    margin: 10px 0 0;
    text-align: start;
    max-width: 65ch;
    line-height: 1.5;
}

/* Section */
.about-section {
    padding: 0;
    min-width: 0;
}

.about-section-title {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 0.9375rem;
    font-weight: 600;
    letter-spacing: -0.012em;
    line-height: 1.35;
    color: var(--ed-ink);
    margin: 0 0 10px;
    text-transform: none;
}

.about-section-title svg {
    width: 16px;
    height: 16px;
    color: var(--ed-accent);
    flex-shrink: 0;
}

.about-section-disclaimer .about-section-title svg {
    color: var(--ed-danger);
}

/* Feature Navigation Cards (2-column responsive L1 grid) */
.about-cards {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr));
    gap: 10px;
}

.about-card {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    padding: 12px 14px;
    border-radius: var(--ed-radius-md);
    border: 1px solid var(--ed-border);
    background: var(--ed-surface);
    cursor: pointer;
    text-align: left;
    font: inherit;
    color: var(--ed-ink);
    min-width: 0;
    transition: background var(--ed-dur-fast) var(--ed-ease),
        border-color var(--ed-dur-fast) var(--ed-ease),
        transform 100ms var(--ed-ease);
}

@media (hover: hover) {
    .about-card:hover {
        border-color: var(--ed-accent-border);
        background: var(--ed-surface-hover);
    }
}

.about-card:active {
    transform: scale(0.99);
}

.about-card:focus-visible {
    outline: 2px solid var(--ed-accent);
    outline-offset: 2px;
}

.about-card-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 30px;
    height: 30px;
    flex-shrink: 0;
    border-radius: var(--ed-radius-sm);
    background: var(--ed-surface-well);
    color: var(--ed-accent);
    border: 1px solid var(--ed-border);
}

.about-card-icon svg,
.about-card-icon .icon {
    width: 16px;
    height: 16px;
}

.about-card-body {
    flex: 1;
    min-width: 0;
}

.about-card-title {
    display: block;
    font-size: 0.875rem;
    font-weight: 600;
    line-height: 1.38;
    color: var(--ed-ink);
    margin-bottom: 3px;
}

.about-card-desc {
    display: block;
    font-size: 12px;
    color: var(--ed-ink-secondary);
    line-height: 1.5;
    overflow-wrap: anywhere;
}

body[data-lang="both"] .about-card-desc {
    display: block;
    -webkit-line-clamp: unset;
    overflow: visible;
}

body[data-lang="both"] .about-card-desc .bi-en {
    display: block;
}

body[data-lang="both"] .about-card-desc .bi-sep {
    display: none;
}

body[data-lang="both"] .about-card-desc .bi-zh {
    display: block;
    margin-top: 4px;
    font-size: 11.5px;
    line-height: 1.48;
    color: var(--ed-ink-muted);
}

.about-card-arrow {
    flex-shrink: 0;
    margin-top: 2px;
    color: var(--ed-ink-muted);
    transition: transform var(--ed-dur-fast) var(--ed-ease), color var(--ed-dur-fast) var(--ed-ease);
}

@media (hover: hover) {
    .about-card:hover .about-card-arrow {
        color: var(--ed-accent);
        transform: translateX(2px);
    }
}

/* Info panels (clean L1 cards, zero 3px colored left borders) */
.about-info-box {
    padding: 14px 16px;
    border-radius: var(--ed-radius-md);
    font-size: 0.8125rem;
    line-height: 1.56;
    color: var(--ed-ink-secondary);
    border: 1px solid var(--ed-border);
    background: var(--ed-surface);
    min-width: 0;
}

.about-info-box p {
    margin: 0 0 10px;
    max-width: 72ch;
}

.about-info-box p:last-child {
    margin-bottom: 0;
}

.about-info-box strong {
    color: var(--ed-ink);
    font-weight: 600;
}

.about-disclaimer-lead {
    color: var(--ed-danger);
}

/* Secondary GitHub Repository action button */
.about-github-link {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    margin-top: 10px;
    height: 32px;
    padding: 0 12px;
    border-radius: var(--ed-radius-sm);
    background: var(--ed-surface);
    border: 1px solid var(--ed-control-border);
    color: var(--ed-ink);
    font-size: 12.5px;
    font-weight: 550;
    text-decoration: none;
    transition: background var(--ed-dur-fast) var(--ed-ease),
        border-color var(--ed-dur-fast) var(--ed-ease),
        color var(--ed-dur-fast) var(--ed-ease);
}

@media (hover: hover) {
    .about-github-link:hover {
        background: var(--ed-surface-hover);
        border-color: var(--ed-ink-muted);
        color: var(--ed-ink);
    }
}

.about-github-link:focus-visible {
    outline: 2px solid var(--ed-accent);
    outline-offset: 2px;
}

.about-github-link .icon {
    width: 13px;
    height: 13px;
    color: var(--ed-accent);
    flex-shrink: 0;
}

/* Open-source community acknowledgments list */
.about-ack-list {
    list-style: none;
    margin: 10px 0 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 7px;
}

.about-ack-item {
    font-size: 12px;
    line-height: 1.52;
    color: var(--ed-ink-secondary);
    overflow-wrap: anywhere;
    min-width: 0;
}

.about-ack-link {
    color: var(--ed-accent);
    font-weight: 550;
    text-decoration: underline;
    text-underline-offset: 2px;
    overflow-wrap: anywhere;
}

@media (hover: hover) {
    .about-ack-link:hover {
        color: var(--ed-accent-hover);
    }
}

.about-ack-link:focus-visible {
    outline: 2px solid var(--ed-accent);
    outline-offset: 2px;
    border-radius: 2px;
}

.about-agent-prompt-code {
    display: block;
    margin: 8px 0 10px;
    padding: 9px 11px;
    border: 1px solid var(--ed-border);
    border-radius: var(--ed-radius-sm);
    background: var(--ed-cli-bg, var(--ed-surface-well));
    color: var(--ed-ink);
    font-family: var(--ed-mono);
    font-size: 11.5px;
    line-height: 1.48;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
}

@media (prefers-reduced-motion: reduce) {
    .about-card,
    .about-card-arrow,
    .about-github-link {
        transition: none;
    }
}
`;
}
