// ─── About Tab Content Builder ───────────────────────────────────────────────
// Streamlined About utility view: single-source version, update checks, 7-tab
// navigation, objective compliance summary, community credits, and disclaimer.

import { resolveRuntimeVersion } from './core/version';
import { getCopyRegister, tBi, tRegHtml, type CopyRegister } from './i18n-core';
import { buildUpdateStatusPillHtml, getSettingsTabStyles, type UpdateStatusView } from './webview-settings-tab';
import { ICON } from './webview-icons';
import { esc, richTipBiAttrs as aboutRichTipAttrs, tBiHtml } from './webview-helpers';

export interface AboutTabOptions {
    surface?: 'ide' | 'app-sidecar' | 'app';
    updateStatus?: UpdateStatusView | null;
    now?: number;
    copyRegister?: CopyRegister;
}

const AGENTS_INSTALL_PROMPT_EN =
    'Read AGENTS.md in https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor and install/upgrade Antigravity Context Monitor for my Antigravity App.';
const AGENTS_INSTALL_PROMPT_ZH =
    '请阅读 https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor 中的 AGENTS.md，为我的 Antigravity App 安装或升级 Antigravity Context Monitor。';

function getFeatureRows(register: CopyRegister): string {
    const tech = register === 'technical';
    const rows = [
        ['overview', tech ? 'Compare compaction and native limits, inspect helpers or copy a handoff.'
            : 'Check space, auto-summary history and quota. Inspect helpers or copy a handoff.',
            tech ? '对照压缩上限和原生窗口，查看并行助手或复制交接提示词。' : '查看剩余空间、自动整理记录、配额和并行助手，复制交接提示词。'],
        ['requests', tech ? 'Compare TTFT, Decode, E2E and cache reads. Inspect retries and failures.'
            : 'Per-request analytics separate long waits, successful retries and failures.',
            tech ? '对比首字延迟、解码、E2E 和缓存读取，核对重试与失败。' : '逐次请求分析可区分等待较久、重试后成功和最终失败。'],
        ['sessions', 'Browse conversation & parallel helper trees, tools and active time.',
            '查看会话与并行助手层级树、工具记录和活动时长。'],
        ['context', (tech ? 'Check token usage, the active limit and the current breakdown.'
            : 'Check remaining space and explore the map or grid.')
            + ' Select a point on the per-request estimate chart, then choose “View request”.',
            (tech ? '查看词元占用、当前上限和分类构成。' : '查看剩余空间，用地图或方格看当前构成。')
            + '在逐次请求占用估算图中选中一点，再点「查看请求」。'],
        ['usage', 'Compare daily usage and cost estimates. Edit prices or export a date range.',
            '比较每天的用量和估算费用，编辑单价或按日期范围导出。'],
        ['quotas', 'Compare 5-hour and weekly limits, reset times and estimates. Check account credits.',
            '对照 5 小时和每周配额、重置时间与估值，查看账号积分。'],
        ['settings', 'Choose a theme and language. Set up alerts, optional overlays or global rules.',
            '选择主题和语言，设置提醒、可选悬浮层或全局规则。'],
    ] as const;
    return rows.map(([tab, en, zh]) => `
        <button type="button" class="about-card" data-navigate-tab="${tab}">
            <span class="about-card-title">${tRegHtml(`nav.${tab}`, undefined, register)}</span>
            <span class="about-card-desc">${tBiHtml(en, zh)}</span>
        </button>`).join('');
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
        'Open Context Monitor from Plugins in the App or from the IDE status bar.',
        '在 App 的「插件」中打开 Context Monitor，或从 IDE 底部状态栏进入。',
    )}</p>
        <div class="about-platform-chips" role="group" aria-label="${esc(tBi('Supported platforms', '支持的平台'))}">
            <span class="about-platform-chip about-platform-active" role="status" aria-label="${esc(tBi('Antigravity IDE: actively supported', 'Antigravity IDE：已支持'))}"${aboutRichTipAttrs('about-platform-ide', 'Antigravity IDE (VSIX)', 'Antigravity IDE（VSIX 扩展）', 'Standard VSIX extension with status bar and full 7-tab webview dashboard.', '标准 VSIX 扩展，提供底部状态栏监控与完整 7 标签面板。')}><span>${tBiHtml('Antigravity IDE', 'Antigravity IDE')}</span></span>
            <span class="about-platform-chip about-platform-active" role="status" aria-label="${esc(tBi('Antigravity App (Desktop 2.0+ Sidecar): actively supported', 'Antigravity App（桌面版 2.0+ 侧边插件）：已支持'))}"${aboutRichTipAttrs('about-platform-app', 'Antigravity App (Sidecar)', 'Antigravity App（侧边插件）', 'Community plugin using the official Sidecar API (AUX_PANE + SIDEBAR). Overlays are optional.', '通过官方 Sidecar 接口提供辅助栏、主侧栏与可选悬浮层。')}><span>${tBiHtml('Antigravity App (Desktop 2.0+ Sidecar)', 'Antigravity App（桌面版 2.0+ Sidecar）')}</span></span>
            <span class="about-platform-chip" role="status" aria-label="${esc(tBi('SDK: runtime plugin not supported', 'SDK：不支持运行时插件'))}"${aboutRichTipAttrs('about-platform-sdk', 'SDK (Not Supported)', 'SDK（暂不支持）', 'Programmatic SDK integrations have no monitor UI host.', 'SDK 属程序化接口产品线，无监控面板宿主。')}><span>SDK</span></span>
            <span class="about-platform-chip" role="status" aria-label="${esc(tBi('CLI: optional read-only statusLine & local CLI usage logs', 'CLI：支持可选只读终端状态行与本地 CLI 用量日志'))}"${aboutRichTipAttrs('about-platform-cli', 'CLI (Logs & Optional statusLine)', 'CLI（历史日志与可选终端状态行）', 'No standalone CLI UI plugin; Usage & Cost reads local CLI usage logs and bundles an opt-in read-only agy statusLine script.', '无独立 CLI 面板插件；「用量与费用」可读取本地 CLI 用量日志，并提供可选只读 agy statusLine 脚本。')}><span>CLI</span></span>
        </div>
        <p class="about-platform-note">${tBiHtml(
        'CLI supports local usage logs and an optional read-only agy statusLine. The SDK has no panel.',
        'CLI 支持本地用量日志和可选只读终端状态行。SDK 不提供面板。',
    )}</p>
    </header>`;

    const agentPromptSection = `
    <section class="about-section" data-about-agent-prompt="true">
        <h3 class="about-section-title">${ICON.copy} <span>${tBiHtml('Install or upgrade with an AI agent', '通过 AI 智能体安装或升级')}</span></h3>
        <div class="about-info-box">
            <p>${tBiHtml(
                'Send the prompt to your agent to install the App plugin from GitHub Releases with SHA-256 verification. Copying alone changes nothing.',
                '把下方提示词发给智能体，可从 GitHub Releases 安装 App 插件并校验 SHA-256。仅复制不会安装。',
            )}</p>
            <code class="about-agent-prompt-code" id="aboutAgentsOneLinerCode">${tBiHtml(AGENTS_INSTALL_PROMPT_EN, AGENTS_INSTALL_PROMPT_ZH)}</code>
            <div>
                <button type="button" class="about-action-btn" data-action="copyAgentsInstallPrompt" data-copy-en="${esc(AGENTS_INSTALL_PROMPT_EN)}" data-copy-zh="${esc(AGENTS_INSTALL_PROMPT_ZH)}">${ICON.copy} <span>${tBiHtml('Copy One-Sentence Prompt', '复制一句话提示词')}</span></button>
            </div>
        </div>
    </section>`;

    const nav = `
    <section class="about-section">
        <h3 class="about-section-title">${ICON.windows} <span>${tBiHtml('Open a view', '前往各页')}</span></h3>
        <div class="about-cards">${getFeatureRows(register)}</div>
    </section>`;

    const compliance = `
    <section class="about-section" data-about-compliance="true">
        <h3 class="about-section-title">${ICON.shield} <span>${tBiHtml('Data and permissions', '数据与权限')}</span></h3>
        <div class="about-info-box about-info-compat">
            <p>${tBiHtml(
        'Monitoring reads local data without intercepting traffic, extracting OAuth credentials, sending prompts or uploading telemetry. Updates contact GitHub. Checking quota uses the official service. Saving rules and exporting files write to disk.',
        '监控仅读取本机数据，不拦截网络、不提取 OAuth 凭据、不自动发送提示词或上传监控记录。检查更新会访问 GitHub，核对配额会访问官方服务。保存规则与导出文件会写入磁盘。',
    )}</p>
            <p>${tBiHtml(
        'No runtime npm dependencies or host binary changes, including app.asar. Optional window overlays require a local debugging port. Links open externally.',
        '无需外部 npm 运行时依赖，不修改宿主程序或 app.asar。可选窗口悬浮层需开启本机调试端口。链接将在外部打开。',
    )}</p>
            <a class="about-github-link" data-action="openExternalUrl" data-url="https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor" href="https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor" target="_blank" rel="noopener noreferrer">${ICON.externalLink} <span>${tBiHtml('GitHub Repository (MIT)', 'GitHub 开源仓库（MIT）')}</span></a>
        </div>
    </section>`;

    const ackItems = ACK_PROJECTS_CATALOG.split('\n').map(line => {
        const [label, href, en, zh] = line.split('\t');
        return `<li class="about-ack-item"><a class="about-ack-link" data-action="openExternalUrl" data-url="${esc(href)}" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a> — <span class="about-ack-desc">${tBiHtml(en, zh)}</span></li>`;
    }).join('');

    const acknowledgments = `
    <details class="about-section about-acks usage-fold" id="aboutCredits">
        <summary>${ICON.heart} <span>${tBiHtml('Acknowledgments', '致谢')}</span></summary>
        <div class="about-info-box about-info-acks">
            <p>${tBiHtml(
        'Thanks to the Antigravity community for implementation work, bug reports and design ideas.',
        '感谢 Antigravity 社区贡献代码、反馈问题并分享设计思路。',
    )}</p>
            <ul class="about-ack-list">${ackItems}</ul>
        </div>
    </details>`;

    const disclaimer = `
    <section class="about-section about-section-disclaimer">
        <h3 class="about-section-title">${ICON.shield} <span>${tBiHtml('Disclaimer', '免责声明')}</span></h3>
        <div class="about-info-box about-info-disclaimer">
            <p><strong class="about-disclaimer-lead">${tBiHtml(
        'Unofficial community project, not affiliated with or endorsed by Google.',
        '非官方社区开源项目，与 Google 无任何关联或官方背书。',
    )}</strong> ${tBiHtml(
        'Estimates use priced records and USD API rates. See your provider for the actual bill.',
        '费用按可计价记录和美元（USD）API 单价估算，实际账单以服务商为准。',
    )}</p>
            <p><strong>${tBiHtml('Context Window Limitation:', '上下文窗口限制：')}</strong> ${tBiHtml(
        'Gemini 4 Neon, Carbon, Argon and Hydrogen (including Extra High) and Orchestrator Neon/Carbon/Argon may have a 512K summary guide below model capacity. The app decides when to summarize.',
        'Gemini 4 Neon、Carbon、Argon、Hydrogen（含 Extra High）及 Orchestrator Neon/Carbon/Argon 的自动整理参考线可能为 512K，低于模型总容量。实际整理时机由应用决定。',
    )}</p>
        </div>
    </section>`;

    return `<div class="about-page">${hero}${nav}${compliance}${disclaimer}${agentPromptSection}${acknowledgments}</div>`;
}

// ─── Styles ──────────────────────────────────────────────────────────────────

export function getAboutTabStyles(): string {
    // The two utility views share the same stylesheet slot in the panel shell.
    return `${getSettingsTabStyles()}
