@echo off
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0service-toggle.ps1" start
