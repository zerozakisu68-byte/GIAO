import { BrowserWindow, screen } from 'electron'

export type HudLocale = 'chs' | 'en'

export interface ScannerHudPayload {
  mode: string
  scannedCount: number
  message: string
  artifactTitle?: string
  thumbnailBase64?: string
  stopping?: boolean
  locale?: HudLocale
}

export function localizeHudProgressMessage(message: string, locale: HudLocale): string {
  if (!message || locale === 'chs') return message
  if (message === '正在将《原神》置顶并启动扫描...') return 'Focusing Genshin Impact and starting scan...'
  if (message === '正在安全急停并保留已识别圣遗物...') return 'Stopping safely and keeping scanned artifacts...'
  if (message === '等待游戏画面就绪...') return 'Waiting for game frame...'
  if (message === '等待切至《原神》窗口前台（DX11 画面后台无法直接抓取，请点进原神窗口）...') {
    return 'Waiting for Genshin Impact in foreground...'
  }
  if (message.startsWith('33Hz 高速实时抓帧已开启')) {
    return '33Hz live watch active — press F9 / Esc or Stop to finish'
  }
  if (message.startsWith('正在置顶《原神》并启动零漂移视觉寻格扫描')) {
    return 'Focusing Genshin Impact — press F9 / Esc or move mouse to stop'
  }
  if (message.startsWith('抓到黑屏帧，已安全停止')) {
    return 'Captured blank frame — stopped safely'
  }
  const drain = message.match(/^前台采集已完成，正在并行解析最后 (\d+) 张卡片\.\.\.$/)
  if (drain) return `Capture done — parsing final ${drain[1]} card(s)...`
  return message
}

export function buildScannerHudHtml(locale: HudLocale = 'chs'): string {
  const isEn = locale === 'en'
  const initLang = isEn ? 'en' : 'zh-CN'
  const initMode = isEn ? 'GIAO Scanning' : 'GIAO 扫描中'
  const initCount = isEn ? '0 pcs' : '0 件'
  const initMsg = isEn ? 'Focusing Genshin Impact...' : '正在准备前置《原神》...'
  const initHint = isEn ? 'Press F9 / Esc or move mouse to stop' : '按 F9 / Esc 或晃动鼠标急停'
  const initStop = isEn ? 'Stop' : '停止扫描'

  return `<!doctype html>
<html lang="${initLang}">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; font-family: "Segoe UI", "Microsoft YaHei UI", sans-serif; user-select: none; }
  html, body { width: 100%; height: 100%; background: transparent; overflow: hidden; }
  .card {
    width: 344px;
    height: 112px;
    border-radius: 14px;
    background: rgba(11, 16, 29, 0.92);
    border: 1px solid rgba(251, 191, 36, 0.45);
    box-shadow: 0 10px 30px rgba(0, 0, 0, 0.55);
    color: #f1f5f9;
    padding: 10px 12px;
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .thumb {
    width: 56px;
    height: 88px;
    border-radius: 8px;
    border: 1px solid rgba(148, 163, 184, 0.35);
    background: rgba(15, 23, 42, 0.9);
    object-fit: cover;
    flex-shrink: 0;
    display: none;
  }
  .body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
  .top { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
  .badge {
    display: inline-flex; align-items: center; gap: 6px;
    font-size: 11px; font-weight: 700; color: #fbbf24;
  }
  .dot {
    width: 8px; height: 8px; border-radius: 50%; background: #34d399;
    box-shadow: 0 0 8px #34d399;
  }
  .count { font-size: 16px; font-weight: 800; font-variant-numeric: tabular-nums; color: #ffffff; }
  .msg { font-size: 11px; color: #cbd5e1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .hint { font-size: 10px; color: #94a3b8; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .actions { display: flex; align-items: center; justify-content: space-between; margin-top: 2px; gap: 6px; }
  .stop-btn {
    border: 1px solid rgba(244, 63, 94, 0.7);
    background: linear-gradient(135deg, #e11d48, #be123c);
    color: #ffffff;
    font-size: 11px;
    font-weight: 700;
    padding: 4px 10px;
    border-radius: 8px;
    cursor: pointer;
    flex-shrink: 0;
  }
  .stop-btn:hover { background: linear-gradient(135deg, #f43f5e, #e11d48); }
</style>
</head>
<body>
  <div class="card">
    <img id="thumb" class="thumb" alt="card" />
    <div class="body">
      <div class="top">
        <span class="badge"><span id="dot" class="dot"></span><span id="mode">${initMode}</span></span>
        <span class="count" id="count">${initCount}</span>
      </div>
      <div class="msg" id="msg">${initMsg}</div>
      <div class="actions">
        <span class="hint" id="hint">${initHint}</span>
        <button class="stop-btn" id="stop-btn" onclick="console.log('__GIAO_HUD_STOP__')">${initStop}</button>
      </div>
    </div>
  </div>
  <script>
    window.__updateHud = function (p) {
      if (!p) return;
      var isEn = p.locale === 'en';
      document.documentElement.lang = isEn ? 'en' : 'zh-CN';
      document.getElementById('count').textContent = (p.scannedCount || 0) + (isEn ? ' pcs' : ' 件');
      document.getElementById('mode').textContent = p.stopping
        ? (isEn ? 'Stopping safely...' : '正在安全急停...')
        : (p.mode === 'manual_watch'
            ? (isEn ? 'Live Watch' : '实时抓帧监听')
            : (isEn ? 'Auto-Scroll Scanning' : '全自动扫描中'));
      document.getElementById('hint').textContent = isEn
        ? 'Press F9 / Esc or move mouse to stop'
        : '按 F9 / Esc 或晃动鼠标急停';
      document.getElementById('stop-btn').textContent = isEn ? 'Stop' : '停止扫描';
      document.getElementById('msg').textContent = p.artifactTitle || p.message || '';
      var dot = document.getElementById('dot');
      dot.style.background = p.stopping ? '#f43f5e' : '#34d399';
      dot.style.boxShadow = p.stopping ? '0 0 8px #f43f5e' : '0 0 8px #34d399';
      var img = document.getElementById('thumb');
      if (p.thumbnailBase64) {
        img.src = 'data:image/png;base64,' + p.thumbnailBase64;
        img.style.display = 'block';
      }
    };
  </script>
</body>
</html>`
}

