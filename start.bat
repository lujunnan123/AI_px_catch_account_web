@echo off
chcp 65001 >nul
cd /d "%~dp0"
if not exist node_modules (
  echo 首次运行，正在安装依赖...
  call npm install
)
echo 启动 px_catch_account 管理台（Vite 开发服务器）...
start "" cmd /c "timeout /t 3 /nobreak >nul & start http://127.0.0.1:8123/"
call npm run dev
