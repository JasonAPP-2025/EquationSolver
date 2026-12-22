@echo off
setlocal
cd /d "%~dp0"
echo ============================================================
echo  Equation Solver - LAN Static Server
echo ============================================================
echo.
echo Local IPv4 addresses:
ipconfig | findstr /i "IPv4"
echo.
echo 1. Make sure the iPad is on the same Wi-Fi network.
echo 2. Open Safari on iPad:  http://[PC-IPv4]:8080/
echo 3. If Windows Firewall asks, allow Python on private networks.
echo 4. Press Ctrl+C to stop the server.
echo.
python -m http.server 8080 --bind 0.0.0.0
if errorlevel 1 (
  echo.
  echo Failed to start. Please install Python 3 and make sure "python" is in PATH.
  pause
)
endlocal
