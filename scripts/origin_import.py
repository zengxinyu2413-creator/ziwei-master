#!/usr/bin/env python3
"""
原典知识库导入与检索（§8.1）

导入：扫描 data/originals/ 下的 txt/md/pdf 文件，按章节切分，写入 SQLite FTS5 全文索引。
      保留：来源文件、哈希、章节、原文、页码/位置、上下文。

检索：关键词/短语全文检索，返回原文片段 + 精确定位，供结论引用。

用法：
  python3 scripts/origin_import.py --scan                    # 扫描待导入文件
  python3 scripts/origin_import.py --import <file> --title "书名" --author "王亭之"
  python3 scripts/origin_import.py --query "武曲化权" --limit 5
  python3 scripts/origin_import.py --stats

设计约束：
- 不改动原始文件，只读
- 每条记录带 file_sha256，可验证未被篡改
- 检索隔离：每条带 school 字段（中州派 / 天纪 / 其他）
"""
import argparse, hashlib, json, os, re, sqlite3, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DB = ROOT / 'data' / 'originals' / 'originals.sqlite'
SRC = ROOT / 'data' / 'originals'
EXTS = {'.txt', '.md'}

SCHEMA = """
CREATE TABLE IF NOT EXISTS source (
  id INTEGER PRIMARY KEY,
  path TEXT UNIQUE NOT NULL,
  title TEXT,
  author TEXT,
  school TEXT DEFAULT '中州派',
  version TEXT,
  sha256 TEXT,
  n_chars INTEGER,
  imported_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS passage (
  id INTEGER PRIMARY KEY,
  source_id INTEGER NOT NULL REFERENCES source(id),
  seq INTEGER NOT NULL,
  chapter TEXT,
  locator TEXT,
  text TEXT NOT NULL,
  char_start INTEGER,
  char_end INTEGER
);
CREATE INDEX IF NOT EXISTS idx_passage_src ON passage(source_id, seq);
CREATE VIRTUAL TABLE IF NOT EXISTS passage_fts USING fts5(
  text, chapter, title,
  content='', tokenize='unicode61'
);
"""


def sha256_file(p):
    h = hashlib.sha256()
    with open(p, 'rb') as f:
        for chunk in iter(lambda: f.read(1 << 20), b''):
            h.update(chunk)
    return h.hexdigest()


CHAP_PATTERNS = [
    re.compile(r'^\s*(第[一二三四五六七八九十百零〇\d]+[章卷篇回节])\s*(.*)$'),
    re.compile(r'^\s*([一二三四五六七八九十]+[、.．])\s*(.*)$'),
    re.compile(r'^\s*(#{1,4})\s+(.*)$'),
]


def split_chapters(text):
    """按章节标题切分为 [(chapter_title, char_start, char_end, body)]"""
    lines = text.split('\n')
    marks = []
    pos = 0
    for ln in lines:
        for pat in CHAP_PATTERNS:
            m = pat.match(ln)
            if m:
                title = (m.group(2) or m.group(1) or '').strip()
                if title:
                    marks.append((pos, title))
                break
        pos += len(ln) + 1
    if not marks:
        return [('全文', 0, len(text), text)]
    out = []
    for i, (st, title) in enumerate(marks):
        en = marks[i + 1][0] if i + 1 < len(marks) else len(text)
        out.append((title, st, en, text[st:en]))
    return out


def chunk_passages(body, base, max_chars=700):
    """把章节正文切成可检索的段落，保留精确 char offset"""
    out = []
    for m in re.finditer(r'[^\n]+(?:\n(?!\s*\n)[^\n]+)*', body):
        seg = m.group(0).strip()
        if len(seg) < 12:
            continue
        st = base + m.start()
        if len(seg) <= max_chars:
            out.append((seg, st, st + len(seg)))
        else:
            for i in range(0, len(seg), max_chars):
                sub = seg[i:i + max_chars].strip()
                if len(sub) >= 12:
                    out.append((sub, st + i, st + i + len(sub)))
    return out


def cmd_scan(_):
    if not SRC.exists():
        print(f'{SRC} 不存在')
        return
    files = [p for p in SRC.rglob('*') if p.suffix.lower() in EXTS]
    if not files:
        print(f'{SRC} 下没有 txt/md 文件。')
        print('请将王亭之中州派原典（txt/md）放入该目录后重新执行 --import。')
        return
    con = sqlite3.connect(DB)
    have = {r[0] for r in con.execute('SELECT path FROM source')}
    for f in files:
        mark = '✓已导入' if str(f.relative_to(ROOT)) in have else '待导入'
        print(f'[{mark}] {f.relative_to(ROOT)}  {f.stat().st_size:,}B')


