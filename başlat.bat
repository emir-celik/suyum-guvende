@echo off
setlocal EnableDelayedExpansion
title SuyumGuvende - Manisa Akilli Su Yonetim Platformu
cd /d "%~dp0"

echo ============================================================
echo   SuyumGuvende - Manisa Akilli Su Yonetim Platformu
echo ============================================================
echo.

if not exist "router.php" (
    echo [HATA] router.php bulunamadi!
    echo Lutfen ZIP dosyasini bir klasore cikarttiktan sonra calistirin.
    echo.
    pause
    exit /b 1
)

set "PHP_EXE="

where php >nul 2>nul
if !ERRORLEVEL! EQU 0 (
    for /f "delims=" %%P in ('where php') do (
        if not defined PHP_EXE set "PHP_EXE=%%P"
    )
)

if not defined PHP_EXE if exist "C:\xampp\php\php.exe" set "PHP_EXE=C:\xampp\php\php.exe"

if not defined PHP_EXE (
    for /d %%D in ("C:\wamp64\bin\php\php*") do (
        if exist "%%~fD\php.exe" set "PHP_EXE=%%~fD\php.exe"
    )
)

if not defined PHP_EXE (
    for /d %%D in ("C:\wamp\bin\php\php*") do (
        if exist "%%~fD\php.exe" set "PHP_EXE=%%~fD\php.exe"
    )
)

if not defined PHP_EXE (
    for /d %%D in ("C:\laragon\bin\php\php*") do (
        if exist "%%~fD\php.exe" set "PHP_EXE=%%~fD\php.exe"
    )
)

if not defined PHP_EXE if exist "C:\php\php.exe" set "PHP_EXE=C:\php\php.exe"
if not defined PHP_EXE if exist "%LOCALAPPDATA%\Programs\php\php.exe" set "PHP_EXE=%LOCALAPPDATA%\Programs\php\php.exe"
if not defined PHP_EXE if exist "%USERPROFILE%\scoop\apps\php\current\php.exe" set "PHP_EXE=%USERPROFILE%\scoop\apps\php\current\php.exe"

if not defined PHP_EXE (
    echo [HATA] Sistemde PHP bulunamadi!
    echo.
    echo Lutfen asagidakilerden birini kurun veya PHP klasorunu PATH'e ekleyin:
    echo   - XAMPP   ^(C:\xampp\php\php.exe^)
    echo   - WAMP64  ^(C:\wamp64\bin\php\...^)
    echo   - Laragon ^(C:\laragon\bin\php\...^)
    echo   - PHP 8+  ^(C:\php\php.exe^)
    echo.
    pause
    exit /b 1
)

echo [OK] PHP bulundu: "!PHP_EXE!"

set "PHP_ARGS="
"!PHP_EXE!" -m 2>nul | findstr /i "pdo_sqlite" >nul
if !ERRORLEVEL! NEQ 0 (
    for %%I in ("!PHP_EXE!") do set "PHP_DIR=%%~dpI"
    set "PHP_ARGS=-d extension_dir="!PHP_DIR!ext" -d extension=pdo_sqlite -d extension=sqlite3"
    echo [BILGI] pdo_sqlite eklentisi gecici olarak etkinlestiriliyor...
)

if not exist "data" mkdir "data"

set "PORT=8000"
netstat -ano 2>nul | findstr /r /c:":8000 .*LISTENING" >nul
if !ERRORLEVEL! EQU 0 (
    set "PORT=8080"
    netstat -ano 2>nul | findstr /r /c:":8080 .*LISTENING" >nul
    if !ERRORLEVEL! EQU 0 (
        set "PORT=8088"
        netstat -ano 2>nul | findstr /r /c:":8088 .*LISTENING" >nul
        if !ERRORLEVEL! EQU 0 set "PORT=8888"
    )
    echo [BILGI] 8000 portu dolu oldugu icin !PORT! portu secildi.
)

echo [OK] Uygulama adresi      : http://localhost:!PORT!
echo [BILGI] Belediye Girisi   : belediye / belediye123
echo [BILGI] Yonetici Girisi   : admin / admin123
echo [BILGI] Durdurmak icin bu pencereyi kapatin veya Ctrl+C tuslarina basin.
echo.

if /i not "%~1"=="--no-browser" (
    start "" "http://localhost:!PORT!"
)

"!PHP_EXE!" !PHP_ARGS! -S localhost:!PORT! router.php

echo.
echo [BILGI] Sunucu durdu. Cikmak icin bir tusa basin...
pause >nul
