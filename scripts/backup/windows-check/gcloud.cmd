@echo off
rem Stands in for the Google Cloud CLI in the rehearsal. Fictitious key.
if "%1"=="auth" if "%2"=="print-access-token" (
  echo chave-ficticia
  exit /b 0
)
exit /b 1
