@echo off
setlocal enabledelayedexpansion
title NavalOps.io - Dev Command Console & Live Server Monitor
color 0B

echo.
echo ===============================================================================
echo     _   _                      _  ____             _       
echo    ^| \ ^| ^| __ ___   ____ _   ^| ^|/ __ \ _ __  ___ ^| ^| ___  
echo    ^|  \^| ^|/ _` \ \ / / _` ^|  ^| ^| ^|  ^| ^| '_ \/ __^|^| ^|/ _ \ 
echo    ^| ^|\  ^| (_^| ^|\ V / (_^| ^|  ^| ^| ^|__^| ^| ^|_) \__ \^| ^| (_) ^|
echo    ^|_^| \_^|\__,_^| \_/ \__,_^|  ^|_^|\____/^| .__/^|___/^|_^|\___/ 
echo                                        ^|_^|                
echo ===============================================================================
echo            DEVELOPER OPERATIONS CONSOLE & LIVE SERVER MONITOR
echo ===============================================================================
echo.

:: 1. Detect Node.js installation
where node >nul 2>nul
if %errorlevel% neq 0 (
    color 0C
    echo [ERROR] Node.js is not found in your system PATH!
    echo Please install Node.js (version 18 or newer) from: https://nodejs.org/
    echo.
    pause
    exit /b 1
)

:: 2. Extract Local Network IP for Mobile Chrome
set LOCAL_IP=127.0.0.1
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /c:"IPv4"') do (
    set IP_CANDIDATE=%%a
    set IP_CANDIDATE=!IP_CANDIDATE: =!
    if "!LOCAL_IP!"=="127.0.0.1" (
        set LOCAL_IP=!IP_CANDIDATE!
    )
)

:: 3. Verify Dependencies
if not exist "node_modules\" (
    echo [INFO] First-time setup detected. Installing dependencies...
    call npm install
    if %errorlevel% neq 0 (
        color 0C
        echo [ERROR] Failed to install npm dependencies.
        pause
        exit /b 1
    )
    echo [OK] Dependencies installed successfully.
    echo.
)

:: 4. Print Complete Diagnostics Dashboard
echo -------------------------------------------------------------------------------
echo  [GAME STATUS]           : ONLINE / READY
echo  [SERVER PORT]           : 3000 (0.0.0.0 all interfaces bound)
echo -------------------------------------------------------------------------------
echo  [HOSTING LOCATIONS - WHERE YOU CAN ACCESS THE GAME]
echo    * Local PC Browser    : http://localhost:3000
echo    * Mobile Chrome (LAN) : http://!LOCAL_IP!:3000  ^<-- Connect phone on Wi-Fi
echo    * Shared Web Hosting  : https://ais-pre-3iypgk2uqfxcqplok6hama-785415043392.asia-northeast1.run.app
echo    * Dev Web Hosting     : https://ais-dev-3iypgk2uqfxcqplok6hama-785415043392.asia-northeast1.run.app
echo -------------------------------------------------------------------------------
echo  [SIMULATION & MULTIPLAYER STATS]
echo    * Multiplayer Mode    : Live WebSocket Server (Global Ocean + ?room= Invite)
echo    * Fleet Backfill      : Up to 28 Dynamic Vessels (Real Humans + AI Warships)
echo    * Team Allocation     : Blue Fleet Command vs Red Fleet Command (or FFA)
echo    * World Map           : 14,000 x 14,000 ocean ^| 32 Archipelago Islands
echo    * Cross-Device Play   : PC, Tablet, and Mobile Chrome players play together
echo -------------------------------------------------------------------------------
echo  [IN-GAME DEV CONSOLE ^& ERROR LOGS]
echo    * Master Password     : qwertyuiop
echo    * Access Hotkey       : Press [~] or click [DEV] button on top-right in-game
echo    * Invite Link Sharing : Click [INVITE] in-game or copy ?room=CODE from Lobby
echo    * Error Log Viewer    : In-game Live Telemetry tab with one-click log copy
echo ===============================================================================
echo.
echo [INFO] Launching game in default browser: http://localhost:3000 ...
start "" "http://localhost:3000"

echo [INFO] Live Multiplayer Express + WebSocket + Vite server starting below:
echo.

:: 5. Start Full-Stack Multiplayer Server with host binding
call npm run dev

pause
