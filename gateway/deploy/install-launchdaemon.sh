#!/bin/sh
set -eu

LABEL=com.remy.home-dashboard-gateway
SOURCE=/Users/remy/Services/home-dashboard-gateway/com.remy.home-dashboard-gateway.plist
DEST=/Library/LaunchDaemons/com.remy.home-dashboard-gateway.plist
CREDENTIALS="/Users/remy/Library/Application Support/HomeDashboard/credentials.json"
PIDFILE="/Users/remy/Library/Application Support/HomeDashboard/gateway.pid"
HEALTH=http://127.0.0.1:8787/dashboard-api/health

if [ "$(/usr/bin/id -u)" -ne 0 ]; then
  /bin/echo "Run this installer with sudo." >&2
  exit 1
fi

for required in /Users/remy/.local/bin/node /Users/remy/Services/home-dashboard-gateway/server.mjs "$SOURCE" "$CREDENTIALS"; do
  if [ ! -e "$required" ]; then
    /bin/echo "Missing prerequisite: $required" >&2
    exit 1
  fi
done

/usr/bin/plutil -lint "$SOURCE" >/dev/null
/usr/sbin/chown remy:staff "$CREDENTIALS"
/bin/chmod 600 "$CREDENTIALS"
/bin/launchctl bootout "system/$LABEL" >/dev/null 2>&1 || true
/usr/bin/install -o root -g wheel -m 0644 "$SOURCE" "$DEST"
/usr/bin/plutil -lint "$DEST" >/dev/null
/bin/launchctl bootstrap system "$DEST"

# Remove the current-boot screen supervisor after launchd owns the service.
for screen_pid in $(/usr/bin/pgrep -u remy -f 'SCREEN -dmS home-dashboard-gateway' 2>/dev/null || true); do
  /bin/kill "$screen_pid" 2>/dev/null || true
done

if [ -f "$PIDFILE" ]; then
  old_pid=$(/bin/cat "$PIDFILE" 2>/dev/null || true)
  case "$old_pid" in
    ''|*[!0-9]*) ;;
    *) /bin/kill "$old_pid" 2>/dev/null || true ;;
  esac
fi

/bin/launchctl kickstart -k "system/$LABEL"

ready=false
for ignored in $(/usr/bin/jot 30); do
  code=$(/usr/bin/curl --silent --show-error --output /tmp/home-dashboard-launchdaemon-health.json --write-out '%{http_code}' "$HEALTH" 2>/dev/null || true)
  if [ "$code" = 200 ] && /usr/bin/python3 -c 'import json; x=json.load(open("/tmp/home-dashboard-launchdaemon-health.json")); assert x.get("connected") is True and x.get("stateCount",0)>0' 2>/dev/null; then
    ready=true
    break
  fi
  /bin/sleep 1
done

if [ "$ready" != true ]; then
  /bin/echo "LaunchDaemon installed, but the gateway health check failed." >&2
  /bin/launchctl print "system/$LABEL" >&2 || true
  exit 1
fi

/usr/bin/python3 -c 'import json; x=json.load(open("/tmp/home-dashboard-launchdaemon-health.json")); assert x.get("connected") is True and x.get("stateCount",0)>0; print("gateway_connected=true"); print("gateway_state_count="+str(x["stateCount"]))'
/usr/bin/stat -f 'daemon_plist=%Sp %Su:%Sg' "$DEST"
/bin/launchctl print "system/$LABEL" | /usr/bin/grep -E 'state =|pid =|last exit code' | /usr/bin/head -6
/bin/echo "LaunchDaemon installation complete."
