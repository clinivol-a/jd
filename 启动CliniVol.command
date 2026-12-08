#!/bin/zsh
cd -- "${0:A:h}" || exit 1
preview_url="http://127.0.0.1:5278/"
if curl -fsS --max-time 2 "$preview_url" >/dev/null 2>&1 && curl -fsS --max-time 2 "${preview_url}api/auth/session" >/dev/null 2>&1; then
  open "$preview_url"
  exit 0
fi
if lsof -nP -iTCP:5278 -iTCP:5279 -sTCP:LISTEN >/dev/null 2>&1; then
  print "部分服务仍在运行，请勿重复启动；请在 Codex 中恢复缺失服务。"
  read "?按回车关闭。"
  exit 1
fi
node_bin="${HOME}/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node"
if [[ ! -x "$node_bin" ]]; then
  node_bin="$(command -v node)"
fi
if [[ -z "$node_bin" || ! -f node_modules/vite/bin/vite.js ]]; then
  print "请先按 docs/HANDOFF_20261208_DEVELOPMENT.md 安装 Node.js 和项目依赖。"
  read "?按回车关闭。"
  exit 1
fi
mkdir -p .local/review-r3
if [[ -f .local/review-r3/run.mjs ]]; then
  # Existing user data and sessions stay on the original local launcher.
  nohup "$node_bin" .local/review-r3/run.mjs >> .local/review-r3/preview-recovery.log 2>&1 < /dev/null &
else
  # A new developer checkout creates its own local demo data.
  CV_DEV_PORT=5278 CV_AUTH_PORT=5279 nohup "$node_bin" server/admin/dev.mjs >> .local/review-r3/preview-recovery.log 2>&1 < /dev/null &
fi
for attempt in {1..20}; do
  if curl -fsS --max-time 2 "$preview_url" >/dev/null 2>&1 && curl -fsS --max-time 2 "${preview_url}api/auth/session" >/dev/null 2>&1; then
    open "$preview_url"
    exit 0
  fi
  sleep 1
done
print "启动未完成，请查看 .local/review-r3/preview-recovery.log。"
read "?按回车关闭。"
exit 1
