#!/usr/bin/env python3
"""
v6 分片流式入库：zstd stream → 逐条 JSON 解析 → 单盘独立 zstd 压缩 BLOB → SQLite。

约束（ARCHITECTURE_FROZEN §5.4）：
  - 保留原始压缩分片，不修改
  - 不全量解压（流式）
  - 幂等写入（INSERT OR REPLACE + shard 完成记录）
  - 分片级断点续传
  - 完整性校验（sha256 记录到 shard_progress）

用法：
  python3 ingest_v6.py --shard jiazi-00-jiazi.jsonl.zst --level 6
  python3 ingest_v6.py --status
"""
import argparse, hashlib, json, os, sqlite3, sys, time
import zstandard as zstd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
V6 = os.path.join(ROOT, 'data', 'v6')
SHARDS = os.path.join(V6, 'shards')
DB = os.path.join(V6, 'db', 'v6.sqlite')
SCHEMA_VERSION = 'v6.0-all-humanity'

DDL = """
CREATE TABLE IF NOT EXISTS chart (
  chart_key     TEXT PRIMARY KEY,
  source_shard  TEXT NOT NULL,
  source_line   INTEGER NOT NULL,
  schema_version TEXT NOT NULL,
  caliber_id    TEXT,
  ref_solar     TEXT,
  jz            INTEGER, jz_name TEXT,
  lm INTEGER, ld INTEGER, hour INTEGER, gender TEXT,
  wxj           TEXT, ming_branch INTEGER, shen_branch INTEGER, ming_star TEXT,
  payload_zstd  BLOB NOT NULL,
  raw_size      INTEGER NOT NULL,
  compressed_size INTEGER NOT NULL,
  sha256        TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_chart_ref ON chart(ref_solar);
CREATE INDEX IF NOT EXISTS ix_chart_jz ON chart(jz, lm, ld);

CREATE TABLE IF NOT EXISTS shard_progress (
  shard TEXT PRIMARY KEY,
  sha256 TEXT, bytes INTEGER,
  records INTEGER, done INTEGER DEFAULT 0,
  level INTEGER, started_at TEXT, finished_at TEXT,
  elapsed_sec REAL, peak_note TEXT
);
"""


def connect():
    os.makedirs(os.path.dirname(DB), exist_ok=True)
    con = sqlite3.connect(DB, timeout=60)
    con.execute('PRAGMA journal_mode=WAL')
    con.execute('PRAGMA synchronous=NORMAL')
    con.executescript(DDL)
    return con


def iter_records(shard_path, read_size=1 << 20):
    """流式解压 + 逐行解析。window 需放大到 2^31（zstd --long=27）。"""
    dctx = zstd.ZstdDecompressor(max_window_size=2 ** 31)
    buf = b''
    with open(shard_path, 'rb') as fh, dctx.stream_reader(fh, read_size=read_size) as r:
        while True:
            chunk = r.read(read_size)
            if not chunk:
                break
            buf += chunk
            while b'\n' in buf:
                line, buf = buf.split(b'\n', 1)
                if line.strip():
                    yield line
    if buf.strip():
        yield buf


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for b in iter(lambda: f.read(1 << 24), b''):
            h.update(b)
    return h.hexdigest()


def ingest(shard_name, level=6):
    path = os.path.join(SHARDS, shard_name)
    if not os.path.exists(path):
        sys.exit(f'shard not found: {path}')

    con = connect()
    if con.execute('SELECT done FROM shard_progress WHERE shard=?', (shard_name,)).fetchone() == (1,):
        print(f'[{shard_name}] already done, skip')
        return

    started = time.time()
    digest = sha256_file(path)
    size = os.path.getsize(path)
    print(f'[{shard_name}] sha256={digest[:16]}… bytes={size}')

    con.execute(
        'INSERT OR REPLACE INTO shard_progress(shard,sha256,bytes,level,started_at) VALUES(?,?,?,?,datetime("now"))',
        (shard_name, digest, size, level))

    cctx = zstd.ZstdCompressor(level=level)
    n = 0
    peak_row = 0
    t_parse = t_comp = 0.0
    batch = []
    for line in iter_records(path):
        t0 = time.time()
        rec = json.loads(line)
        t_parse += time.time() - t0

        t1 = time.time()
        raw = line  # 保存原始 JSON 字节，避免二次序列化损失
        blob = cctx.compress(raw)
        t_comp += time.time() - t1

        key = rec.get('k')
        batch.append((
            key, shard_name, n, SCHEMA_VERSION, rec.get('caliber'),
            rec.get('refSolar'), rec.get('jz'), rec.get('jzName'),
            rec.get('lm'), rec.get('ld'), rec.get('h'), rec.get('g'),
            rec.get('wxj'), rec.get('mingBranch'), rec.get('shenBranch'),
            rec.get('ms'), blob, len(raw), len(blob),
            hashlib.sha256(raw).hexdigest(),
        ))
        peak_row = max(peak_row, len(raw))
        n += 1

        if len(batch) >= 200:
            con.executemany(
                'INSERT OR REPLACE INTO chart VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', batch)
            con.commit()
            batch.clear()
            if n % 2000 == 0:
                print(f'  {n} records… {time.time()-started:.1f}s')

    if batch:
        con.executemany(
            'INSERT OR REPLACE INTO chart VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', batch)
    elapsed = time.time() - started
    con.execute(
        'UPDATE shard_progress SET records=?,done=1,finished_at=datetime("now"),elapsed_sec=?,peak_note=? WHERE shard=?',
        (n, elapsed, f'peak_row={peak_row}B parse={t_parse:.1f}s comp={t_comp:.1f}s level={level}', shard_name))
    con.commit()
    print(f'[{shard_name}] DONE records={n} elapsed={elapsed:.1f}s')
    con.close()


def status():
    con = connect()
    print('=== shard_progress ===')
    for r in con.execute('SELECT shard,bytes,records,done,level,elapsed_sec,peak_note FROM shard_progress ORDER BY shard'):
        print(f'  {r[0]}  bytes={r[1]:,}  records={r[2]}  done={r[3]}  level={r[4]}  {r[5]:.1f}s' if r[5] else f'  {r}')
        print(f'    {r[6]}')
    print('=== chart stats ===')
    row = con.execute('SELECT COUNT(*),SUM(raw_size),SUM(compressed_size),AVG(compressed_size) FROM chart').fetchone()
    if row and row[0]:
        print(f'  charts={row[0]:,}  raw={row[1]/1048576:.1f}MB  zstd={row[2]/1048576:.1f}MB  '
              f'avg={row[3]/1024:.1f}KB  ratio={row[1]/row[2]:.2f}x')
    print(f'  db file={os.path.getsize(DB)/1048576:.1f}MB' if os.path.exists(DB) else '  no db')


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--shard')
    ap.add_argument('--level', type=int, default=6)
    ap.add_argument('--status', action='store_true')
    a = ap.parse_args()
    if a.status:
        status()
    elif a.shard:
        ingest(a.shard, a.level)
    else:
        ap.print_help()
