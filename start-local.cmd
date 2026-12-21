@echo off
chcp 65001 >nul
title Фін — запуск
cd /d "%~dp0"

echo.
echo  === Фін: запуск сайту (база даних — Neon у хмарі) ===
echo.

rem ---------- 1. Node.js 20+ ----------
set "NODEMAJ=0"
where node >nul 2>nul
if not errorlevel 1 (
  for /f "tokens=1 delims=." %%v in ('node -v') do set "NODEV=%%v"
)
if defined NODEV set "NODEMAJ=%NODEV:~1%"
if %NODEMAJ% GEQ 20 goto node_ok

echo  Потрібен Node.js 20 або новіший, зараз: %NODEV%. Оновлюю...
where nvm >nul 2>nul
if not errorlevel 1 (
  call nvm install lts
  call nvm use lts
) else (
  where winget >nul 2>nul
  if errorlevel 1 (
    echo  [!] Не можу оновити автоматично. Встановіть версію LTS з https://nodejs.org і запустіть цей файл знову.
    start "" https://nodejs.org
    pause
    exit /b 1
  )
  echo  Windows може запитати дозвіл на встановлення — натисніть «Так».
  winget install --id OpenJS.NodeJS.LTS -e --silent --accept-package-agreements --accept-source-agreements
)
set "PATH=%ProgramFiles%\nodejs;%PATH%"
set "NODEV="
set "NODEMAJ=0"
for /f "tokens=1 delims=." %%v in ('node -v') do set "NODEV=%%v"
if defined NODEV set "NODEMAJ=%NODEV:~1%"
if %NODEMAJ% LSS 20 (
  echo  [!] Node.js не оновився. Встановіть LTS з https://nodejs.org, перезапустіть комп'ютер і запустіть цей файл знову.
  pause
  exit /b 1
)
echo  Node.js оновлено. Перевстановлюю пакети під нову версію...
if exist node_modules rmdir /s /q node_modules
if exist .next rmdir /s /q .next

:node_ok
for /f "delims=" %%v in ('node -v') do echo  Node.js %%v

if exist ".data" (
  echo  [i] Папка .data залишилась від старої локальної бази і більше не потрібна — її можна видалити.
)

rem ---------- 2. База Neon ----------
findstr /r /c:"^DATABASE_URL=postgres" ".env" >nul 2>nul
if errorlevel 1 (
  echo  База Neon ще не підключена. Запускаю налаштування...
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\use-neon.ps1"
  goto end
)

rem ---------- 3. Пакети ----------
if not exist "node_modules\@tailwindcss\oxide" goto install
if not exist "node_modules\@nestjs\core" goto install
goto installed
:install
echo  Встановлюю залежності, це кілька хвилин...
call npm install
if errorlevel 1 goto fail
:installed

rem ---------- 4. Міграції і запуск ----------
echo  Оновлюю схему бази Neon...
call npm run db:migrate
if errorlevel 1 goto fail

echo.
echo  Запускаю три частини: сайт (3000), основний сервіс (4000), сервіс інтеграцій (4100).
echo  Сайт: http://localhost:3000
echo  Щоб зупинити сервер, закрийте це вікно або натисніть Ctrl+C.
echo.
start "" cmd /c "timeout /t 12 >nul & start http://localhost:3000"
call npm run dev
goto end

:fail
echo.
echo  [!] Щось пішло не так. Скопіюйте текст помилки вище і надішліть його в чат.
pause
:end
