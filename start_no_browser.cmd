@echo off
setlocal EnableDelayedExpansion
REM ASCII-only starter to avoid mojibake and window auto-close issues.

REM Go to script directory
cd /d "%~dp0"

echo ===========================================
echo New NAI - Start (no browser, ASCII only)
echo ===========================================

REM Pick a Node binary: PATH first, then portable _node\node.exe
set "NODE_BIN=node"
where node >nul 2>nul
if errorlevel 1 (
  if exist "_node\node.exe" (
    set "NODE_BIN=_node\node.exe"
  ) else (
    echo Node.js not found. Use run.bat to install portable Node, or install Node LTS and re-run.
    pause
    exit /b 1
  )
)

REM Resolve desired start port:
REM 1) If PORT is already set from environment, respect it.
REM 2) Else default to 9180.
set "HOST=127.0.0.1"
if defined PORT (
  set "START_PORT=%PORT%"
) else (
  set "START_PORT=9180"
)

REM Probe a free port from START_PORT upward to 9200 using netstat
set "PORT="
for /L %%P in (%START_PORT%,1,9200) do (
  REM Check if port is listening
  netstat -ano | findstr /R /C:":%%P .*LISTENING" >nul 2>nul
  if errorlevel 1 (
    set "PORT=%%P"
    goto :port_ok
  )
)
REM Fallback if none found
set "PORT=%START_PORT%"

:port_ok
echo URL: http://%HOST%:%PORT%

REM Prevent server from auto-opening a browser
set "AUTO_OPEN_BROWSER=0"
set "HOST=%HOST%"
set "PORT=%PORT%"

REM Start server and keep window open after exit
"%NODE_BIN%" server.js
echo.
echo Server exited. Code: %errorlevel%
echo Press any key to close...
pause >nul