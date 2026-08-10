#!/bin/sh
set -eu

BASE=/Users/remy/Services/home-dashboard-gateway
NODE=/Users/remy/.local/bin/node
CREDENTIALS="/Users/remy/Library/Application Support/HomeDashboard/credentials.json"
PIDFILE="/Users/remy/Library/Application Support/HomeDashboard/gateway.pid"
HEALTH_URL=http://127.0.0.1:8787/dashboard-api/states

if /usr/bin/curl --fail --silent --show-error --max-time 5 "$HEALTH_URL" >/dev/null 2>&1; then
  exit 0
fi

if [ -f "$PIDFILE" ]; then
  old_pid=$(/bin/cat "$PIDFILE" 2>/dev/null || true)
  case "$old_pid" in
    ''|*[!0-9]*) old_pid='' ;;
  esac
  if [ -n "$old_pid" ] && /bin/kill -0 "$old_pid" 2>/dev/null; then
    /bin/kill "$old_pid" 2>/dev/null || true
    tries=0
    while /bin/kill -0 "$old_pid" 2>/dev/null && [ "$tries" -lt 10 ]; do
      /bin/sleep 1
      tries=$((tries + 1))
    done
    /bin/kill -9 "$old_pid" 2>/dev/null || true
  fi
fi

/bin/echo $$ > "$PIDFILE"
export HOME=/Users/remy
export HOME_DASHBOARD_CREDENTIALS="$CREDENTIALS"
export HOME_DASHBOARD_HOST=127.0.0.1
export HOME_DASHBOARD_PORT=8787
exec "$NODE" "$BASE/server.mjs"
