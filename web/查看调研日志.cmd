@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0.."

echo ============================================
echo   用户调研日志查看器
echo ============================================
echo.

node "%~dp0research-log.mjs" %*

echo.
echo ============================================
pause
