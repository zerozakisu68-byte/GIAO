**English** | [简体中文](README.md)

# GIAO — Local Genshin Impact Artifact Optimizer

> **About this translation:** The English text in this project (this README, release notes, and much of the app's English UI) is largely AI-translated from Chinese. Some game terms may not match the official English names or the wording used by the community. Corrections are very welcome via Issues or Pull Requests.

A Windows desktop app built on the calculation engine of [Genshin Optimizer (GO)](https://github.com/frzyc/genshin-optimizer). It runs fully offline, with no ads and no storage limits, and the UI can be switched between Chinese and English at any time.

> This is a fan-made tool and is not affiliated with miHoYo / HoYoverse. Game names, images, and other assets belong to their respective owners.

## Features

- **Artifact import**: live recognition while you flip pages with a controller, fully automatic OCR scanning, video and screenshot recognition, and packet-capture import (characters, weapons, and artifacts in one go), plus GOOD v1–v3 import/export. Changes are listed for review before merging, and a snapshot is saved automatically.
- **Artifact inventory**: card and table views, crit value, useful substats and roll tiers, and one-click fodder search.
- **Build optimization**: 4-member teams with elemental resonance, teammate gear linked to your inventory, and per-buff toggles for talents, weapons, and sets. Optimize a single skill or a multi-hit rotation, with set, main stat, and stat-floor constraints, using a multi-threaded solver.
- **Comparison tools**: same-substat set comparison, main stat comparison, theoretical max-stat simulation, weapon comparison, and a full damage sheet with formula breakdowns.
- **Constellation and pull planning**: per-constellation gain tables, and a 5★ budget planner that compares constellations, weapons, and teammate swaps, optionally re-optimizing artifacts for each option.

## Download

Download `GIAO-Portable-v<version>.zip` from [Releases](../../releases), extract it, and run `GIAO.exe`.

Later minor versions (for example, catching up with a game update) may ship only as an update package, `GIAO-Patch-v<version>.zip`: extract it and run 双击更新GIAO.bat; your data is kept. An update package only applies on top of the full package named in its release notes; first-time users should download the full package.

## Things to know

- Windows 10/11 (x64) only.
- OCR scanning reads artifacts only, and the game language must be Simplified Chinese or English. Run the game in windowed or borderless mode, with HDR and color filters turned off.
- When automatic scanning starts, GIAO asks once for administrator rights (needed when the game runs as administrator; only the scanner is elevated). It takes control of the mouse; press F9 to stop. Flipping pages too fast with a controller may skip items, so check the count afterwards.
- Packet-capture import needs administrator rights. Start capturing on the login screen before entering the game; it cannot read an already logged-in session.
- After a game update, packet capture may stop working for a while, and new characters, weapons and artifact sets can only be recognized and calculated once GIAO is updated.
- New characters, weapons, and sets that GO does not support yet are added by GIAO in advance (marked Beta). Their numbers may differ from the live game.
- Damage is the crit-weighted average. Only the main DPS's artifacts are re-optimized; teammates keep their current gear.
- The pull budget counts one constellation or one limited 5★ weapon as one 5★ pull. Pity and 50/50 losses are not modeled, and only plans that spend exactly the full budget are counted.
- Results are single-character theoretical calculations under the conditions you set. They do not account for real rotations, energy particles, enemy movement, interruptions, or how much damage sub-DPS units deal. Use them to compare builds and plan pulls.
- Data is stored locally only (`%APPDATA%\@giao\desktop\giao-data`). Export your save before moving to another PC.

## Why damage can differ slightly from the game or the GO website

1. **Hidden decimals**: In-game substat values have more decimal places than the game displays. Scanning and GOOD import only see the displayed value, so GIAO reconstructs the rolls from the roll-tier table; each substat can be off by up to about 0.03%. Packet capture reads the actual roll tiers and is the most accurate.
2. **Float precision**: The game uses single-precision floats and GIAO uses double precision, so the last digit of a large damage number may differ by 1.
3. **Calculation engine**: GIAO uses GO's newer Pando engine, while the GO website still uses the older Waverider engine, so formulas for some characters and newer reactions may differ slightly.

These differences are usually far below 1% and do not change which build is better. If the same configuration shows two different numbers inside GIAO, please report it.

## Feedback

Please open an [Issue](../../issues) with as much detail as possible. The easiest way: click **Diagnostics** at the bottom of the left sidebar and attach the zip it creates, together with your screenshots. The bundle holds version and system info, runtime logs, the last scan statistics, UI settings and a screenshot of the GIAO window, plus the active save if you tick that box. Your Windows user name, home-folder paths and account identifiers are removed.

Please also include:

- Game resolution and window mode
- The feature involved, and steps to reproduce
- Expected result and actual result
- A full screenshot of the problem; for calculation issues, also a screenshot of the formula breakdown in the damage sheet

## Development

Requirements: Windows 10/11 x64, Node.js 24.x, Git. In PowerShell, use `npm.cmd`.

```powershell
git submodule update --init --recursive
npm.cmd install
npm.cmd run dev:desktop
```

```powershell
npm.cmd run typecheck
npm.cmd run verify:calculation
# Run the two test suites one after the other to avoid running out of memory
npm.cmd --workspace @giao/go-bridge run test -- --maxWorkers=2
npm.cmd --workspace @giao/desktop run test -- --maxWorkers=2
npm.cmd run build:desktop
```

Release packaging:

```powershell
# Full package: release/GIAO-Portable-v<version>.zip, plus release-manifests/GIAO-Portable-v<version>.json (file list; commit it with the release)
npm.cmd run release:portable
# Update package: only the files that differ from the newest full package; write docs/release-notes/v<version>.md first
npm.cmd run release:patch
```

Repository layout:

```text
vendor/genshin-optimizer/   Read-only GO upstream submodule (do not edit directly)
packages/go-bridge/         GO engine adapter, local storage, GOOD diff merge, i18n
apps/desktop/               Electron main process and React UI
scanner/                    Python OCR scanner
capture/                    Rust packet-capture importer
scripts/                    Packaging and verification scripts
```

Translation contributions: see [docs/I18N_CONTRIBUTING.md](docs/I18N_CONTRIBUTING.md).

## Acknowledgments

- [Genshin Optimizer](https://github.com/frzyc/genshin-optimizer): calculation engine, GOOD format, game data, and assets
- [RapidOCR](https://github.com/RapidAI/RapidOCR) / ONNX Runtime: offline OCR
- Third-party components and licenses used by packet-capture import are listed in `capture/licenses/`
