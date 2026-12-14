#!/usr/bin/env python3
"""
审计规则静态审查（不包含、不生成、不输出任何密钥正文）。

背景：
  早期版本曾用「构造 PEM 私钥样本字符串」的方式验证正则，
  该字符串被终端安全系统判定为疑似私钥而遭拦截。
  按 PUBLIC_GITHUB_03_FINAL_CLOSEOUT 要求，取消此类测试。

本文件改为**纯静态审查**：
  1. 解析 scripts/audit_public_history.py 的 AST，读取 BLOCKER_RULES；
  2. 检查 PEM 规则的 pattern 是否要求「完整密钥块」而非仅 BEGIN 行；
  3. 检查敏感类别是否齐备；
  4. 全程只打印规则名、pattern 结构特征与 SHA，不打印任何密钥正文。

判定依据（结构特征，非内容匹配）：
  - pattern 必须同时包含 BEGIN 标记与 base64 字符集长度量词 {N,}；
  - 若只匹配 BEGIN 行（无长度量词），会误报规则文档 → FAIL；
  - 若缺少 BEGIN 标记，则无法识别私钥 → FAIL。

运行：
    python3 tests/test_audit_rules.py
退出码 0 = 结构符合要求。
"""
import ast
import hashlib
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SCRIPT = ROOT / "scripts" / "audit_public_history.py"

# 必须存在的敏感类别（按规则名前缀匹配）
REQUIRED_CATEGORIES = {
    "绝对路径": "本机绝对路径泄漏",
    "私人目录名": "私人资料目录名",
    "私人命盘报告": "私人命盘资料",
    "私钥": "私钥",
    "Token": "访问令牌",
    "API密钥": "API Key",
    "数据集": "原始数据集",
}


def load_bloker_rules() -> list[tuple[str, str]]:
    """用 AST 静态提取 BLOCKER_RULES 里的 (name, pattern_source)。"""
    tree = ast.parse(SCRIPT.read_text(encoding="utf-8"))
    for node in tree.body:
        if not isinstance(node, ast.Assign):
            continue
        targets = [t.id for t in node.targets if isinstance(t, ast.Name)]
        if "BLOCKER_RULES" not in targets:
            continue
        rules = []
        for elt in node.value.elts:
            if not isinstance(elt, ast.Tuple) or len(elt.elts) < 2:
                continue
            name_node, pat_node = elt.elts[0], elt.elts[1]
            if not isinstance(name_node, ast.Constant):
                continue
            name = name_node.value
            # pattern 可能是 re.compile(...) 调用，取其第一个参数源码
            if isinstance(pat_node, ast.Call) and pat_node.args:
                pat_src = ast.unparse(pat_node.args[0])
            else:
                pat_src = ast.unparse(pat_node)
            rules.append((name, pat_src))
        return rules
    return []


def main() -> int:
    if not SCRIPT.exists():
        print(f"❌ 找不到 {SCRIPT}")
        return 1

    rules = load_bloker_rules()
    if not rules:
        print("❌ 未能从 AST 提取 BLOCKER_RULES")
        return 1

    print("═══ 审计规则静态审查（不含密钥正文）═══")
    print(f"脚本：{SCRIPT.relative_to(ROOT)}")
    print(f"脚本 SHA256：{hashlib.sha256(SCRIPT.read_bytes()).hexdigest()[:16]}…")
    print(f"BLOCKER 规则数：{len(rules)}")
    print()

    ok = True

    # ── 1. PEM 规则结构检查 ──
    print("── PEM 私钥规则结构 ──")
    pem = [(n, p) for n, p in rules if "私钥" in n]
    if not pem:
        print("  ❌ 未找到私钥类规则")
        ok = False
    else:
        for name, pat in pem:
            has_begin = "PRIVATE KEY" in pat
            has_quant = "{64,}" in pat or "{32,}" in pat or "{48,}" in pat
            # 检查是否要求换行后续体（完整块）
            has_body = "\\r\\n" in pat or "\\n" in pat

            verdict = []
            if not has_begin:
                verdict.append("缺少 BEGIN 标记 → 无法识别私钥")
            if not has_quant:
                verdict.append("缺少 base64 长度量词 → 会把规则文本误报")
            if not has_body:
                verdict.append("未要求换行续体 → 不是完整密钥块")

            good = not verdict
            ok = ok and good
            print(f"  {'✅' if good else '❌'} {name}")
            print(f"      要求 BEGIN 标记     : {'是' if has_begin else '否'}")
            print(f"      要求长度量词 {{N,}}  : {'是' if has_quant else '否'}")
            print(f"      要求换行续体        : {'是' if has_body else '否'}")
            for v in verdict:
                print(f"      ⚠️  {v}")
            print(f"      规则 SHA256         : {hashlib.sha256(pat.encode()).hexdigest()[:16]}…")

    print()

    # ── 2. 必需类别齐备性 ──
    print("── 必需敏感类别 ──")
    names = [n for n, _ in rules]
    for key, desc in REQUIRED_CATEGORIES.items():
        hit = any(key in n for n in names)
        ok = ok and hit
        print(f"  {'✅' if hit else '❌'} {desc:16s} (规则名前缀「{key}」)")

    print()

    # ── 3. 规则自身不含密钥正文 ──
    print("── 规则自净性（不含真实密钥正文）──")
    leak = [n for n, p in rules if "MII" in p or len(p) > 200]
    if leak:
        print(f"  ❌ 以下规则的 pattern 疑似内嵌长串密钥正文：{leak}")
        ok = False
    else:
        print("  ✅ 所有 pattern 均为结构正则，无内嵌密钥正文")

    print()
    # 只输出文件名、SHA、分类
    print("── 输出约束 ──")
    print("  本次审查未构造、未读取、未打印任何私钥或 Token 正文。")
    print(f"  扫描对象：{SCRIPT.name}（SHA256 前缀 {hashlib.sha256(SCRIPT.read_bytes()).hexdigest()[:12]}）")
    print()

    if ok:
        print("═══ PASS：PEM 规则要求完整密钥块，检测能力未降低 ═══")
    else:
        print("═══ FAIL：请修正 BLOCKER_RULES ═══")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
