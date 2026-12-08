@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo.
echo  ==============================
echo   FALK - تشغيل السيرفر
echo  ==============================
echo.

where node >nul 2>&1
if errorlevel 1 (
  echo  [خطأ] Node.js غير مثبت.
  echo  حمّله من: https://nodejs.org
  echo.
  pause
  exit /b 1
)

if not exist "node_modules\" (
  echo  جاري تثبيت المكتبات أول مرة...
  call npm install
  if errorlevel 1 (
    echo  [خطأ] فشل تثبيت المكتبات.
    pause
    exit /b 1
  )
  echo.
)

echo  إذا طلع خطأ EADDRINUSE: المنفذ 3000 مشغول.
echo  اقفل نافذة السيرفر القديمة بعدين شغّل هذا الملف مرة ثانية.
echo.
echo  السيرفر يشتغل على:
echo  http://localhost:3000
echo.
echo  جرّب سيريال تجريبي: TEST-1234
echo  إعدادات السيرفر في ملف .env
echo.
echo  لا تقفل هالنافذة وأنت تستخدم الموقع.
echo  للإيقاف: اضغط Ctrl+C
echo.

start "" "http://localhost:3000"
call npm start

pause
