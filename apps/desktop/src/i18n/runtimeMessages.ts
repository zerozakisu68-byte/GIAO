import type { GameNamesBundle, UiLocale } from '@giao/go-bridge'
import { getStatName } from '../utils/gameDisplay'

const IPC_PREFIX_RE = /^Error invoking remote method '[^']+':\s*/i
const ERROR_PREFIX_RE = /^Error:\s*/i

export function stripIpcErrorPrefix(raw: string): string {
  let msg = raw.trim()
  while (IPC_PREFIX_RE.test(msg)) msg = msg.replace(IPC_PREFIX_RE, '').trim()
  while (ERROR_PREFIX_RE.test(msg)) msg = msg.replace(ERROR_PREFIX_RE, '').trim()
  return msg
}

const EXACT_ERROR_MAP: Record<string, string> = {
  // electron main: GOOD export guards
  '存档的库存文件不见了，为避免导出一份空存档已停止导出；可在「存档与快照」中恢复快照后再导出。':
    "This save's inventory file is missing. Export was stopped so it does not produce an empty save; restore a snapshot in Saves & Snapshots, then export again.",
  '存档的库存文件已损坏，无法导出。': "This save's inventory file is corrupt and cannot be exported.",
  // electron main: damaged-slot write guard (086)
  '当前存档的库存文件无法读取，为保护数据已暂停修改、扫描与导入；请先在「存档与快照」中恢复快照。':
    "This save's inventory file can't be read. Editing, scanning and importing are paused to protect your data; restore a snapshot in Saves & Snapshots first.",

  // go-bridge: ExtremePanel & ExtremeBranchSearch
  '极限面板模拟已取消': 'Extreme panel simulation cancelled.',
  '当前目标的求解公式返回无效数值，请检查触发条件或更换目标。':
    'The target formula returned an invalid value. Check active triggers or choose another target.',
  '当前套装模式需要五件已装备圣遗物；也可切换为当前筛选套装。':
    'Current set mode requires 5 equipped artifacts, or switch to the filtered sets mode.',
  '极限面板使用五星圣遗物，请选择五星套装。':
    'Extreme simulation uses 5★ artifacts. Please choose a 5★ artifact set.',
  '极限面板使用五星圣遗物，请在筛选中选择五星套装。':
    'Extreme simulation uses 5★ artifacts. Please select 5★ sets in the filter.',
  '当前套装限制下没有可模拟的五星套装。':
    'No valid 5★ artifact sets match the current set constraints.',
  '极限面板结果与完整引擎不一致，请检查当前条件。':
    'Extreme simulation result mismatched the full calculation engine. Check current conditions.',

  // go-bridge: InvestmentCompare / InvestmentScenarios / TeamBudget / TeamFormations
  '最多比较四名角色': 'You can compare at most 4 characters.',
  '候选武器须为角色可用的五星武器': 'Candidate weapon must be a compatible 5★ weapon for this character.',
  '武器成本须为 0 或 1 金': 'Weapon cost must be 0 or 1 Cost.',
  '请选择有效的队友位置进行替换': 'Select a valid teammate slot to replace.',
  '金数分配中的备选替换角色须针对同一队友位置':
    'Candidate replacements in Cost Budget mode must target the same teammate slot.',
  '请完善备选替换角色与武器配置': 'Complete the candidate replacement character and weapon configuration.',
  '金数分配中的备选替换角色仅限可抽取五星角色（不含旅行者、埃洛伊）':
    'Cost Budget replacement candidates must be pullable 5★ characters (excluding Traveler and Aloy).',
  '备选替换角色不能与被替换的原队友相同':
    'Candidate replacement cannot be the same as the teammate being replaced.',
  '备选替换角色不能与队伍中其他未替换成员重复':
    'Candidate replacement duplicates another kept member in the team.',
  '备选替换角色不能重复选择同一角色': 'Cannot select the same replacement candidate more than once.',
  '备选替换角色的武器类型与角色不匹配':
    'Candidate replacement weapon type does not match the character.',
  '备选角色的 0 金基础武器若为五星，须从库存选择（未拥有五星请放入候选五星武器计 1 金）':
    'A 0-Cost 5★ base weapon must come from inventory (add unowned limited 5★ weapons as candidate weapons for 1 Cost).',
  '备选替换角色的候选武器须为其可用的五星武器':
    'Candidate replacement weapon must be a compatible 5★ weapon.',
  '请先选择要替换的队友与替换角色': 'Select the teammate to replace and a replacement character first.',
  '请完善替换角色与武器配置': 'Complete the replacement character and weapon configuration.',
  '替换角色不能与队伍中其他未替换成员重复':
    'Replacement character duplicates another kept member in the team.',
  '替换角色的武器类型与角色不匹配': 'Replacement weapon type does not match the character.',
  '预算须为 0–36 金': 'Cost budget must be between 0 and 36.',
  '最多选择三种备选角色': 'You can select up to 3 unique candidate characters.',
  '可行方案超过 200,000 项，请缩小替换范围':
    'More than 200,000 feasible plans found. Narrow the replacement scope and retry.',
  '可行方案超过 200,000 项，请降低精炼上限或命座上限后再计算':
    'More than 200,000 feasible plans found. Lower the max refinement or constellation limit and retry.',
  '备选队友配置已失效，请重新选择': 'Candidate teammate configuration is no longer valid. Please reselect.',
  '备选角色的共用队伍条件不一致，请将星辉领域等共用条件设置一致':
    'Shared team conditions differ across candidates. Keep shared conditions (such as Polestar Field) consistent.',
  '请选择有效且不重复的替换位置': 'Select valid, non-duplicate replacement slots.',

  // go-bridge: MainStatCompare / WeaponCompare / OptimizerAdapter / PureHelpers
  '主词条对比已取消': 'Main stat comparison cancelled.',
  '总面板双暴调整与目标不一致，请检查当前角色的属性转换。':
    'Total CRIT rebalance did not match the target. Check this character’s stat conversions.',
  '请先为当前角色配置完整的五件圣遗物。':
    'Equip all 5 artifact slots on the active character first.',
  '当前圣遗物存在主副词条冲突或重复副词条，请先修正。':
    'Equipped artifacts contain conflicting main/substats or duplicate substats. Fix them first.',
  '当前角色的配平结果与实时引擎不一致，已停止展示。':
    'Rebalanced result mismatched the live engine; display was stopped.',
  '快速对比计算出现无效数值': 'Quick comparison produced an invalid value.',
  '武器对比已取消': 'Weapon comparison cancelled.',
  '候选武器类型不适合当前角色': 'Candidate weapon type is incompatible with the active character.',
  '武器配平结果与完整引擎不一致': 'Weapon rebalance result mismatched the full calculation engine.',
  '一次最多对比 8 把武器': 'You can compare up to 8 weapons at once.',
  '无效的 GO CustomMultiTarget JSON：缺少 targets 数组':
    'Invalid GO CustomMultiTarget JSON: missing "targets" array.',

  // go-bridge: FileDBStorage
  '快照列表格式损坏': 'Snapshot list format is corrupted.',
  '快照 Beta 数据格式损坏': 'Snapshot Beta data format is corrupted.',
  '配队列表结构无效': 'Saved team list structure is invalid.',
  '配装方案列表结构无效': 'Saved build list structure is invalid.',
  '导入数据存在重复的圣遗物编号': 'Imported data contains duplicate artifact IDs.',
  'Beta 库存结构无效': 'Beta inventory structure is invalid.',

  // desktop/electron: betaLoader & worker managers & jobs
  '内置角色数据缺失，已有数据已保留。请重新解压或更新 GIAO 后再使用这些角色。':
    'Built-in character data is missing. Existing data is preserved; re-extract or update GIAO to use these characters.',
  '扩展接口不完整': 'Incomplete extension interface.',
  '扫描或导入结果所属存档或库存已变化，请重新扫描或导入生成预览后再合并。':
    'The active slot or inventory changed since this scan/import. Re-scan or re-import to generate a fresh preview before merging.',
  '优化线程池已关闭': 'Optimizer worker pool has closed.',
  'Beta资料已更新，请重新开始优化': 'Beta data was updated. Please restart optimization.',
  '极限面板模拟已关闭': 'Extreme panel simulation has closed.',
  '极限面板模拟超时，请限定套装或主词条后重试':
    'Extreme panel simulation timed out. Narrow the set or main stat constraints and retry.',
  '极限面板模拟失败': 'Extreme panel simulation failed.',
  '极限面板计算进程异常退出': 'Extreme simulation process exited unexpectedly.',
  '极限面板计算线程失败': 'Extreme simulation worker failed.',
  '极限配装不在允许的套装范围内': 'Extreme build is outside the allowed artifact set constraints.',
  '并行极限搜索与原始搜索复核结果不一致':
    'Parallel extreme search mismatched the reference verification check.',
  '已有投资对比正在计算，请先取消':
    'An investment comparison is already running. Cancel it first.',
  '投资对比已关闭': 'Investment comparison has closed.',
  '精算进程异常退出': 'Calculation process exited unexpectedly.',
  '精算失败': 'Calculation failed.',
  '精算已停止': 'Calculation stopped.',
  '精算搜索线程异常退出': 'Calculation search worker exited unexpectedly.',
  '精算达到内存上限，已停止本次计算。请缩小候选范围后重试。':
    'Calculation reached the memory limit and stopped. Narrow your candidates and retry.',
  '计算已被新设置替代': 'Calculation was superseded by newer settings.',
  '实时计算已关闭': 'Live calculation has closed.',
  '实时计算超时，请减少同时预览的条件':
    'Live calculation timed out. Reduce the number of simultaneous preview conditions.',
  '实时计算失败': 'Live calculation failed.',
  '实时计算进程异常退出，主窗口已保留；请重新切换该 Buff':
    'Live calculation worker exited unexpectedly (main window preserved). Toggle the buff again to retry.',
  '请先停止抓包导入再切换存档': 'Stop packet capture before switching database slots.',
  '扫描尚未结束，请先停止并等待结果返回后再切换或回滚存档。':
    'A scan is still finishing. Stop it and wait for results before switching or rolling back slots.',
  '存档已切换，请重新计算或保存当前存档的内容。':
    'The active database slot changed. Recalculate or save against the current slot.',
  '配装引用的圣遗物已变化，请重新计算。':
    'Artifacts referenced by this build have changed. Please recalculate.',
  '抓包预览已过期，请重新采集': 'Packet capture preview has expired. Please capture again.',
  '主词条配平超时，已停止本次计算': 'Main stat rebalance timed out and was stopped.',
  '主词条配平失败': 'Main stat rebalance failed.',
  '主词条配平线程已结束': 'Main stat rebalance worker ended unexpectedly.',
  '已取消上一轮武器对比': 'Previous weapon comparison was cancelled.',
  '武器对比超时，请减少候选数量': 'Weapon comparison timed out. Reduce the number of candidates.',
  '武器对比失败': 'Weapon comparison failed.',
  '武器对比线程已结束': 'Weapon comparison worker ended unexpectedly.',
  '请先停止抓包导入再开始扫描': 'Stop packet capture before starting an OCR scan.',
  '已有扫描任务正在运行或收尾，请稍候。':
    'A scan task is already running or finalizing. Please wait.',

  // desktop/electron: captureImport & captureSidecar
  '圣遗物最低等级需为 0–20': 'Minimum artifact level must be between 0 and 20.',
  '抓包身份记录损坏，请恢复快照后重试':
    'Packet capture identity record is corrupted. Restore a snapshot and retry.',
  '未识别来源账号': 'Source account could not be identified.',
  '角色或装备数据不完整，请重新登录后采集':
    'Character or equipment data is incomplete. Log in again and recapture.',
  '采集数据含重复物品标识': 'Captured data contains duplicate item IDs.',
  '缺少精确词条记录': 'Missing exact substat roll records.',
  '词条档位记录无效': 'Invalid substat roll tier records.',
  '精确档位与面板数值不一致': 'Exact roll tiers do not match displayed stat values.',
  '词条总次数与记录不一致': 'Substat roll count does not match recorded rolls.',
  '采集账号与当前存档绑定账号不同，请新建或切换存档后重新导入':
    'Captured account differs from the account bound to this slot. Create or switch to another slot and re-import.',
  '来源账号不匹配': 'Source account mismatch.',
  '抓包任务正在运行': 'A packet capture task is already running.',
  '采集程序尚未构建，请先构建 giao-capture.exe':
    'Capture helper is not built yet (missing giao-capture.exe).',
  '抓包等待超时，请重新开始后登录游戏':
    'Packet capture timed out waiting for login. Restart capture and log into the game.',
  '采集已停止，或管理员授权被取消':
    'Capture stopped, or administrator authorization was cancelled.',
  '采集数据过大': 'Captured payload exceeded the size limit.',

  // desktop/electron: scannerSidecar & scannerTransport
  '请先停止扫描再切换扫描器权限。': 'Stop the active scan before changing scanner privileges.',
  '扫描器未获得管理员权限，请重新以管理员身份运行 GIAO。':
    'Scanner does not have administrator privileges. Restart GIAO as administrator.',
  '扫描器未获得管理员权限，请在系统弹窗点击「是」，或右键「以管理员身份运行」GIAO。':
    'Scanner did not receive administrator privileges. Click "Yes" on the UAC prompt or right-click GIAO and select "Run as administrator".',
  '上次扫描仍在运行或保留结果，请稍候再开始。':
    'The previous scan is still running or preserving results. Wait a moment before starting.',
  '未检测到本地 Python 扫描器环境（scanner/.venv 或打包产物）':
    'Local Python scanner environment not found (missing scanner/.venv or packaged binary).',
  '扫描器已关闭。': 'Scanner closed.',

  // desktop/src: OptimizerPage equipment swap guards
  '角色或存档已变化，请重新打开圣遗物。': 'Character or slot changed. Reopen artifact details.',
  '当前存档已变化，请重新打开圣遗物。': 'Active slot changed. Reopen artifact details.',
  '圣遗物已变化，请重新选择。': 'Artifact changed. Please select again.',

  // scanner/src (Python sidecar)
  '抓到空白/黑屏帧：请确认《原神》未最小化且处于窗口化或无边框窗口模式。':
    'Captured a blank/black frame. Ensure Genshin Impact is not minimized and runs in Windowed or Borderless mode.',
  '权限不足：《原神》正以管理员权限运行，普通权限无法自动置顶或模拟点击。请关闭后双击「启动GIAO(管理员-自动扫描).bat」启动，或改用免权限的「导入录屏视频扫描」/「手动翻页实时抓帧」。':
    'Insufficient privileges: Genshin Impact is running as administrator, so a non-elevated process cannot focus or click it. Restart GIAO as administrator, or use Video Scan / Manual Watch (no admin required).',
  '目标窗口已最小化或无有效客户区，请先还原窗口':
    'Target window is minimized or has no valid client area. Restore the window first.',

  // capture/src (Rust sidecar)
  '管理员授权已取消（Win32 错误码 1223）':
    'Administrator authorization was cancelled (Win32 error 1223).',
  '系统拒绝提权启动（Win32 错误码 5），请检查安全软件拦截或右键以管理员身份运行 GIAO':
    'Elevation was denied by Windows (Win32 error 5). Check antivirus blocks or right-click GIAO and choose "Run as administrator".',
  '缺少 --exe 参数': 'Missing --exe argument.',
  '缺少 --cwd 参数': 'Missing --cwd argument.',
  '缺少 --hwnd 参数': 'Missing --hwnd argument.',
  '协议包与采集程序不兼容，请一起更新':
    'Protocol data pack is incompatible with the capture binary. Please update both together.',
  '连接 GIAO 失败': 'Failed to connect to GIAO.',
  '无法启动 PktMon，请确认管理员授权且没有其他抓包任务':
    'Could not start PktMon. Verify administrator privileges and ensure no other capture task is running.',
  '无法启动捕获流': 'Failed to start packet capture stream.',
  '等待登录超时。请完全退出原神，重新开始采集，再从启动器启动游戏':
    'Timed out waiting for game login. Fully exit Genshin Impact, restart capture, then launch the game from the launcher.',
  '捕获流已关闭': 'Packet capture stream closed.',
  '当前游戏数据表未覆盖全部装备，请更新协议数据包后重试':
    'Game data tables do not cover all captured equipment. Update the protocol data pack and retry.',
  '当前游戏数据表未覆盖全部角色，请更新协议数据包后重试':
    'Game data tables do not cover all captured characters. Update the protocol data pack and retry.',
  '未获取旅行者身份，请重新登录后采集':
    'Could not detect Traveler identity. Log in again and recapture.',
}

