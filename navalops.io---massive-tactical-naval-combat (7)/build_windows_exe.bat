@echo off
setlocal enabledelayedexpansion
title NavalOps.io - Windows .exe Builder
color 0B

cd /d "%~dp0"

echo.
echo ============================================================================
echo    NavalOps.io - STANDALONE WINDOWS .EXE BUILDER
echo ============================================================================
echo.

:: 1. Verify Node.js is installed
where node >nul 2>nul
if !errorlevel! neq 0 (
    color 0C
    echo [ERROR] Node.js is required to compile the Windows .exe!
    echo.
    echo Download the official Windows 64-bit .msi installer from:
    echo   https://nodejs.org/dist/v22.14.0/node-v22.14.0-x64.msi
    echo Or visit:
    echo   https://nodejs.org/en/download
    echo.
    echo See WINDOWS_DOWNLOAD_REQUIREMENTS.txt for full details.
    pause
    exit /b 1
)

for /f "tokens=*" %%v in ('node -v') do set NODE_VER=%%v
echo [OK] Detected Node.js !NODE_VER!
echo.

:: 2. Install root project dependencies
if not exist "node_modules\.bin\vite.cmd" (
    echo [STEP 1/5] Installing web ^& server dependencies...
    call npm install --no-audit --no-fund
    if !errorlevel! neq 0 (
        echo [WARN] Standard npm install returned an error, retrying with --legacy-peer-deps...
        call npm install --legacy-peer-deps --no-audit --no-fund
        if !errorlevel! neq 0 (
            color 0C
            echo [ERROR] npm install failed. Check your internet connection and retry.
            pause
            exit /b 1
        )
    )
) else (
    echo [STEP 1/5] Root dependencies already present.
)

:: 3. Build production Vite frontend
echo [STEP 2/5] Building NavalOps.io client bundle ^(dist/^)...
call npm run build
if !errorlevel! neq 0 (
    color 0C
    echo [ERROR] Frontend Vite build failed.
    pause
    exit /b 1
)

:: 4. Bundle Express + WebSocket multiplayer server into single CJS file
echo [STEP 3/5] Bundling embedded Express + WebSocket server...
if not exist "windows-exe\app" mkdir "windows-exe\app"
if exist "windows-exe\app\dist" rmdir /s /q "windows-exe\app\dist"
xcopy /e /i /y /q "dist" "windows-exe\app\dist" >nul
call npx esbuild server.ts --bundle --platform=node --format=cjs --external:vite --outfile=windows-exe\app\server.cjs
if !errorlevel! neq 0 (
    color 0C
    echo [ERROR] Server bundle failed.
    pause
    exit /b 1
)

:: 5. Install Electron + electron-builder and build Windows .exe
echo [STEP 4/5] Installing Windows desktop packager ^(Electron + electron-builder^)...
pushd windows-exe
if not exist "node_modules\.bin\electron-builder.cmd" (
    call npm install --no-audit --no-fund
    if !errorlevel! neq 0 (
        echo [WARN] Retrying Electron packager install with --legacy-peer-deps...
        call npm install --legacy-peer-deps --no-audit --no-fund
        if !errorlevel! neq 0 (
            popd
            color 0C
            echo [ERROR] Electron install failed. Check your internet connection and retry.
            pause
            exit /b 1
        )
    )
) else (
    echo [STEP 4/5] Electron packager already present.
)

if exist "..\release-windows" rmdir /s /q "..\release-windows"

echo [STEP 5/5] Compiling Windows .exe packages into release-windows\ ...
call npx electron-builder --win
if !errorlevel! neq 0 (
    popd
    color 0C
    echo [ERROR] electron-builder failed to package the Windows .exe.
    pause
    exit /b 1
)
popd

:: 6. Organize into cleanly separated Setup\ and App\ folders (exactly 2 .exe files)
mkdir "release-windows\Setup" 2>nul
if exist "release-windows\NavalOps.io-Setup-1.1.0.exe" (
    move /y "release-windows\NavalOps.io-Setup-1.1.0.exe" "release-windows\Setup\" >nul
)
if exist "release-windows\win-unpacked" (
    if exist "release-windows\App" rmdir /s /q "release-windows\App"
    move /y "release-windows\win-unpacked" "release-windows\App" >nul
)
if exist "release-windows\*.blockmap" del /q "release-windows\*.blockmap"
if exist "release-windows\builder-debug.yml" del /q "release-windows\builder-debug.yml"
if exist "release-windows\builder-effective-config.yaml" del /q "release-windows\builder-effective-config.yaml"

echo.
color 0A
echo ============================================================================
echo  [SUCCESS] Exactly 2 Windows .exe outputs created inside release-windows\:
echo.
echo    1. Setup Installer (separate folder):
echo       release-windows\Setup\NavalOps.io-Setup-1.1.0.exe
echo.
echo    2. Runnable Game App (separate folder):
echo       release-windows\App\NavalOps.io.exe
echo.
echo  Players running either .exe do NOT need Node.js or any extra downloads!
echo ============================================================================
echo.
start "" "release-windows"
pause
