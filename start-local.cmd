@echo off
chcp 65001 >nul
title Фін — локальний запуск
cd /d "%~dp0"

echo.
echo  === Фін: локальний запуск (фронтенд + API + база даних) ===
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo  [!] Node.js не знайдено. Встановіть версію LTS з https://nodejs.org і запустіть цей файл знову.
  pause
  exit /b 1
)
for /f "delims=" %%v in ('node -v') do echo  Node.js %%v

if not exist ".env" (
  echo  Створюю .env з налаштуваннями для локальної бази...
  > ".env" echo DATABASE_URL=pglite:./.data/local
  >> ".env" echo AUTH_SECRET=lMACPoB7jJhHd8NvctjRyIDNHpcBYrybb_Rz0ZPg964
  >> ".env" echo EXCHANGE_RATE_API_KEY=251169340405a39ccef3836d
)

if not exist "node_modules" (
  echo  Встановлюю залежності, це кілька хвилин...
  call npm install
  if errorlevel 1 goto fail
)

if not exist ".data\local" (
  echo  Створюю базу даних і демо-дані...
  call npm run db:seed
  if errorlevel 1 goto fail
)

echo.
echo  Сайт: http://localhost:3000
echo  Вхід: demo@fin.ua / demo12345
echo  Щоб зупинити сервер, закрийте це вікно або натисніть Ctrl+C.
echo.
start "" cmd /c "timeout /t 10 >nul & start http://localhost:3000"
call npm run dev
goto end

:fail
echo.
echo  [!] Щось пішло не так. Скопіюйте текст помилки вище і надішліть його в чат.
pause
:end
