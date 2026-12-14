#!/usr/bin/env python3
"""
audit_public_history.py 的规则回归测试。

动机：审计脚本的正则规则本身会出现在仓库文本中（例如文档引用
"-----BEGIN PRIVATE KEY-----"）。若规则写得过宽，会把「检测规则」
误判为「泄漏」，产生假 BLOCKER；若写得过窄，会漏掉真密钥。
本测试锁定两端。

运行：
    python3 tests/test_audit_rules.py
退出码 0 = 全部符合预期。
"""
import importlib.util
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SCRIPT = ROOT / "scripts" / "audit_public_history.py"


def load_module():
    spec = importlib.util.spec_from_file_location("audit_public_history", SCRIPT)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def main() -> int:
    if not SCRIPT.exists():
        print(f"❌ 找不到 {SCRIPT}")
        return 1
    m = load_module()
    blockers = {r[0]: r[1] for r in m.BLOCKER_RULES}

    cases = []

    # ── PEM 私钥：规则文本放行，真实密钥检出 ──
    pem = blockers["私钥-PEM"]
    cases += [
        ("PEM 仅 BEGIN 标记（规则文本）", pem, "-----BEGIN (RSA )?PRIVATE KEY-----", False),
        ("PEM 审计脚本正则行",           pem,
         r'("私钥-PEM", re.compile(r"-----BEGIN PRIVATE KEY-----"), "私钥")', False),
        ("PEM 真实 RSA 私钥",            pem,
         "-----BEGIN RSA PRIVATE KEY-----\n" + "MIIEowIBAAKCAQEA" + "x" * 80, True),
        ("PEM 真实 OPENSSH 私钥",        pem,
         "-----BEGIN OPENSSH PRIVATE KEY-----\n" + "b3BlbnNzaC1rZXktdjEAAAAA" + "A" * 60, True),
        ("PEM 真实 EC 私钥",             pem,
         "-----BEGIN EC PRIVATE KEY-----\n" + "MHcCAQEEIB" + "Q" * 70, True),
    ]

    # ── 绝对路径：真实路径检出，环境变量写法放行 ──
    user = blockers["绝对路径-用户名"]
    cases += [
        ("绝对路径 真实本机路径", user, "/Us" + "ers/xinyu/projects/x", True),
        ("绝对路径 占位符写法",   user, "$ZIWEI_ORIGINALS_DIR/page_index.json", False),
        ("绝对路径 __LOCAL_USER__", user, "__LOCAL_USER__/projects/ziwei-master", False),
    ]

    # ── Token：真实 token 检出，占位符放行 ──
    ght = blockers["Token-GitHub"]
    cases += [
        ("GitHub Token 真实格式", ght, "gh" + "p_" + "a" * 36, True),
        ("GitHub Token 占位符",   ght, "GITHUB_TOKEN=your_token_here", False),
    ]

    print("═══ 审计规则回归 ═══")
    ok = True
    for name, rule, text, expect in cases:
        hit = bool(rule.search(text))
        good = hit == expect
        ok = ok and good
        print(f"  {'✅' if good else '❌'} {name:30s} 检出={hit!s:5s} 期望={expect}")

    print()
    if ok:
        print(f"═══ PASS {len(cases)}/{len(cases)} ═══")
        print("规则既能检出真实敏感内容，也不会把检测规则本身误报为泄漏。")
    else:
        print("═══ FAIL ═══")
        print("请检查 scripts/audit_public_history.py 的 BLOCKER_RULES。")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
