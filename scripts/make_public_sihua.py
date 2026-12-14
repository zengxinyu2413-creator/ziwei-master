"""
将私有四化证据表脱敏为可公开版本。

原则：
  保留 —— 星曜名、天干、四化类型、原书页码、证据类型、字符偏移（可复现定位所需）
  删除 —— 全部原典正文引文（ctx / quote / raw），因累计 5,225 字属大段转载

说明：页码 + 星名 + 证据类型已足以让持有原典者独立复核；
      正文引文属于著作权保护范围，不进入公开仓库。
"""
import json, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "data" / "sihua_zhongzhou_candidates.json"
DST = ROOT / "data" / "sihua_zhongzhou_candidates.public.json"

d = json.loads(SRC.read_text())

DROP = {"ctx", "quote", "raw", "evidence"}


def scrub(o):
    if isinstance(o, dict):
        out = {}
        for k, v in o.items():
            if k in DROP:
                continue
            out[k] = scrub(v)
        return out
    if isinstance(o, list):
        return [scrub(i) for i in o]
    return o


pub = {
    "_notice": (
        "中州派十天干四化 · 原典证据索引（公开版）。"
        "仅含星曜名、页码与证据类型，不含原典正文。"
        "原典正文因著作权不随本仓库分发，持有者可据页码独立复核。"
    ),
    "_source": {
        "book": "王亭之《中州派紫微斗数深造讲义（全）》",
        "pages": "1-594",
        "page_index_method": "DOCX 521 个 w:pgNumType w:start 节页码重建",
        "evidence_types": {
            "A": "原书星曜条目式正式规定「星名(X干化Y)」",
            "A_CONTEXT": "正文叙述明确指认，且多处互证",
        },
        "citation_policy": "正文引文已移除以遵守著作权，仅保留定位元数据",
    },
    "sihua_table": scrub(d["sihua_table"]),
    "core_dispute": {
        "page": d["core_dispute"]["page_290_two_transmissions"]["page"],
        "issue": "庚干化科存在两说并存",
        "summary": (
            "原典页290 记载：中州派以天府为庚干化科；另有一派主张天府不化科，"
            "代之以左辅、右弼，两说「均有历史渊源」，作者认为「亦不妨两说并传」。"
            "故「左辅右弼不化科」不能作为绝对规则，亦不可据此判定引擎错误。"
        ),
        "resolution": "PENDING_USER_DECISION",
    },
}

DST.write_text(json.dumps(pub, ensure_ascii=False, indent=2))

# ---- 校验 ----
raw_len = len(json.dumps(d, ensure_ascii=False))
pub_len = len(json.dumps(pub, ensure_ascii=False))
print(f"私有版 {raw_len:,} 字符 → 公开版 {pub_len:,} 字符")
n = sum(1 for st in pub["sihua_table"] for h in pub["sihua_table"][st])
print(f"公开版保留四化条目：{n} 项")
leak = [k for k in DROP if k in DST.read_text()]
print("残留引文字段:", leak or "无 ✅")
# 最长连续中文串检查
import re
longest = max((len(m) for m in re.findall(r"[\u4e00-\u9fa5]{10,}", DST.read_text())), default=0)
print("公开版最长连续中文串:", longest, "字（应 < 80）")
