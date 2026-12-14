#!/usr/bin/env bash
# 安装 Hermes Skill 到本机。
# 默认目标：~/.hermes/skills/creative/ziwei-master/SKILL.md，可用环境变量覆盖。
#
# 安全策略：不覆盖已存在的 SKILL.md，除非显式传 --force。

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
SRC="$PROJECT_ROOT/hermes/skills/ziwei-master/SKILL.md"

TARGET_DIR="${HERMES_SKILL_DIR:-$HOME/.hermes/skills/creative/ziwei-master}"
FORCE=0
[ "${1:-}" = "--force" ] && FORCE=1

if [ ! -f "$SRC" ]; then
  echo "❌ 找不到源 SKILL.md：$SRC" >&2
  exit 1
fi

# 校验 Hermes 是否安装（不假定路径存在）
if [ ! -d "$HOME/.hermes" ]; then
  echo "⚠️  未检测到 ~/.hermes —— Hermes 可能未安装，仍继续复制文件。" >&2
fi

mkdir -p "$TARGET_DIR"

if [ -f "$TARGET_DIR/SKILL.md" ] && [ "$FORCE" -ne 1 ]; then
  if cmp -s "$SRC" "$TARGET_DIR/SKILL.md"; then
    echo "✅ 已是同一版本，无需更新"
    echo "   $TARGET_DIR/SKILL.md"
    exit 0
  fi
  echo "⚠️  目标已存在且内容不同，未覆盖。"
  echo "   现有：$TARGET_DIR/SKILL.md"
  echo "   如需覆盖：bash scripts/install_skill.sh --force"
  echo "   建议先备份：cp '$TARGET_DIR/SKILL.md' '$TARGET_DIR/SKILL.md.bak'"
  exit 1
fi

# 有旧版先备份
if [ -f "$TARGET_DIR/SKILL.md" ]; then
  cp "$TARGET_DIR/SKILL.md" "$TARGET_DIR/SKILL.md.bak"
  echo "   已备份旧版 → SKILL.md.bak"
fi

cp "$SRC" "$TARGET_DIR/SKILL.md"
echo "✅ Skill 已安装：$TARGET_DIR/SKILL.md"
echo "   源：$SRC"

# 校验项目可调用（Skill 描述的命令依赖项目根）
echo
echo "── 验证项目可调用性 ──"
if [ -f "$PROJECT_ROOT/src/cli.mjs" ] && [ -d "$PROJECT_ROOT/node_modules" ]; then
  echo "✅ 项目结构就绪：$PROJECT_ROOT"
  echo "   试跑排盘："
  if (cd "$PROJECT_ROOT" && npx tsx src/cli.mjs chart --date 2000-06-15 --hour 6 --gender male --longitude 120 >/dev/null 2>&1); then
    echo "   ✅ CLI 可正常出盘"
  else
    echo "   ⚠️  CLI 试跑失败，请检查 node_modules 与依赖"
  fi
else
  echo "⚠️  项目未就绪（缺 src/cli.mjs 或 node_modules）。请先在该目录执行 npm ci"
fi

echo
echo "提示：Skill 默认假设项目位于 ~/projects/ziwei-master。"
echo "      若安装在其他位置，请设置 ZIWEI_ROOT 环境变量。"
