[English](README_EN.md) | **简体中文**

# GIAO — 原神圣遗物本地配装优化器

基于 [Genshin Optimizer (GO)](https://github.com/frzyc/genshin-optimizer) 计算内核的 Windows 桌面版。不用魔法上网，没有广告和容量限制，中英文界面随时切换。

> 本项目为玩家自制工具，与米哈游 / HoYoverse 无关。游戏名称、图片等素材版权归其所有。

## 功能

- **圣遗物导入**：手柄手动翻页实时识别、全自动 OCR 扫描、视频与截图识别、抓包导入（角色、武器、圣遗物一次拉齐），以及 GOOD v1–v3 文件导入导出。合并前会列出差异，并自动备份快照。
- **圣遗物库**：卡片和表格视图，双暴分、有效词条与滚值档位，一键找狗粮。
- **配装优化**：四人配队与元素共鸣，队友装备联动库存，天赋、武器、套装 Buff 逐条开关；目标可选单技能或多段循环；支持套装、主词条、属性下限等约束，多线程求解。
- **对比工具**：同词条换套对比、主词条搭配对比、极限面板模拟、武器对比、全伤害面板与公式拆解。
- **命座与金数规划**：逐命提升表，在指定金数预算内比较命座、武器和换队友路线，可重新优化圣遗物后再比较。

## 下载

在 [Releases](../../releases) 下载 `GIAO-Portable-v版本号.zip`，解压后运行 `GIAO.exe`。国内下载链接见 Release 说明。

之后的小版本（比如跟进游戏更新）可能只发更新包 `GIAO-Patch-v版本号.zip`：解压后双击「双击更新GIAO.bat」即可，存档不受影响。更新包只适用于装过对应完整包的用户，适用范围见每个 Release 的说明；第一次使用请下载完整包。

## 使用须知

- 仅支持 Windows 10/11（x64）。
- OCR 扫描只识别圣遗物，游戏语言需为简体中文或英文；游戏请设为窗口化或无边框，关闭 HDR 和画面滤镜。
- 全自动扫描开始时会申请一次管理员权限（游戏以管理员权限运行时需要，只有扫描器提权），扫描时会接管鼠标，按 F9 可急停。手柄翻页太快可能漏件，扫完请核对数量。
- 抓包导入需要管理员权限，须在登录界面开始采集后再进游戏，已登录状态无法补抓。
- 游戏版本更新后，抓包导入可能暂时失效；新出的角色、武器和圣遗物套装要等 GIAO 更新后才能识别和计算。
- GO 尚未收录的新角色、武器、套装由 GIAO 先行补全（带 Beta 标记），数值可能与正式服不同。
- 伤害按暴击期望值计算；优化时只重配主 C 的圣遗物，队友保持当前配装。
- 金数按「一命 / 一把限定五星武器 = 1 金」计算，不考虑保底和歪卡，只统计刚好花满预算的方案。
- 结果是设定条件下的单人理论计算，不包含实战排轴、产球、怪物移动、打断和副 C 伤害占比，请作为比较配装和规划抽卡的参考。
- 数据只保存在本地（`%APPDATA%\@giao\desktop\giao-data`），换电脑前请先导出存档。

## 为什么和游戏 / GO 网页的伤害差一点

1. **隐藏小数**：游戏里副词条的真实值比显示的多几位小数。扫描和 GOOD 导入只能读到显示值，软件按档位表反推，单条副词条最多差约 0.03%。抓包导入能拿到真实档位，最准确。
2. **计算精度**：游戏用单精度浮点数，软件用双精度，伤害数字很大时最后一位可能差 1。
3. **计算引擎**：GIAO 使用 GO 的新一代引擎 Pando，GO 网页目前仍用旧引擎 Waverider，个别角色和新反应的公式可能略有不同。

以上差别通常远小于 1%，不影响判断哪套配装更好。如果同一配置在 GIAO 里算出两个不同的数字，请提交反馈。

## 反馈

请在 [Issues](../../issues) 提交，描述越具体越好。最省事的做法：点左侧栏底部的「导出诊断包」，把生成的 zip 和截图一起附上。诊断包里有版本与系统信息、运行日志、最近一次扫描统计、界面设置和 GIAO 窗口截图，可选附带当前存档；导出时会去掉 Windows 用户名、用户目录路径和账号标识。

另外请写明：

- 游戏分辨率与窗口模式
- 出问题的功能，以及复现步骤
- 预期结果和实际结果
- 出问题时的完整截图；计算问题请附伤害面板的公式拆解截图

## 开发

环境：Windows 10/11 x64、Node.js 24.x、Git。PowerShell 下请使用 `npm.cmd`。

```powershell
git submodule update --init --recursive
npm.cmd install
npm.cmd run dev:desktop
```

```powershell
npm.cmd run typecheck
npm.cmd run verify:calculation
# 两个测试套件请串行运行，避免内存不足
npm.cmd --workspace @giao/go-bridge run test -- --maxWorkers=2
npm.cmd --workspace @giao/desktop run test -- --maxWorkers=2
npm.cmd run build:desktop
```

打包发布：

```powershell
# 完整包：release/GIAO-Portable-v版本号.zip，并生成 release-manifests/GIAO-Portable-v版本号.json（文件清单，需随发布提交）
npm.cmd run release:portable
# 更新包：只含与最近一个完整包不同的文件；需先写好 docs/release-notes/v版本号.md
npm.cmd run release:patch
```

目录结构：

```text
vendor/genshin-optimizer/   GO 上游只读子模块（请勿直接修改）
packages/go-bridge/         GO 计算适配层、本地存储、GOOD 差异合并、多语言
apps/desktop/               Electron 主进程与 React 界面
scanner/                    Python OCR 扫描器
capture/                    Rust 抓包导入程序
scripts/                    打包与校验脚本
```

翻译贡献请看 [docs/I18N_CONTRIBUTING.md](docs/I18N_CONTRIBUTING.md)。

## 致谢

- [Genshin Optimizer](https://github.com/frzyc/genshin-optimizer)：计算引擎、GOOD 格式、游戏数据与素材
- [RapidOCR](https://github.com/RapidAI/RapidOCR) / ONNX Runtime：离线 OCR
- 抓包导入使用的第三方组件及许可证见 `capture/licenses/`
