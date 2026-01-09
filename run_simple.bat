@echo off
setlocal EnableDelayedExpansion
REM 最简一键启动（不下载便携 Node，仅使用系统已装 Node）
REM 若双击 run.bat 有兼容性问题，请双击本脚本

REM 切换到脚本所在目录
cd /d "%~dp0"

echo ==============================================
echo New NAI (Node/Express) - 最简启动
echo 需要已安装 Node.js 18+（建议 LTS）
echo ==============================================
echo.

REM 检查 node 是否可用
where node >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
  echo ❌ 未检测到 Node.js，请先安装：https://nodejs.org/en/download
  echo 安装后再双击本脚本或运行：node -v
  pause
  exit /b 1
)

echo ✅ Node 版本:
node -v
echo.

REM 安装/校验依赖
if exist "package-lock.json" (
  echo 使用 npm install 校验依赖...
) else (
  echo 首次运行，安装依赖...
)
npm install
if %ERRORLEVEL% NEQ 0 (
  echo ❌ 依赖安装失败，请检查网络/权限后重试。
  pause
  exit /b 1
)

echo.
echo 启动本地服务器...
echo - 默认地址: http://127.0.0.1:9180
echo - 可通过环境变量 PORT 指定端口，例如：set PORT=9190
echo.

npm run start

echo.
echo 程序已退出
pause