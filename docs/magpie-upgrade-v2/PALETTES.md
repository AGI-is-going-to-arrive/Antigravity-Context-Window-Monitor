# Palettes · 配色方案

[English](#english) · [中文](#中文) · [JSON](#json)

## English

Open **+** or **Plugins → Context Monitor** in the App, or press `Cmd+Alt+M` / `Ctrl+Alt+M` in the IDE. Go to **Settings → Appearance & Language → Palette**. The standalone page has no editor.

### Try a palette

Without saved preferences, App and IDE start with **02 Pop** on **Light**, even on a dark host. System high contrast temporarily overrides the selection.

1. Search by number or name and select a palette to preview it. Each of the **36 presets** has a light and a dark version. Check **Applied** for the current choice.
2. **Live preview** uses sample readings. Try **Warning** or **No data**. The inner ring shows context used. The outer ring shows quota used for **5 h** or **Weekly**, while the quota bars show how much is left. Use **Expand** to compare light and dark outside high contrast.
3. Choose **Apply** to switch or **Cancel** to keep your current palette. **Default 02 → Apply** restores Pop without changing the theme or deleting saved palettes. For a white background, set **Theme → Light**. For Neon, search for **35** and choose **Apply**.

Before switching languages, **Apply** any pending palette changes (**Save & apply** for edits) or choose **Cancel** to discard them.

With **Follow Antigravity**, choose **Light / Dark** or **Paper / Ink** to match the host. You can also keep one theme fixed. Paper and Ink keep their print backgrounds and adapt data colors. **Add chart patterns** uses a dedicated series palette.

**Advanced → High contrast preview** offers **Follow system**, **Simulate light high contrast** and **Simulate dark high contrast**. Simulation affects only the sample, including its expanded view. System high contrast or forced colors take priority and disable simulation. Your theme and palette return when the system override ends.

### Edit and keep a copy

Choose **Advanced → Edit light** or **Edit dark**. This selects the side to edit without changing the host theme. Pick a role, then a swatch or a `#RRGGBB` value. **Swap → Swap colors** exchanges two roles on that side. **Swap light & dark data colors** exchanges the data colors across both sides, keeping their backgrounds, text and alerts. **Undo** steps back. **Reset color** and **Reset both** return one role or both sides to the palette you opened.

**Raw → Shown** explains color changes. Auto contrast keeps text, focus outlines and charts legible against their backgrounds. Status and alert colors are locked. Where available, **Use shown color** copies the adjusted value into the draft.

| Goal | Action |
| --- | --- |
| Keep a draft without switching | Use **Save to my palettes** for a preset or import, or **Save a copy** for a custom palette. **Save** replaces an edited, inactive custom palette after confirmation. |
| Use your edits now | **Save & apply** creates a named copy or asks before replacing a custom palette. To keep the active version unchanged, save a copy. Presets are read-only. |
| Manage **My palettes** | Finish or discard edits before **Rename** or **Delete**. Apply another palette before deleting the active one. **Cancel** discards pending edits. It leaves completed saves intact. |

**Export** includes the current draft and its name. Check the name before sharing. **Import** opens an unsaved draft. If the file is rejected, check the [single-palette JSON rules](#json). If the name is taken, choose a new one when saving.

### Where changes appear

App and IDE share confirmed changes only when they use the same local state file and shards. Allow time for the other panel to refresh. The App HUD, optional CDP overlays and IDE hover charts can color their own graphics. The native IDE status item supports one foreground when the background is known and contrast is sufficient. The host controls its background. The CLI status line is independent.

If another panel saved first, choose **Refresh**, then save the draft under a new name. If confirmation is missing, keep the draft and check **Applied** and **My palettes** before retrying. An older writer or unreadable state can block saving. Preserve [backups and rollback files](../architecture.md#backup). Never overwrite state or clear history to fix a palette.

## 中文

App 从侧栏 **+** 或 **Plugins → Context Monitor** 打开面板。IDE 按 `Cmd+Alt+M` 或 `Ctrl+Alt+M`。进入**设置 → 外观与语言 → 配色方案**。独立网页没有编辑入口。

### 试选配色

没有已保存的偏好时，App 和 IDE 默认使用 **02 白底彩色**和**浅色**主题，即使宿主是深色也显示白底。系统高对比度会暂时覆盖所选外观。

1. 按编号或名称搜索，点选即可预览。**36 套内置方案各有浅、深两版**，当前使用哪套看“已应用”。
2. **实时预览**用的是样例读数。可切换“预警”或“暂无数据”。内环显示上下文已用量，外环显示 5 小时或每周配额的已用量，配额条显示剩余量。未启用高对比时，点**放大**对照浅深两版。
3. 点**应用**切换，点**取消**保留已应用的方案。点**默认 02 → 应用**只恢复配色，不改变主题，也不删除自定义方案。要显示白底，请另选**主题 → 浅色**。喜欢霓虹可搜索 **35**，选中后点**应用**。

切换语言前，若有未确认的配色修改，请先点**应用**（调色后为**保存并应用**），或点**取消**放弃修改。

**跟随 Antigravity**按宿主明暗切换“浅色 / 深色”或“宣纸 / 松烟”，也可固定其中一款。宣纸和松烟保留印刷底色，按纸面调整数据色。开启**用纹理区分图表类别**后，分类图表使用专用系列色。

**专业编辑 → 高对比预览**可选“跟随系统”“模拟高对比浅色”“模拟高对比深色”。模拟只影响样例及其放大视图。系统高对比或强制色生效时优先接管，模拟选项暂时禁用。退出系统高对比或强制色后，面板恢复原主题和配色。

### 调色与保存

进入**专业编辑**，选**编辑浅色**或**编辑深色**，不影响宿主跟随。选中要改的项目，点色样或输入 `#RRGGBB`。点**互换**，选另一项再点**确认互换**，只交换这一版的两项。**互换浅深数据色**保留各自的底色、正文和告警。**撤销**退回上一步。**还原此项**或**整套还原**把单项或浅深两版恢复到打开该方案时的值。

对照**原值 → 生效**查看差异。对比度保护会调整颜色，让文字、焦点轮廓和图形在不同底色上仍能辨认。状态和告警色受保护。出现**采用生效色**时，可把调整后的颜色写入草稿。

| 想做什么 | 操作 |
| --- | --- |
| 只保存，暂不切换 | 内置或导入的草稿点**保存为我的方案**。自定义方案可**另存为副本**。修改未启用的自定义方案后，点**保存**并确认可覆盖原方案。 |
| 立即使用修改 | 点**保存并应用**，按提示命名新副本或确认覆盖自定义方案。想保留正在使用的原版就另存为副本。内置方案不能覆盖。 |
| 管理**我的方案** | 先保存或放弃修改，再**重命名**或**删除方案**。删除当前方案前先应用另一套。**取消**只放弃未保存的修改，已保存的副本仍在。 |

**导出**包含当前草稿和方案名，分享前请核对名称。**导入**只打开未保存的草稿。文件被拒时对照[单套 JSON 规则](#json)检查。若名称已被占用，保存时换个名字。

### 在哪里生效

App 和 IDE 共用同一本机状态文件及配套分片时，另一端刷新后会读到已确认的更改，可能略有延迟。App 状态条、可选 CDP 悬浮层和 IDE 悬停图表可为各自绘制的图形配色。IDE 原生状态栏仅在底色已知且对比度足够时设置整项前景色，不能分段着色或任意改底色。CLI 状态行独立。

若提示其他面板已更新，点**刷新**，再用新名称另存草稿。未收到确认时先保留草稿，核对“已应用”和“我的方案”再重试。旧版仍在写入或状态无法读取时可能无法保存。请保留[备份和回退文件](../zh/architecture.md#backup)，不要为修复配色覆盖状态或清空历史。

## JSON

One palette per file. Only the five fields below are included. No account, paths, sessions, usage, library IDs or other preferences are exported.

每份文件只含一套方案，字段仅限以下五项。导出不附带账号、路径、会话、用量、方案库内部编号或其他偏好。

```json
{
  "v": 1,
  "name": "Ocean 01",
  "base": "neon",
  "light": { "meter": "#12618C" },
  "dark": { "meter": "#78D9FA" }
}
```

| [Format](../../src/core/palette-profile.ts) | English | 中文 |
| --- | --- | --- |
| UTF-8 | Up to 8 KiB, no BOM. All five fields required. No duplicate or extra keys, arrays or escapes outside the name. | 最多 8 KiB，无 BOM。五项必填。不接受重复键、多余字段、数组或名称以外的转义。 |
| `v` · `base` | Use the literal number `1` and a built-in ID such as `neon`. | 版本写数字 `1`。基底填内置方案标识，如 `neon`。 |
| `name` | 1–32 UTF-16 units. Letters, numbers, spaces, `_` and `-` only. Include a letter or number. No surrounding spaces, invisible characters, `__proto__`, `prototype` or `constructor`. | 1–32 个 UTF-16 码元。限文字、数字、普通空格、`_` 和 `-`，至少含一个文字或数字。禁用首尾空格、隐形字符及 `__proto__`、`prototype`、`constructor`。 |
| My palettes · 我的方案 | Up to 32 entries and 64 KiB for the whole profile. Save under a unique name. Preset names and IDs are reserved. Case, compatibility forms and repeated spaces may count as the same name. | 最多 32 套，配色设置合计不超过 64 KiB。保存时避开内置名称、标识和已有名称。大小写、全半角或连续空格不同仍可能重名。 |
| `light` · `dark` | Each object contains only overrides in `#RRGGBB`. Use `{}` to inherit. The editable keys are listed below. | 两侧都要写对象，只填改过的 `#RRGGBB` 色值，`{}` 沿用基底。仅可使用下列键。 |

- **Text and surfaces · 文字与表面**　`bg` `paper` `pane` `ink` `sub` `muted` `line`
- **Readings and actions · 读数与操作**　`highlight` `accent` `soft` `focus`
- **Usage, quotas and rings · 占用、配额与圆环**　`meter` `short` `week` `track` `ring` `inner` `outer`
- **Requests and context mix · 请求趋势与上下文构成**　`bar` `selected` `c0` `c1` `c2` `c3` `c4` `c5` `c6` `stripe`

`ring` and `inner` follow `meter` unless overridden. Setting `outer` overrides both quota periods.

`ring` 和 `inner` 默认跟随 `meter`。`outer` 默认跟随所选配额周期，指定后两种周期共用该色。
