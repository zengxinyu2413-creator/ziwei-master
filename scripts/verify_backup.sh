#!/usr/bin/env bash
# 校验当前仓库是否可安全恢复：结构完整、依赖可装、测试可跑、无敏感文件入库。
#
# 用法：
#   bash scripts/verify_backup.sh            # 标准校验
#   bash scripts/verify_backup.sh --full     # 含全部测试

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$ROOT"

FULL=0
[ "${1:-}" = "--full" ] && FULL=1

PASS=0; FAIL=0; WARN=0
ok()   { PASS=$((PASS+1)); echo "PASS  $*"; }
bad()  { FAIL=$((FAIL+1)); echo "FAIL  $*"; }
warn() { WARN=$((WARN+1)); echo "WARN  $*"; }

echo "═══ ZiWei Master 备份完整性校验 ═══"
echo "目录：$ROOT"
echo

# ── 1. Git 仓库健康 ──
echo "── 1. Git 仓库 ──"
if git rev-parse --git-dir >/dev/null 2>&1; then
  ok "Git 仓库存在，HEAD = $(git rev-parse --short HEAD)"
  echo "      提交数：$(git rev-list --count HEAD)"
  if [ -n "$(git status --porcelain)" ]; then
    warn "工作区有未提交改动：$(git status --porcelain | wc -l | tr -d ' ') 项"
  else
    ok "工作区干净"
  fi
else
  bad "不是 Git 仓库"
fi

# ── 2. 必需文件 ──
echo
echo "── 2. 关键文件 ──"
for f in package.json package-lock.json README.md .gitignore src/cli.mjs src/facts/build_facts.ts src/time/calibrate.ts; do
  [ -f "$f" ] && ok "$f" || bad "$f 缺失"
done
[ -f THIRD_PARTY_NOTICES.md ] && ok "THIRD_PARTY_NOTICES.md" || warn "THIRD_PARTY_NOTICES.md 缺失"
[ -f hermes/skills/ziwei-master/SKILL.md ] && ok "Hermes Skill 已纳管" || warn "Hermes Skill 未纳管"

# ── 3. 敏感内容不得入库 ──
echo
echo "── 3. 敏感内容扫描（当前文件）──"
SECRETS=$(git ls-files | grep -E '\.(env|pem|key)$|credentials|secrets\.|\.sqlite|\.bundle$' || true)
[ -z "$SECRETS" ] && ok "无密钥/数据库/备份包入库" || bad "敏感文件入库：$SECRETS"

ORIGINALS=$(git ls-files | grep -E '^data/originals/|\.(docx|pdf|epub)$' || true)
[ -z "$ORIGINALS" ] && ok "无原典正文入库" || bad "原典正文入库：$ORIGINALS"

PRIVATE_REPORTS=$(git ls-files | grep -E '^reports/report-' || true)
[ -z "$PRIVATE_REPORTS" ] && ok "无私人命盘报告入库" || bad "私人报告入库：$PRIVATE_REPORTS"

V6DATA=$(git ls-files | grep -E '^data/v6/(db|shards|raw)/|\.zst$' || true)
[ -z "$V6DATA" ] && ok "无 v6 数据集入库" || bad "v6 数据入库：$V6DATA"

ABSPATH=$(git grep -l -E '/Users/[a-z]+|/home/[a-z]+' -- '*.ts' '*.py' '*.mjs' '*.sh' '*.json' '*.md' 2>/dev/null || true)
[ -z "$ABSPATH" ] && ok "无本机绝对路径硬编码" || bad "绝对路径泄漏：$ABSPATH"

# ── 4. 历史扫描 ──
echo
echo "── 4. 历史扫描（全部可达提交）──"
HIST_ORIG=$(git log --all --pretty=format: --name-only | sort -u | grep -E '^data/originals/|\.docx$' || true)
[ -z "$HIST_ORIG" ] && ok "历史中无原典路径" || warn "历史含原典路径：$HIST_ORIG"

HIST_REPORT=$(git log --all --pretty=format: --name-only | sort -u | grep -E '^reports/report-' || true)
[ -z "$HIST_REPORT" ] && ok "历史中无私人报告" || warn "历史含私人报告：$HIST_REPORT"

