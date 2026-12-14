#!/usr/bin/env bash
# 在新机器上从零恢复 ZiWei Master。
#
# 用法：
#   bash scripts/restore_project.sh                  # 恢复到默认目录
#   ZIWEI_RESTORE_DIR=~/my-ziwei bash scripts/restore_project.sh
#
# 本脚本只恢复「公开可分发部分」。以下内容需自行取得：
#   - v6.0 数据集（CC BY 4.0，需下载）
#   - 王亭之中州派原典（受著作权保护，需自备）

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TARGET="${ZIWEI_RESTORE_DIR:-$HOME/projects/ziwei-master}"

echo "═══ ZiWei Master 恢复 ═══"
echo "来源：$SCRIPT_DIR"
echo "目标：$TARGET"
echo

# ── 1. 环境检查 ──
echo "── 1. 环境检查 ──"
command -v node >/dev/null 2>&1 || { echo "❌ 未安装 Node.js（>= 18）"; exit 1; }
echo "✅ Node.js $(node -v)"
command -v npm  >/dev/null 2>&1 || { echo "❌ 未安装 npm"; exit 1; }
echo "✅ npm $(npm -v)"
command -v python3 >/dev/null 2>&1 && echo "✅ Python $(python3 -V 2>&1 | cut -d' ' -f2)" \
  || echo "⚠️  未安装 python3（v6 数据工具需要）"

# ── 2. 复制项目 ──
echo
echo "── 2. 复制项目 ──"
if [ "$(cd "$SCRIPT_DIR/.." && pwd)" = "$(cd "$TARGET" 2>/dev/null && pwd || echo '')" ]; then
  echo "目标即当前目录，跳过复制"
else
  mkdir -p "$(dirname "$TARGET")"
  if [ -d "$TARGET" ]; then
    echo "⚠️  目标已存在：$TARGET"
    echo "   为避免覆盖，请先移走或改用 ZIWEI_RESTORE_DIR 指定新路径。"
    exit 1
  fi
  if git -C "$SCRIPT_DIR/.." rev-parse --git-dir >/dev/null 2>&1; then
    git clone "$SCRIPT_DIR/.." "$TARGET"
    echo "✅ 已从 Git 克隆"
  else
    rsync -a --exclude node_modules --exclude .git "$SCRIPT_DIR/../" "$TARGET/"
    echo "✅ 已复制文件（非 Git 源）"
  fi
fi

cd "$TARGET"

# ── 3. 安装依赖 ──
echo
echo "── 3. 安装依赖 ──"
if [ -f package-lock.json ]; then
  npm ci
  echo "✅ npm ci 完成"
else
  npm install
  echo "⚠️  无 lock 文件，已改用 npm install（依赖版本不一定可复现）"
fi

# ── 4. 验证 ──
echo
echo "── 4. 验证排盘 ──"
if npx tsx src/cli.mjs chart --date 2000-06-15 --hour 6 --gender male --longitude 120 >/tmp/zw_restore_probe.json 2>&1; then
  echo "✅ CLI 出盘成功（$(wc -c </tmp/zw_restore_probe.json) 字节）"
else
  echo "❌ CLI 出盘失败："
  tail -10 /tmp/zw_restore_probe.json
  exit 1
fi

# ── 5. 测试 ──
echo
echo "── 5. 运行测试 ──"
npx tsx tests/time_calibration.test.ts 2>&1 | tail -1
npx tsx tests/sihua_source_evidence.test.ts 2>&1 | tail -3
npx tsx src/verify_palaces.ts 2>&1 | tail -2

# ── 6. 待自行取得的部分 ──
echo
echo "── 6. 需自行取得的内容 ──"
echo "  ○ v6.0 数据集（CC BY 4.0，约 30 GB 压缩）："
echo "    https://github.com/Renhuai123/ziwei-doushu/releases/tag/v6.0-all-humanity"
echo "    解压/入库：python3 scripts/ingest_v6.py --help"
echo
echo "  ○ 王亭之中州派原典（受著作权保护，不随仓库分发）："
echo "    export ZIWEI_ORIGINALS_DIR=/你的/原典目录"
echo "    然后：python3 scripts/page_index.py"
echo
echo "  ○ Hermes Skill 安装："
echo "    bash scripts/install_skill.sh"
echo
echo "═══ 恢复完成：$TARGET ═══"
