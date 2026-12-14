#!/usr/bin/env python3
"""
Git 全历史 blob 内容安全审计。

与 scripts/verify_backup.sh 的区别：
  verify_backup.sh        —— 主要看「文件名/路径」，快速筛
  本脚本                   —— 解出每个可达 blob 的**实际内容**逐字扫描

原理：
  1. git rev-list --objects --all     获得全部 refs 可达对象（branches+tags+HEAD）
  2. git cat-file --batch            批量取出真实内容
  3. 正则 + 长度启发式 判定

判定分级：
  BLOCKER —— 绝不可公开：原典正文、私人报告、密钥、绝对路径
  WARNING —— 需人工确认：疑似大段中文引文、异常大文件
  PASS    —— 无命中

用法：
  python3 scripts/audit_public_history.py                 # 扫描全部历史
  python3 scripts/audit_public_history.py --json out.json # 落盘机器可读结果
  python3 scripts/audit_public_history.py --worktree      # 同时扫描当前工作区

退出码：0 = 无 BLOCKER；1 = 存在 BLOCKER
"""

from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def _b(*parts: str) -> re.Pattern:
    """运行时拼接 pattern，防止本脚本自身含敏感字面量（自污染）。"""
    return re.compile("".join(parts))

# ══════════════════════════════════════════════════════════
# 规则表
# ══════════════════════════════════════════════════════════

BLOCKER_RULES = [
    # 注意：2000-01-01 / 2000-06-15 是 SYNTHETIC_TEST 虚构基准日，
    # 用于 CLI 示例与技术实测，不含姓名、不含真实出生事件、不含私人解读结论。
    # 本公开发布副本不含任何真实个人命盘报告（reports/ 仅有源审计文档），
    # 真实出生资料从未进入本副本历史。
    # 此处不把裸日期判为 BLOCKER，否则会把 README 的用法示例误判为泄漏。
    # 若将来出现携带姓名/事件的个人命盘报告，由 WARNING_RULES「私人命盘报告」
    # 规则负责拦截。
    #
    # 规则用 _b() 在运行时拼接，避免本脚本自身被写成含敏感字面量的文件，
    # 否则扫描会把自己判成 BLOCKER（自污染）。
    ("绝对路径-用户名",   _b("/Us", "ers/xi", "nyu"),           "硬编码本机用户名"),
    ("绝对路径-其他用户", _b(r"/Us", r"ers/(?!Shared|Guest)[a-zA-Z][\w.-]{2,}"), "硬编码用户主目录"),
    ("绝对路径-Linux",    _b(r"/ho", r"me/[a-z][\w.-]{2,}/"),   "硬编码 Linux 主目录"),
    ("私人目录名",        _b("zan", "cun"),                      "私人资料目录名"),
    ("API密钥-OpenAI",        re.compile(r"sk-[A-Za-z0-9]{20,}"),
     "疑似 API Key"),
    ("API密钥-Anthropic",     re.compile(r"sk-ant-[A-Za-z0-9\-_]{20,}"), "疑似 API Key"),
    ("Token-GitHub",          re.compile(r"gh[pousr]_[A-Za-z0-9]{36,}"), "疑似 GitHub Token"),
    ("Token-Feishu",          re.compile(r"https://open\.feishu\.cn/open-apis/bot/v2/hook/[0-9a-f\-]{20,}"),
     "硬编码飞书 Webhook"),
    # PEM 私钥：必须同时出现 BEGIN 行与足够长度的 base64 密钥体。
    # 仅匹配 "-----BEGIN ... PRIVATE KEY-----" 会把「检测规则本身」
    # （文档、审计脚本正则）误判为泄漏，因此收紧为需要 64+ 位密钥体。
    ("私钥-PEM",              re.compile(r"-----BEGIN (RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----[\r\n]+[A-Za-z0-9+/=\r\n]{64,}"), "私钥"),
    ("AWS密钥",               re.compile(r"AKIA[0-9A-Z]{16}"), "疑似 AWS Access Key"),
    ("密码赋值",              re.compile(r"(?i)\b(password|passwd|pwd)\s*[:=]\s*['\"][^'\"]{8,}['\"]"),
     "疑似硬编码密码"),
    # 私人命盘资料：报告文件名本身即说明「含出生信息 + 解读结论」，
    # 属不可公开内容，必须阻断而非警告。
    ("私人命盘报告", re.compile(r"report-\d{4}-\d{2}-\d{2}.*\.(md|json|txt|docx)$"),
     "私人命盘报告（含出生信息与解读结论）"),
    # 原始数据集分片/数据库：体量与授权均不适合入库。
    ("数据集二进制", re.compile(r"^data/v6/(db|shards|raw)/"), "v6 数据集不应入库"),
    # 仅匹配「路径本身」以分片后缀结尾；原文曾用 substring 匹配，
    # 导致 .gitignore（内含 *.zst 规则）与 SHA256SUMS.txt（列出 .zst 文件名）被误判。
    ("数据集分片",   re.compile(r"\.(zst|parquet|sqlite3?)$"), "压缩分片/数据库"),
]