BIG=$(git rev-list --objects --all | git cat-file --batch-check='%(objecttype) %(objectname) %(objectsize) %(rest)' 2>/dev/null \
      | awk '$1=="blob" && $3 > 500000 {print $3, $4}' | sort -rn | head -5 || true)
[ -z "$BIG" ] && ok "历史中无 >500KB 大 blob" || warn "历史存在大 blob（请确认非原典）：$BIG"

# 4b. 历史 blob 实际内容审计（不只查文件名）
echo
echo "── 4b. 历史 blob 内容审计 ──"
if [ -f scripts/audit_public_history.py ]; then
  AUDIT_OUT=$(python3 scripts/audit_public_history.py 2>&1) && AUDIT_RC=0 || AUDIT_RC=$?
  BCOUNT=$(echo "$AUDIT_OUT" | grep -oE 'BLOCKER      : [0-9]+' | grep -oE '[0-9]+' | head -1)
  if [ "$AUDIT_RC" -eq 0 ]; then
    ok "全历史 blob 内容扫描无 BLOCKER（扫描 $(echo "$AUDIT_OUT" | grep -oE '扫描 blob 数 : [0-9]+' | grep -oE '[0-9]+') 个 blob）"
  else
    bad "全历史 blob 内容扫描发现 ${BCOUNT:-?} 项 BLOCKER —— 详情：python3 scripts/audit_public_history.py"
  fi
else
  warn "scripts/audit_public_history.py 缺失，跳过内容级审计"
fi

# 4c. Git 对象库健康
echo
echo "── 4c. Git 对象库健康 ──"
if git fsck --full --no-reflogs >/tmp/zw_fsck.log 2>&1; then
  ok "git fsck 无错误"
else
  bad "git fsck 报告问题：$(head -3 /tmp/zw_fsck.log)"
fi

# ── 5. 第三方许可 ──
echo
echo "── 5. 第三方资产 ──"
for d in third_party/iztro third_party/lunar-javascript; do
  if [ -f "$d/LICENSE" ]; then
    ok "$d 含 LICENSE（$(head -1 "$d/LICENSE" | cut -c1-40)）"
  else
    bad "$d 缺 LICENSE"
  fi
done
[ -f vendor/RENHUAI-LICENSE ] && ok "vendor 含 RENHUAI-LICENSE" || warn "vendor 许可缺失"

# ── 6. 依赖可安装性 ──
echo
echo "── 6. 依赖 ──"
if [ -f package-lock.json ]; then
  ok "package-lock.json 存在（$(python3 -c "import json;print(len(json.load(open('package-lock.json')).get('packages',{})))" 2>/dev/null || echo '?') 个包）"
else
  bad "缺 package-lock.json —— 依赖不可复现"
fi
if [ -d node_modules ]; then
  ok "node_modules 已安装"
else
  warn "node_modules 未安装（运行 npm ci）"
fi

# ── 7. 测试 ──
echo
echo "── 7. 测试 ──"
if [ -d node_modules ]; then
  run_test() {
    local name="$1"; shift
    local out
    if out=$("$@" 2>&1); then
      ok "$name"
      echo "$out" | tail -2 | sed 's/^/      /'
    else
      bad "$name"
      echo "$out" | tail -6 | sed 's/^/      /'
    fi
  }
  run_test "时间校正 15 项"        npx tsx tests/time_calibration.test.ts
  run_test "四化证据（离线模式）"   npx tsx tests/sihua_source_evidence.test.ts
  run_test "命盘结构 12盘×12宫"     npx tsx src/verify_palaces.ts
  run_test "矩阵验证 10 盘"         npx tsx src/_verify_matrix.ts

  if [ "$FULL" -eq 1 ]; then
    run_test "独立标准盘"           npx tsx tests/independent_validation.ts
  fi
else
  warn "跳过测试（node_modules 缺失）"
fi

# ── 汇总 ──
echo
echo "═══ 结果：PASS=$PASS FAIL=$FAIL WARN=$WARN ═══"
if [ "$FAIL" -gt 0 ]; then
  echo "❌ 存在必须修复的问题，此备份不可发布。"
  exit 1
fi
echo "✅ 备份结构完整，可安全恢复。"
if [ "$WARN" -gt 0 ]; then
  echo "⚠️  有 $WARN 项警告，请人工确认是否可接受。"
fi
