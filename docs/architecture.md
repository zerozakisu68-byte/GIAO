# GIAO 桌面端架构说明

## 核心原则
1. **全新独立桌面 UI**：`apps/desktop` 使用 Electron + React 18 + Tailwind CSS 从零设计的左侧导航 + 多栏工作台布局，不加载原版 GO 网页或 MUI 页面。
2. **只读上游子模块**：`vendor/genshin-optimizer` 挂载自 `zerozakisu68-byte/genshin-optimizer`（`master`），严格禁止修改其内部文件；未来原神更新版本时，运行 `scripts/sync-upstream.ps1` 即可一键拉取新角色/武器/圣遗物公式与双语词典。
3. **无头桥接层 (`packages/go-bridge`)**：
   - `FileDBStorage` & `DatabaseRegistry`：基于本地磁盘的原子写盘存储，突破浏览器 5 MB `localStorage` 上限，支持无限存档槽位与 `.json.gz` 快照一键回滚。
   - `localeMapper`：将 `zh`/`zh-CN`/`zh-Hans` 正确映射到 GO 的 `chs` 键（`zh-TW`/`zh-HK` → `cht`），彻底解决线上 404 回退英文的问题。
   - `diffMerge`：增量对比现有库与扫描结果，识别 `新增 / 强化升级 / 状态变更 / 未扫到（默认安全保留）/ 无变化`，保留已有圣遗物 ID 与角色配装绑定。
   - `OptimizerAdapter`：直连 GO 的 Pando 无头计算引擎与剪枝求解器，通过 Electron 主进程的 Node `worker_threads` 异步执行，不阻塞 UI。
4. **Windows 原生双语 OCR 扫描器 (`scanner/`)**：
   - Python 3.13 + RapidOCR（ONNX 离线运行）+ OpenCV + Win32/MSS 纯视觉截屏，**绝不读取/注入游戏进程内存、绝不拦截网络封包**。
   - 词典 `scanner/resources/gi_dict.json` 由 `packages/go-bridge/scripts/export-scanner-dict.mjs` 直接从子模块生成，覆盖 7.2 全部 63 套圣遗物（含每件部位名）、138 名角色与合法副词条数值表。
   - 通过 `stdin/stdout` 行分隔 JSON-RPC 与 Electron 通信，支持全自动滚屏（按 `F9` 随时急停）和零输入的手动翻页实时抓帧双模式。
