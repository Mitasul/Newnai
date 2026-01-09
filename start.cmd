@echo off
setlocal
REM ASCII-safe minimal starter to avoid mojibake. No Unicode output here.

REM go to script directory
cd /d "%~dp0"

echo ===========================================
echo New NAI - Start (ASCII safe)
echo ===========================================

REM pick a Node binary
set "NODE_BIN=node"
where node >nul 2>nul
if errorlevel 1 (
  if exist "_node\node.exe" (
    set "NODE_BIN=_node\node.exe"
  ) else (
    echo Node.js not found.
    echo Please run run.bat first to install a portable Node, or install Node LTS and re-run this file.
    pause
    exit /b 1
  )
)

echo Using: %NODE_BIN%

REM resolve PORT: env > 9180
if not defined PORT set "PORT=9180"
echo Port: %PORT%

REM ensure npm available (ASCII-only messages)
set "NPM_CMD=npm"
where npm >nul 2>nul
if errorlevel 1 (
  echo npm not found in PATH.
  echo If you need portable Node with npm, please use run.bat (it installs portable Node and wires npm).
  pause
  exit /b 1
)

echo Installing dependencies (or verifying)...
if exist "node_modules\express\package.json" (
  echo Dependencies detected. Skipping install.
) else (
  if exist "package-lock.json" (
    %NPM_CMD% ci
  ) else (
    %NPM_CMD% install
  )
  if errorlevel 1 (
    echo Dependency install failed.
    pause
    exit /b 1
  )
)

REM open browser first to show a tab even if server is still starting
echo Opening http://127.0.0.1:%PORT%
start "" "http://127.0.0.1:%PORT%"

REM avoid duplicate auto-open inside server
set "AUTO_OPEN_BROWSER=0"
set "HOST=127.0.0.1"

echo Starting server...
"%NODE_BIN%" server.js

echo.
echo Server exited. Press any key to close.
pause