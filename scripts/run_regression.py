#!/usr/bin/env python3
"""
核心回归测试：逐项记录完整命令 + 原始退出码 + PASS/FAIL/SKIP。

设计要点：
  - 直接调用 subprocess，不接 grep/tail 管道，退出码为被测程序真实退出码；
  - 中文标签在 Python 中处理，避免 shell 变量/引号兼容问题；
  - 每项结果同时写入 reports/logs/regression_full.log。

用法：
    python3 scripts/run_regression.py
退出码 0 = 全部符合预期。
"""
from __future__ import annotations

import subprocess
import sys
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LOG = ROOT / "reports" / "logs" / "regression_full.log"

# (编号, 标签, 命令, 期望退出码, 期望说明)
CASES = [
    ("1/9", "时间与历法校正",
     ["npx", "tsx", "tests/time_calibration.test.ts"], 0, "PASS", None),
    ("2/9", "四化证据（公开离线模式）",
     ["npx", "tsx", "tests/sihua_source_evidence.test.ts"], 0, "PASS", None),
    ("3/9", "命盘结构逐宫交叉验证",
     ["npx", "tsx", "src/verify_palaces.ts"], 0, "PASS", None),
    ("4/9", "排盘矩阵验证",
     ["npx", "tsx", "src/_verify_matrix.ts"], 0, "PASS", None),
    ("5/9", "口径过滤·庚年必须判为 CONFLICT",
     ["python3", "src/layer3/caliber_gate.py", "--year-stem", "庚", "--text", "庚年测试"], 0,
     "PASS", '"status": "CONFLICT"'),
    ("6/9", "口径过滤·甲年必须判为 MATCH",
     ["python3", "src/layer3/caliber_gate.py", "--year-stem", "甲", "--text", "甲年测试"], 0,
     "PASS", '"status": "MATCH"'),
    ("7/9", "CLI 排盘出盘",
     ["npx", "tsx", "src/cli.mjs", "chart", "--date", "2000-06-15",
      "--hour", "1", "--gender", "male", "--longitude", "120"], 0, "PASS", None),
    # v6 查询是独立脚本（不是 CLI 子命令）。无数据时必须「明确失败」，两种情形都接受：
    #   - 缺 solar_map 映射：打印 db missing，退出码 1
    #   - 有映射但未入库  ：输出 status=NOT_INGESTED，退出码 2
    # 关键要求是「非零退出码 + 明确报错」，绝不能以 0 退出冒充查询成功。
    ("8/9", "v6 查询·无数据应明确报错(退出码1或2，绝不能为0)",
     ["python3", "scripts/query_v6.py", "--date", "2000-06-15",
      "--hour", "1", "--gender", "male"], (1, 2), "PASS(预期失败)",
     ("NOT_INGESTED", "db missing")),
    ("9/9", "审计规则静态审查",
     ["python3", "tests/test_audit_rules.py"], 0, "PASS", None),
]

SEP = "=" * 64


def main() -> int:
    LOG.parent.mkdir(parents=True, exist_ok=True)
    buf: list[str] = []

    def emit(line: str = "") -> None:
        print(line)
        buf.append(line)

    emit(SEP)
    emit("核心回归测试（逐项完整命令 + 原始退出码）")
    emit(SEP)
    emit(f"ROOT : {ROOT}")
    emit(f"TIME : {datetime.now():%Y-%m-%d %H:%M:%S}")
    try:
        head = subprocess.run(["git", "rev-parse", "HEAD"], cwd=ROOT,
                              capture_output=True, text=True).stdout.strip()
        emit(f"HEAD : {head}")
    except Exception:
        pass
    emit(f"PY   : {sys.version.split()[0]}")
    emit()

    results = []
    for num, label, cmd, expect_rc, expect_verdict, expect_contains in CASES:
        emit(SEP)
        emit(f"[{num}] {label}")
        emit(SEP)
        emit("CMD : " + " ".join(cmd))
        try:
            proc = subprocess.run(cmd, cwd=ROOT, capture_output=True,
                                  text=True, timeout=600)
            rc, out, err = proc.returncode, proc.stdout, proc.stderr
        except subprocess.TimeoutExpired:
            rc, out, err = -1, "", "TIMEOUT > 600s"
        except FileNotFoundError as e:
            rc, out, err = -2, "", f"COMMAND_NOT_FOUND: {e}"

        emit(f"EXIT: {rc}")
        allowed = expect_rc if isinstance(expect_rc, (tuple, list)) else (expect_rc,)
        ok = rc in allowed
        why = []
        if not ok:
            exp_txt = " 或 ".join(str(x) for x in allowed)
            why.append(f"期望退出码 {exp_txt}，实际 {rc}")

        # 状态断言：防止「退出码 0 但结论错误」被误判为通过
        if expect_contains:
            blob = out + err
            # 多选断言：任一出现即满足（应对不同降级路径）
            cands = (expect_contains if isinstance(expect_contains, (tuple, list))
                     else (expect_contains,))
            found = next((c for c in cands if c in blob), None)
            emit("断言: 输出须包含 " + " 或 ".join(repr(c) for c in cands)
                 + f" → {'满足' if found else '不满足'}")
            if not found:
                ok = False
                why.append("输出未出现任何预期标志")

        emit(f"VERDICT: {'PASS' if ok else 'FAIL'}" + ("  (" + "；".join(why) + ")" if why else ""))

        # 记录关键输出行（不截断错误信息）
        tail_lines = [ln for ln in (out + err).splitlines() if ln.strip()][-12:]
        if tail_lines:
            emit("-- 输出末尾 --")
            for ln in tail_lines:
                emit("   " + ln)
        emit()
        results.append((num, label, rc, expect_rc, ok))

    emit(SEP)
    emit("汇总")
    emit(SEP)
    for rec in results:
        num, label, rc, exp, ok = rec[:5]
        emit(f"  [{'PASS' if ok else 'FAIL'}] {num} {label}  (exit={rc}, 期望={exp})")
    passed = sum(1 for r in results if r[4])
    emit()
    emit(f"PASS={passed}/{len(results)}  FAIL={len(results) - passed}")
    verdict = "全部通过" if passed == len(results) else "存在失败项"
    emit(f"总判定：{verdict}")
    emit(f"日志：{LOG}")

    LOG.write_text("\n".join(buf) + "\n", encoding="utf-8")
    return 0 if passed == len(results) else 1


if __name__ == "__main__":
    sys.exit(main())
