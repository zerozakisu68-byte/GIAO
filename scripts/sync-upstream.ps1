$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $RepoRoot

Write-Host "=== 1. Updating read-only genshin-optimizer submodule ===" -ForegroundColor Cyan
git submodule update --remote vendor/genshin-optimizer
$dirty = git -C "$RepoRoot\vendor\genshin-optimizer" status --short
if ($dirty) {
  throw "Submodule vendor/genshin-optimizer has unexpected local modifications:`n$dirty"
}

Write-Host "=== 2. Re-exporting bilingual scanner dictionary & UI game names ===" -ForegroundColor Cyan
node packages\go-bridge\scripts\export-scanner-dict.mjs

Write-Host "=== 3. Running bridge, desktop, and Python scanner verification suites ===" -ForegroundColor Cyan
npm.cmd --workspace @giao/go-bridge run typecheck
npm.cmd --workspace @giao/go-bridge run test
npm.cmd --workspace @giao/desktop run typecheck
npm.cmd --workspace @giao/desktop run test
& "$RepoRoot\scanner\.venv\Scripts\pytest.exe" "$RepoRoot\scanner\tests" -v

Write-Host "=== Sync & verification completed cleanly! ===" -ForegroundColor Green
