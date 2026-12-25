@echo off
rem Opens Amadal Creative from this folder. Nothing is installed and nothing starts with Windows.
setlocal
cd /d "%~dp0"
set "PY="
where py >nul 2>nul && set "PY=py -3"
if not defined PY where python >nul 2>nul && set "PY=python"
if not defined PY goto nopython
%PY% -c "import sys; sys.exit(sys.version_info < (3, 9))" >nul 2>nul || goto nopython
set "SITE=%~dp0site"
if not exist "%SITE%\index.html" (
  echo The folder "site" is missing. Unzip the whole package first.
  pause
  exit /b 1
)
rem Optional: put the address of your own SearXNG on this computer in searxng.txt, for example http://127.0.0.1:8888
set "ENGINE="
if exist searxng.txt set /p ENGINE=<searxng.txt
start "" "http://127.0.0.1:43117/"
if defined ENGINE (
  %PY% amadal_companion.py --site "%SITE%" --searxng "%ENGINE%"
) else (
  %PY% amadal_companion.py --site "%SITE%"
)
pause
exit /b 0
:nopython
echo Python 3.9 or newer is needed and was not found on this computer.
echo It is free: https://www.python.org/downloads/windows/
echo Nothing was changed.
pause
exit /b 1