const TOOL_LABEL_EN: Record<string, string> = {
  '扫描器': 'Scanner',
  '抓包采集程序': 'Packet Capture',
}

type RegexRule = { re: RegExp; format: (m: RegExpMatchArray) => string }

const REGEX_ERROR_RULES: RegexRule[] = [
  { re: /^缺少 Beta 角色基础资料：(.+)$/, format: (m) => `Missing Beta character base data: ${m[1]}` },
  {
    re: /^金数分配至多支持 (\d+) 名备选五星替换角色$/,
    format: (m) => `Cost Budget supports up to ${m[1]} candidate 5★ replacement characters.`,
  },
  {
    re: /^最多选择 (\d+) 种备选角色；同角色可配置不同方案$/,
    format: (m) => `Select up to ${m[1]} unique candidate characters (multiple setups per character are allowed).`,
  },
  {
    re: /^请指定 (\d+) 名要替换的队友，或选择自动位置$/,
    format: (m) => `Select ${m[1]} teammate(s) to replace, or choose Automatic positions.`,
  },
  {
    re: /^第 (\d+) 项缺少 path 数组，已跳过$/,
    format: (m) => `Target #${m[1]} is missing a "path" array and was skipped.`,
  },
  {
    re: /^第 (\d+) 项未能匹配技能路径 \[(.+)\]，已跳过$/,
    format: (m) => `Target #${m[1]} could not match skill path [${m[2]}] and was skipped.`,
  },
  {
    re: /^第 (\d+) 项 \((.+)\) 使用了单段命中模式 "(.+)"，GIAO 将使用全局暴击模式$/,
    format: (m) => `Target #${m[1]} (${m[2]}) uses per-hit mode "${m[3]}"; GIAO will use the global CRIT mode.`,
  },
  {
    re: /^第 (\d+) 项 \((.+)\) 包含附魔光环 "(.+)"，请确保队伍中有对应附魔角色$/,
    format: (m) => `Target #${m[1]} (${m[2]}) includes infusion aura "${m[3]}"; ensure the matching infuser is in the team.`,
  },
  {
    re: /^第 (\d+) 项 \((.+)\) 包含单段独立 bonusStats，GIAO 暂不按单段生效，已忽略$/,
    format: (m) => `Target #${m[1]} (${m[2]}) includes per-hit bonusStats, which GIAO ignores per hit.`,
  },
  {
    re: /^第 (\d+) 项的反应 "(.+)" 暂不支持单段标注，已重置为无反应$/,
    format: (m) => `Target #${m[1]} reaction "${m[2]}" is not supported per hit and was reset to None.`,
  },
  {
    re: /^配队文件读取失败，已阻止覆盖保存，请从快照恢复。原文件已保留：(.+?)（(.+)）$/,
    format: (m) =>
      `Failed to read saved teams; overwrite blocked to protect data. Restore from a snapshot. Original file preserved: ${m[1]} (${localizeRuntimeError(m[2]!, 'en')})`,
  },
  {
    re: /^配装方案文件读取失败，已阻止覆盖保存，请从快照恢复。原文件已保留：(.+?)（(.+)）$/,
    format: (m) =>
      `Failed to read saved builds; overwrite blocked to protect data. Restore from a snapshot. Original file preserved: ${m[1]} (${localizeRuntimeError(m[2]!, 'en')})`,
  },
  {
    re: /^Beta 数据读取失败，已阻止覆盖保存，请从快照恢复。原文件已保留：(.+?)（(.+)）$/,
    format: (m) =>
      `Failed to read Beta data; overwrite blocked to protect data. Restore from a snapshot. Original file preserved: ${m[1]} (${localizeRuntimeError(m[2]!, 'en')})`,
  },
  { re: /^不是合法的 GOOD 格式文件:\s*(.+)$/, format: (m) => `Invalid GOOD JSON file: ${m[1]}` },
  { re: /^JSON 解析失败:\s*(.+)$/, format: (m) => `Failed to parse JSON: ${m[1]}` },
  {
    re: /^内置角色数据加载失败，已有数据已保留。(.+)$/,
    format: (m) => `Failed to load built-in character data (existing data preserved): ${localizeRuntimeError(m[1]!, 'en')}`,
  },
  {
    re: /^(.+) 的 gameId 与 game_id 不一致，请重新采集$/,
    format: (m) => `Mismatched gameId and game_id at ${m[1]}. Please capture again.`,
  },
  {
    re: /^(.+)\.gameId 物品标识无效：(.+)（需要有效的 64 位十进制字符串）$/,
    format: (m) => `Invalid item ID at ${m[1]}.gameId: ${m[2] === '缺失' ? 'missing' : m[2]} (expected a 64-bit decimal string).`,
  },
  {
    re: /^抓包数据与当前游戏资料不兼容：(.+)$/,
    format: (m) => `Captured data is incompatible with current game data: ${m[1]}`,
  },
  {
    re: /^抓包套装名称不兼容：(.+)$/,
    format: (m) => `Captured artifact set names are incompatible: ${m[1]}`,
  },
  {
    re: /^采集已停止：(.+)$/,
    format: (m) => `Capture stopped: ${localizeRuntimeError(m[1]!, 'en')}`,
  },
  {
    re: /^极限面板计算进程异常退出（内存不足，请缩小套装或主词条范围）$/,
    format: () => 'Extreme simulation process exited unexpectedly (out of memory — narrow the set or main stat scope and retry).',
  },
  {
    re: /^极限面板计算线程异常退出 \((.+)\)$/,
    format: (m) => `Extreme simulation worker exited unexpectedly (code ${m[1]}).`,
  },
  {
    re: /^精算进程异常退出：内存不足，请缩小候选范围后重试$/,
    format: () => 'Calculation process exited unexpectedly: out of memory. Narrow your candidates and retry.',
  },
  {
    re: /^扫描器无法启动或通信失败：(.+)$/,
    format: (m) => `Scanner failed to start or communicate: ${m[1]}`,
  },
  { re: /^扫描器输出中断：(.+)$/, format: (m) => `Scanner output interrupted: ${m[1]}` },
  { re: /^扫描器通信中断：(.+)$/, format: (m) => `Scanner communication interrupted: ${m[1]}` },
  {
    re: /^扫描器进程已退出（(.+)），已保留回传结果。$/,
    format: (m) => `Scanner process exited (code ${m[1]}); received results were preserved.`,
  },
  {
    re: /^(扫描器|抓包采集程序)管理员授权超时或已取消。若未见授权弹窗，请检查任务栏盾牌图标或右键「以管理员身份运行」GIAO。$/,
    format: (m) =>
      `${TOOL_LABEL_EN[m[1]!] ?? m[1]} administrator authorization timed out or was cancelled. Check the taskbar for a UAC shield prompt or right-click GIAO and select "Run as administrator".`,
  },
  {
    re: /^(扫描器|抓包采集程序)管理员启动失败或授权被取消。$/,
    format: (m) =>
      `${TOOL_LABEL_EN[m[1]!] ?? m[1]} administrator launch failed or authorization was cancelled.`,
  },
  {
    re: /^(扫描器|抓包采集程序)：(.+)$/,
    format: (m) => `${TOOL_LABEL_EN[m[1]!] ?? m[1]}: ${localizeRuntimeError(m[2]!, 'en')}`,
  },
  { re: /^视频文件不存在:\s*(.+)$/, format: (m) => `Video file not found: ${m[1]}` },
  {
    re: /^无法打开视频文件（请确认编码格式为 H\.264\/MP4\/MKV）:\s*(.+)$/,
    format: (m) => `Unable to open video file (ensure H.264 MP4/MKV encoding): ${m[1]}`,
  },
  {
    re: /^视频扫描失败:\s*(.+)$/,
    format: (m) => `Video scan failed: ${localizeRuntimeError(m[1]!, 'en')}`,
  },
  {
    re: /^无法将《原神》窗口置顶（当前前台窗口：(.+?)）。请使用「启动GIAO\(管理员-自动扫描\)\.bat」并确认《原神》为窗口化或无边框模式，且未最小化。$/,
    format: (m) =>
      `Could not focus Genshin Impact (current foreground: ${m[1] === '未知' ? 'Unknown' : m[1]}). Launch GIAO as administrator and ensure Genshin runs in Windowed or Borderless mode and is not minimized.`,
  },
  {
    re: /^安全中止：未能将《原神》切到前台（当前前台：(.+?)），未执行任何点击操作。请用「启动GIAO\(管理员-自动扫描\)\.bat」并确认原神处于窗口化或无边框窗口模式。$/,
    format: (m) =>
      `Safely aborted: could not focus Genshin Impact (current foreground: ${m[1] === '未知' ? 'Unknown' : m[1]}); no clicks were sent. Launch GIAO as administrator and ensure Genshin runs in Windowed or Borderless mode.`,
  },
  {
    re: /^目标窗口未置顶（当前前台窗口：(.+?)，hwnd=(\d+)）$/,
    format: (m) =>
      `Target window is not in the foreground (current foreground: ${m[1] === '未知' ? 'Unknown' : m[1]}, hwnd=${m[2]}).`,
  },
  {
    re: /^扫描安全中止：(.+)$/,
    format: (m) => `Scan safely aborted: ${localizeRuntimeError(m[1]!, 'en')}`,
  },
  {
    re: /^扫描异常[:：]\s*(.+)$/,
    format: (m) => `Scanner error: ${localizeRuntimeError(m[1]!, 'en')}`,
  },
  {
    re: /^未找到待启动程序或目录（Win32 错误码 (\d+)）$/,
    format: (m) => `Executable or directory not found (Win32 error ${m[1]}).`,
  },
  {
    re: /^管理员提权启动失败（Win32 错误码 (\d+)）$/,
    format: (m) => `Elevated launch failed (Win32 error ${m[1]}).`,
  },
  { re: /^未知提权参数:\s*(.+)$/, format: (m) => `Unknown elevation argument: ${m[1]}` },
  { re: /^(.+) \[已最小化\]$/, format: (m) => `${m[1]} [Minimized]` },
]

