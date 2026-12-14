#!/usr/bin/env python3
"""
solar → universal day 映射索引导入（v6 官方索引）。

原文件：data/v6/meta/solar-to-universal-1900-2099.jsonl.zst
记录：{"s":"1900-01-01","u":"35-12-01","jz":35,"jzName":"己亥","ly":1899,"lm":12,"ld":1,"rawLeap":false}

语义：s = 公历日；jz = 甲子序（分片号 0-59）；jzName = 该甲子名；lm/ld = 日计数 lunar-month/day 槽位；
     ly = 归属农历年（可跨前一年）；rawLeap = 是否闰月原始标记。
     命盘键 k 形如 "{jz:02d}-{lm:02d}-{ld:02d}-{h}-{gender}"，h 为时辰索引（子=0）。
"""
import json, os, sqlite3
import zstandard as zstd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'data', 'v6', 'meta', 'solar-to-universal-1900-2099.jsonl.zst')
DB = os.path.join(ROOT, 'data', 'v6', 'db', 'v6.sqlite')

DDL = """
CREATE TABLE IF NOT EXISTS solar_map (
  s TEXT PRIMARY KEY,
  u TEXT NOT NULL,
  jz INTEGER NOT NULL,
  jz_name TEXT,
  ly INTEGER,
  lm INTEGER NOT NULL,
  ld INTEGER NOT NULL,
  raw_leap INTEGER
);
CREATE INDEX IF NOT EXISTS ix_map_jzlmld ON solar_map(jz, lm, ld);
"""


def main():
    con = sqlite3.connect(DB, timeout=60)
    con.executescript(DDL)
    dctx = zstd.ZstdDecompressor(max_window_size=2 ** 31)
    batch, n = [], 0
    with open(SRC, 'rb') as fh, dctx.stream_reader(fh) as r:
        buf = b''
        while True:
            chunk = r.read(1 << 20)
            if not chunk:
                break
            buf += chunk
            while b'\n' in buf:
                line, buf = buf.split(b'\n', 1)
                if not line.strip():
                    continue
                d = json.loads(line)
                batch.append((d['s'], d['u'], d['jz'], d.get('jzName'),
                              d.get('ly'), d['lm'], d['ld'], 1 if d.get('rawLeap') else 0))
                n += 1
                if len(batch) >= 5000:
                    con.executemany('INSERT OR REPLACE INTO solar_map VALUES(?,?,?,?,?,?,?,?)', batch)
                    con.commit()
                    batch.clear()
    if batch:
        con.executemany('INSERT OR REPLACE INTO solar_map VALUES(?,?,?,?,?,?,?,?)', batch)
    con.commit()
    print(f'solar_map rows={n}')
    con.close()


if __name__ == '__main__':
    main()
