@echo off
cd /d "%~dp0"
echo [Matyx] Instaluji zavislosti...
call npm install --no-audit --no-fund || goto :err
echo [Matyx] Sestavuji EXE...
set CSC_IDENTITY_AUTO_DISCOVERY=false
call npx electron-builder --win --x64 --publish never || goto :err
echo.
echo Hotovo! EXE najdes ve slozce dist\
start "" "%~dp0dist"
pause
exit /b 0
:err
echo.
echo Sestaveni selhalo - viz chyba vyse.
pause
exit /b 1
