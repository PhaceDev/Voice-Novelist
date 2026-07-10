#!/bin/bash
# Clean up any rogue processes on ports 3000, 5173, and 5174
# This script forcefully terminates processes holding these ports before startup

set -e

echo "🧹 Cleaning up ports 3000, 5173, and 5174..."

# Function to kill processes on a given port
kill_port() {
  local port=$1
  local pids=$(lsof -ti:$port 2>/dev/null || true)
  
  if [ -n "$pids" ]; then
    echo "  Found process(es) on port $port: $pids"
    echo "$pids" | xargs -r kill -9 2>/dev/null || true
    echo "  ✓ Killed process(es) on port $port"
  else
    echo "  ✓ Port $port is clean"
  fi
}

kill_port 3000
kill_port 5173
kill_port 5174

echo ""
echo "✅ Ports ready! You can now start the app:"
echo "   pnpm --filter @workspace/api-server run dev"
echo "   pnpm --filter @workspace/story-voice run dev"
