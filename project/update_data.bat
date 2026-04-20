@echo off
echo Starting ETF ROI Data Updater...
echo.

echo Downloading latest data from Yahoo Finance...
python fetch_data.py
if %errorlevel% neq 0 (
    echo.
    echo Failed to download data! Please check your internet connection.
    pause
    exit /b
)

echo.
echo Data update complete! You can now open index.html directly.
echo Opening index.html for you...
timeout /t 2 /nobreak >nul
start index.html

pause
