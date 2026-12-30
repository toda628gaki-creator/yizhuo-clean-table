#!/bin/bash
# 一桌净食 · 后台启动（关闭终端后继续运行）
set -euo pipefail
cd "$(dirname "$0")"

# 双击启动时 PATH 可能很精简，优先补上 Homebrew 与 /usr/local 的 Node。
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"

if ! command -v node >/dev/null 2>&1; then
  echo "没有找到 Node.js。请先安装 Node.js 20 或更高版本：https://nodejs.org/"
  exit 1
fi

PORT="${PORT:-8787}"
HOST="${HOST:-0.0.0.0}"
DATA_DIR="${DATA_DIR:-$PWD/data}"
mkdir -p "$DATA_DIR"
DATA_DIR="$(cd "$DATA_DIR" && pwd)"
export DATA_DIR
export HOST
PID_FILE="$DATA_DIR/server.pid"
LOG_FILE="$DATA_DIR/server.log"
PORT_FILE="$DATA_DIR/server.port"
HEALTH_FILE="$DATA_DIR/server.health"

case "$HOST" in
  0.0.0.0) CHECK_HOST="127.0.0.1" ;;
  ::) CHECK_HOST="[::1]" ;;
  *:*) CHECK_HOST="[$HOST]" ;;
  *) CHECK_HOST="$HOST" ;;
esac
HEALTH_URL="http://${CHECK_HOST}:${PORT}/api/health"
show_stop_hint() {
  printf '停止：DATA_DIR="%s" ./stop-bg.sh\n' "$DATA_DIR"
}

if [ -f "$PID_FILE" ]; then
  OLD_PID="$(cat "$PID_FILE" 2>/dev/null || true)"
  if [ -n "$OLD_PID" ] && kill -0 "$OLD_PID" 2>/dev/null; then
    if [[ "$(curl -fsS "$HEALTH_URL" 2>/dev/null || true)" == *"一桌净食"* ]]; then
      echo "一桌净食已在后台运行（PID ${OLD_PID}），端口 ${PORT} 已响应。"
      show_stop_hint
      exit 0
    fi
    echo "数据目录中已有后台进程（PID ${OLD_PID}），但它没有在端口 ${PORT} 上响应。"
    echo "请先停止已有实例，或换一个 DATA_DIR；不要让两个进程共用同一份家庭数据。"
    show_stop_hint
    exit 1
  fi
  rm -f "$PID_FILE" "$PORT_FILE" "$HEALTH_FILE"
fi

if curl -fsS "$HEALTH_URL" >/dev/null 2>&1; then
  echo "端口 ${PORT} 已被其他服务占用。请先停止它，或换端口启动：PORT=8788 ./start-bg.sh"
  exit 1
fi

nohup env PORT="$PORT" HOST="$HOST" DATA_DIR="$DATA_DIR" node "$PWD/server.js" >> "$LOG_FILE" 2>&1 &
PID=$!
echo "$PID" > "$PID_FILE"
echo "$PORT" > "$PORT_FILE"
printf '%s\n' "$HEALTH_URL" > "$HEALTH_FILE"

for _ in $(seq 1 40); do
  HEALTH_JSON="$(curl -fsS "$HEALTH_URL" 2>/dev/null || true)"
  if [[ "$HEALTH_JSON" == *"一桌净食"* ]]; then
    echo "一桌净食已在后台启动（PID ${PID}）。"
    if [ "$HOST" = "0.0.0.0" ] || [ "$HOST" = "::" ]; then
      echo "本机访问：http://localhost:${PORT}"
    else
      echo "本机访问：http://${CHECK_HOST}:${PORT}"
    fi
    printf '%s' "$HEALTH_JSON" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{try{const j=JSON.parse(s);(j.urls||[]).forEach(u=>console.log(u.label+'：'+u.url));}catch(_){}})"
    echo "日志：${LOG_FILE}"
    show_stop_hint
    exit 0
  fi
  if ! kill -0 "$PID" 2>/dev/null; then break; fi
  sleep 0.25
done

echo "启动失败，最近的日志："
tail -20 "$LOG_FILE" 2>/dev/null || true
kill "$PID" 2>/dev/null || true
rm -f "$PID_FILE" "$PORT_FILE" "$HEALTH_FILE"
exit 1