.about-page {
    display: flex;
    flex-direction: column;
    color: var(--ed-ink);
    overflow-wrap: anywhere;
    line-height: 1.5;
}
#tab-about :is(.about-hero,.about-section) { min-width: 0; }
#tab-about .about-hero, #aboutCredits { grid-column: 1 / -1; }
.about-hero-heading, .about-platform-chips, .about-section-title, .about-github-link {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px 12px;
}
.about-hero-title { font-size: 1.25rem; margin: 0; }
.about-version-pill { color: var(--ed-highlight); font-size: 1.25rem; font-weight: 700; }
.about-hero-heading .about-action-btn { margin-inline-start: auto; }
.about-hero-subtitle, .about-platform-note, .about-info-box p { margin: 6px 0; max-width: 75ch; }
.about-platform-chips { margin-top: 12px; }
.about-platform-chip, .about-platform-note, .about-ack-desc, .about-card-desc {
    color: var(--ed-ink-secondary);
    font-size: .8125rem;
}
.about-platform-active { font-weight: 600; }
.about-section-title { font-size: 1rem; margin: 0; }
.about-section-title svg { width: 16px; height: 16px; }
#tab-about .about-info-box { padding: 0; border: 0; background: transparent; }
#tab-about .about-cards {
    display: flex;
    flex-direction: column;
    gap: 0;
    margin-top: 8px;
    border-bottom: 1px solid var(--ed-border);
}
#tab-about .about-card {
    display: grid;
    grid-template-columns: minmax(100px,22%) 1fr 10px;
    gap: 12px;
    align-items: center;
    min-height: 44px;
    padding: 10px 6px;
    border: 0;
    border-top: 1px solid var(--ed-border);
    border-radius: 0;
    background: transparent;
    text-align: start;
    font: inherit;
    color: inherit;
    cursor: pointer;
}
.about-card-title { font-weight: 600; }
.about-card::after {
    content: '';
    width: 6px;
    height: 6px;
    border: solid currentColor;
    border-width: 1.5px 1.5px 0 0;
    transform: rotate(45deg);
}
#tab-about .about-card:is(:hover,:focus-visible) { background: var(--ed-soft); }
#tab-about :is(button,a,summary):focus-visible { outline: 2px solid var(--ed-focus); outline-offset: 1px; }
.about-agent-prompt-code {
    display: block;
    background: var(--ed-surface-well);
    margin-block: 8px;
    padding: 10px;
    white-space: pre-wrap;
    font-size: .8125rem;
}
.about-github-link, .about-ack-link { color: var(--ed-accent-text); text-decoration: underline; text-underline-offset: .2em; }
.about-github-link { width: fit-content; max-width: 100%; min-height: 32px; }
.about-ack-list { margin: 0; padding-inline-start: 18px; }
.about-ack-item { padding-block: 5px; }
@media(max-width: 560px) {
    #tab-about .about-card { grid-template-columns: 1fr 10px; gap: 3px 8px; }
    .about-card-desc { grid-column: 1; }
    .about-card::after { grid-area: 1 / 2 / 3; }
    .about-hero-heading .about-action-btn { margin-inline-start: 0; }
}
`;
}
