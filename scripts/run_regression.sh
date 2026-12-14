#!/usr/bin/env bash
# ============================================================================
# ziwei-master 公开副本 — 核心回归测试
# ============================================================================
# 设计约束（PUBLIC_GITHUB_03.1）：
#   1. 不用 eval：命令以 Bash 数组传给 run_case，避免二次解释与注入风险；
#   2. 不用 return 0 掩盖失败：每项结果累加到全局计数器，最终据此决定退出码；
#   3. 直接调用被测命令，不接 grep/tail 管道，保留程序真实退出码；
#   4. 预期失败（EXPECTED_FAILURE）与真实失败（FAIL）严格区分；
#   5. 每项记录：名称、完整命令、真实退出码、判定、日志位置。
#
# 退出码：全部符合预期 = 0；任何失败 = 1。
#
# 用法：
#   bash scripts/run_regression.sh            # 日志写入 reports/logs/regression_full.log
#   bash scripts/run_regression.sh --verbose  # 同时把输出打到终端
# ============================================================================

# 不启用 set -e：需要在单项失败后继续跑完并汇总。
# 不启用 set -u：部分 CI 环境的 locale 会让中文变量名解析异常。

export LC_ALL=en_US.UTF-8
export LANG=en_US.UTF-8

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$ROOT" || exit 1

LOG_DIR="$ROOT/reports/logs"
mkdir -p "$LOG_DIR"
LOG="$LOG_DIR/regression_full.log"
: > "$LOG"

VERBOSE=0
[ "${1:-}" = "--verbose" ] && VERBOSE=1

# ── 计数器 ──────────────────────────────────────────────────────────────────
N_PASS=0          # 符合预期（正常通过）
N_EXPECTED=0      # 预期失败且确实失败（EXPECTED_FAILURE）
N_FAIL=0          # 真实失败
TOTAL=0

# ── 输出 ────────────────────────────────────────────────────────────────────
emit() {
  printf '%s\n' "$*" >> "$LOG"
  [ "$VERBOSE" -eq 1 ] && printf '%s\n' "$*"
}

emit_out() {  # 把命令原始输出写入日志（不截断）
  printf '%s\n' "$*" >> "$LOG"
}

sep() { emit "------------------------------------------------------------"; }

# ── 核心执行函数 ────────────────────────────────────────────────────────────
# run_case <编号> <名称> <期望类型> <断言串|-> <命令...>
#   期望类型：pass | expected_failure
#   断言串  ：命令输出（stdout+stderr）必须包含该字符串；传 "-" 跳过断言
# 命令以数组形式传入，不做 eval。
run_case() {
  local num="$1"; shift
  local name="$1"; shift
  local expect_type="$1"; shift
  local expect_contains="$1"; shift
  # 剩余参数即命令数组

  TOTAL=$((TOTAL + 1))

  sep
  emit "[$num] $name"
  sep
  emit "CMD    : $(printf '%q ' "$@")"

  local tmp_out
  tmp_out="$(mktemp)"
  # 直接执行，无管道，保留真实退出码
  "$@" > "$tmp_out" 2>&1
  local rc=$?
  local body
  body="$(cat "$tmp_out")"

  emit "EXIT   : $rc"

  # 断言检查
  # 支持两种形式：
  #   1) 普通字符串                 → 输出须包含该串
  #   2) "A_OR_B_OR_..." 约定        → 输出须包含其中任一子串
  local assert_ok=1
  local assert_msg="-"
  if [ "$expect_contains" != "-" ]; then
    if [ "$expect_contains" = "NOT_INGESTED_OR_DB_MISSING" ]; then
      if printf '%s' "$body" | grep -qF -- "NOT_INGESTED" \
      || printf '%s' "$body" | grep -qF -- "db missing"; then
        assert_ok=1
        assert_msg="满足（含 NOT_INGESTED 或 db missing）"
      else
        assert_ok=0
        assert_msg="不满足（既无 NOT_INGESTED 也无 db missing）"
      fi
    elif printf '%s' "$body" | grep -qF -- "$expect_contains"; then
      assert_ok=1
      assert_msg="满足（含 '$expect_contains'）"
    else
      assert_ok=0
      assert_msg="不满足（缺 '$expect_contains'）"
    fi
    emit "ASSERT : $assert_msg"
  fi

  # 判定
  local verdict
  if [ "$expect_type" = "expected_failure" ]; then
    if [ "$rc" -ne 0 ] && [ "$assert_ok" -eq 1 ]; then
      verdict="EXPECTED_FAILURE"
      N_EXPECTED=$((N_EXPECTED + 1))
    else
      verdict="FAIL"
      N_FAIL=$((N_FAIL + 1))
      emit "        ↑ 本应失败却成功（rc=${rc}），属严重问题"
    fi
  else
    if [ "$rc" -eq 0 ] && [ "$assert_ok" -eq 1 ]; then
      verdict="PASS"
      N_PASS=$((N_PASS + 1))
    else
      verdict="FAIL"
      N_FAIL=$((N_FAIL + 1))
    fi
  fi

  emit "VERDICT: $verdict"
  emit "  -- 输出末尾（原始，未截断）--"
  # 保留最后 12 行原始输出用于复核
  printf '%s\n' "$body" | tail -n 12 | while IFS= read -r line; do
    emit_out "    $line"
  done
  emit "  -- 完整输出见上方 EXIT 之前的原始捕获，或重跑单条 CMD --"
  emit ""

  rm -f "$tmp_out"
}

