@echo off
setlocal EnableDelayedExpansion
title SuyumGuvende - Gecici Yayin
cd /d "%~dp0"

set "PHP_EXE="
for /f "delims=" %%P in ('where php 2^>nul') do if not defined PHP_EXE set "PHP_EXE=%%P"
if not defined PHP_EXE for /d %%D in ("C:\wamp64\bin\php\php*") do if exist "%%~fD\php.exe" set "PHP_EXE=%%~fD\php.exe"
if not defined PHP_EXE if exist "C:\xampp\php\php.exe" set "PHP_EXE=C:\xampp\php\php.exe"
if not defined PHP_EXE (
    echo [HATA] PHP bulunamadi.
    pause
    exit /b 1
)

set "CF_EXE="
for /f "delims=" %%P in ('where cloudflared 2^>nul') do if not defined CF_EXE set "CF_EXE=%%P"
if not defined CF_EXE if exist "%ProgramFiles%\cloudflared\cloudflared.exe" set "CF_EXE=%ProgramFiles%\cloudflared\cloudflared.exe"
if not defined CF_EXE if exist "%ProgramFiles(x86)%\cloudflared\cloudflared.exe" set "CF_EXE=%ProgramFiles(x86)%\cloudflared\cloudflared.exe"
if not defined CF_EXE (
    echo [HATA] cloudflared bulunamadi. Kurmak icin:
    echo   winget install --id Cloudflare.cloudflared -e
    pause
    exit /b 1
)

rem Yayinda hazir demo sifreleri ve ekranda dogrulama kodu kapanir
set "APP_ENV=production"
set "SUYUM_TUNEL=1"

echo Asagida cikan https://....trycloudflare.com adresi sitenin gecici adresidir.
echo Yayini durdurmak icin bu pencereyi kapatin.
echo.
start "" /b "!PHP_EXE!" -S 127.0.0.1:8765 router.php >nul 2>nul
"!CF_EXE!" tunnel --url http://127.0.0.1:8765
pause
