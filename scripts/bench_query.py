#!/usr/bin/env python3
"""v6 SQLite 单盘 BLOB 查询性能实测（冷/热、解压耗时、payload 体积）。"""
import sqlite3, time, zstandard as zstd, statistics, os, json

DB='data/v6/db/v6.sqlite'
DCTX=zstd.ZstdDecompressor(max_window_size=2**31)
con=sqlite3.connect(DB)

keys=[r[0] for r in con.execute('SELECT chart_key FROM chart ORDER BY random() LIMIT 50')]

# 冷查询（每次新建连接，清 page cache 不可行，用首次访问近似）
t=[]; sizes=[]
for k in keys[:20]:
    c2=sqlite3.connect(DB)
    t0=time.perf_counter()
    row=c2.execute('SELECT payload_zstd,compressed_size FROM chart WHERE chart_key=?',(k,)).fetchone()
    t1=time.perf_counter()
    raw=DCTX.decompress(row[0])
    t2=time.perf_counter()
    t.append((t1-t0,(t2-t1))); sizes.append((row[1],len(raw)))
    c2.close()

# 热查询（同连接重复）
t0=time.perf_counter()
for _ in range(10):
    for k in keys[:20]:
        con.execute('SELECT payload_zstd FROM chart WHERE chart_key=?',(k,)).fetchone()
t_hot=(time.perf_counter()-t0)/200

qz=[a for a,b in t]; dz=[b for a,b in t]
print(json.dumps({
 'samples':len(t),
 'sqlite_query_ms': {'mean':round(statistics.mean(qz)*1000,3),'max':round(max(qz)*1000,3)},
 'zstd_decompress_ms': {'mean':round(statistics.mean(dz)*1000,2),'max':round(max(dz)*1000,2)},
 'hot_query_loop_ms': round(t_hot*1000,3),
 'payload_compressed_KB': round(statistics.mean([s[0] for s in sizes])/1024,1),
 'payload_raw_MB': round(statistics.mean([s[1] for s in sizes])/1048576,2),
 'end_to_end_ms': round((statistics.mean(qz)+statistics.mean(dz))*1000,2),
}, ensure_ascii=False, indent=1))
