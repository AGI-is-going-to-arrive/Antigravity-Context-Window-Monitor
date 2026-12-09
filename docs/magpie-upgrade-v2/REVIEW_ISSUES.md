# 双模型评审问题索引：首轮 63 项

首轮 7 份独立评审合计 249 条观察，按同一根因合并为 63 项。下表沿用原台账的严重性和发现方：P0 / P1 / P2 为 **35 / 21 / 7**；双组分别发现 49 项，另有 Gemini 独立发现 9 项、Codex 独立发现 5 项。不是把重复发现计作两次修复。

**证据边界：**第二会话的 `MASTER_ISSUE_LEDGER.md` 第 2 节列出原始映射；`final-verify-gemini.md` 第 7 节记载该组当时将 63 项标为关闭。下表给出当时问题、设计修订或验收预期，**不是**独立的 R25 签字、实现完成声明或三平台实测报告。后续反例（D01–D16 等）不重新编号为首轮问题，也不能因为首轮已关闭就不再检查。位置均指本目录；`CC`、`TOS`、`XP` 是测试计划里的用例标识，不代表已跑过。

| 原编号 | 级别 | 发现方 | 问题 → 修订或应验收的行为 | 查阅位置 |
|---|---|---|---|---|
| ISS-001 | P0 | 双组 | 只拆工作区仍会留下庞大的全局状态；把六类全局负载也迁出，写前检查控制文件的实际编码字节数。 | [CC-01](TEST_TOS_CROSSPLATFORM_PLAN.md#L92) |
| ISS-002 | P0 | 双组 | 直接升高状态格式版本会破坏旧宿主读写；保留 `version: 1`，新旧宿主并存时按字段合并设置。 | [架构 §2.1：旧写入方](ARCHITECTURE_DEV_SPEC.md#L192) |
| ISS-003 | P0 | Codex | 旧活动、检查点、远端地址和错误记录可能携带原文；迁移必须先清扫再写，包括能被 v1 读回的回滚包。 | [架构 §2.1：迁移清扫](ARCHITECTURE_DEV_SPEC.md#L164) |
| ISS-004 | P0 | 双组 | 固定会话及调用数量上限会截断历史；按代分片、分页建索引，并逐会话核对原有调用与计数字段。 | [CC-01](TEST_TOS_CROSSPLATFORM_PLAN.md#L92) |
| ISS-005 | P0 | 双组 | 迁移或午夜归档途中断电可能提前推进游标；先检查磁盘、刷盘并确认清单发布，保留完整上代，再确认归档。 | [CC-07](TEST_TOS_CROSSPLATFORM_PLAN.md#L98) |
| ISS-006 | P0 | 双组 | 多写入方按最后更新时间覆盖会丢调用；在有效锁下核对并合并身份，Windows 共享冲突需有限重试。 | [架构 §2.1：调用合并](ARCHITECTURE_DEV_SPEC.md#L181)、[CC-06](TEST_TOS_CROSSPLATFORM_PLAN.md#L97) |
| ISS-007 | P0 | 双组 | 只阻断 Memento 写入，旧键还会被回读；限定回退读写，在线不物理清扫，由满足排他条件的离线流程处理。 | [架构 §2.2](ARCHITECTURE_DEV_SPEC.md#L222) |
| ISS-008 | P1 | 双组 | 仅凭锁龄清理会移除仍在初始化的写入方；校验所有者与进程身份，身份不明的空锁应延后处理。 | [CC-05](TEST_TOS_CROSSPLATFORM_PLAN.md#L96) |
| ISS-009 | P1 | 双组 | 按路径前缀回收会误删活跃临时工作区；区分失联和已删除，用删除标记阻止旧写入重新创建记录。 | [架构 §2.1：工作区标记](ARCHITECTURE_DEV_SPEC.md#L201) |
| ISS-010 | P1 | Codex | 切换工作区后，旧异步结果可能写入新窗口；同时核验窗口与工作区代号，丢弃过期回调。 | [CC-02](TEST_TOS_CROSSPLATFORM_PLAN.md#L93) |
| ISS-011 | P1 | 双组 | 可变引用、值变回原样和遥测防抖会吞掉设置更新；冻结输入输出、按代比较摘要并分设写入期限。 | [CC-04](TEST_TOS_CROSSPLATFORM_PLAN.md#L95) |
| ISS-012 | P2 | 双组 | 将重复日志等同于每轮重复克隆、或引用错误符号会误导优化；分开验证空闲轮询与实际刷新，按真实调用方定位。 | [CC-47](TEST_TOS_CROSSPLATFORM_PLAN.md#L173)、[架构 §8.1](ARCHITECTURE_DEV_SPEC.md#L1448) |
| ISS-013 | P0 | Gemini | 只查旧父子关系表会漏掉成员；发现可用 schema，并读取会话摘要的父会话字段。 | [CC-25](TEST_TOS_CROSSPLATFORM_PLAN.md#L131) |
| ISS-014 | P0 | 双组 | 在线库使用不可变模式会漏 WAL 中已提交的行，共享临时副本还会留下原文；分级只读、私有快照、检测中途变更并清理。 | [TOS-07](TEST_TOS_CROSSPLATFORM_PLAN.md#L76) |
| ISS-015 | P0 | 双组 | UNC 与特殊字符的文件 URI、Node 20 缺少原生 SQLite 都会破坏读取；验证路径编码和能力降级，不静态依赖该模块。 | [XP-05 / XP-06](TEST_TOS_CROSSPLATFORM_PLAN.md#L213) |
| ISS-016 | P0 | Gemini | 端口开放不等于 Sidecar 健康；先验证套接字归属，再探测健康响应，无法确认归属时不误报。 | [CC-48](TEST_TOS_CROSSPLATFORM_PLAN.md#L174) |
| ISS-017 | P1 | 双组 | 退出的成员可能仍显示工作中，清理成员目录也可能抹掉历史费用；分离运行态、谱系和有证据的历史归集。 | [测试计划：谱系与费用](TEST_TOS_CROSSPLATFORM_PLAN.md#L127) |
| ISS-018 | P1 | 双组 | 多窗口和被动快照导致相同 RPC 重复工作；共享轮询租约、区分人机活跃与后台快照，并按结构化原因退避。 | [TOS-10](TEST_TOS_CROSSPLATFORM_PLAN.md#L79) |
| ISS-019 | P1 | Codex | 首装失败回滚和并发配置写入可能留下半安装；按事务安装、保留同期用户设置，远程发行资产缺失校验和时拒绝继续。 | [TOS-09](TEST_TOS_CROSSPLATFORM_PLAN.md#L78) |
| ISS-020 | P1 | 双组 | Windows 的本地化桌面、短路径和已驻留的托盘实例会使命令失效；验证桌面定位、真实路径、编码和不重启的提示。 | [架构 §7.7：Windows](ARCHITECTURE_DEV_SPEC.md#L1441) |
| ISS-021 | P1 | 双组 | Linux 沙箱配置根、短命挂载点、窗口标识和缺失字体不能按普通桌面处理；分包型发现并验证 Wayland 与字体回退。 | [架构 §7.7：Linux](ARCHITECTURE_DEV_SPEC.md#L1442)、[XP 用例](TEST_TOS_CROSSPLATFORM_PLAN.md#L224) |
| ISS-022 | P0 | Gemini | 检视器可能显示敏感配置，打码不能依赖用户开关；只返回六字段配置摘要，标题、元数据和正文均须在分页前脱敏。 | [TOS-06b](TEST_TOS_CROSSPLATFORM_PLAN.md#L75) |
| ISS-023 | P0 | 双组 | 使用错误的桥接身份或丢失成员目标会跨窗口串接；分别验证服务端绑定的窗口、主体和当代成员句柄。 | [TOS-08](TEST_TOS_CROSSPLATFORM_PLAN.md#L77)、[架构 §7.2](ARCHITECTURE_DEV_SPEC.md#L1412) |
| ISS-024 | P0 | 双组 | 视觉模糊仍保留原字符串；切换隐私模式时重绘输出并清除抽屉，保护导出、CSV、路径和标识。 | [PRD §2.3](PRD.md#L77)、[TOS-12](TEST_TOS_CROSSPLATFORM_PLAN.md#L81) |
| ISS-025 | P1 | 双组 | 外部样式脚本令离线预览失效，动态 HTML 会误解释外部文本；原型自包含，动态内容按文本或经过转义输出。 | [架构 §1.1](ARCHITECTURE_DEV_SPEC.md#L13)、[TOS-11](TEST_TOS_CROSSPLATFORM_PLAN.md#L80) |
| ISS-026 | P1 | 双组 | CDP 黑名单易漏方法，导入备份也不能视为本机同意；按允许名单限制操作，授权设置不能由导入自动开启。 | [TOS-05](TEST_TOS_CROSSPLATFORM_PLAN.md#L73)、[TOS-09](TEST_TOS_CROSSPLATFORM_PLAN.md#L78) |
| ISS-027 | P2 | 双组 | 粗略文本匹配混淆宿主和辅助启动器；守卫需识别操作对象，正确处理 Shadow DOM 纹理和样本总数，不作法律保证。 | [TOS-01 / 02](TEST_TOS_CROSSPLATFORM_PLAN.md#L69)、[README：证据分级](README.md#L5) |
| ISS-028 | P0 | 双组 | 硬切长 JSONL 记录会破坏语法和多字节字符；分块维持词法状态，处理未完行、旋转、编码和读取预算。 | [架构 §3.2.A](ARCHITECTURE_DEV_SPEC.md#L426) |
| ISS-029 | P1 | Gemini | 禁止所有符号链接或直接按路径求和都会错算技能；限制授权根、按真实路径去重，分清目录索引与已加载正文。 | [CC-19](TEST_TOS_CROSSPLATFORM_PLAN.md#L120)、[CC-21](TEST_TOS_CROSSPLATFORM_PLAN.md#L122) |
| ISS-030 | P2 | Gemini | 只数纯文本会遗漏多媒体输入；以数量和 MIME 类型作有标签的估算，不保存媒体内容或地址。 | [架构 §3.2：媒体元数据](ARCHITECTURE_DEV_SPEC.md#L434) |
| ISS-031 | P0 | Gemini | 混合成员的日志共用一个回退栈会相互截断；先凭证据分流，无法唯一判定归属时不猜测。 | [CC-16](TEST_TOS_CROSSPLATFORM_PLAN.md#L117) |
| ISS-032 | P0 | 双组 | 同一步重试不是一律回退，无效索引和重复扫描还会拖慢处理；保留有意义的调用、跳过无效索引并验证线性复杂度。 | [CC-16](TEST_TOS_CROSSPLATFORM_PLAN.md#L117) |
| ISS-033 | P0 | 双组 | 零权重、压缩后的基线和残缺日志会使分区溢出或产生 NaN；约束实测总量、显式处理未知值与剩余量。 | [架构 §3.3](ARCHITECTURE_DEV_SPEC.md#L577) |
| ISS-034 | P0 | Codex | 把按字节分摊的估算标作精确会误导；总量和分区分别标来源，只有分子分母都有实测证据才给对应精确标签。 | [PRD §2.4](PRD.md#L92)、[CC-19](TEST_TOS_CROSSPLATFORM_PLAN.md#L120) |
| ISS-035 | P0 | 双组 | 超过 100% 时方格数量会变，低占比矩形可能不可读；固定 400 格、保留溢出指示并验零值及窄屏可操作性。 | [架构 §3.4](ARCHITECTURE_DEV_SPEC.md#L594)、[CC-20](TEST_TOS_CROSSPLATFORM_PLAN.md#L121) |
| ISS-036 | P0 | 双组 | 缓存复用、前缀保留和净省费共用一个百分比会误算；分开分母、处理未知调用，区分不同供应商和写入时长的费率。 | [PRD §4.2](PRD.md#L133)、[CC-09–11](TEST_TOS_CROSSPLATFORM_PLAN.md#L105) |
| ISS-037 | P0 | 双组 | 瀑布重复累计并行耗时、给零时长分宽度、吞吐单位错位；区分重叠与估算，按同一时间单位计算速度。 | [CC-24](TEST_TOS_CROSSPLATFORM_PLAN.md#L125) |
| ISS-038 | P0 | 双组 | 新装空态、未知价格或模型容量会产生假零和不可能的节省建议；无证据不给价格，模拟裁剪受实际容量约束。 | [CC-00](TEST_TOS_CROSSPLATFORM_PLAN.md#L91)、[PRD §5.6](PRD.md#L302) |
| ISS-039 | P1 | 双组 | 将不同账号或窗口的曲线混合、用平台段外推会误报耗尽；按序列键隔离样本，对斜率、未来交点和时钟失效分别判定。 | [架构 §5.2](ARCHITECTURE_DEV_SPEC.md#L916) |
| ISS-040 | P1 | 双组 | 午夜时钟回拨会丢已计费调用，半小时时区和夏令时会错分桶；暂存可重试记录，并以本地日期、UTC 小时和偏移分桶。 | [架构 §5.2：午夜对账](ARCHITECTURE_DEV_SPEC.md#L928) |
| ISS-041 | P0 | 双组 | IDE 提示的命令链接可能无效，截短 Base64 会破图；使用已注册命令、已解析的颜色，并按三层预算保护完整链接。 | [架构 §7.4](ARCHITECTURE_DEV_SPEC.md#L1421) |
| ISS-042 | P2 | Gemini | 主题切换后已生成的 SVG 不会自动换色；IDE 应监听主题变化，重新生成状态栏提示。 | [架构 §7.4：主题监听](ARCHITECTURE_DEV_SPEC.md#L1428) |
| ISS-043 | P0 | 双组 | 上下文基准、当前会话和配额警示在不同表面不一致；四个 GUI 共享会话投影和阈值，区分 200K 参考线、压缩及原生上限。 | [架构 §1.2](ARCHITECTURE_DEV_SPEC.md#L35)、[CC-32](TEST_TOS_CROSSPLATFORM_PLAN.md#L143) |
| ISS-044 | P1 | 双组 | 终端状态行不能偷读 GUI 设置；仅消费 stdin 和显式选项，按终端字宽裁剪，避免拆开 CJK、emoji 或控制序列。 | [架构 §7.6](ARCHITECTURE_DEV_SPEC.md#L1435) |
| ISS-045 | P0 | 双组 | 重构漏掉 v1 的主对话锁；分开宿主焦点、锁定根和临时检视成员，提供返回主对话操作。 | [PRD §5.2](PRD.md#L195) |
| ISS-046 | P0 | 双组 | 简化路由丢弃旧标签及卡片锚点；兼容原 18 个别名和 7 个锚点，另验有数据与空态的落点。 | [架构 §6.1](ARCHITECTURE_DEV_SPEC.md#L937)、[CC-38](TEST_TOS_CROSSPLATFORM_PLAN.md#L154) |
| ISS-047 | P1 | 双组 | 重构遗漏恢复简报、交接预览、编排器拆分、高对比度、全局规则编辑和币种；逐项保留，错误态不允许空保存。 | [PRD §5.10](PRD.md#L428)、[CC-39 / 40](TEST_TOS_CROSSPLATFORM_PLAN.md#L155) |
| ISS-048 | P0 | 双组 | 360px 下后几个标签、会话选择器和成员卡片被挤压；用真实视口断点和紧凑标签，检查全部控件可见可操作。 | [架构 §6.1：窄栏](ARCHITECTURE_DEV_SPEC.md#L951) |
| ISS-049 | P2 | Gemini | 演示工具栏占去过多竖向空间，定时猜测宽度可能错过变化；窄屏收紧工具栏并观察容器实际尺寸。 | [完整原型：尺寸观察](prototype-v2-full.html#L16307) |
| ISS-050 | P0 | 双组 | 四秒刷新覆盖输入和抽屉，妨碍键盘钻取；增量更新数据、保留焦点/输入法与滚动，关闭非模态抽屉时还原焦点。 | [架构 §6.2](ARCHITECTURE_DEV_SPEC.md#L953) |
| ISS-051 | P1 | 双组 | 浮条目标、数据包和环尺寸互不对应；绑定正确宿主，限制完整信封字节，验四档双环及无 CDP 的原生顶栏。 | [CC-41 / 42](TEST_TOS_CROSSPLATFORM_PLAN.md#L162)、[CC-44](TEST_TOS_CROSSPLATFORM_PLAN.md#L165) |
| ISS-052 | P0 | Gemini | 配额趋势 SVG 属性缺引号会吞掉横轴文字；不能只看图框，应验证实际渲染的三个轴标签。 | [CC-38](TEST_TOS_CROSSPLATFORM_PLAN.md#L154) |
| ISS-053 | P1 | 双组 | 请求列表、会话树以及上下文/用量/配额钻取不全；虚拟列表、排行、CSV 和图表共用筛选结果，对照逐模块能力矩阵。 | [CC-37](TEST_TOS_CROSSPLATFORM_PLAN.md#L153)、[PRD §8](PRD.md#L815) |
| ISS-054 | P1 | 双组 | 拆 `activity-panel` 时仍有调用方和样式引用；按阶段保留旧视图，在替代者就绪的同一变更里切换，并核对构建池。 | [架构 §8.1](ARCHITECTURE_DEV_SPEC.md#L1448) |
| ISS-055 | P1 | 双组 | 压缩节余被重复入账，中间包也可能超限；按实际产物字节逐阶段核算，把报告、打包与分发校验串成失败即停的流程。 | [架构 §8.1](ARCHITECTURE_DEV_SPEC.md#L1448)、[测试计划 §5.1](TEST_TOS_CROSSPLATFORM_PLAN.md#L279) |
| ISS-056 | P0 | 双组 | 调色板合格不等于实际控件合格；四主题及纹理开关共八态，分别测正文、边界、标记及交互状态。 | [CC-49](TEST_TOS_CROSSPLATFORM_PLAN.md#L180) |
| ISS-057 | P0 | 双组 | 同一颜色或纹理在不同图表指代不同含义；统一 7+1 分区和图例，两个原型使用同一套纹理及自动主题规则。 | [架构 §6.4](ARCHITECTURE_DEV_SPEC.md#L1166)、[CC-39](TEST_TOS_CROSSPLATFORM_PLAN.md#L155) |
| ISS-058 | P1 | 双组 | 纸墨主题中仍有投影、渐变和缩放失真的图柱；限定无阴影平面、线宽和图形间距，跨明暗切换时禁用过渡。 | [CC-50 / 51](TEST_TOS_CROSSPLATFORM_PLAN.md#L181)、[CC-55](TEST_TOS_CROSSPLATFORM_PLAN.md#L186) |
| ISS-059 | P2 | 双组 | 说明按钮太小、文字难读，小部件高度和外层样式影响嵌入；验触控面积、语言选择状态以及宽窄两档内容高度。 | [CC-38](TEST_TOS_CROSSPLATFORM_PLAN.md#L154)、[README：微件预览](README.md#L91) |
| ISS-060 | P0 | 双组 | 把 token/s 称为“字/秒”且默认文案暴露术语；中文通俗态用“词元/秒”，按语域检查实际可见文字与无障碍标签。 | [CC-52](TEST_TOS_CROSSPLATFORM_PLAN.md#L183) |
| ISS-061 | P0 | 双组 | 英文界面夹杂中文，两个原型词典不一致；统一 56 键中英双语域词典，验自动/双语模式和切换后残留。 | [PRD §7.4](PRD.md#L750)、[CC-53](TEST_TOS_CROSSPLATFORM_PLAN.md#L184) |
| ISS-062 | P0 | 双组 | 结论横幅不能直接行动，说明卡只能点击且状态失真；六个数据页都要有与数据对应的操作，支持键盘和本地化双层解释。 | [CC-54](TEST_TOS_CROSSPLATFORM_PLAN.md#L185) |
| ISS-063 | P2 | Codex | “颜色越深越活跃”不适用于暗色，日期和星期缩写也有歧义；用不依赖明暗的活跃程度图例、可读星期及对应语言标点。 | [PRD §5.7](PRD.md#L341)、[CC-53](TEST_TOS_CROSSPLATFORM_PLAN.md#L184) |
