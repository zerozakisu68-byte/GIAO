# GIAO DESIGN.md

> **Mercedes-AMG F1 遥测台 × Apple Pro 暗色桌面设计规范**（v0.7 · Dark-Only）。  
> 源码位于 `apps/desktop`（Electron 35 + React 18 + Tailwind CSS 4 + zustand + lucide-react）。

---

## 产品定位

GIAO 是面向原神玩家的**本地桌面圣遗物管理 / 扫描 / 配装优化器**。默认中文（`zh-CN`），支持中英实时切换。  
核心气质：**高密度、冷静、精确、零噪声**——以物理级炭黑/钛灰金属分层建立空间纵深，以单一的 Petronas 青 (`#00d2be`) 标定当前焦点与主操作，保留足够空间给数据表、伤害对比与副词条分布。

| 页面 | 内容 | 设计重点 |
|---|---|---|
| 仪表盘 | 存档指挥坞、遥测 KPI、部位/套装分布与树脂刻度仪 | 去框化命令坞、`SpotlightSurface` 遥测带、刻度校准条 |
| 优化器 | 左栏 Pro 检验器、4 步工作流分段、团队 Buff 台与结果矩阵 | 连续一体化左栏（仅 `1px` 内分隔）、唯一主优化 CTA |
| 圣遗物 | 高密网格 / 1000px 自适应表格、体检、双层 RV 进度条 | 零卡片位移/零错峰、微光沿描边、清晰的副词条滚珠数 |
| 角色 | 角色装备总览、武器库与编辑弹窗 | 全宽指挥抬头、`.studio-element-wash` 抬升态、5 件套 `1px` 细线圣遗物矩阵、`.studio-inspector-strip` 精密参数条 |
| 扫描器 | OCR 屏幕扫描、抓包导入、GOOD 导入与 Diff 合并工作台 | 12 列双工工作台、`PrecisionSelect` 精密下拉、无框下划线对比标签、`divide-y` 差异核对行 |
| 数据库 | 多存档槽位指挥条、版本快照时间轴与测试包维护 | 连贯槽位行动条、激活顶沿青光带、`divide-y` 时间轴节点列表与高危弹窗隔离 |
| 投资对比 | 命座阶梯、金数预算精算与替换队友对比弹窗 | 元素光抬头折射、`PrecisionSelect` 精密控件、基建×乘区面板条与 5 件套细线配装矩阵 |

---

## 颜色与材质（Dark-Only）

### 六级炭黑钛金属表面

| Token | 色值 | 用途 |
|---|---|---|
| `--giao-canvas` | `#07090b` | 窗口底层画布 |
| `--giao-input` | `#0b0e11` | 凹槽输入框、主伤害遥测读数井、分段底座 |
| `--giao-panel` | `#0d1013` | 哑光工具区、队友列底面、分段轨道外围 |
| `--giao-sidebar` | `#111316`（毛玻璃 `rgb(17 19 22 / 0.78)`） | **仅限侧栏轨与顶栏**使用 `backdrop-filter: blur(24px) saturate(1.4)` |
| `--giao-card` | `#171c21` | 枪灰主卡片、弹窗、浮层（配顶部 `1px` 微弱银光沿） |
| `--giao-card-hover` | `#1f262d` | AMG 车身炭蓝悬停抬升态 |
| `--giao-hairline` | `rgb(142 156 168 / 0.16)` | 1px 半透明钢银细线（`-strong`: `0.30`） |

### 一色一义语义表

