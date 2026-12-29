@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
if exist "GuiHui-Windows-x64.exe" (
    start "" "%~dp0GuiHui-Windows-x64.exe" %*
) else (
    python -B server.py %*
)
if errorlevel 1 pause
endlocal