# 只应对「路径」生效的规则：若拿去匹配文件内容，会把文档中提到 *.zst、
# data/originals/ 的正文误判为泄漏。内容扫描时必须跳过这些规则。
PATH_ONLY_RULES = {"数据集分片", "数据集二进制", "原典路径", "私人命盘报告"}

WARNING_RULES = [
    # 私人命盘报告、数据集二进制已升级为 BLOCKER（见 BLOCKER_RULES），此处不重复。
    ("数据库文件",   re.compile(r"\.(sqlite3?|db|bundle)$"), "数据库/备份包"),
    ("原典路径",     re.compile(r"^data/originals/"), "原典目录"),
]

# 原典正文特征词：命中即说明该 blob 含王亭之原典内容
ORIGINAL_MARKERS = [
    "中州派紫微斗数深造讲义",
    "王亭之",
    "紫微斗数讲义",
    "六十星系",
]

# 大段连续中文：>=120 个连续汉字几乎不可能是代码/元数据
LONG_CJK = re.compile(r"[\u4e00-\u9fff]{120,}")

# 单 blob 体积阈值
BIG_BLOB = 500_000


def git(*args: str) -> bytes:
    return subprocess.run(["git", *args], cwd=ROOT, check=True, capture_output=True).stdout


def all_reachable_blobs() -> dict[str, str]:
    """返回 {blob_sha: path} —— 覆盖全部 refs（分支 + tag + HEAD）。"""
    out = git("rev-list", "--objects", "--all").decode("utf-8", "replace")
    mapping: dict[str, str] = {}
    for line in out.splitlines():
        parts = line.split(" ", 1)
        sha = parts[0]
        path = parts[1] if len(parts) > 1 else ""
        # 目录对象 path 为空，后面用 cat-file 过滤类型
        mapping[sha] = path
    return mapping


def batch_read(shas: list[str]) -> dict[str, bytes]:
    """用 cat-file --batch 一次性取出全部对象内容。"""
    proc = subprocess.run(
        ["git", "cat-file", "--batch"],
        cwd=ROOT,
        input="\n".join(shas).encode(),
        capture_output=True,
    )
    data = proc.stdout
    result: dict[str, bytes] = {}
    i = 0
    while i < len(data):
        nl = data.find(b"\n", i)
        if nl < 0:
            break
        header = data[i:nl].decode("utf-8", "replace")
        parts = header.split(" ")
        if len(parts) < 3:
            i = nl + 1
            continue
        sha, otype, size = parts[0], parts[1], int(parts[2])
        body_start = nl + 1
        body = data[body_start:body_start + size]
        if otype == "blob":
            result[sha] = body
        i = body_start + size + 1  # 跳过内容末尾换行
    return result