def cmd_import(a):
    p = Path(a.import_path)
    if not p.is_absolute():
        p = ROOT / p
    if not p.exists():
        sys.exit(f'文件不存在: {p}')
    if p.suffix.lower() not in EXTS:
        sys.exit(f'暂只支持 {EXTS}（PDF 请先转文本：pdftotext -layout）')

    raw = p.read_text(encoding='utf-8', errors='replace')
    digest = sha256_file(p)
    rel = str(p.relative_to(ROOT)) if p.is_relative_to(ROOT) else str(p)

    con = sqlite3.connect(DB)
    con.executescript(SCHEMA)
    old = con.execute('SELECT id FROM source WHERE path=?', (rel,)).fetchone()
    if old:
        con.execute('DELETE FROM passage WHERE source_id=?', (old[0],))
        con.execute('DELETE FROM source WHERE id=?', (old[0],))
        con.execute('DELETE FROM passage_fts WHERE rowid IN (SELECT id FROM passage_fts)')

    cur = con.execute(
        'INSERT INTO source(path,title,author,school,version,sha256,n_chars) VALUES(?,?,?,?,?,?,?)',
        (rel, a.title or p.stem, a.author or '王亭之', a.school, a.version, digest, len(raw)))
    sid = cur.lastrowid

    seq = 0
    for chap, st, en, body in split_chapters(raw):
        for text, cs, ce in chunk_passages(body, st):
            seq += 1
            c2 = con.execute(
                'INSERT INTO passage(source_id,seq,chapter,locator,text,char_start,char_end) VALUES(?,?,?,?,?,?,?)',
                (sid, seq, chap, f'{rel}#{cs}-{ce}', text, cs, ce))
            con.execute('INSERT INTO passage_fts(rowid,text,chapter,title) VALUES(?,?,?,?)',
                        (c2.lastrowid, text, chap, a.title or p.stem))
    con.commit()
    print(f'导入完成: {a.title or p.stem}')
    print(f'  source_id={sid}  sha256={digest[:16]}…  字符={len(raw):,}  段落={seq}')


def cmd_query(a):
    if not DB.exists():
        sys.exit('知识库为空。请先导入原典：--import <file> --title "书名"')
    con = sqlite3.connect(DB)
    rows = con.execute("""
        SELECT p.chapter, p.locator, p.text, s.title, s.author
        FROM passage_fts f
        JOIN passage p ON p.id = f.rowid
        JOIN source s ON s.id = p.source_id
        WHERE passage_fts MATCH ?
        ORDER BY rank LIMIT ?
    """, (a.query, a.limit)).fetchall()
    if not rows:
        print(f'未检索到「{a.query}」。')
        print('注意：知识库为空或该表述不存在时，不得编造原文（§8.2）。')
        return
    for i, (chap, loc, text, title, author) in enumerate(rows, 1):
        print(f'─── 结果 {i} ───')
        print(f'出处：{author}《{title}》· {chap}')
        print(f'定位：{loc}')
        print(f'原文：{text[:400]}{"…" if len(text) > 400 else ""}')
        print()


def cmd_stats(_):
    if not DB.exists():
        print('知识库为空（尚未导入任何原典）。')
        print('A 轨四化/亮度口径 → PENDING_ORIGINAL_VERIFY')
        return
    con = sqlite3.connect(DB)
    print('=== 原典知识库 ===')
    for r in con.execute('SELECT id,title,author,school,n_chars,sha256 FROM source'):
        n = con.execute('SELECT COUNT(*) FROM passage WHERE source_id=?', (r[0],)).fetchone()[0]
        print(f'  [{r[0]}] {r[2]}《{r[1]}》({r[3]})  {r[4]:,}字  {n}段  sha={r[5][:12]}…')
    tot = con.execute('SELECT COUNT(*) FROM passage').fetchone()[0]
    print(f'  合计段落: {tot:,}')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--scan', action='store_true')
    ap.add_argument('--import', dest='import_path')
    ap.add_argument('--title')
    ap.add_argument('--author', default='王亭之')
    ap.add_argument('--school', default='中州派')
    ap.add_argument('--version')
    ap.add_argument('--query')
    ap.add_argument('--limit', type=int, default=5)
    ap.add_argument('--stats', action='store_true')
    a = ap.parse_args()
    if a.scan: cmd_scan(a)
    elif a.import_path: cmd_import(a)
    elif a.query: cmd_query(a)
    elif a.stats: cmd_stats(a)
    else: ap.print_help()


if __name__ == '__main__':
    main()
