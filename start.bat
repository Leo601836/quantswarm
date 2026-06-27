@echo off
chcp 65001 >nul
echo ==========================================
echo   QuantSwarm 本地服务器启动中...
echo   访问地址: http://localhost:8080
echo ==========================================
cd /d "%~dp0"
node server.js
pause
