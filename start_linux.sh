#!/bin/bash
# ==========================================================
# MYRAA AI Assistant - Linux Launcher
# ==========================================================

cd "$(dirname "$0")/extracted_apk/web_frontend"

PORT=5173
echo "======================================================"
echo "🚀 Starting MYRAA on Linux (Port $PORT)..."
echo "======================================================"

# Start Linux server in background
PORT=$PORT node server.js &
SERVER_PID=$!

sleep 1

# Open browser if available
if which brave-browser >/dev/null 2>&1; then
    brave-browser --app="http://localhost:$PORT" &
elif which google-chrome >/dev/null 2>&1; then
    google-chrome --app="http://localhost:$PORT" &
elif which xdg-open >/dev/null 2>&1; then
    xdg-open "http://localhost:$PORT" &
fi

echo "MYRAA is running at: http://localhost:$PORT"
echo "Press Ctrl+C to stop the server."

wait $SERVER_PID