| 语义 | Token / 色值 | 严格约束 |
|---|---|---|
| 正文 / 次文 / 钢银标签 | `#e6ecf2` / `#c3ccd6` / `#8e9ca8` | 钢银标签与卡片底对比度 ≥ 5.6:1；禁止 `< 400` 细字重 |
| **主操作 / 选中态 / 激活指示** | `--giao-primary: #00d2be`（hover `#2ee6d3`，ink `#050607` `600`） | 每视图至多 1 个实心 Petronas 青主按钮；选态 `rgb(0 210 190 / 0.14)` + 青边 |
| 拉丝银强调 | `--giao-silver: #d4dce6` | 图标、金属线、暴击属性标亮、顶部光刃后段 |
| 信息 / 可点链接 | `--giao-accent: #64cfd9` | 冰钛青信息徽标与可点链接，不与主选态混淆 |
| 成功 / 正向收益 | `--giao-positive: #3ddc97` | `+X%` 增益、合并完成、已应用；与 Petronas 青拉开色相 |
| 警告 / 提示 | `--giao-warning: #ff9f0a` | 只用于「需要用户注意或处理」：警示横幅、风险操作、异常数据、待确认项。等级、主词条、基准数值、理论上限一律用钛银或正文白，星级用 `giao-rarity-*`（083） |
| 危险 / 负向差值 | `--giao-negative: #ff453a` | `-X%` 亏损、删除确认、红锁；淡红底 `bg-giao-negative/10–25` + 描边 `/30–40` |
| 危险 · 实心按钮悬停 | `--giao-negative-hover: #d93228` | 只做压深不做提亮：白字对比 4.73:1（提亮到 `#ff6961` 会降到 2.82:1）（100） |
| 危险 · 淡红底上的文字 | `--giao-negative-soft: #ff9f99` | 错误提示条、淡红按钮的文字，`negative/12` 底上 7.7:1；行内图标悬停用 `negative` 本色（100） |
| 弹窗遮罩 | `--giao-scrim: rgb(2 3 4 / 0.72)` | 只由 `.giao-modal-backdrop` 类上色，弹窗遮罩元素不得再写 `bg-*`（100） |
| 五星稀有度 / 圣遗物 `CV ≥ 50` | `--giao-rarity-5: #facc15` / `--giao-cv-elite: #fde047` | 五星图标与神装圣遗物（`CV ≥ 50`）保持香槟金，绝不染青；4★ `--giao-rarity-4`，3★ `--giao-rarity-3` |
| 特殊反应（月感电 / 月绽放 / 星导 / 星扩散） | `--giao-react-<反应>` / `-wash` / `-soft` | 游戏内反应色，是身份不是状态：描边用本色 `/50`，填充用 `-wash/10–25`，文字用 `-soft`；月结晶用正文白（100） |

> **禁止事项**：不再维护或扩展浅色主题；毛玻璃禁止用于列表卡片、表格或弹窗内容区；所有 `prefers-reduced-transparency` / `prefers-contrast` 环境自动回退为实体 `#111316`。

### 080 钛金属材质层（`.giao-material`）

除**工作台概览**以外的所有页面（`<main data-page>` 非 `dashboard` 时带 `.giao-material`）和所有弹窗面板（`.giao-modal-panel`）统一使用这一层。**工作台页面内容与侧栏保持 0.7 原样，不受影响**；改动此层时要确认工作台内容区截图与改动前一致。

- **顶栏工具键（全局，含工作台）**：顶栏右侧「复制 GOOD / 导出 GOOD v3 / 自动缩放 / 语言」使用 `.giao-ghost-key` 幽灵按钮：无边框、无底色，只留图标与文字（`#9aa7b3`），悬停出现 5% 白色浅底；键盘焦点为 2px 青色描边。复制成功/失败的反馈态仍显示绿/红框。
- **配色只用语义 token（082 起全应用生效，100 起覆盖全部色板）**：组件里不得出现任何 Tailwind 原生色板类（`slate-*`、`rose-*`、`violet-*` 等全部 22 个色板），一律用 `--giao-*` token。076 的色板重映射和旧琥珀兼容桥已在 082 删除，这些类现在会显示 Tailwind 原色；`legacyColors082.test.tsx` 会拦截。选中卡片用 `ring-giao-primary`，筛选芯片用 `amg-selected-chip`，确认按钮用 `amg-primary-btn`，类型/说明徽标用中性钢银（`bg-giao-silver/7` + `border-giao-hairline-strong`），稀有度用 `giao-rarity-*`。
  - 对照表：主操作用 `amg-primary-btn`；选中用 `amg-selected-chip`；增益、更优、成功用 `text-giao-positive`（底色 `bg-giao-positive/6–12`）；提示横幅用 `bg-giao-warning/8 border-giao-warning/30`，正文中性灰；计数和类型徽标用中性钢银；文字链接用 `text-giao-accent`；次级按钮用深色键帽；输入框焦点用 `focus:border-giao-primary`；悬停边框用 `hover:border-giao-silver/50`；已启用分组用银边加 `bg-giao-silver/4`。详见 `docs/082-legacy-color-mapping-plan.md`。

| Token | 值 | 用途 |
|---|---|---|
| `--giao-line` / `--giao-line-strong` | `rgb(150 165 180 / 0.085)` / `0.15` | 材质层内细线；在作用域内覆盖 `--giao-hairline(-strong)` 与 `--color-giao-hairline(-strong)` |
| `--giao-machined` | 自上而下 `4.5% → 1.4%` 白、底部 `8%` 黑 | 卡片、面板、弹窗的机加工表面 |
| `--giao-edge` | `rgb(255 255 255 / 0.07)` | 表面顶部 `1px` 高光内沿 |
| `--giao-shadow-plate` | `0 1px 0` 黑 + `0 22px 44px -26px` 深投影 | 金属板的环境投影 |
| `--giao-key` / `--giao-key-hover` | `#1b2127 → #141a1f` | 次级按钮的机加工键帽 |
| `--giao-silver-bar` | `#5d6975 → #b9c4cf → #eef2f6` | 数据条（RV、分布条），**数据用钢银，不用青** |