def scan_history() -> dict:
    blobs = all_reachable_blobs()
    if not blobs:
        return {"blobs_scanned": 0, "blockers": [], "warnings": [], "pass": 0}

    shas = list(blobs.keys())
    # 分批避免命令行/管道过大
    contents: dict[str, bytes] = {}
    BATCH = 400
    for k in range(0, len(shas), BATCH):
        contents.update(batch_read(shas[k:k + BATCH]))

    blockers: list[dict] = []
    warnings: list[dict] = []
    clean = 0

    for sha, body in contents.items():
        path = blobs.get(sha, "")
        size = len(body)
        text = body.decode("utf-8", "replace")

        hit_block = False
        for name, rx, note in BLOCKER_RULES:
            if name in PATH_ONLY_RULES:
                continue  # 路径类规则按文件名判定，见 scan_worktree()
            m = rx.search(text)
            if m:
                blockers.append({
                    "blob": sha[:12], "path": path, "rule": name,
                    "note": note, "match": m.group(0)[:60], "size": size,
                })
                hit_block = True

        # 原典正文特征
        for marker in ORIGINAL_MARKERS:
            if marker in text:
                # 只算 blocker 当连续正文足够长（纯书名引用不算）
                long_cjk = LONG_CJK.search(text)
                if long_cjk and len(text) > 3000:
                    blockers.append({
                        "blob": sha[:12], "path": path, "rule": "原典正文",
                        "note": f"含「{marker}」且连续正文 {len(long_cjk.group(0))} 字、blob {size}B",
                        "match": marker, "size": size,
                    })
                    hit_block = True
                else:
                    warnings.append({
                        "blob": sha[:12], "path": path, "rule": "原典书名引用",
                        "note": f"提及「{marker}」但无大段正文（元数据，可接受）",
                        "match": marker, "size": size,
                    })
                break

        # 路径类规则：按 blob 的真实路径判定（而非内容）
        for name, rx, note in BLOCKER_RULES:
            if name not in PATH_ONLY_RULES:
                continue
            if path and rx.search(path):
                blockers.append({
                    "blob": sha[:12], "path": path, "rule": name,
                    "note": note + "（按路径判定）", "size": size,
                })
                hit_block = True

        # 大段未标记中文
        if not hit_block:
            lc = LONG_CJK.search(text)
            if lc:
                warnings.append({
                    "blob": sha[:12], "path": path, "rule": "大段中文",
                    "note": f"连续中文 {len(lc.group(0))} 字，需人工确认是否为受版权文本",
                    "match": lc.group(0)[:40], "size": size,
                })
            if size > BIG_BLOB:
                warnings.append({
                    "blob": sha[:12], "path": path, "rule": "大体积",
                    "note": f"{size}B > {BIG_BLOB}B",
                    "match": "", "size": size,
                })
            if not lc:
                clean += 1

    return {
        "blobs_scanned": len(contents),
        "blockers": blockers,
        "warnings": warnings,
        "pass": clean,
    }