export function localizeRuntimeError(message: string, locale: UiLocale): string {
  if (!message || locale === 'chs') return message
  const cleaned = stripIpcErrorPrefix(message)
  if (!cleaned) return cleaned
  const exact = EXACT_ERROR_MAP[cleaned]
  if (exact) return exact
  for (const rule of REGEX_ERROR_RULES) {
    const m = cleaned.match(rule.re)
    if (m) return rule.format(m)
  }
  if (cleaned.includes('\n')) {
    const translatedLines = cleaned
      .split('\n')
      .map((line) => {
        const trimmed = line.trim()
        if (!trimmed) return line
        const lineExact = EXACT_ERROR_MAP[trimmed]
        if (lineExact) return lineExact
        for (const rule of REGEX_ERROR_RULES) {
          const m = trimmed.match(rule.re)
          if (m) return rule.format(m)
        }
        return line
      })
      .join('\n')
    if (translatedLines !== cleaned) return translatedLines
  }
  return cleaned
}

const STOP_REASON_EN: Record<string, string> = {
  done: 'Scan complete',
  filter_reached: 'Filter threshold reached — stopped early',
  idle_timeout: 'No new artifacts detected — auto-stopped',
  hotkey_f9: 'Stopped via F9 hotkey',
  hotkey_esc: 'Stopped via Esc hotkey',
  mouse_moved: 'Mouse movement detected — safely stopped',
  focus_lost: 'Left Genshin Impact window — safely stopped',
  user_stop: 'Scan stopped by user',
  scan_error: 'Scanner error',
  start_failed: 'Failed to start scanner',
  process_error: 'Scanner process exited unexpectedly',
}

