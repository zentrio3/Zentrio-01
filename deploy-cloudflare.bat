@echo off
setlocal EnableExtensions
cd /d "%~dp0"

echo ================================================
echo   Zentrio - Cloudflare Pages Deploy
echo ================================================
echo.

if not exist ".env" (
  echo [ERROR] .env file not found in "%cd%".
  goto :fail
)

set "CLOUDFLARE_ACCOUNT_ID="
set "CLOUDFLARE_EMAIL="
set "CLOUDFLARE_API_KEY="
set "CLOUDFLARE_API_TOKEN="
set "CLOUDFLARE_PAGES_PROJECT=zentrio"
set "CLOUDFLARE_PAGES_BRANCH=main"
set "CLOUDFLARE_PAGES_URL="

for /f "usebackq eol=# tokens=1,* delims==" %%A in (".env") do (
  if /i "%%A"=="CLOUDFLARE_ACCOUNT_ID" set "CLOUDFLARE_ACCOUNT_ID=%%~B"
  if /i "%%A"=="CLOUDFLARE_EMAIL" set "CLOUDFLARE_EMAIL=%%~B"
  if /i "%%A"=="CLOUDFLARE_API_KEY" set "CLOUDFLARE_API_KEY=%%~B"
  if /i "%%A"=="CLOUDFLARE_API_TOKEN" set "CLOUDFLARE_API_TOKEN=%%~B"
  if /i "%%A"=="CLOUDFLARE_PAGES_PROJECT" set "CLOUDFLARE_PAGES_PROJECT=%%~B"
  if /i "%%A"=="CLOUDFLARE_PAGES_BRANCH" set "CLOUDFLARE_PAGES_BRANCH=%%~B"
  if /i "%%A"=="CLOUDFLARE_PAGES_URL" set "CLOUDFLARE_PAGES_URL=%%~B"
)

if "%CLOUDFLARE_ACCOUNT_ID%"=="" (
  echo [ERROR] CLOUDFLARE_ACCOUNT_ID is missing in .env.
  goto :fail
)

if not "%CLOUDFLARE_API_TOKEN%"=="" (
  echo [INFO] Using scoped CLOUDFLARE_API_TOKEN.
  set "CLOUDFLARE_API_KEY="
  set "CLOUDFLARE_EMAIL="
) else (
  if "%CLOUDFLARE_EMAIL%"=="" (
    echo [ERROR] CLOUDFLARE_EMAIL is missing in .env.
    goto :fail
  )
  if "%CLOUDFLARE_API_KEY%"=="" (
    echo [ERROR] CLOUDFLARE_API_KEY or CLOUDFLARE_API_TOKEN is missing in .env.
    goto :fail
  )
  echo [INFO] Using CLOUDFLARE_EMAIL + CLOUDFLARE_API_KEY.
)

if /i "%~1"=="--skip-build" (
  echo [INFO] Skipping build step.
) else (
  echo.
  echo [1/2] Building site...
  call npm run build
  if errorlevel 1 (
    echo [ERROR] Build failed.
    goto :fail
  )
)

echo.
echo [2/2] Uploading apps\web\dist to Cloudflare Pages project "%CLOUDFLARE_PAGES_PROJECT%"...
call npx --yes wrangler@latest pages deploy "apps/web/dist" --project-name="%CLOUDFLARE_PAGES_PROJECT%" --branch="%CLOUDFLARE_PAGES_BRANCH%" --commit-dirty=true
if errorlevel 1 (
  echo [ERROR] Cloudflare Pages upload failed.
  goto :fail
)

echo.
echo [SUCCESS] Deployment complete!
if not "%CLOUDFLARE_PAGES_URL%"=="" echo Live URL: %CLOUDFLARE_PAGES_URL%
echo.
if not "%NO_PAUSE%"=="1" pause
exit /b 0

:fail
echo.
if not "%NO_PAUSE%"=="1" pause
exit /b 1
