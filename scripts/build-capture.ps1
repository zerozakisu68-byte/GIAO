$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$env:CARGO_HOME=Join-Path $root 'capture/.tools/cargo'
$env:RUSTUP_HOME=Join-Path $root 'capture/.tools/rustup'
$compiler=Join-Path $root 'capture/.tools/w64devkit/bin'
$runtime=Join-Path $env:RUSTUP_HOME 'toolchains/stable-x86_64-pc-windows-gnu/bin'
$env:PATH="$runtime;$compiler;$env:PATH"
$env:PATH="$env:CARGO_HOME/bin;$env:PATH"
$env:RUSTFLAGS='-C linker=gcc.exe -C link-self-contained=yes -C debuginfo=0 -C link-arg=-Wl,--stack,16777216' 
& cargo build --release --manifest-path (Join-Path $root 'capture/Cargo.toml')
if($LASTEXITCODE -ne 0){exit $LASTEXITCODE}
$dest=Join-Path $root 'capture/dist'
New-Item -ItemType Directory -Force -Path $dest | Out-Null
Copy-Item -LiteralPath (Join-Path $root 'capture/target/release/giao-capture.exe') -Destination $dest
Copy-Item -LiteralPath (Join-Path $root 'capture/protocol') -Destination $dest -Recurse -Force
Copy-Item -LiteralPath (Join-Path $root 'capture/licenses') -Destination $dest -Recurse -Force
