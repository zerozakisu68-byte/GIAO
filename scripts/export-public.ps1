# Export the files meant for the public GitHub repository into a separate folder.
# The private working repo (internal docs, agent notes, history) is left untouched.
#
# Usage (from the repo root):
#   powershell -ExecutionPolicy Bypass -File scripts\export-public.ps1 [-Dest D:\GIAO-public]
#
# The destination must not exist or must be empty; nothing is overwritten or deleted.
param(
  [string]$Dest = (Join-Path (Split-Path -Parent $PSScriptRoot) '..\GIAO-public')
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$repoRoot = Split-Path -Parent $PSScriptRoot
$Dest = [IO.Path]::GetFullPath($Dest)

# Paths (regex, forward slashes, relative to repo root) that stay private.
$exclude = @(
  '^docs/(?!I18N_CONTRIBUTING\.md$|architecture\.md$|scanner-calibration\.md$|release-notes/)', # internal plans, reports, screenshots
  '^AGENTS\.md$', '^GEMINI\.md$', '^\.agents/', '^\.claude/', '^\.impeccable/',             # agent instructions (local paths)
  '^scanner/last_scan_diag\.json$',                                                          # local scan output
  '^scanner/build_work/',                                                                   # generated PyInstaller spec with absolute build paths
  '^scripts/capture-.*\.ts$', '^scripts/cleanup-069-approved\.ps1$',                         # scripts that write into internal docs
  '^scripts/verify-eight-fixes\.cjs$', '^scripts/verify-patch-067\.cjs$',
  '^vendor/genshin-optimizer$', '^\.gitmodules$'                                             # submodule: re-added in the public repo
)

if (Test-Path -LiteralPath $Dest) {
  if (Get-ChildItem -LiteralPath $Dest -Force | Select-Object -First 1) {
    throw "Destination is not empty: $Dest"
  }
}

Push-Location $repoRoot
try {
  $raw = git -c core.quotepath=off ls-files --cached --others --exclude-standard -z
  if ($LASTEXITCODE -ne 0) { throw 'git ls-files failed' }
  $files = ($raw -join '') -split "`0" | Where-Object { $_ }
  $kept = @(); $skipped = 0
  foreach ($f in $files) {
    $private = $false
    foreach ($re in $exclude) { if ($f -match $re) { $private = $true; break } }
    if ($private) { $skipped++ } else { $kept += $f }
  }

  foreach ($f in $kept) {
    $src = Join-Path $repoRoot $f
    if (-not (Test-Path -LiteralPath $src -PathType Leaf)) { continue } # deleted in working tree
    $dst = Join-Path $Dest $f
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $dst) | Out-Null
    Copy-Item -LiteralPath $src -Destination $dst
  }

  $goCommit = (git -C vendor/genshin-optimizer rev-parse HEAD).Trim()
  $goUrl = (git config -f .gitmodules submodule.vendor/genshin-optimizer.url).Trim()
} finally {
  Pop-Location
}

Write-Host "Exported $($kept.Count) files, kept $skipped private -> $Dest"
Write-Host ''
Write-Host 'Next steps (in the destination folder):'
Write-Host '  git init -b main'
Write-Host "  git submodule add -b master $goUrl vendor/genshin-optimizer"
Write-Host "  git -C vendor/genshin-optimizer checkout $goCommit"
Write-Host '  git add -A'
Write-Host '  git commit -m "GIAO v0.7.3"   # use your GitHub noreply email as the author'
