@echo off
cd /d "%~dp0"
where node >nul 2>nul || (
  echo Node.js nebyl nalezen. Nainstaluj Node.js LTS z https://nodejs.org/
  pause
  exit /b 1
)
if not exist "node_modules\electron\dist\electron.exe" call npm install
if not exist "node_modules\@consumet\extensions\package.json" call npm install
if not exist "node_modules\hls.js\dist\hls.min.js" call npm install
if not exist "node_modules\anime-sdk\dist\index.cjs" call npm install
if not exist "node_modules\cheerio\package.json" call npm install
if errorlevel 1 (
  echo.
  echo Instalace Electronu se nepodarila. Chyba je uvedena vyse.
  echo Pokud v projektu zustala nedokoncena slozka node_modules, spust CLEAN-INSTALL.cmd.
  pause
  exit /b 1
)
call npm start
