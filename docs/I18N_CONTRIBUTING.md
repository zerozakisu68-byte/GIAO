# GIAO Internationalization (i18n) Contribution Guide

Thank you for helping improve GIAO's localization! This guide explains how GIAO's bilingual (`chs` / `en`) architecture works, the terminology standards we enforce, how to polish existing English buff labels, and how to add new languages.

---

## 1. Architecture Overview

GIAO splits localization into four clean layers so that game data stays aligned with upstream Genshin Optimizer while desktop UI strings remain easy to audit and maintain:

| Layer | Key Files | Responsibility |
| --- | --- | --- |
| **Locale Normalization & Persistence** | `packages/go-bridge/src/i18n/localeMapper.ts`<br>`apps/desktop/src/stores/appStore.ts`<br>`apps/desktop/electron/main.ts` | Normalizes OS/BCP-47 locales (`zh-CN` → `chs`, `en-US` → `en`), persists user choice in `localStorage` (`giao.locale.v1`), and syncs `app:setLocale` via IPC to Electron main (window title, native file dialogs, and scanner HUD). |
| **Game Data & Engine Labels** | `packages/go-bridge/src/engine/FormulaNames.ts`<br>`packages/go-bridge/src/engine/OptimizerAdapter.ts`<br>`packages/go-bridge/src/engine/ConditionalLabels.ts`<br>`packages/go-bridge/src/engine/WeaponConditionalLabels.ts`<br>`apps/desktop/src/utils/gameDisplay.ts` | Pulls official character, weapon, artifact set, and stat names from `vendor/genshin-optimizer`; localizes formula names, damage breakdown stage labels (`inspectFormulaDebug`), and conditional buff descriptions. |
| **Desktop UI Dictionaries** | `apps/desktop/src/i18n/uiStrings.ts`<br>`apps/desktop/src/i18n/investmentStrings.ts` | Structured `chs` / `en` dictionaries for navigation, Dashboard, Artifacts, Roster, Optimizer, Scanner, Databases, and the Constellation / Cost Budget / Teammate Swap modal. |
| **Runtime / Sidecar Translation** | `apps/desktop/src/i18n/runtimeMessages.ts`<br>`apps/desktop/src/utils/cleanIpcError.ts`<br>`apps/desktop/electron/scannerHud.ts` | Translates runtime errors, warnings, OCR progress/stop reasons, and packet-capture status messages emitted by Electron, `go-bridge`, Python `giao-scanner.exe`, and Rust `giao-capture.exe` without needing to rebuild native binaries. |

> **Important**: Never edit files inside `vendor/genshin-optimizer/`. It is a read-only upstream submodule.

---

## 2. English Terminology Glossary (Genshin EN / KQM / GO Standard)

To keep GIAO immediately familiar to English-speaking Genshin Impact players and theorycrafters, use these exact terms:

| Chinese Concept | Preferred English | Avoid |
| --- | --- | --- |
| 金数 / 金数分配 / 预算 / 0 金 / 1 金 | **Cost** / **5★ Cost** / **Cost Budget** / **0 Cost** / **1 Cost** | ~~gold~~, ~~0g~~, ~~1g~~, ~~Gold Cost~~ |
| 期望伤害 | **Average DMG** / **Avg DMG** | ~~Expected damage~~ |
| 命座收益 | **Constellations** | ~~Constellation profit~~ |
| 替换队友 | **Teammate Swap** | ~~Replace teammate~~ (for tab/mode titles) |
| 重新优化 / 精算 | **Re-optimize** / **Full Calculation** | ~~Fine calculation~~ |
| 圣遗物部位（紧凑布局） | **Flower / Plume / Sands / Goblet / Circlet** | Full titles (`Goblet of Eonothem`) in tight columns |
| 默认存档名 (`主账号存档`) | **Main Account** (display-only via `localizeSlotDisplayName`) | Do not mutate persisted disk slot names |

---

## 3. Automated AST & Contract Guard

GIAO runs an automated localization guard in `apps/desktop/src/__tests__/EnglishI18nGuard.test.ts` with three checks:

1. **Zero unguarded Chinese UI literals**: Parses every `.ts` / `.tsx` file in `apps/desktop/src/` (excluding `__tests__/` and `src/i18n/`) with the TypeScript Compiler API and fails if any string or JSX text containing CJK characters is not guarded by a `locale === 'chs'` / `chs ? ... : ...` branch or paired with an English counterpart (`{ chs, en }`, `[chs, en]`, etc.).
2. **Zero banned legacy English terms**: Scans `apps/desktop/src/` (including `src/i18n/`) to ensure banned mistranslations such as `Expected damage`, `0g`, `1g`, `0-gold`, `1-gold`, and `Gold Cost` never regress.
3. **100% Formula Breakdown Stage Parity**: Verifies that every Chinese stage label pushed into `overlayCtx.explain` in `packages/go-bridge/src/engine/OptimizerAdapter.ts` and `LunarStellarOverlay.ts` has a matching English translation inside `inspectFormulaDebug`.

