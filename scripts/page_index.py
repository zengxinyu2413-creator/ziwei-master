"""
从王亭之中州派 DOCX 精确重建「字符偏移 → 原书页码」映射。

原理：DOCX 用 521 个 w:pgNumType w:start="N" 显式声明每节起始页码，
      因此可按 sectPr 顺序重建真实页码，不需要渲染器。
      这是取得可引用页码的唯一可靠途径（PAGE 域是动态的，不在文本里）。
"""
import zipfile, re, json, sys, os

# 原典路径通过环境变量提供；原典正文因著作权不随仓库分发，须自备。
_HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_ORIG = os.environ.get("ZIWEI_ORIGINALS_DIR", os.path.join(_HERE, "data", "originals"))
DOCX = os.environ.get(
    "ZIWEI_DOCX",
    os.path.join(_ORIG, "王亭之-中州派紫微斗数深造讲义（全）.docx"),
)

if not os.path.exists(DOCX):
    sys.exit(
        f"原典 DOCX 未找到：{DOCX}\n"
        "请设置环境变量 ZIWEI_ORIGINALS_DIR 或 ZIWEI_DOCX。\n"
        "原典正文不随本仓库分发（著作权原因），需自行取得。"
    )


def build():
    z = zipfile.ZipFile(DOCX)
    xml = z.read("word/document.xml").decode("utf8", "ignore")

    # 按段落切分，记录：纯文本、是否含 sectPr、该节起始页码
    paras = re.findall(r"<w:p[ >].*?</w:p>", xml, re.S)
    out = []          # (text, page)
    cur_page = 1
    pend_page = None  # 下一节起始页码
    for p in paras:
        txt = re.sub(r"<[^>]+>", "", p)
        m = re.search(r'<w:pgNumType w:start="(\d+)"', p)
        out.append((txt, cur_page))
        if m:
            # 本节结束，下一段起为新页
            cur_page = int(m.group(1))
    # 生成 偏移→页码 索引
    pos = 0
    index = []
    full = []
    for txt, page in out:
        index.append((pos, page))
        full.append(txt)
        pos += len(txt)
    return "".join(full), index


def page_at(index, offset):
    lo, hi = 0, len(index) - 1
    ans = index[0][1]
    while lo <= hi:
        mid = (lo + hi) // 2
        if index[mid][0] <= offset:
            ans = index[mid][1]
            lo = mid + 1
        else:
            hi = mid - 1
    return ans


if __name__ == "__main__":
    text, index = build()
    print("text chars:", len(text))
    print("page marks:", len(index))
    print("page range:", index[0][1], "->", index[-1][1])
    idx_out = os.environ.get("ZIWEI_PAGE_INDEX", "/tmp/page_index.json")
    txt_out = os.environ.get("ZIWEI_PAGED_TXT", "/tmp/corpus_paged.txt")
    json.dump({"index": index}, open(idx_out, "w"))
    open(txt_out, "w").write(text)
    # 抽样验证四化锚点页码
    for kw in ["太阳(戊干化科)", "天府(壬干化科)", "天府(庚干化科)", "天机(戊干化忌)"]:
        i = text.find(kw)
        print(f"{kw}: char {i} -> 页 {page_at(index, i) if i>=0 else 'N/A'}")
