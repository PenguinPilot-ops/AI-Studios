@echo off
cd /d "%~dp0"
title AI Studios
where node.exe >nul 2>nul
if not errorlevel 1 (
  node.exe server.mjs --open
) else (
  powershell.exe -NoProfile -Command "$runtime = Get-AppxPackage 'OpenAI.CodexPrimaryRuntime*' | Sort-Object Version -Descending | Select-Object -First 1; if ($runtime) { & (Join-Path $runtime.InstallLocation 'dependencies\node\bin\node.exe') server.mjs --open } else { Write-Host 'Bitte Node.js ab Version 22 installieren.'; exit 1 }"
)
if errorlevel 1 pause
