# Записує ключі Google OAuth у .env (файл не потрапляє в git).
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)

Write-Host ''
Write-Host '=== Вхід через Google ===' -ForegroundColor Green
Write-Host '1. Відкрийте https://console.cloud.google.com/apis/credentials (відкриється зараз у браузері).'
Write-Host '2. Створіть проєкт, налаштуйте OAuth consent screen (External, додайте свою пошту як тестового користувача).'
Write-Host '3. Create credentials -> OAuth client ID -> Web application.'
Write-Host '4. Authorized redirect URIs:'
Write-Host '     http://localhost:3000/api/auth/callback/google' -ForegroundColor Yellow
Write-Host '     https://<ваш-домен-на-vercel>/api/auth/callback/google' -ForegroundColor Yellow
Write-Host '5. Скопіюйте Client ID і Client secret сюди.'
Write-Host ''
Start-Process 'https://console.cloud.google.com/apis/credentials'

$id = (Read-Host 'Client ID').Trim()
if (-not ($id -match '\.apps\.googleusercontent\.com$')) {
  Write-Host 'Client ID має закінчуватися на .apps.googleusercontent.com. Нічого не змінено.' -ForegroundColor Red
  exit 1
}
$secret = (Read-Host 'Client secret').Trim()
if ($secret.Length -lt 10) {
  Write-Host 'Client secret виглядає закоротким. Нічого не змінено.' -ForegroundColor Red
  exit 1
}

$envPath = Join-Path (Get-Location) '.env'
$lines = @()
if (Test-Path $envPath) {
  Copy-Item $envPath "$envPath.bak" -Force
  $lines = Get-Content $envPath | Where-Object { $_ -notmatch '^\s*GOOGLE_CLIENT_(ID|SECRET)=' }
}
$lines += "GOOGLE_CLIENT_ID=$id"
$lines += "GOOGLE_CLIENT_SECRET=$secret"
[IO.File]::WriteAllLines($envPath, [string[]]$lines, (New-Object Text.UTF8Encoding($false)))

Write-Host ''
Write-Host 'Готово: ключі записано у .env (попередня версія — .env.bak).' -ForegroundColor Green
Write-Host 'Перезапустіть сайт (start-local.cmd) — кнопка «Продовжити з Google» стане активною.'
Write-Host 'Для Vercel додайте ці ж дві змінні в Project Settings -> Environment Variables.'
