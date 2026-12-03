#!/usr/bin/env bash
# Flower Guardian 部署自检。只读诊断：不拉镜像、不重建容器、不动数据卷。
# 用法（仓库根目录）：bash deploy/diagnose.sh
set -uo pipefail

say() { printf '\n\033[1m== %s ==\033[0m\n' "$*"; }
run() { printf '\n$ %s\n' "$*"; eval "$@" 2>&1 | sed 's/^/  /'; }

if docker compose version >/dev/null 2>&1; then
  DC="docker compose"
elif command -v docker-compose >/dev/null 2>&1; then
  DC="docker-compose"
else
  echo "未找到 docker compose 或 docker-compose" >&2
  exit 1
fi

say "版本"
run "docker version --format 'engine {{.Server.Version}} api {{.Server.APIVersion}}'"
run "$DC version"

say "compose 解析结果（关键变量）"
run "$DC config 2>/dev/null | grep -E 'host_ip|published|WEB_BIND_ADDRESS|WEB_PORT|DATABASE_URL|POSTGRES_(USER|DB)|image:|name:'"

say "容器状态"
run "$DC ps -a"

say "内存与磁盘（backend 冷启动需要 2GB 以上可用内存）"
run "free -m"
run "df -h /var/lib/docker 2>/dev/null || df -h /"

for svc in db backend web; do
  cid=$(docker ps -a --filter "label=com.docker.compose.service=${svc}" --format '{{.Names}}' | head -n1)
  [ -n "${cid}" ] || continue

  say "${svc} 容器状态（${cid}）"
  run "docker inspect --format 'status={{.State.Status}} oom={{.State.OOMKilled}} exit={{.State.ExitCode}} restarts={{.RestartCount}}' ${cid}"
  run "docker inspect --format '{{json .State.Health}}' ${cid}"

  say "${svc} 最近日志（200 行）"
  run "$DC logs --tail=200 --no-color ${svc}"
done

say "后端到数据库的连通性（若 backend 在跑）"
run "docker ps -q --filter 'label=com.docker.compose.service=backend' | grep -q . && $DC exec -T backend python -c \"import socket;s=socket.create_connection(('db',5432),5);print('db:5432 可连通');s.close()\" || echo 'backend 未运行，跳过'"

say "提示"
cat <<'EOF'
  1. oom=true 或 exit=137            -> 内存不足，加内存或加 swap。
  2. 日志出现 password authentication -> .env 的 POSTGRES_PASSWORD 与已有 pgdata 卷里的密码不一致。
  3. 日志卡在 create_all / 迁移        -> 数据库没就绪，确认 db 容器 healthy 后再起 backend。
  4. 日志停在 loading 模型             -> CPU 慢，属正常冷启动，等 3-5 分钟。
EOF
