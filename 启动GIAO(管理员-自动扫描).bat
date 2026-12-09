@echo off
cd /d "%~dp0"
set "GIAO_SCANNER_ELEVATED=1"
start "" "%~dp0node_modules\electron\dist\electron.exe" "%~dp0apps\desktop"
