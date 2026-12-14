@echo off
title NavalOps.io - Python Edition Launcher
color 0A

echo.
echo ========================================================================
echo    NavalOps.io - PYTHON EDITION (Pygame + Simulation Engine)
echo ========================================================================
echo.

where python >nul 2>nul
if %errorlevel% neq 0 (
    color 0C
    echo [ERROR] Python is not installed or not in PATH!
    echo Download Python 3 from https://www.python.org/downloads/
    pause
    exit /b 1
)

python -c "import pygame" >nul 2>nul
if %errorlevel% neq 0 (
    echo [INFO] Installing pygame for NavalOps.io Python Edition...
    python -m pip install -r python_version\requirements.txt
)

echo [INFO] Starting NavalOps.io Python Game Client...
echo [INFO] Press ~ in-game for Dev Console (Password: qwertyuiop)
echo.
python -m python_version.main
pause
