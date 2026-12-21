@echo off
chcp 65001 >nul
title Фін — підключення Neon
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\use-neon.ps1"
pause
