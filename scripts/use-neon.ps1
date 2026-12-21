# Перемикає проєкт на базу Neon і переводить її на схему v2.
# Рядок підключення вводиться вручну й записується лише у .env (файл не потрапляє в git).
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)

Write-Host ''
Write-Host '=== Підключення бази Neon ===' -ForegroundColor Green
Write-Host 'ВАЖЛИВО: перед продовженням створіть у панелі Neon гілку (Branches -> Create branch).'
Write-Host 'Це резервна копія бази на випадок, якщо міграція піде не так.'
Write-Host ''
$url = (Read-Host 'Вставте Connection string з панелі Neon').Trim()
if (-not ($url -match '^postgres(ql)?://')) {
  Write-Host 'Це не схоже на рядок підключення Postgres. Нічого не змінено.' -ForegroundColor Red
  exit 1
}

$envPath = Join-Path (Get-Location) '.env'
$lines = @()
if (Test-Path $envPath) {
  Copy-Item $envPath "$envPath.bak" -Force
  $lines = Get-Content $envPath | Where-Object { $_ -notmatch '^\s*DATABASE_URL=' }
}
$lines = @("DATABASE_URL=$url") + $lines
if (-not ($lines -match '^AUTH_SECRET=.+')) {
  $bytes = New-Object byte[] 32
  [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  $lines += 'AUTH_SECRET=' + [Convert]::ToBase64String($bytes)
}
[IO.File]::WriteAllLines($envPath, [string[]]$lines, (New-Object Text.UTF8Encoding($false)))
Write-Host '.env оновлено (попередня версія збережена як .env.bak).' -ForegroundColor Green

Write-Host ''
Write-Host 'Запускаю міграцію схеми v1 -> v2...' -ForegroundColor Green
npm run db:migrate
if ($LASTEXITCODE -ne 0) {
  Write-Host ''
  Write-Host 'Міграція не вдалася. Скопіюйте текст помилки вище і надішліть у чат.' -ForegroundColor Red
  exit 1
}

Write-Host ''
$demo = Read-Host 'Додати демо-користувача demo@fin.ua з даними за рік? (y/n)'
if ($demo -eq 'y') { npm run db:seed }

Write-Host ''
Write-Host 'Готово. Запускаю сайт: http://localhost:3000' -ForegroundColor Green
Start-Process 'http://localhost:3000'
npm run dev