export function localizeScannerStopReason(
  stopReason: string | undefined,
  stopLabel: string | undefined,
  locale: UiLocale
): string {
  if (locale === 'chs') return stopLabel ?? ''
  const rawLabel = stopLabel?.trim() ?? ''
  const preservedMatch = rawLabel.match(/（已保留 (\d+) 件(?:已回传结果)?）$/)
  const keptCount = preservedMatch ? preservedMatch[1] : undefined
  const baseLabel = preservedMatch ? rawLabel.slice(0, preservedMatch.index).trim() : rawLabel

  if (stopReason && stopReason !== 'scan_error' && STOP_REASON_EN[stopReason]) {
    const base = STOP_REASON_EN[stopReason]!
    return keptCount ? `${base} (${keptCount} kept)` : base
  }
  if (baseLabel.startsWith('扫描异常：') || baseLabel.startsWith('扫描异常:')) {
    const errPart = baseLabel.replace(/^扫描异常[:：]\s*/, '')
    const translated = localizeRuntimeError(errPart, 'en')
    return keptCount ? `Scanner error: ${translated} (${keptCount} kept)` : `Scanner error: ${translated}`
  }
  if (baseLabel === '扫描已强制停止') {
    return keptCount ? `Scan force-stopped (${keptCount} kept)` : 'Scan force-stopped'
  }
  if (baseLabel) {
    const translated = localizeRuntimeError(baseLabel, 'en')
    return keptCount ? `${translated} (${keptCount} kept)` : translated
  }
  return stopReason ? (STOP_REASON_EN[stopReason] ?? stopReason) : ''
}

