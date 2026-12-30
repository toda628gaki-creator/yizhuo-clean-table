#!/bin/bash
# 一桌净食 · 启动（macOS 可双击；Linux/终端可运行 ./start.command）
cd "$(dirname "$0")" || exit 1

# 双击启动时 PATH 可能很精简，优先补上 Homebrew 与 /usr/local 的 Node。
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"

if ! command -v node >/dev/null 2>&1; then
  echo "没有找到 Node.js。请先安装 Node.js 20 或更高版本：https://nodejs.org/"
  echo "按回车退出…"
  read -r _
  exit 1
fi

PORT="${PORT:-8787}"

# 等服务真正就绪后再打开浏览器，避免打开空白页或误开其他服务。
(
  for _ in $(seq 1 40); do
    if curl -fsS "http://127.0.0.1:${PORT}/api/health" 2>/dev/null | grep -q '一桌净食'; then
      if command -v open >/dev/null 2>&1; then
        open "http://localhost:${PORT}"
      elif command -v xdg-open >/dev/null 2>&1; then
        xdg-open "http://localhost:${PORT}" >/dev/null 2>&1
      fi
      break
    fi
    sleep 0.25
  done
) &

exec env PORT="$PORT" HOST="${HOST:-0.0.0.0}" node server.js