/**
 * Non-focus-stealing mini always-on-top HUD overlay displayed in the top-right corner
 * while live scanning Genshin Impact so the user sees live progress & can click Stop
 * without ever stealing foreground focus from the game window.
 */
export class ScannerHudController {
  private win: BrowserWindow | null = null
  private ready = false
  private pendingPayload: ScannerHudPayload | null = null

  show(initial: ScannerHudPayload, onStopClicked: () => void): void {
    this.pendingPayload = initial
    if (this.win && !this.win.isDestroyed()) {
      this.update(initial)
      this.win.showInactive()
      return
    }

    const display = screen.getPrimaryDisplay()
    const wa = display.workArea
    const width = 348
    const height = 116
    const x = Math.max(wa.x + 8, wa.x + wa.width - width - 16)
    const y = wa.y + 14

    this.ready = false
    const hud = new BrowserWindow({
      width,
      height,
      x,
      y,
      frame: false,
      transparent: true,
      alwaysOnTop: true,
      focusable: false,
      skipTaskbar: true,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      hasShadow: false,
      show: false,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    })

    hud.setAlwaysOnTop(true, 'screen-saver')
    hud.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })

    hud.webContents.on('console-message', (_ev, _level, message) => {
      if (message === '__GIAO_HUD_STOP__') {
        onStopClicked()
      }
    })

    hud.webContents.once('did-finish-load', () => {
      this.ready = true
      if (this.pendingPayload) {
        this.update(this.pendingPayload)
      }
      if (!hud.isDestroyed()) {
        hud.showInactive()
      }
    })

    hud.on('closed', () => {
      this.win = null
      this.ready = false
    })

    const html = buildScannerHudHtml(initial.locale ?? 'chs')
    void hud.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)
    this.win = hud
  }

  update(payload: ScannerHudPayload): void {
    this.pendingPayload = payload
    if (!this.win || this.win.isDestroyed() || !this.ready) return
    const js = `window.__updateHud && window.__updateHud(${JSON.stringify(payload)});`
    void this.win.webContents.executeJavaScript(js).catch(() => {})
  }

  hide(): void {
    if (this.win && !this.win.isDestroyed()) {
      this.win.close()
    }
    this.win = null
    this.ready = false
    this.pendingPayload = null
  }
}
