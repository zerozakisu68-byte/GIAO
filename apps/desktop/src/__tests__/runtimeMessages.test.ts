import { describe, expect, test } from 'vitest'
import { getGameNames } from '@giao/go-bridge'
import {
  localizeCaptureProgress,
  localizeCaptureSourceName,
  localizeRuntimeError,
  localizeScannerProgress,
  localizeScannerStopReason,
  localizeScannerWarning,
} from '../i18n/runtimeMessages'
import { cleanIpcError } from '../utils/cleanIpcError'
import { captureDisplayStage } from '../components/scanner/CaptureImportPanel'
import { buildScannerHudHtml, localizeHudProgressMessage } from '../../electron/scannerHud'

const gameNames = getGameNames()

describe('runtimeMessages localization', () => {
  test('localizeRuntimeError preserves Chinese in chs and translates exact & regex backend errors in en', () => {
    expect(localizeRuntimeError('请先停止抓包导入再切换存档', 'chs')).toBe('请先停止抓包导入再切换存档')

    const samples: Array<[string, RegExp]> = [
      ['内置角色数据缺失，已有数据已保留。请重新解压或更新 GIAO 后再使用这些角色。', /Built-in character data is missing/i],
      ['内置角色数据加载失败，已有数据已保留。扩展接口不完整', /Failed to load built-in character data.*Incomplete extension interface/i],
      ["Error invoking remote method 'investment:compare': Error: 预算须为 0–36 金", /Cost budget must be between 0 and 36/i],
      ['缺少 Beta 角色基础资料：TestChar', /Missing Beta character base data: TestChar/i],
      ['金数分配至多支持 3 名备选五星替换角色', /Cost Budget supports up to 3 candidate 5★/i],
      ['第 2 项未能匹配技能路径 [skill, foo]，已跳过', /Target #2 could not match skill path \[skill, foo\]/i],
      ['第 1 项 (normal.0) 使用了单段命中模式 "critHit"，GIAO 将使用全局暴击模式', /Target #1 \(normal\.0\) uses per-hit mode "critHit"/i],
      ['扫描器管理员授权超时或已取消。若未见授权弹窗，请检查任务栏盾牌图标或右键「以管理员身份运行」GIAO。', /Scanner administrator authorization timed out/i],
      ['抓包采集程序：管理员授权已取消（Win32 错误码 1223）', /Packet Capture: Administrator authorization was cancelled \(Win32 error 1223\)/i],
      ['无法启动 PktMon，请确认管理员授权且没有其他抓包任务', /Could not start PktMon/i],
      ['无法将《原神》窗口置顶（当前前台窗口：未知）。请使用「启动GIAO(管理员-自动扫描).bat」并确认《原神》为窗口化或无边框模式，且未最小化。', /Could not focus Genshin Impact \(current foreground: Unknown\)/i],
      ['视频文件不存在: C:\\clips\\bag.mp4', /Video file not found: C:\\clips\\bag\.mp4/i],
      ['Genshin Impact [已最小化]', /Genshin Impact \[Minimized\]/],
    ]

    for (const [input, expected] of samples) {
      const out = localizeRuntimeError(input, 'en')
      expect(out).toMatch(expected)
      expect(out).not.toMatch(/[\u4e00-\u9fff]/)
    }

    // Unknown messages pass through safely
    expect(localizeRuntimeError('Custom unexpected message', 'en')).toBe('Custom unexpected message')
  })

  test('cleanIpcError keeps 1-arg compatibility and translates when locale is en', () => {
    expect(cleanIpcError('协议版本不兼容')).toBe('协议版本不兼容')
    expect(
      cleanIpcError(
        new Error("Error invoking remote method 'capture:start': Error: 抓包任务正在运行"),
        'en'
      )
    ).toBe('A packet capture task is already running.')
  })

  test('localizeScannerStopReason maps canonical reasons and preserved counts', () => {
    expect(localizeScannerStopReason('hotkey_f9', '已响应 F9 急停（已保留 42 件）', 'en')).toBe(
      'Stopped via F9 hotkey (42 kept)'
    )
    expect(localizeScannerStopReason('filter_reached', '已达到设定星级/等级下限，提前收工（已保留 18 件）', 'en')).toBe(
      'Filter threshold reached — stopped early (18 kept)'
    )
    expect(
      localizeScannerStopReason('scan_error', '扫描异常：目标窗口已最小化或无有效客户区，请先还原窗口（已保留 5 件）', 'en')
    ).toBe('Scanner error: Target window is minimized or has no valid client area. Restore the window first. (5 kept)')
    expect(localizeScannerStopReason('user_stop', '扫描已强制停止（已保留 12 件已回传结果）', 'en')).toBe(
      'Scan stopped by user (12 kept)'
    )
    expect(localizeScannerStopReason('done', '扫描完成', 'chs')).toBe('扫描完成')
  })

  test('localizeScannerWarning covers all parser.py warning templates', () => {
    const warnings = [
      '未能确定圣遗物套装，请核对',
      '未能确定圣遗物部位，请核对',
      '未能识别强化等级，默认 +0',
      '未能识别主词条，请核对',
      '未识别到任何副词条，请检查截屏 ROI',
      '副词条数值异常: critRate_=99.9',
      '主词条数值与等级不一致 (识别 46.6, 预期 31.1)',
      '忽略冲突副词条: atk_',
    ]
    for (const w of warnings) {
      const en = localizeScannerWarning(w, 'en', gameNames)
      expect(en).not.toMatch(/[\u4e00-\u9fff]/)
      expect(en).not.toBe(w)
    }
    expect(localizeScannerWarning('副词条数值异常: critRate_=99.9', 'en', gameNames)).toContain('CRIT Rate')
  })

  test('localizeScannerProgress translates live and video progress messages with English set names', () => {
    const live = localizeScannerProgress(
      '已识别 #12 / 队列采帧 15 (6.5 件/秒): EmblemOfSeveredFate +20',
      'en',
      gameNames
    )
    expect(live).toBe('Scanned #12 / queued 15 (6.5/s): Emblem of Severed Fate +20')

    const video = localizeScannerProgress(
      '视频识别进度 45% · 已收录 #8: GladiatorsFinale +16',
      'en',
      gameNames
    )
    expect(video).toBe("Video 45% · Found #8: Gladiator's Finale +16")

    const batch = localizeScannerProgress('正在并行解析视频帧 70%（已识别 24 件）...', 'en', gameNames)
    expect(batch).toBe('Parsing video frames 70% (24 found)...')

    const drain = localizeScannerProgress('前台采集已完成，正在并行解析最后 3 张卡片...', 'en', gameNames)
    expect(drain).toBe('Foreground capture done — parsing final 3 card(s)...')
  })

  test('capture progress & source name localization preserves captureDisplayStage matching', () => {
    const readyRaw = '采集已就绪，请从启动器启动原神并进入游戏'
    const readingRaw = '正在获取角色与背包数据'
    expect(captureDisplayStage({ type: 'progress', message: readyRaw, characters: false, items: false }, true, false)).toBe('waiting')
    expect(captureDisplayStage({ type: 'progress', message: readingRaw, characters: false, items: false }, true, false)).toBe('reading')

    expect(localizeCaptureProgress(readyRaw, 'en')).toMatch(/Capture ready/i)
    expect(localizeCaptureProgress(readingRaw, 'en')).toMatch(/Receiving character and inventory data/i)
    expect(localizeCaptureProgress('已获得管理员权限，正在初始化网络采集…', 'en')).toMatch(
      /Administrator privileges granted/i
    )

    expect(
      localizeCaptureSourceName('抓包导入 · 账号 acc1234567 · 最低 +16 · 已忽略展示角色 Furina、Bennett', 'en')
    ).toBe('Packet Capture · Account acc1234567 · Min +16 · Ignored showcase: Furina, Bennett')
  })

  test('scanner HUD HTML and progress helper support English cleanly', () => {
    const html = buildScannerHudHtml('en')
    expect(html).toContain('<html lang="en">')
    expect(html).toContain('GIAO Scanning')
    expect(html).toContain('0 pcs')
    expect(html).toContain('Press F9 / Esc or move mouse to stop')
    expect(html).toContain('>Stop</button>')
    expect(localizeHudProgressMessage('等待游戏画面就绪...', 'en')).toBe('Waiting for game frame...')
  })
})
