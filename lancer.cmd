@echo off
rem Lance l application et ouvre le navigateur. Fermer la fenetre pour arreter.
cd /d "%~dp0"
start "" http://localhost:8766
node tools\serve.js
if errorlevel 1 pause