export function localizeScannerWarning(
  warning: string,
  locale: UiLocale,
  gameNames?: GameNamesBundle | null
): string {
  if (!warning || locale === 'chs') return warning
  switch (warning) {
    case '未能确定圣遗物套装，请核对':
      return 'Could not identify artifact set — please verify.'
    case '未能确定圣遗物部位，请核对':
      return 'Could not identify artifact slot — please verify.'
    case '未能识别强化等级，默认 +0':
      return 'Could not detect artifact level — defaulted to +0.'
    case '未能识别主词条，请核对':
      return 'Could not identify main stat — please verify.'
    case '未识别到任何副词条，请检查截屏 ROI':
      return 'No substats detected — check capture ROI.'
    default:
      break
  }
  const subAnom = warning.match(/^副词条数值异常:\s*([^=]+)=(.+)$/)
  if (subAnom) {
    const key = subAnom[1]!.trim()
    const statLabel = getStatName(gameNames ?? null, key, 'en')
    return `Unusual substat value: ${statLabel}=${subAnom[2]}`
  }
  const mainMismatch = warning.match(/^主词条数值与等级不一致 \(识别 (.+), 预期 (.+)\)$/)
  if (mainMismatch) {
    return `Main stat value does not match level (OCR ${mainMismatch[1]}, expected ${mainMismatch[2]}).`
  }
  const conflictSub = warning.match(/^忽略冲突副词条:\s*(.+)$/)
  if (conflictSub) {
    const key = conflictSub[1]!.trim()
    const statLabel = getStatName(gameNames ?? null, key, 'en')
    return `Ignored conflicting substat: ${statLabel}`
  }
  return localizeRuntimeError(warning, 'en')
}

