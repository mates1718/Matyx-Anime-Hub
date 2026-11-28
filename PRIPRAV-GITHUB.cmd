@echo off
cd /d "%~dp0"
if not exist ".github\workflows" mkdir ".github\workflows"
move /Y "github-build.yml" ".github\workflows\build.yml"
if exist ".github\workflows\build.yml" (echo Hotovo: .github\workflows\build.yml je na miste.) else (echo Presun se nepovedl.)
pause
