@echo off
setlocal enabledelayedexpansion
title NavalOps.io - Android .apk Builder
color 0A

cd /d "%~dp0"

echo.
echo ============================================================================
echo    NavalOps.io - STANDALONE ANDROID .APK BUILDER
echo    (Windows .exe builder remains untouched in build_windows_exe.bat)
echo ============================================================================
echo.

:: 1. Verify Node.js is installed
where node >nul 2>nul
if !errorlevel! neq 0 (
    color 0C
    echo [ERROR] Node.js is required to build the Android .apk!
    echo.
    echo Download the official Windows 64-bit .msi installer from:
    echo   https://nodejs.org/dist/v22.14.0/node-v22.14.0-x64.msi
    echo Or visit:
    echo   https://nodejs.org/en/download
    echo.
    echo See ANDROID_DOWNLOAD_REQUIREMENTS.txt for details.
    pause
    exit /b 1
)

for /f "tokens=*" %%v in ('node -v') do set NODE_VER=%%v
echo [OK] Detected Node.js !NODE_VER!
echo.

:: 2. Install root project dependencies if missing
if not exist "node_modules\.bin\vite.cmd" (
    echo [STEP 1/6] Installing web dependencies...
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
    echo [STEP 1/6] Root web dependencies already present.
)

:: 3. Build production Vite frontend (bundled inside APK for Offline Solo + Live Online)
echo [STEP 2/6] Building NavalOps.io mobile web bundle ^(dist/^)...
call npm run build
if !errorlevel! neq 0 (
    color 0C
    echo [ERROR] Frontend Vite build failed.
    pause
    exit /b 1
)

:: 4. Check or auto-setup Java JDK 21 (required by Capacitor 7 / Android Gradle 8+)
echo [STEP 3/6] Checking Java JDK 21+ toolchain...
set "FOUND_JAVA_HOME="

:: Check local cached portable JDK first
for /d %%d in ("android-apk\.toolchain\jdk-21*") do (
    if exist "%%~fd\bin\java.exe" set "FOUND_JAVA_HOME=%%~fd"
)

:: Check Android Studio bundled JBR
if not defined FOUND_JAVA_HOME (
    if exist "%LOCALAPPDATA%\Programs\Android Studio\jbr\bin\java.exe" set "FOUND_JAVA_HOME=%LOCALAPPDATA%\Programs\Android Studio\jbr"
)
if not defined FOUND_JAVA_HOME (
    if exist "C:\Program Files\Android\Android Studio\jbr\bin\java.exe" set "FOUND_JAVA_HOME=C:\Program Files\Android\Android Studio\jbr"
)

:: Check existing JAVA_HOME or PATH java >= 21
if not defined FOUND_JAVA_HOME (
    if defined JAVA_HOME (
        if exist "!JAVA_HOME!\bin\java.exe" (
            for /f "tokens=3" %%j in ('"!JAVA_HOME!\bin\java.exe" -version 2^>^&1 ^| findstr /i "version"') do set "JVER=%%~j"
            for /f "delims=." %%m in ("!JVER!") do if %%m GEQ 21 set "FOUND_JAVA_HOME=!JAVA_HOME!"
        )
    )
)
if not defined FOUND_JAVA_HOME (
    where java >nul 2>nul
    if !errorlevel! equ 0 (
        for /f "tokens=3" %%j in ('java -version 2^>^&1 ^| findstr /i "version"') do set "JVER=%%~j"
        for /f "delims=." %%m in ("!JVER!") do (
            if %%m GEQ 21 (
                for /f "tokens=*" %%p in ('where java') do (
                    for %%a in ("%%~dpp..") do set "FOUND_JAVA_HOME=%%~fa"
                )
            )
        )
    )
)