export function localizeScannerProgress(
  message: string,
  locale: UiLocale,
  gameNames?: GameNamesBundle | null
): string {
  if (!message || locale === 'chs') return message
  const setLabel = (key: string) => gameNames?.artifactSets[key]?.en ?? key

  if (message === '正在将《原神》置顶并启动扫描...') {
    return 'Focusing Genshin Impact and starting scan...'
  }
  if (message === '正在安全急停并保留已识别圣遗物...') {
    return 'Stopping safely and keeping scanned artifacts...'
  }
  if (message === '等待游戏画面就绪...') {
    return 'Waiting for game frame...'
  }
  if (message === '等待切至《原神》窗口前台（DX11 画面后台无法直接抓取，请点进原神窗口）...') {
    return 'Waiting for Genshin Impact to be in the foreground (click the game window so DX11 frames can be captured)...'
  }
  if (message === '33Hz 高速实时抓帧已开启：请切到《原神》圣遗物背包点击或用手柄连按切换，按 F9 / Esc 或点悬浮条停止') {
    return '33Hz live watch active: browse artifacts in Genshin Impact with mouse or controller; press F9 / Esc or click HUD Stop to finish.'
  }
  if (message === '正在置顶《原神》并启动零漂移视觉寻格扫描（按 F9 / Esc 或晃动鼠标随时毫秒急停）...') {
    return 'Focusing Genshin Impact and starting auto-scroll scan (press F9 / Esc or move mouse to stop)...'
  }
  if (message === '抓到黑屏帧，已安全停止：请确认《原神》为窗口化或无边框窗口模式。') {
    return 'Captured a black frame — safely stopped. Ensure Genshin Impact is in Windowed or Borderless mode.'
  }

  const videoHit = message.match(/^视频识别进度 (\d+)% · 已收录 #(\d+):\s*(\S+)\s*\+(\d+)$/)
  if (videoHit) {
    return `Video ${videoHit[1]}% · Found #${videoHit[2]}: ${setLabel(videoHit[3]!)} +${videoHit[4]}`
  }
  const videoBatch = message.match(/^正在并行解析视频帧 (\d+)%（已识别 (\d+) 件）\.\.\.$/)
  if (videoBatch) {
    return `Parsing video frames ${videoBatch[1]}% (${videoBatch[2]} found)...`
  }
  const liveHit = message.match(/^已识别 #(\d+)(?: \/ 队列采帧 (\d+))? \(([\d.]+) 件\/秒\):\s*(\S+)\s*\+(\d+)$/)
  if (liveHit) {
    const queue = liveHit[2] ? ` / queued ${liveHit[2]}` : ''
    return `Scanned #${liveHit[1]}${queue} (${liveHit[3]}/s): ${setLabel(liveHit[4]!)} +${liveHit[5]}`
  }
  const drain = message.match(/^前台采集已完成，正在并行解析最后 (\d+) 张卡片\.\.\.$/)
  if (drain) {
    return `Foreground capture done — parsing final ${drain[1]} card(s)...`
  }
  return localizeRuntimeError(message, 'en')
}

export function localizeCaptureProgress(message: string, locale: UiLocale): string {
  if (!message || locale === 'chs') return message
  switch (message) {
    case '已获得管理员权限，正在初始化网络采集…':
      return 'Administrator privileges granted. Initializing packet capture…'
    case '采集已就绪，请从启动器启动原神并进入游戏':
      return 'Capture ready. Launch Genshin Impact from the launcher and enter the game.'
    case '正在获取角色与背包数据':
      return 'Receiving character and inventory data…'
    default:
      return localizeRuntimeError(message, 'en')
  }
}

export function localizeCaptureSourceName(sourceName: string, locale: UiLocale): string {
  if (!sourceName || locale === 'chs') return sourceName
  if (!sourceName.startsWith('抓包导入')) return sourceName
  return sourceName
    .split(' · ')
    .map((part) => {
      if (part === '抓包导入') return 'Packet Capture'
      const acc = part.match(/^账号 (.+)$/)
      if (acc) return `Account ${acc[1]}`
      const minLv = part.match(/^最低 \+(\d+)$/)
      if (minLv) return `Min +${minLv[1]}`
      const ignored = part.match(/^已忽略展示角色 (.+)$/)
      if (ignored) return `Ignored showcase: ${ignored[1]!.split('、').join(', ')}`
      return part
    })
    .join(' · ')
}

export function localizeSlotDisplayName(name: string, locale: UiLocale): string {
  if (locale === 'en' && name === '主账号存档') return 'Main Account'
  return name
}