- **画布**：主区底层两处冷光池（左上青 7.5%、右上银）加底部暗角，顶层 5% 颗粒噪点（`soft-light`）；降低透明度或提高对比度环境下关闭噪点。
- **青色只用于三处**：选中、主操作、当前目标。材质层内次级按钮、链接、`text-giao-accent` 改为钛银；增益统一 `--giao-positive`。
- **主按钮**：每屏一个，带高光沿与青色辉光的渐变键。选中芯片改为内描边光环，不画实边。
- **稀有度是光，不是漆**：5★ 卡片顶部 `rgb(250 204 21 / 0.30)` 香槟金反光内沿，4★ 紫色同理，不画实色顶条。
- **圣遗物卡片**：`.giao-artifact-plate`（14px 圆角金属板）+ `.giao-set-medallion`（44px 金属圆章）；主词条数值 24px / 500，去掉上下分隔线。
- **求解结果**：仅 #1 带青色顶光沿与淡青底，伤害 52px / 500；#2 起为普通金属板，伤害 34px，排名徽标灰色。
- **配装优化指令带**：结果页且优化条件收起时，「条件摘要 │ 求解状态 │ 已存方案」合为一条 `.optimizer-command-strip`；求解状态用状态圆点 + 底部 2px 进度线，计算详情移入悬停提示；条件展开或在其他步骤时恢复原布局。
- **弹窗**：遮罩 `rgb(2 3 4 / 0.72)` + `blur(6px)`，面板机加工表面 + 深投影。
- **实现约束**：对 Tailwind 工具类的改色写在 `@layer utilities` 中并用 `:where()` 降低优先级，保证 `hover:`、`ring-*` 工具类仍然生效；语义类（`amg-*`、`result-*` 等）规则写在层外。

### 098 配装优化页：一条工具栏 + 青色点缀

- **一条工具栏**：配装优化页把页面操作写进 AppShell 顶栏的 `#giao-page-toolbar` 槽位（`createPortal`），依次是队伍切换（头像组）· 自动保存状态 · 步骤分段 · 方案菜单 · 分析菜单。全局键（复制 GOOD / 导出 / 缩放 / 语言）在这一页收进「⋯」，其他页面不变。
- **左输入、右输出**：左栏从上到下是优化目标 → 当前配装 → 实时面板 → 词条优先度，整列一体、只用细线分隔；右栏只有一个主数字（`text-giao-hero` 64px），其余方案为列表。
- **青色点缀（覆盖 080 的两条旧规则，仅本页）**：
  - 选中态用 `.giao-teal-select`（青字 + 青色内描边 + 淡青底）：步骤分段、期望/暴击/未暴击。
  - 当前目标：名次标记、「推荐配装」标签、`.giao-target-plate`（青色顶沿光 + 青色底 + 外发光）、主数字背后的 `.giao-hero-glow`。
  - 关键数据：提升条、当前配装进度、词条优先度条用 `.giao-teal-bar`；圣遗物等级用青色。
  - 需要强调的次级键用 `.giao-teal-outline`（如「修改」「重新计算」）；普通次级键用 `.giao-metal-key`。
  - 实心青色按钮每屏仍然只有一个：有结果时是「应用此配装」，没有结果时是「为 X 优化圣遗物」。
- 属性增减：绿色为增、红色为减，基准是当前穿戴（实时面板）；在方案菜单里选了对比基准时改用该方案。

### 招牌视觉签名

- **顶栏青转银光刃线**：顶栏下边缘 `1px` 金属高光线，左侧 `0–72px` 为 Petronas 青 `#00d2be`，过渡至拉丝银 `rgb(212 220 230 / 0.45)` 后渐隐。
- **去框化建筑平面（Phase 1 骨相）**：用连贯炭黑平面与 `1px` 钢银细线划分信息层次，避免套娃圆角盒与卡片外侧竖条；主操作焦点与榜首方案通过整圈细青边与顶沿微弱折射确立地位。
- **元素金属光折射（`.studio-element-wash` / `elementAccent.ts`）**：以 6–10% 低饱和金属元素色（火/水/雷/冰/风/岩/草）作为角色抬头与主队指挥台的光源氛围，绝不污染全局画布。
- **精密控件原语**：所有关键下拉统一通过 `PrecisionSelect`（原生 `<select>` + `appearance-none` + `11px` 精密箭头）与 `.studio-inspector-strip` 组合条呈现；圣遗物副词条强次统一采用零动效 `ArtifactRollPips` 6 格微刻度尺。
- **禁止装饰性眉标**：标题上方不堆叠全大写眉标（Kicker/Eyebrow），元信息与状态行内或置于标题下方。

