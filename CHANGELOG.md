# Changelog / 变更日志

[1.18.4 and earlier · 历史记录与早期 v2 草案](docs/CHANGELOG_ARCHIVE.md)

## [2.0.0]

[GitHub Releases](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/releases) lists published versions and dates. 正式发布版本与日期以 GitHub Releases 为准。

[English](docs/releases/2.0.0.md#english) · [中文](docs/releases/2.0.0.md#中文) · [Upgrade and rollback](docs/architecture.md#backup) · [升级与回退](docs/zh/architecture.md#backup)

- **App and IDE** share seven tabs. Trace a time range from Overview to Requests or Sessions, compare context history with a call, and inspect the daily ledger separately. Local history can span accounts.
- **Storage** separates the state file from history shards, combines idle timestamp updates ([#94](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/94)) and reads eligible live SQLite databases in place ([#95](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/95)). Keep the state file and the entire `telemetry-v2/` directory together.
- **Display** adds a privacy shield, 36 palettes and custom colors. App panels pause independently. IDE status readings follow the selected conversation. App overlays prioritize current metrics when space is tight.

<a id="200-中文"></a>

### 中文

- **App 和 IDE** 共用七个标签。可从概览按时段查看请求或会话，从上下文历史定位一次请求，并单独核对每日账本。本机历史可能覆盖多个账号。
- **存储**将历史分片保存，合并空闲时的时间戳更新（#94），对符合条件的活动 SQLite 库直接只读查询（#95）。请一起保留状态文件和完整的 `telemetry-v2/` 目录。
- **显示**新增隐私盾牌、36 套配色和自定义颜色。App 两个面板可独立暂停。IDE 状态栏跟随所选会话。App 悬浮层空间不足时优先保留当前读数。

## [1.18.5] - 2026-12-09

[English](docs/releases/1.18.5.md) · [中文](docs/releases/1.18.5.md#中文)

- **#90** Remote-SSH overlay actions and focus via CDP binding · Remote-SSH 悬浮层操作与焦点回执。
- **#91** Optional panel hover cards with on-demand help · 可关闭自动悬停，保留按需帮助。
- **#92** Session compaction counts in Overview and the optional Composer Ring · 概览和可选输入框圆环显示会话压缩次数。
