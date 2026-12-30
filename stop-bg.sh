#!/bin/bash
# 一桌净食 · 停止由 ./start-bg.sh 启动的后台服务
set -euo pipefail
cd "$(dirname "$0")"

DATA_DIR="${DATA_DIR:-$PWD/data}"
PID_FILE="$DATA_DIR/server.pid"
PORT_FILE="$DATA_DIR/server.port"
HEALTH_FILE="$DATA_DIR/server.health"

if [ ! -f "$PID_FILE" ]; then
  echo "没有找到 ${PID_FILE}。"
  echo "如果服务是用 ./start.command 在前台启动的，请在它的终端窗口按 Ctrl+C 停止。"
  exit 0
fi

PID="$(cat "$PID_FILE" 2>/dev/null || true)"
case "$PID" in
  ''|*[!0-9]*)
    echo "PID 文件内容不正确（${PID:-空}），为安全起见没有停止任何进程。"
    exit 1
    ;;
esac
if [ -z "$PID" ] || ! kill -0 "$PID" 2>/dev/null; then
  echo "进程 ${PID:-（空）} 已不在运行，已清理 PID 文件。"
  rm -f "$PID_FILE"
  exit 0
fi

CMD="$(ps -p "$PID" -o command= 2>/dev/null || true)"
VERIFIED=0
case "$CMD" in
  *"$PWD/server.js"*) VERIFIED=1 ;;
  *node*server.js*)
    CWD="$(lsof -p "$PID" -a -d cwd -Fn 2>/dev/null | sed -n 's/^n//p' | head -n 1 || true)"
    if [ "$CWD" = "$PWD" ]; then VERIFIED=1; fi
    ;;
esac
if [ "$VERIFIED" -ne 1 ] && [ -f "$PORT_FILE" ] && command -v lsof >/dev/null 2>&1; then
  PORT="$(cat "$PORT_FILE" 2>/dev/null || true)"
  case "$PORT" in
    ''|*[!0-9]*) ;;
    *)
      if lsof -nP -a -p "$PID" -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; then
        HEALTH_URL="$(cat "$HEALTH_FILE" 2>/dev/null || true)"
        if [ -z "$HEALTH_URL" ]; then HEALTH_URL="http://127.0.0.1:${PORT}/api/health"; fi
        if [[ "$(curl -fsS "$HEALTH_URL" 2>/dev/null || true)" == *"一桌净食"* ]]; then
          VERIFIED=1
        fi
      fi
      ;;
  esac
fi
if [ "$VERIFIED" -ne 1 ]; then
  echo "PID ${PID} 看起来不是这个项目的一桌净食服务（${CMD:-无法读取命令}），为安全起见没有停止它。"
  exit 1
fi

kill "$PID"
for _ in $(seq 1 30); do
  if ! kill -0 "$PID" 2>/dev/null; then break; fi
  sleep 0.1
done
if kill -0 "$PID" 2>/dev/null; then
  kill -9 "$PID" 2>/dev/null || true
fi
rm -f "$PID_FILE" "$PORT_FILE" "$HEALTH_FILE"
echo "已停止一桌净食服务（PID ${PID}）。"