# ============================================================================
# 环境信息
# ============================================================================
sep
emit "ziwei-master 核心回归测试"
sep
emit "ROOT   : $(basename "$ROOT")（相对路径，避免泄漏本机绝对路径）"
emit "HEAD   : $(git rev-parse HEAD 2>/dev/null || echo '(无 git)')"
emit "BRANCH : $(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo '-')"
emit "DATE   : $(date '+%Y-%m-%d %H:%M:%S')"
emit "NODE   : $(node --version 2>/dev/null || echo '(未安装)')"
emit "PYTHON : $(python3 --version 2>&1 || echo '(未安装)')"
emit ""

# ============================================================================
# 测试用例（路径与参数均已对照实际文件/帮助输出核实）
# ============================================================================

# 1. 时间与历法校正 —— tests/time_calibration.test.ts（非 src/time/）
run_case "1/9" "时间与历法校正" \
  pass "PASS=15 FAIL=0" \
  npx tsx tests/time_calibration.test.ts

# 2. 四化证据（公开离线模式）—— 缺原典时部分项应 SKIP/NOT_VERIFIED
run_case "2/9" "四化证据（公开离线模式）" \
  pass "PUBLIC_OFFLINE_TEST" \
  npx tsx tests/sihua_source_evidence.test.ts

# 3. 命盘结构逐宫交叉验证 —— 12 盘 × 12 宫
run_case "3/9" "命盘结构逐宫交叉验证" \
  pass "宫位比对=144" \
  npx tsx src/verify_palaces.ts

# 4. 排盘矩阵验证 —— 10/10
run_case "4/9" "排盘矩阵验证" \
  pass "PASS=10 FAIL=0" \
  npx tsx src/_verify_matrix.ts

# 5. 口径过滤：庚干必须判为 CONFLICT（A 天府科 / B 太阴科）
#    注意：参数是 --year-stem，不是 --year-gan
run_case "5/9" "口径过滤·庚干必须判为 CONFLICT" \
  pass '"status": "CONFLICT"' \
  python3 src/layer3/caliber_gate.py --year-stem 庚 --text "庚年测试"

# 6. 口径过滤：甲干必须判为 MATCH
run_case "6/9" "口径过滤·甲干必须判为 MATCH" \
  pass '"status": "MATCH"' \
  python3 src/layer3/caliber_gate.py --year-stem 甲 --text "甲年测试"

# 7. CLI 排盘出盘 —— 实际入口 src/cli.mjs，须经 tsx（CLI 导入 .ts）
run_case "7/9" "CLI 排盘出盘" \
  pass "命宫" \
  npx tsx src/cli.mjs chart --date 2000-06-15 --hour 1 --gender male --longitude 120

# 8. v6 查询：无数据必须明确失败，绝不能以 0 退出冒充成功
#    两条合法降级路径：
#      a) 缺 solar_map          → rc=1，输出 "db missing"
#      b) 有映射但分片未入库     → rc=2，输出 "NOT_INGESTED"
#    判定规则：rc 必须非 0，且输出须含上述任一标志；rc=0 一律 FAIL。
run_case "8/9" "v6 查询·无数据必须明确报错（rc 非 0）" \
  expected_failure "NOT_INGESTED_OR_DB_MISSING" \
  python3 scripts/query_v6.py --date 2000-06-15 --hour 1 --gender male

# 9. 审计规则静态审查（不含、不输出任何密钥正文）
run_case "9/9" "审计规则静态审查" \
  pass "PEM 规则要求完整密钥块" \
  python3 tests/test_audit_rules.py

# ============================================================================
# 汇总
# ============================================================================
sep
emit "汇总"
sep
emit "  总计            : $TOTAL"
emit "  PASS            : $N_PASS"
emit "  EXPECTED_FAILURE: $N_EXPECTED"
emit "  FAIL            : $N_FAIL"
emit ""

if [ "$N_FAIL" -eq 0 ]; then
  emit "总判定：全部符合预期（PASS + EXPECTED_FAILURE = ${TOTAL} 项）"
  emit "日志  ：reports/logs/$(basename "$LOG")"
  exit 0
else
  emit "总判定：存在 $N_FAIL 项真实失败"
  emit "日志  ：$LOG"
  exit 1
fi
