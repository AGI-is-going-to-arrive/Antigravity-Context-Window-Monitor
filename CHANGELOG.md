# Changelog / 变更日志

> [1.18.4 and earlier · 历史记录与早期 v2 草案](docs/CHANGELOG_ARCHIVE.md)

## [2.0.0] - Unreleased / 未发布

### English

- App and IDE share seven tabs, topbar About and three detail drawers. Overview separates the current window from recorded usage. Follow a time slice or model to Requests, filter Sessions by project and model, or open a request from Context history.
- Inspect input, output, cache reads and writes, timing samples and partial API cost estimates. Requests keeps its virtualized table, CSV export and five-stage waterfall. Sessions adds a searchable list, project grouping and expandable activity analysis. Context separates current composition from per-request estimates.
- Bound local panels show cleaned session titles and project names by default. Use the shield for strict aliases. Accounts and full paths stay masked by default.
- **Less disk activity (#94).** App and IDE skip redundant saves while idle but still record new calls and quota changes. After a restart, reconnecting the same account keeps recorded calls and costs visible in summaries. A delayed timestamp update cannot undo a newer quota reading, account switch or removal from the other panel.
- **IDE status bar.** Switching conversations or inspecting a teammate no longer carries over the previous session’s readings. Today’s cost stays separate. The latest call uses the selected speed mode: decode or end-to-end.
- **App overlays.** With many Swarm members, the top bar and composer ring popovers now prioritize model, context, speed, cache, cost and quota readings over the member list. When details are trimmed, the popovers keep reported zeros and don’t infer idle status or active and total member counts from missing data. Fixed creation of Windows CDP shortcuts on the desktop and Start menu.
- **Panel settings.** Pause either App panel independently. Both remember the language selected in the top bar. Currency and rate controls follow the displayed amounts. If another panel switches currencies during an edit, the draft stays with its original currency. Switch back to retry or press Esc to discard.
- **Colors.** New panels default to **02 Pop** on **Light**, even on dark hosts. Saved choices are preserved, and high contrast takes priority. In **Settings → Appearance & Language → [Palette](docs/magpie-upgrade-v2/PALETTES.md#english)**, preview a preset and choose **Apply**, or use **Advanced → Save & apply** for custom colors. Set **Theme** separately.
- Retains Swarm inspection, cache pricing, ten currencies, quota estimates, Nano Banana 3, optional overlays, native HUD, IDE hover and stdin-only CLI. Keep local `telemetry-v2/` shards with their state file across upgrades.

[Current design and checks](docs/magpie-upgrade-v2/USAGE-REDESIGN.md) · [Earlier v2 draft](docs/releases/2.0.0.md)

<a id="200-中文"></a>

### 中文

- App 与 IDE 共用七个标签、顶栏关于和三类详情抽屉。概览分开展示当前窗口与已记录用量。可从时段或模型查请求，按项目和模型找会话，或从上下文历史查看单次请求。
- 请求保留虚拟列表、CSV 导出和五段耗时瀑布图，区分输入、输出、缓存读写、计时样本及部分计价。会话支持搜索、项目分组和展开活动分析。上下文分别展示当前构成与逐次占用估算。
- 已绑定的本机面板默认显示清理后的会话标题和项目短名。顶栏盾牌切换严格别名，账号与完整路径默认打码。
- **减少磁盘写入（#94）。** App 和 IDE 空闲时跳过重复保存，仍记录新请求和配额变化。重启后重新连接同一账号，汇总中仍可看到已记录的请求和费用。延迟更新的时间戳不会再覆盖另一端的新配额、账号切换或移除操作。
- **IDE 状态栏。** 切换会话或查看其他成员时，不再沿用上一会话的读数。今日费用单独显示。最近一次调用的速度按所选模式显示，可选解码速度或端到端速度。
- **App 悬浮层。** Swarm 成员较多时，顶栏和输入框圆环的弹窗优先保留模型、上下文、速度、缓存、费用和配额读数，再展示成员明细。精简显示时保留已上报的零值，不根据缺失信息推断空闲状态、活跃人数或成员总数。修复了 Windows 桌面和开始菜单的 CDP 启动器快捷方式创建问题。
- **面板设置。** App 的两个面板可以分别暂停，都会记住顶栏选择的语言。币种和汇率控件随金额同步更新。编辑汇率时若另一面板切换币种，草稿仍绑定原币种，可切回重试或按 Esc 放弃。
- **配色。** 未设置时默认使用 **02 白底彩色**和**浅色**主题，即使宿主为深色也显示白底。保留已保存的选择，高对比度优先。在**设置 → 外观与语言 → [配色方案](docs/magpie-upgrade-v2/PALETTES.md#中文)**点选预览，再点**应用**；也可在**专业编辑**中自定义颜色，点**保存并应用**。明暗在**主题**中单独设置。
- 保留 Swarm 检查、缓存计价、十币种、配额估算、Nano Banana 3、可选悬浮层、原生 HUD、IDE 悬停卡及只读标准输入的 CLI 状态行。升级时一并保留 `telemetry-v2/` 分片与状态文件。

[本轮设计与验收](docs/magpie-upgrade-v2/USAGE-REDESIGN.md) · [早期 v2 草案](docs/releases/2.0.0.md#中文)

## [1.18.5] - 2026-12-09

[English](docs/releases/1.18.5.md) · [中文](docs/releases/1.18.5.md#中文)

- **#90** Remote-SSH overlay actions and focus via CDP binding · Remote-SSH 悬浮层操作与焦点回执。
- **#91** Optional panel hover cards with on-demand help · 可关闭自动悬停，保留按需帮助。
- **#92** Session compaction counts in Overview and the optional Composer Ring · 概览和可选输入框圆环显示会话压缩次数。