---

## 字体与排版

```text
界面: "Inter Variable", "Noto Sans SC Variable", "Segoe UI", "Microsoft YaHei UI", "PingFang SC", sans-serif
等宽: "Cascadia Mono", "Consolas", "Segoe UI", ui-monospace, monospace
```

- **098 字号阶梯**（`@theme` 里的 `text-giao-*`）：`cap 12` / `body 13` / `lead 15` / `stat 17` / `h 22` / `gauge 34` / `hero 64`。重设计过的界面只用这 7 档，中文不小于 12px，不再新增 `text-[11px]`。
- 全局字母字距 `letter-spacing: -0.006em`；数字、等级、副词条、伤害强制 `.giao-num`（`lining-nums tabular-nums`，零不加斜杠）。
- 禁用 `font-light`、`font-thin`、`font-extralight`（已在全局 CSS 兜底升回 `400`）。
- **三档字重（材质层页面）**：正文 `400`、数值与次标题 `500`（`font-medium`）、标题 `600`（`font-semibold`）；材质层页面与组件不再使用 `font-bold`。工作台保留原字重。

---

## 零依赖精密动效体系

遵循**交互频率分级**：

1. **高频（悬停、表格扫读、筛选芯片、Buff 开关）**：`0–100ms`，仅变底色/边框/文本色，**零位移**。
   - 圣遗物 120 卡网格与所有表格：**零入场动画、零错峰、零悬停位移**，确保后台多线程计算期间稳定 60fps。
2. **中频（弹窗、抽屉、`SlidingSegment`、`AppShell` 激活轨）**：`150–220ms`（关比开快），基于 `@starting-style` 与 GPU `transform`，零第三方动效库依赖。
3. **数值变化（`RollingNumber`）**：仅在数值真实变化后触发 180ms 轻柔过渡，首次挂载零动画，DOM 始终保留完整同步数字文本。
4. **指针微光（`SpotlightSurface`）**：覆盖仪表盘 KPI 单元、优化器实时伤害屏与 Top N 配装结果卡、队伍 Buff 队友抬头、角色/武器卡、存档槽位卡及扫描引导卡；通过 `@property --mx/--my`（`inherits: false`）隔离样式继承，仅在 `@media (hover: hover) and (pointer: fine)` 生效，零 JS 动画循环。圣遗物 120 格网格与表格行保持静态克制。
5. **系统无障碍守护**：所有过渡、滚动数值与微光均严格适配 `prefers-reduced-motion: reduce`。
6. **偶发时刻（081，仅配装优化）**：只在事件真正发生时播放，切换步骤、重新挂载都不重播；只动 `transform` / `opacity`，缓动 `--ease-out-strong: cubic-bezier(0.23, 1, 0.32, 1)`。
   - **求解完成**：#1 结果板上浮 8px + 淡入 260ms，青色顶光沿从左画出 420ms（延迟 80ms）；#2 起只淡入 200ms，错峰 70 / 110 / 140 / 160ms。由 `.optimizer-results[data-reveal]` 驱动，约 700ms 后移除。
   - **求解中**：旧结果降到 50% 透明度（`data-stale`）；指令带状态圆点呼吸 1.4s；完成时圆点外扩一圈 520ms（`data-just-done`）。
   - **展开优化条件**：仅用户点击展开时，内容淡入下落 4px，180ms（`data-enter`）；收起立即完成。
   - **保存配装**：新增的方案芯片从左侧 0.96 放大淡入，160ms（`data-fresh`）；删除立即消失。
   - **加载提示**（"伤害更新中…""实时演算中…"）：统一用 `.giao-loading-hint`，与状态圆点同一 1.4s 呼吸；前 150ms 不显示，快速更新不会闪一下。不再使用 Tailwind `animate-pulse`。
   - **明确不做**：页面切换、圣遗物网格与表格、主按钮流光、背景光池呼吸或视差、数值从 0 计数、工作台。
   - 减少动效时：去掉位移和顶光沿绘制，只保留 150ms 淡入；圆点不呼吸、不外扩。

---

## 模块边界（不可触碰）

- 禁止修改 `vendor/`、`release/`、`packages/go-bridge/` 及系统主题白名单外的文件。
- 所有新增交互组件置于 `apps/desktop/src/components/common/`，严格保留现有所有 Vitest 测试断言与辅助类名契约。
