@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
echo Deploy EquationSolver PWA to GitHub Pages...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0doc\deploy-github-pages.ps1"
if errorlevel 1 (
  echo Deploy failed.
  if not defined DEPLOY_NO_PAUSE pause
  exit /b 1
)
echo Done: https://jasonapp-2025.github.io/EquationSolver/
if not defined DEPLOY_NO_PAUSE pause
exit /b 0