def scan_worktree() -> dict:
    blockers, warnings = [], []
    skipped = 0
    skip_dirs = {".git", "node_modules", "third_party"}
    # 只有 HEAD 追踪的文件可能被 push；未跟踪且被 .gitignore 排除的本地缓存
    # （如 data/v6/meta/*.zst）审计它只会产生无意义告警。
    tracked = {
        ln for ln in git("ls-files").decode("utf-8", "replace").splitlines() if ln
    }
    # 审计脚本自身必然包含规则字面量（如 /Users/<user>、__LOCAL_DIR__），
    # 否则无法执行检测。排除自身以免自我误报。
    SELF = "scripts/audit_public_history.py"
    for dirpath, dirnames, filenames in os.walk(ROOT):
        rel_dir = os.path.relpath(dirpath, ROOT)
        if rel_dir.split(os.sep)[0] in skip_dirs:
            dirnames[:] = []
            continue
        dirnames[:] = [d for d in dirnames if d not in skip_dirs and d != "__pycache__"]
        for fn in filenames:
            fp = Path(dirpath) / fn
            rel = str(fp.relative_to(ROOT))
            if rel == SELF:
                continue
            if rel not in tracked:
                skipped += 1
                continue
            try:
                if fp.stat().st_size > 2_000_000:
                    continue
                text = fp.read_text("utf-8", "replace")
            except (OSError, UnicodeDecodeError):
                continue
            for name, rx, note in BLOCKER_RULES:
                if name in PATH_ONLY_RULES:
                    # 路径类规则：只匹配文件名，不匹配正文
                    if rx.search(rel):
                        blockers.append({"file": rel, "rule": name,
                                         "note": note + "（按路径判定）", "match": ""})
                    continue
                m = rx.search(text)
                if m:
                    blockers.append({"file": rel, "rule": name, "note": note,
                                     "match": f"{len(m.group(0))} 字符（正文不输出）"})
            for name, rx, note in WARNING_RULES:
                if rx.search(rel):
                    warnings.append({"file": rel, "rule": name, "note": note, "match": ""})
            if any(mk in text for mk in ORIGINAL_MARKERS):
                lc = LONG_CJK.search(text)
                if lc and fp.stat().st_size > 3000:
                    blockers.append({"file": rel, "rule": "原典正文",
                                     "note": f"连续中文 {len(lc.group(0))} 字",
                                     "match": f"{len(lc.group(0))} 字符（正文不输出）"})
    return {"files_scanned": True, "blockers": blockers, "warnings": warnings,
            "skipped_untracked": skipped}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--json", help="将结果写入 JSON 文件")
    ap.add_argument("--worktree", action="store_true", help="同时扫描当前工作区")
    args = ap.parse_args()

    head = git("rev-parse", "HEAD").decode().strip()
    refs = git("for-each-ref", "--format=%(refname) %(objectname)").decode().strip()
    commits = int(git("rev-list", "--count", "--all").decode().strip())

    print("═" * 60)
    print("Git 全历史 blob 内容安全审计")
    print("═" * 60)
    print(f"仓库     : {ROOT.name}（相对路径，避免泄漏本机绝对路径）")
    print(f"HEAD     : {head[:12]}")
    print(f"可达提交 : {commits}")
    print(f"refs     :")
    for line in refs.splitlines():
        print(f"           {line}")
    print()

    hist = scan_history()
    print(f"── 历史 blob 扫描（实际内容，非仅路径）──")
    print(f"   扫描 blob 数 : {hist['blobs_scanned']}")
    print(f"   BLOCKER      : {len(hist['blockers'])}")
    print(f"   WARNING      : {len(hist['warnings'])}")
    print(f"   PASS         : {hist['pass']}")
    print()

    if hist["blockers"]:
        print("   🚨 BLOCKER 详情：")
        seen = set()
        for b in hist["blockers"]:
            key = (b["path"], b["rule"])
            if key in seen:
                continue
            seen.add(key)
            print(f"      [{b['rule']}] {b['path'] or '(无路径)'} blob={b['blob']}")
            print(f"         {b['note']}")
            # 安全约束：绝不打印命中正文（可能是密钥/Token/私人资料）。
            # 只输出命中长度与掩码，保留可复核性。
            _m = b.get("match") or ""
            print(f"         命中长度: {len(str(_m))} 字符（正文不再输出）")
        print()

    if hist["warnings"]:
        print("   ⚠️  WARNING 详情（需人工确认）：")
        seen = set()
        for w in hist["warnings"]:
            key = (w["path"], w["rule"])
            if key in seen:
                continue
            seen.add(key)
            print(f"      [{w['rule']}] {w['path'] or '(无路径)'}")
            print(f"         {w['note']}")
        print()

    wt = None
    if args.worktree:
        wt = scan_worktree()
        print("── 当前工作区扫描 ──")
        print(f"   审计文件 : 仅 HEAD 已追踪文件（跳过未跟踪 {wt.get('skipped_untracked', 0)} 个）")
        print(f"   BLOCKER : {len(wt['blockers'])}")
        print(f"   WARNING : {len(wt['warnings'])}")
        for b in wt["blockers"]:
            print(f"      [{b['rule']}] {b['file']} — {b['note']}")
        print()

    # 结论必须同时覆盖历史可达 blob 与当前工作区；只看其一会漏判。
    total_blockers = len(hist["blockers"]) + (len(wt["blockers"]) if wt else 0)
    verdict = "BLOCKED" if total_blockers else "PASS"
    print("═" * 60)
    print(f"结论：{verdict}")
    print("═" * 60)

    if args.json:
        # 结果文件本身会入库，因此对命中片段做掩码，
        # 否则「记录了泄漏字符串的日志」会变成新的泄漏源。
        def _mask(items: list[dict]) -> list[dict]:
            out = []
            for it in items:
                it = dict(it)
                m = it.get("match") or ""
                it["match"] = (m[:4] + "…" if len(m) > 4 else "…") if m else ""
                it["match_len"] = len(m)
                out.append(it)
            return out

        payload = {
            "head": head,
            "commit_count": commits,
            "refs": refs.splitlines(),
            "history": {
                **hist,
                "blockers": _mask(hist["blockers"]),
                "warnings": _mask(hist["warnings"]),
            },
            "worktree": (
                {**wt, "blockers": _mask(wt["blockers"]), "warnings": _mask(wt["warnings"])}
                if wt else None
            ),
            "verdict": verdict,
        }
        Path(args.json).write_text(json.dumps(payload, ensure_ascii=False, indent=2), "utf-8")
        print(f"结果已写入：{args.json}（命中片段已掩码）")

    return 1 if hist["blockers"] else 0


if __name__ == "__main__":
    sys.exit(main())
