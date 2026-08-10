#!/bin/sh
set -u

BASE=/Users/remy/Services/home-dashboard-gateway
LOG=/Users/remy/Library/Logs/com.remy.home-dashboard-gateway.log
ERROR_LOG=/Users/remy/Library/Logs/com.remy.home-dashboard-gateway.error.log

while :; do
  "$BASE/ensure-running.sh" >>"$LOG" 2>>"$ERROR_LOG"
  exit_code=$?
  /bin/echo "gateway exited with status $exit_code; restarting in 10 seconds" >>"$ERROR_LOG"
  /bin/sleep 10
done