Run the guard locally in ~2 seconds:
```powershell
npm.cmd --workspace @giao/desktop run test -- src/__tests__/EnglishI18nGuard.test.ts --maxWorkers=2
```

---

## 4. Good First Issue: Polishing Conditional Buff Descriptions

In `packages/go-bridge/src/engine/ConditionalLabels.ts` and `WeaponConditionalLabels.ts`, roughly 250 hand-written conditional buff descriptions currently provide clarified Chinese labels (`COMMON: Record<string, string>`), while English mode falls back to Genshin Optimizer's raw internal keys or generic labels.

### How to Add Native English Descriptions

Look at how `DURIN` is structured at the top of `packages/go-bridge/src/engine/ConditionalLabels.ts`:

```ts
const DURIN: Record<string, [string, string]> = {
  a1WhiteAnemo: ['白化形态：火扩散条件有效', 'White form: Pyro Swirl condition'],
  c2Hydro: ['二命：蒸发触发后的水元素条件', 'C2: Hydro condition after Vaporize'],
}
```

To localize entries in `COMMON` or per-character/weapon maps:
1. Convert `string` entries (or add a sibling `COMMON_EN: Record<string, string>`) to `[chs, en]` tuples.
2. In the resolver function (`clarifyConditionalLabel` / `clarifyWeaponConditional`), return `entry[locale === 'chs' ? 0 : 1]` when `locale === 'en'`.
3. Keep labels concise (under ~55 characters) so buff trigger cards fit cleanly in the 3-column Team Buff Studio at `1120×720`.
4. Add or update unit assertions in `packages/go-bridge/src/__tests__/labels060.test.ts`.

---

## 5. Adding a New UI Language (e.g., `ja`, `ko`, `cht`)

`packages/go-bridge/src/i18n/localeMapper.ts` already maps 15 official Genshin Optimizer locales (`chs`, `cht`, `en`, `ja`, `ko`, `de`, `es`, `fr`, `id`, `it`, `pt`, `ru`, `th`, `tr`, `vi`). To add a 3rd desktop UI language:

1. **Widen `UiLocale`** in `packages/go-bridge/src/i18n/localeMapper.ts` (e.g. `export type UiLocale = 'chs' | 'en' | 'ja'`) and update `normalizeUiLocale` + `GameNamesBundle` loading so `getGameNames()` exports that GO locale.
2. **Add dictionary modules**:
   - Add the new locale object in `apps/desktop/src/i18n/uiStrings.ts` and `apps/desktop/src/i18n/investmentStrings.ts`.
   - Add runtime error/scanner translations in `apps/desktop/src/i18n/runtimeMessages.ts`.
   - Add formula stage labels in `packages/go-bridge/src/engine/OptimizerAdapter.ts` (`inspectFormulaDebug`).
3. **Update inline bilingual checks**: Replace binary `locale === 'chs' ? ... : ...` checks in components with dictionary lookups or a `pickLocale(locale, { chs, en, ja })` helper.
4. **Update Electron main & HUD**: Update `getWindowTitle`, dialog labels in `apps/desktop/electron/main.ts`, `buildScannerHudHtml` in `apps/desktop/electron/scannerHud.ts`, and `keepLocales` in `scripts/package-portable.mjs`.
5. **Update the Language Switcher**: Change the `toggleLocale` toggle in `AppShell.tsx` / `appStore.ts` to a compact locale menu.

---

## 6. Pre-PR Verification Checklist

Before opening a pull request, run these checks **serially** (avoid running `@giao/go-bridge` and `@giao/desktop` Vitest in parallel on Windows to prevent out-of-memory crashes):

```powershell
# 1. Type-check both workspaces
npm.cmd run typecheck

# 2. Run AST & terminology guard + runtime message tests
npm.cmd --workspace @giao/desktop run test -- src/__tests__/EnglishI18nGuard.test.ts src/__tests__/runtimeMessages.test.ts --maxWorkers=2

# 3. Run full test suites serially
npm.cmd --workspace @giao/go-bridge run test -- --maxWorkers=2
npm.cmd --workspace @giao/desktop run test -- --maxWorkers=2

# 4. Verify production desktop build
npm.cmd run build:desktop
```

If you changed any layout or added long translated labels, please verify the UI at both **`1440×900`** and the minimum window size **`1120×720`** to confirm there is no text clipping, horizontal overflow, or wrapped button distortion.