if not defined FOUND_JAVA_HOME (
    echo [INFO] Java 21 not found. Downloading portable Microsoft OpenJDK 21 into android-apk\.toolchain\ ...
    if not exist "android-apk\.toolchain" mkdir "android-apk\.toolchain"
    powershell -NoProfile -ExecutionPolicy Bypass -Command ^
      "$ProgressPreference='SilentlyContinue'; " ^
      "$zip='android-apk\.toolchain\jdk21.zip'; " ^
      "Invoke-WebRequest -Uri 'https://aka.ms/download-jdk/microsoft-jdk-21-windows-x64.zip' -OutFile $zip -UseBasicParsing; " ^
      "Expand-Archive -Path $zip -DestinationPath 'android-apk\.toolchain\jdk-tmp' -Force; " ^
      "$inner = Get-ChildItem -Directory 'android-apk\.toolchain\jdk-tmp' | Select-Object -First 1; " ^
      "Move-Item -Path $inner.FullName -Destination 'android-apk\.toolchain\jdk-21' -Force; " ^
      "Remove-Item -Recurse -Force 'android-apk\.toolchain\jdk-tmp', $zip"
    if exist "android-apk\.toolchain\jdk-21\bin\java.exe" (
        set "FOUND_JAVA_HOME=%~dp0android-apk\.toolchain\jdk-21"
    ) else (
        color 0C
        echo [ERROR] Failed to download portable Java JDK 21 automatically.
        echo Please install Microsoft OpenJDK 21 from:
        echo   https://learn.microsoft.com/en-us/java/openjdk/download
        pause
        exit /b 1
    )
)

set "JAVA_HOME=!FOUND_JAVA_HOME!"
set "PATH=!JAVA_HOME!\bin;!PATH!"
echo [OK] Using JAVA_HOME=!JAVA_HOME!

:: 5. Check or auto-setup Android SDK + Build-Tools 35
echo [STEP 4/6] Checking Android SDK ^(Platform 35 ^& Build-Tools^)...
set "FOUND_SDK="

if defined ANDROID_HOME (
    if exist "!ANDROID_HOME!\platforms" set "FOUND_SDK=!ANDROID_HOME!"
)
if not defined FOUND_SDK (
    if defined ANDROID_SDK_ROOT (
        if exist "!ANDROID_SDK_ROOT!\platforms" set "FOUND_SDK=!ANDROID_SDK_ROOT!"
    )
)
if not defined FOUND_SDK (
    if exist "%LOCALAPPDATA%\Android\Sdk\platforms" set "FOUND_SDK=%LOCALAPPDATA%\Android\Sdk"
)
if not defined FOUND_SDK (
    if exist "%~dp0android-apk\.toolchain\android-sdk" set "FOUND_SDK=%~dp0android-apk\.toolchain\android-sdk"
)

if not defined FOUND_SDK (
    set "FOUND_SDK=%~dp0android-apk\.toolchain\android-sdk"
)

set "ANDROID_HOME=!FOUND_SDK!"
set "ANDROID_SDK_ROOT=!FOUND_SDK!"

set "SDK_MGR="
if exist "!ANDROID_HOME!\cmdline-tools\latest\bin\sdkmanager.bat" set "SDK_MGR=!ANDROID_HOME!\cmdline-tools\latest\bin\sdkmanager.bat"
if not defined SDK_MGR (
    for /f "delims=" %%s in ('dir /b /s "!ANDROID_HOME!\cmdline-tools\*\bin\sdkmanager.bat" 2^>nul') do (
        if not defined SDK_MGR set "SDK_MGR=%%s"
    )
)

if not exist "!ANDROID_HOME!\platforms\android-35" (
    if not defined SDK_MGR (
        echo [INFO] Android SDK not found. Downloading Android Command-Line Tools...
        if not exist "!ANDROID_HOME!\cmdline-tools" mkdir "!ANDROID_HOME!\cmdline-tools"
        powershell -NoProfile -ExecutionPolicy Bypass -Command ^
          "$ProgressPreference='SilentlyContinue'; " ^
          "$zip='android-apk\.toolchain\cmdline-tools.zip'; " ^
          "Invoke-WebRequest -Uri 'https://dl.google.com/android/repository/commandlinetools-win-11076708_latest.zip' -OutFile $zip -UseBasicParsing; " ^
          "Expand-Archive -Path $zip -DestinationPath 'android-apk\.toolchain\cmdline-tmp' -Force; " ^
          "if (Test-Path '!ANDROID_HOME!\cmdline-tools\latest') { Remove-Item -Recurse -Force '!ANDROID_HOME!\cmdline-tools\latest' }; " ^
          "Move-Item -Path 'android-apk\.toolchain\cmdline-tmp\cmdline-tools' -Destination '!ANDROID_HOME!\cmdline-tools\latest' -Force; " ^
          "Remove-Item -Recurse -Force 'android-apk\.toolchain\cmdline-tmp', $zip"
        set "SDK_MGR=!ANDROID_HOME!\cmdline-tools\latest\bin\sdkmanager.bat"
    )

    if not exist "!SDK_MGR!" (
        color 0C
        echo [ERROR] Could not locate or download Android SDK Command-Line Tools.
        echo See ANDROID_DOWNLOAD_REQUIREMENTS.txt for manual Android Studio SDK steps.
        pause
        exit /b 1
    )

    echo [INFO] Accepting Android SDK licenses and installing Platform 35 ^& Build-Tools...
    powershell -NoProfile -ExecutionPolicy Bypass -Command ^
      "$yes = (@('y') * 25) -join [Environment]::NewLine; $yes | & '!SDK_MGR!' --sdk_root='!ANDROID_HOME!' --licenses" >nul
    call "!SDK_MGR!" --sdk_root="!ANDROID_HOME!" "platform-tools" "platforms;android-35" "build-tools;35.0.0"
    if !errorlevel! neq 0 (
        color 0C
        echo [ERROR] Android SDK component installation failed. Check internet connection and retry.
        pause
        exit /b 1
    )
)

