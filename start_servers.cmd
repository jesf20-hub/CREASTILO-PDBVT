@echo off
start /B "ERP-Backend" node "C:\Users\PC\Desktop\Nueva carpeta\backend\dist\main.js"
start /B "ERP-Frontend" npx --prefix "C:\Users\PC\Desktop\Nueva carpeta\frontend" vite --host --port 5173
echo Servers started
