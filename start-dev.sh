#!/usr/bin/env bash

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

./clean-ports.sh

RUN_DIR="$ROOT_DIR/.run"
mkdir -p "$RUN_DIR"

wait_for_port() {
	local port="$1"
	local timeout_secs="${2:-30}"
	local elapsed=0

	while (( elapsed < timeout_secs )); do
		if lsof -nP -iTCP:"$port" -sTCP:LISTEN >/dev/null 2>&1; then
			return 0
		fi
		sleep 1
		((elapsed+=1))
	done

	return 1
}

nohup pnpm --filter @workspace/api-server run dev >"$RUN_DIR/api-server.log" 2>&1 &
API_PID=$!
echo "$API_PID" >"$RUN_DIR/api-server.pid"

nohup pnpm --filter @workspace/story-voice run dev >"$RUN_DIR/story-voice.log" 2>&1 &
WEB_PID=$!
echo "$WEB_PID" >"$RUN_DIR/story-voice.pid"

echo ""
echo "Started API server (PID $API_PID)"
echo "Started Story Voice frontend (PID $WEB_PID)"
echo ""

if wait_for_port 5173 45; then
	echo "Frontend process is listening on 5173"
else
	echo "Warning: frontend did not start listening on 5173 within 45s"
fi

if wait_for_port 3000 45; then
	echo "API process is listening on 3000"
else
	echo "Warning: API did not start listening on 3000 within 45s"
fi

if [[ -n "${CODESPACE_NAME:-}" && -n "${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:-}" ]]; then
	if command -v gh >/dev/null 2>&1; then
		gh codespace ports visibility 5173:public --codespace "$CODESPACE_NAME" >/dev/null 2>&1 || true
		FRONTEND_URL="$(gh codespace ports --codespace "$CODESPACE_NAME" --json sourcePort,browseUrl --jq '.[] | select(.sourcePort==5173) | .browseUrl' 2>/dev/null | head -n 1)"
	else
		FRONTEND_URL=""
	fi

	if [[ -z "${FRONTEND_URL:-}" ]]; then
		FRONTEND_URL="https://${CODESPACE_NAME}-5173.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN}/"
	fi
else
	FRONTEND_URL="http://localhost:5173/"
fi

echo "Frontend URL: $FRONTEND_URL"

if [[ -n "${BROWSER:-}" ]]; then
	"$BROWSER" "$FRONTEND_URL" >/dev/null 2>&1 || true
fi

echo ""
echo "Logs:"
echo "  tail -f .run/api-server.log"
echo "  tail -f .run/story-voice.log"

if [[ -n "${CODESPACE_NAME:-}" ]]; then
	echo ""
	echo "Keepalive mode enabled for Codespaces. Leave this terminal open to prevent idle shutdown."
	echo "Heartbeat every 5 minutes while the app is running."
	echo ""
	while true; do
		sleep 300
		echo "[keepalive] $(date '+%Y-%m-%d %H:%M:%S')"
	done
fi
