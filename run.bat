@echo off
setlocal EnableDelayedExpansion
chcp 65001 >nul
title New NAI (Node.js) - 一键启动（便携 Node，无需 Python）

REM 切到脚本所在目录
cd /d "%~dp0"

echo ==============================================
echo New NAI (Node/Express) 一键启动
echo - 自动检测或安装便携 Node
echo - 自动安装依赖
echo - 启动服务并在浏览器打开
echo ==============================================
echo.

REM -------- 便携 Node 配置 --------
set "NODE_DIR=%CD%\_node"
set "NODE_VER=20.17.0"
set "NODE_ZIP=node-v%NODE_VER%-win-x64.zip"
set "NODE_URL1=https://nodejs.org/dist/v%NODE_VER%/%NODE_ZIP%"
set "NODE_URL2=https://npmmirror.com/mirrors/node/v%NODE_VER%/%NODE_ZIP%"
set "NODE_OK="

REM 1) 已存在本地便携 node
if exist "%NODE_DIR%\node.exe" (
  set "PATH=%NODE_DIR%;%NODE_DIR%\node_modules\npm\bin;%PATH%"
  set "NODE_OK=1"
)

REM 2) 检测全局 node
if not defined NODE_OK (
  where node >nul 2>nul
  if %ERRORLEVEL%==0 (
    set "NODE_OK=1"
  )
)

REM 3) 如无 node，下载并解压便携 Node
if not defined NODE_OK (
  echo 未检测到 Node，将自动下载便携版（约 25~30MB）...
  if not exist "%NODE_DIR%" mkdir "%NODE_DIR%" >nul 2>nul

  echo [1/2] 下载 Node v%NODE_VER% ...
  powershell -NoProfile -Command "try { Invoke-WebRequest -Uri '%NODE_URL1%' -OutFile '%NODE_DIR%\%NODE_ZIP%' -UseBasicParsing } catch { exit 1 }"
  if not exist "%NODE_DIR%\%NODE_ZIP%" (
    echo 使用备用镜像下载...
    powershell -NoProfile -Command "try { Invoke-WebRequest -Uri '%NODE_URL2%' -OutFile '%NODE_DIR%\%NODE_ZIP%' -UseBasicParsing } catch { exit 1 }"
  )
  if not exist "%NODE_DIR%\%NODE_ZIP%" (
    where curl >nul 2>nul
    if %ERRORLEVEL%==0 (
      echo 使用 curl 下载...
      curl -L --retry 3 -o "%NODE_DIR%\%NODE_ZIP%" "%NODE_URL1%"
    )
  )
  if not exist "%NODE_DIR%\%NODE_ZIP%" (
    where curl >nul 2>nul
    if %ERRORLEVEL%==0 (
      echo 使用 curl 备用镜像...
      curl -L --retry 3 -o "%NODE_DIR%\%NODE_ZIP%" "%NODE_URL2%"
    )
  )
  if not exist "%NODE_DIR%\%NODE_ZIP%" (
    where bitsadmin >nul 2>nul
    if %ERRORLEVEL%==0 (
      echo 使用 BITS 下载...
      bitsadmin /transfer NewNAI_Node_DL /download /priority normal "%NODE_URL1%" "%NODE_DIR%\%NODE_ZIP%"
    )
  )
  if not exist "%NODE_DIR%\%NODE_ZIP%" (
    echo ❌ 下载失败：%NODE_URL1%
    echo 请检查网络后重试。
    pause
    exit /b 1
  )

  echo [2/2] 解压 Node ...
  powershell -NoProfile -Command "Try { Expand-Archive -LiteralPath '%NODE_DIR%\%NODE_ZIP%' -DestinationPath '%NODE_DIR%' -Force } Catch { exit 1 }"
  if not exist "%NODE_DIR%\node-v%NODE_VER%-win-x64\node.exe" (
    where tar >nul 2>nul
    if %ERRORLEVEL%==0 (
      echo 使用 tar 解压...
      tar -xf "%NODE_DIR%\%NODE_ZIP%" -C "%NODE_DIR%"
    )
  )
  if not exist "%NODE_DIR%\node-v%NODE_VER%-win-x64\node.exe" (
    echo ❌ 解压失败（未找到 node.exe）。
    pause
    exit /b 1
  )

  set "NODE_BASE=%NODE_DIR%\node-v%NODE_VER%-win-x64"
  set "PATH=%NODE_BASE%;%NODE_BASE%\node_modules\npm\bin;%PATH%"
)

echo.
echo ✅ Node 版本:
node -v
if %ERRORLEVEL% NEQ 0 (
  echo ❌ 无法调用 node（可能被安全软件拦截）。
  pause
  exit /b 1
)

REM 选择 npm（优先全局）
set "USE_GLOBAL_NPM="
where npm >nul 2>nul
if %ERRORLEVEL%==0 (
  set "USE_GLOBAL_NPM=1"
)

set "NPM_CLI_1=%NODE_DIR%\node_modules\npm\bin\npm-cli.js"
set "NPM_CLI_2=%NODE_DIR%\node-v%NODE_VER%-win-x64\node_modules\npm\bin\npm-cli.js"

echo.
echo ==============================================
echo [1/2] 安装/校验依赖（如已安装会快速跳过）
echo ==============================================
if exist "package-lock.json" (
  if defined USE_GLOBAL_NPM (
    npm ci
  ) else if exist "%NPM_CLI_1%" (
    "%NODE_DIR%\node.exe" "%NPM_CLI_1%" ci
  ) else if exist "%NPM_CLI_2%" (
    "%NODE_DIR%\node.exe" "%NPM_CLI_2%" ci
  ) else (
    echo ❌ 未找到 npm，尝试删除 _node 目录后重试。
    pause
    exit /b 1
  )
) else (
  if defined USE_GLOBAL_NPM (
    npm install
  ) else if exist "%NPM_CLI_1%" (
    "%NODE_DIR%\node.exe" "%NPM_CLI_1%" install
  ) else if exist "%NPM_CLI_2%" (
    "%NODE_DIR%\node.exe" "%NPM_CLI_2%" install
  ) else (
    echo ❌ 未找到 npm，尝试删除 _node 目录后重试。
    pause
    exit /b 1
  )
)

if %ERRORLEVEL% NEQ 0 (
  echo ❌ 依赖安装失败，请检查网络/权限后重试。
  pause
  exit /b 1
)

REM 解析端口优先级：环境变量 PORT > 9180
set "RESOLVED_PORT="
if defined PORT (
  set "RESOLVED_PORT=%PORT%"
) else (
  set "RESOLVED_PORT=9180"
)

echo.
echo ==============================================
echo [2/2] 启动本地服务器
echo - 地址: http://127.0.0.1:%RESOLVED_PORT%
echo - 可修改 backend\config.json 或设置环境变量 PORT
echo ==============================================
echo.

REM 预先打开浏览器（服务器冷启动时可先显示 404，随后可刷新）
start "" "http://127.0.0.1:%RESOLVED_PORT%"
REM 关闭服务内置自动打开，避免重复打开浏览器
set "AUTO_OPEN_BROWSER=0"
set "PORT=%RESOLVED_PORT%"

REM 直接用 node 启动，避免部分环境 npm 脚本不执行的问题
echo 启动服务中（按 Ctrl+C 结束）...
node server.js

echo.
echo 程序已退出
pause