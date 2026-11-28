@echo off
cd /d "%~dp0"
echo Odstranuji pouze vygenerovane zavislosti aplikace...
if exist "node_modules" rmdir /s /q "node_modules"
if exist "package-lock.json" del /q "package-lock.json"
if exist "pnpm-lock.yaml" del /q "pnpm-lock.yaml"
if exist "pnpm-workspace.yaml" del /q "pnpm-workspace.yaml"
echo Spoustim cistou npm instalaci...
call npm install
if errorlevel 1 (
  echo.
  echo Instalace selhala. Posli cely blok zacinajici "npm error".
  pause
  exit /b 1
)
echo Instalace je hotova. Spoustim Yoru...
call npm start
