@echo off
rem WasteWise launcher. Double-click to start the app and open it in your browser.
rem   run.bat           development server (fast reload)
rem   run.bat preview   production build, served locally
setlocal
cd /d "%~dp0"

rem Find Node: WASTEWISE_NODE folder, then PATH, then known local installs.
if defined WASTEWISE_NODE set "PATH=%WASTEWISE_NODE%;%PATH%"
where node >nul 2>nul
if errorlevel 1 (
  for %%D in (
    "%NVM_SYMLINK%"
    "%ProgramFiles%\nodejs"
    "%USERPROFILE%\Desktop\Coding\Claude Code\_tools\node"
  ) do (
    if exist "%%~D\node.exe" (
      set "PATH=%%~D;%PATH%"
      goto :found
    )
  )
  echo Node.js was not found.
  echo Install Node 22 from https://nodejs.org, or set WASTEWISE_NODE to the folder that contains node.exe.
  pause
  exit /b 1
)
:found
for /f "delims=" %%V in ('node -v') do echo Using Node %%V

if not exist "node_modules\" (
  echo Installing dependencies, first run only...
  call npm ci --no-audit --no-fund
  if errorlevel 1 (
    echo Dependency install failed.
    pause
    exit /b 1
  )
)

if /i "%~1"=="preview" (
  echo Building the production version...
  call npm run build
  if errorlevel 1 (
    echo Build failed.
    pause
    exit /b 1
  )
  echo Starting WasteWise at http://localhost:4173 - close this window to stop.
  call npm run preview -- --open
) else (
  echo Starting WasteWise at http://localhost:5173 - close this window to stop.
  call npm run dev -- --open
)
pause