echo [OK] Using ANDROID_HOME=!ANDROID_HOME!

:: 6. Install Capacitor Android dependencies, sync web bundle, and configure native project
echo [STEP 5/6] Preparing Capacitor Android wrapper ^& landscape touch configuration...
pushd android-apk
if not exist "node_modules\.bin\cap.cmd" (
    call npm install --no-audit --no-fund
    if !errorlevel! neq 0 (
        echo [WARN] Retrying Capacitor install with --legacy-peer-deps...
        call npm install --legacy-peer-deps --no-audit --no-fund
        if !errorlevel! neq 0 (
            popd
            color 0C
            echo [ERROR] Failed to install Capacitor Android packages.
            pause
            exit /b 1
        )
    )
)

if exist "www" rmdir /s /q "www"
xcopy /e /i /y /q "..\dist" "www" >nul

if not exist "android\app\build.gradle" (
    call npx cap add android
    if !errorlevel! neq 0 (
        popd
        color 0C
        echo [ERROR] npx cap add android failed.
        pause
        exit /b 1
    )
)

call npx cap sync android
if !errorlevel! neq 0 (
    popd
    color 0C
    echo [ERROR] npx cap sync android failed.
    pause
    exit /b 1
)

call node configure_android.mjs
if !errorlevel! neq 0 (
    popd
    color 0C
    echo [ERROR] configure_android.mjs failed.
    pause
    exit /b 1
)

:: Write Gradle local.properties pointing to detected/downloaded Android SDK
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$sdk = $env:ANDROID_HOME.Replace('\', '\\').Replace(':', '\:'); " ^
  "Set-Content -Path 'android\local.properties' -Value ('sdk.dir=' + $sdk) -Encoding ASCII"

:: 7. Compile APK using Gradle
echo [STEP 6/6] Compiling Android APK via Gradle ^(first run caches Gradle^)...
pushd android
call gradlew.bat assembleDebug --no-daemon
if !errorlevel! neq 0 (
    echo [WARN] Gradle build encountered a transient error, retrying once...
    timeout /t 3 /nobreak >nul
    call gradlew.bat assembleDebug --no-daemon
    if !errorlevel! neq 0 (
        popd
        popd
        color 0C
        echo [ERROR] Gradle APK build failed. See output above for details.
        pause
        exit /b 1
    )
)
popd
popd

:: 8. Copy ready-to-install APK into release-android\
if not exist "release-android" mkdir "release-android"
copy /y "android-apk\android\app\build\outputs\apk\debug\app-debug.apk" "release-android\NavalOps.io-Android.apk" >nul
if !errorlevel! neq 0 (
    color 0C
    echo [ERROR] Built APK was not found at expected Gradle output path.
    pause
    exit /b 1
)

echo.
color 0A
echo ============================================================================
echo  [SUCCESS] Ready-to-install Android APK created:
echo.
echo    release-android\NavalOps.io-Android.apk
echo.
echo  Features bundled inside the APK:
echo    - Offline Solo Bot Arena ^(works with zero internet^)
echo    - Live Multiplayer ^(Global Ocean ^& Invite Rooms when online^)
echo    - Landscape lock, fullscreen display ^& mobile touch controls
echo.
echo  To install on your Android phone:
echo    Copy NavalOps.io-Android.apk to your phone and tap it to install
echo    ^(or connect via USB and run: adb install -r release-android\NavalOps.io-Android.apk^)
echo ============================================================================
echo.
start "" "release-android"
pause
