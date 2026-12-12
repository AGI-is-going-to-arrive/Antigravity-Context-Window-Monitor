# Changelog / 变更日志

> [1.18.4 and earlier · 历史记录与早期 v2 草案](docs/CHANGELOG_ARCHIVE.md)

## [2.0.0] - Unreleased / 未发布

### English

- App and IDE share seven tabs, topbar About and three detail drawers. Overview separates the current window from recorded usage. Follow a time slice or model to Requests, filter Sessions by project and model, or open a request from Context history.
- Inspect input, output, cache reads and writes, timing samples and partial API cost estimates. Requests keeps its virtualized table, CSV export and five-stage waterfall. Sessions adds a searchable list, project grouping and expandable activity analysis. Context separates current composition from per-request estimates.
- Bound local panels show cleaned session titles and project names by default. Use the shield for strict aliases. Accounts and full paths stay masked by default. **Appearance & Language** offers host-following or fixed themes, patterns and hover help.
- Retains Swarm inspection, cache pricing, ten currencies, quota estimates, Nano Banana 3, optional overlays, native HUD, IDE hover and stdin-only CLI. Keep local `telemetry-v2/` shards with their state file across upgrades.

[Current design and checks](docs/magpie-upgrade-v2/USAGE-REDESIGN.md) · [Earlier v2 draft](docs/releases/2.0.0.md)

<a id="200-中文"></a>

### 中文

- App 与 IDE 共用七个标签、顶栏关于和三类详情抽屉。概览分开展示当前窗口与已记录用量。可从时段或模型查请求，按项目和模型找会话，或从上下文历史查看单次请求。
- 请求保留虚拟列表、CSV 导出和五段耗时瀑布图，区分输入、输出、缓存读写、计时样本及部分计价。会话支持搜索、项目分组和展开活动分析。上下文分别展示当前构成与逐次占用估算。
- 已绑定的本机面板默认显示清理后的会话标题和项目短名。顶栏盾牌切换严格别名，账号与完整路径默认打码。可在**外观与语言**选择跟随宿主或固定主题、纹理与悬停帮助。
- 保留 Swarm 检查、缓存计价、十币种、配额估算、Nano Banana 3、可选悬浮层、原生 HUD、IDE 悬停卡及只读标准输入的 CLI 状态行。升级时一并保留 `telemetry-v2/` 分片与状态文件。

[本轮设计与验收](docs/magpie-upgrade-v2/USAGE-REDESIGN.md) · [早期 v2 草案](docs/releases/2.0.0.md#中文)

## [1.18.5] - 2026-12-09

[English](docs/releases/1.18.5.md) · [中文](docs/releases/1.18.5.md#中文)

- **#90** Remote-SSH overlay actions and focus via CDP binding · Remote-SSH 悬浮层操作与焦点回执。
- **#91** Optional panel hover cards with on-demand help · 可关闭自动悬停，保留按需帮助。
- **#92** Session compaction counts in Overview and the optional Composer Ring · 概览和可选输入框圆环显示会话压缩次数。
