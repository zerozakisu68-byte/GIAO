// @vitest-environment node
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, test } from 'vitest'
import { applyArtifactDiff, computeArtifactDiff, DatabaseRegistry } from '@giao/go-bridge'
import { ScannerSidecarManager } from '../scannerSidecar'

const repoRoot = path.resolve(__dirname, '../../../..')
const tempDirs: string[] = []
const managers: ScannerSidecarManager[] = []

afterEach(() => {
  while (managers.length > 0) {
    managers.pop()!.dispose()
  }
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true })
  }
})

describe('End-to-End Electron Sidecar <-> Python RapidOCR <-> GO Bridge Diff Merge', () => {
  test('spawns real Python scanner RPC, OCRs Chinese artifact PNG, computes diff, and merges into FileDBStorage', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'giao-e2e-'))
    tempDirs.push(tmpDir)

    const sidecar = new ScannerSidecarManager(repoRoot)
    managers.push(sidecar)

    const status = sidecar.getStatus()
    expect(status.available).toBe(true)
    expect(status.pythonPath).toBeTruthy()

    // Render a real Simplified Chinese artifact card PNG using venv Pillow
    const pngPath = path.join(tmpDir, 'raiden_flower.png')
    const renderScript = `
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
font_path = next(p for p in [Path(r"C:\\Windows\\Fonts\\msyh.ttc"), Path(r"C:\\Windows\\Fonts\\simhei.ttf")] if p.exists())
img = Image.new("RGB", (420, 700), (236, 229, 216))
draw = ImageDraw.Draw(img)
draw.rectangle([(0, 0), (420, 220)], fill=(190, 108, 50))
draw.rectangle([(345, 240), (378, 273)], fill=(235, 90, 80))
f_title = ImageFont.truetype(str(font_path), 28)
f_sub = ImageFont.truetype(str(font_path), 22)
f_val = ImageFont.truetype(str(font_path), 36)
f_body = ImageFont.truetype(str(font_path), 24)
draw.text((24, 18), "明威之镡", fill=(255, 255, 255), font=f_title)
draw.text((24, 64), "生之花", fill=(245, 245, 245), font=f_sub)
draw.text((24, 118), "生命值", fill=(235, 225, 210), font=f_sub)
draw.text((24, 150), "4,780", fill=(255, 255, 255), font=f_val)
draw.rectangle([(24, 240), (96, 278)], fill=(65, 72, 85))
draw.text((34, 245), "+20", fill=(255, 255, 255), font=f_body)
for i, line in enumerate(["·暴击率+10.5%", "·暴击伤害+21.0%", "·元素充能效率+11.7%", "·攻击力+5.3%"]):
    draw.text((28, 305 + i * 42), line, fill=(55, 62, 74), font=f_body)
draw.text((28, 500), "绝缘之旗印：", fill=(82, 138, 72), font=f_body)
draw.text((28, 635), "雷电将军已装备", fill=(70, 76, 88), font=f_body)
img.save(r"${pngPath.replace(/\\/g, '\\\\')}")
`
    execFileSync(status.pythonPath!, ['-c', renderScript], { encoding: 'utf-8' })
    expect(fs.existsSync(pngPath)).toBe(true)

    // 1. Query windows over real stdio JSON-RPC
    const windows = await sidecar.listWindows()
    expect(Array.isArray(windows)).toBe(true)

    // 2. Scan rendered PNG over real stdio JSON-RPC
    const scanned = await sidecar.scanImages([pngPath], 'auto')
    expect(scanned.artifacts.length).toBe(1)
    expect(scanned.artifacts[0]!.setKey).toBe('EmblemOfSeveredFate')
    expect(scanned.artifacts[0]!.location).toBe('RaidenShogun')

    // 3. Compute diff and merge into fresh local FileDBStorage + verify snapshot & persistence
    const registry = new DatabaseRegistry(path.join(tmpDir, 'db'))
    const { db, storage } = registry.openSlot('default')
    const diff = computeArtifactDiff(db.arts.values, scanned.artifacts, scanned.scanMetaByIndex)
    expect(diff.addedCount).toBe(1)

    const snap = registry.createSnapshot('default', 'pre_e2e_merge')
    expect(snap.artifactCount).toBe(0)

    const merged = applyArtifactDiff(db, diff)
    expect(merged.added).toBe(1)
    const saved = registry.saveSlot('default', db, storage)
    expect(saved.artifactCount).toBe(1)

    // Reopen from disk and verify persisted GOOD v3 artifact
    const exported = registry.exportGOOD('default')
    expect(exported.version).toBe(3)
    expect(exported.artifacts?.[0]?.setKey).toBe('EmblemOfSeveredFate')
    expect(exported.artifacts?.[0]?.level).toBe(20)
  })
})
