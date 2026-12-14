"""
M2.1.1 十天干四化原典证据复核（严格版）

与 M2.1 的差异（必须保留）：
  M2.1 用「正则提取 星(X干化Y)」直接认定规则 —— 属循环验证风险
  本脚本改为：每条结论必须绑定「原书页码 + 原文上下文 + 证据类型」，
             证据类型仅 A 类（原书正式规定）可进入正式规则。

证据分类：
  A        原书明确规定的星曜条目，形如「星名(X干化Y)」下接性质论述 —— 可作正式规则
  A_CONTEXT 原书正文叙述中明确指认化科归属（非条目形式）        —— 可作正式规则
  B        命例/宫位举例中出现的化象                          —— 不作规则
  C        对其他流派引用/讨论                                —— 单独标记
  D        整理、推断                                          —— 不作规则
"""
import json, re, sys, os
from pathlib import Path

# 全部路径相对项目根，原典目录可用环境变量覆盖。
# 原典正文因著作权不随仓库分发，须使用者自备。
ROOT = Path(__file__).resolve().parent.parent
PAGED = Path(os.environ.get("ZIWEI_PAGED_TXT", "/tmp/corpus_paged.txt"))
IDX_FILE = Path(os.environ.get("ZIWEI_PAGE_INDEX", "/tmp/page_index.json"))

if not PAGED.exists() or not IDX_FILE.exists():
    sys.exit(
        f"页码语料未生成：{PAGED} / {IDX_FILE}\n"
        "请先运行 scripts/page_index.py（需本地原典 DOCX）。"
    )

IDX = json.loads(IDX_FILE.read_text())["index"]
T = PAGED.read_text()

_LIUSHI = Path(
    os.environ.get(
        "ZIWEI_LIUSHI_TXT",
        ROOT / "data" / "originals" / "王亭之-中州派六十星系.txt",
    )
)
LIUSHI = _LIUSHI.read_text() if _LIUSHI.exists() else ""


def pg(o):
    lo, hi, ans = 0, len(IDX) - 1, IDX[0][1]
    while lo <= hi:
        m = (lo + hi) // 2
        if IDX[m][0] <= o:
            ans = IDX[m][1]; lo = m + 1
        else:
            hi = m - 1
    return ans


ORDER = ["化禄", "化权", "化科", "化忌"]
STEMS = list("甲乙丙丁戊己庚辛壬癸")

# ---- 1. A 类条目锚点：星名(X干化Y) ----
anchor = {}
pat = re.compile(r"([\u4e00-\u9fa5]{2})\(([\u4e00-\u9fa5])干(化[禄权科忌])\)")
for m in pat.finditer(T):
    stem, hua, star = m.group(2), m.group(3), m.group(1)
    if stem in ("已", "巳"):   # OCR 将「己」误作「已/巳」
        stem = "己"
    anchor[(stem, hua)] = {"star": star, "page": pg(m.start()), "char": m.start(),
                           "type": "A", "ctx": T[m.start():m.start() + 130]}

# ---- 2. A_CONTEXT：正文明确指认（庚干化科天府 / 文曲辛干化科）----
def ctxfind(kw, page_hint=None):
    out = []
    for m in re.finditer(kw, T):
        out.append((pg(m.start()), m.start()))
    return out

# 庚干化科＝天府：页194/200/290 三处正文
geng_ke = {
    "star": "天府", "type": "A_CONTEXT", "page": 290, "char": T.find("中州派定天府化科"),
    "evidence": [
        {"page": 194, "quote": "对宫天府最宜庚干化科，倘无煞曜同罐，则可消解[紫杀]的横霸"},
        {"page": 200, "quote": "天府本身庚干化科者亦然。若天府[空露]，则为权术"},
        {"page": 290, "quote": "天府(庚千化科)中州派定天府化科"},
    ],
}

# 辛干化科＝文曲：页290 末「文曲(辛千化科)」
xin_ke_idx = T.find("文曲(辛千化科)")
xin_ke = {"star": "文曲", "type": "A", "page": pg(xin_ke_idx) if xin_ke_idx >= 0 else None,
          "char": xin_ke_idx, "ctx": T[xin_ke_idx:xin_ke_idx + 120] if xin_ke_idx >= 0 else ""}

# ---- 3. 组装 40 项 ----
stems_out = {}
for st in STEMS:
    row = {}
    for hua in ORDER:
        key = (st, hua)
        if key == ("庚", "化科"):
            row[hua] = {**geng_ke}
            continue
        if key == ("辛", "化科"):
            row[hua] = {**xin_ke}
            continue
        a = anchor.get(key)
        if a:
            row[hua] = {"star": a["star"], "type": a["type"], "page": a["page"],
                        "char": a["char"], "ctx": a["ctx"]}
        else:
            row[hua] = {"star": None, "type": "UNPROVEN", "page": None}
    stems_out[st] = row

# ---- 4. 页290 两说并存原文（核心争议证据）----
LIANGSHUO_IDX = T.find("中州派定天府化科")
liangshuo = {
    "page": pg(LIANGSHUO_IDX),
    "char": LIANGSHUO_IDX,
    "raw": T[LIANGSHUO_IDX:LIANGSHUO_IDX + 96],
}

result = {
    "corpus": {
        "primary_1": {"title": "王亭之-中州派紫微斗数深造讲义（全）", "author": "王亭之",
                      "format": "docx", "chars": len(T), "pages": "1-594",
                      "page_reconstruction": "521 个 w:pgNumType w:start=N 显式节页码重建",
                      "verification": "522 节、1062 sectPr、530 footer；PAGE 域为动态，页码经节属性重建"},
        "primary_2": {"title": "王亭之-中州派六十星系", "format": "docx", "chars": len(LIUSHI)},
    },
    "sihua_table": stems_out,
    "core_dispute": {
        "page_290_two_transmissions": liangshuo,
        "interpretation": (
            "原典明确记载中州派内部并存两种授受：一派以「天府」为庚干化科，"
            "另一派则「天府不化科，而代之以左辅、右弼」，两派均有历史渊源，"
            "原文结论为『亦不妨两说并传』。故戊庚壬化科之争非本系统误判，"
            "而是中州派自身承认的两说并存问题。"
        ),
        "consequence": "不得以「左辅右弼不化科」作为绝对规则断言；亦不得指控引擎为错误。"
                       "应在 L2 层提供可切换的化科口径 profile，而非单方面覆盖。",
    },
}
_OUT = Path(os.environ.get("ZIWEI_SIHUA_OUT", ROOT / "data" / "sihua_zhongzhou_candidates.json"))
_OUT.write_text(json.dumps(result, ensure_ascii=False, indent=2))

# ---- 5. 汇总 ----
cnt = {}
for st in STEMS:
    for hua in ORDER:
        t = stems_out[st][hua]["type"]
        cnt[t] = cnt.get(t, 0) + 1
print("40 项证据类型统计:", cnt)
missing = [(st, hua) for st in STEMS for hua in ORDER if stems_out[st][hua]["type"] == "UNPROVEN"]
print("UNPROVEN:", missing)
print("\n十天干化科归属（关键争议）:")
for st in STEMS:
    k = stems_out[st]["化科"]
    print(f"  {st}干化科 = {k['star']:4s} [{k['type']}] 页{k['page']}")
print("\n页290 两说原文:")
print("  ", liangshuo["raw"])
