#!/usr/bin/env bash

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

RUN_DIR="$ROOT_DIR/.run"

kill_from_pid_file() {
  local pid_file="$1"
  local label="$2"

  if [[ -f "$pid_file" ]]; then
    local pid
    pid="$(cat "$pid_file" 2>/dev/null || true)"
    if [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null; then
      kill "$pid" 2>/dev/null || true
      echo "Stopped $label (PID $pid)"
    fi
    rm -f "$pid_file"
  fi
}

kill_from_pid_file "$RUN_DIR/api-server.pid" "API server"
kill_from_pid_file "$RUN_DIR/story-voice.pid" "Story Voice frontend"

./clean-ports.sh >/dev/null 2>&1 || true

echo "Dev services stopped"
