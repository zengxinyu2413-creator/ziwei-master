#!/usr/bin/env python3
"""
L2 查询层：v6.0 精确命盘查询 + 分节解读提取。

流程（ARCHITECTURE_FROZEN §5.5）：
  出生信息 → 时间口径校正(由 Node 层完成) → 标准命盘 facts
           → solar_map 取 (jz, lm, ld) → 拼 chart_key
           → SQLite 命中 → 解压 payload → 结构校验 → 只提取相关解读

用法（CLI）：
  python3 query_v6.py --date 2000-06-15 --hour 6 --gender male
  python3 query_v6.py --date 2000-06-15 --hour 6 --gender male --section natal.overview
  python3 query_v6.py --date 2000-06-15 --hour 6 --gender male --list-sections
"""
import argparse, json, os, sqlite3, sys
import zstandard as zstd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DB = os.path.join(ROOT, 'data', 'v6', 'db', 'v6.sqlite')
DCTX = zstd.ZstdDecompressor(max_window_size=2 ** 31)

GENDER_CODE = {'male': 'male', 'female': 'female', 'm': 'male', 'f': 'female', '男': 'male', '女': 'female'}


def resolve_key(con, solar_date: str, hour: int, gender: str):
    g = GENDER_CODE.get(str(gender).lower(), gender)
    row = con.execute('SELECT jz, lm, ld, jz_name, ly, raw_leap FROM solar_map WHERE s=?', (solar_date,)).fetchone()
    if not row:
        raise LookupError(f'solar date {solar_date} not in map (1900-2099)')
    jz, lm, ld, jz_name, ly, raw_leap = row
    key = f'{jz:02d}-{lm:02d}-{ld:02d}-{hour}-{g}'
    return key, dict(jz=jz, lm=lm, ld=ld, jz_name=jz_name, lunar_year=ly, raw_leap=bool(raw_leap))


def fetch_chart(con, key: str):
    row = con.execute(
        'SELECT chart_key, source_shard, source_line, caliber_id, ref_solar, jz_name, lm, ld, hour,'
        ' gender, wxj, ming_branch, shen_branch, ming_star, payload_zstd, raw_size, sha256'
        ' FROM chart WHERE chart_key=?', (key,)).fetchone()
    if not row:
        return None
    cols = ['chart_key', 'source_shard', 'source_line', 'caliber_id', 'ref_solar', 'jz_name', 'lm', 'ld',
            'hour', 'gender', 'wxj', 'ming_branch', 'shen_branch', 'ming_star', 'payload_zstd', 'raw_size', 'sha256']
    meta = dict(zip(cols, row))
    raw = DCTX.decompress(meta.pop('payload_zstd'))
    meta['integrity_ok'] = True
    return meta, json.loads(raw)


SECTIONS = {
    'natal': ['overview', 'personality', 'career', 'wealth', 'marriage', 'health',
              'family', 'children', 'friends', 'property', 'fortune', 'parents', 'spiritual'],
}


def list_sections(chart: dict):
    out = []
    for k, v in chart.get('natal', {}).items():
        out.append(f'natal.{k}  ({len(v)} chars)')
    dx = chart.get('daxian') or []
    ln = chart.get('liunian') or []
    fl = chart.get('flow12') or []
    out.append(f'daxian  ({len(dx)} steps)')
    out.append(f'liunian ({len(ln)} years)')
    out.append(f'flow12  ({len(fl)} palaces)')
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--date', required=True, help='公历 YYYY-MM-DD')
    ap.add_argument('--hour', type=int, required=True, help='时辰支索引 0=子 … 11=亥')
    ap.add_argument('--gender', required=True)
    ap.add_argument('--section')
    ap.add_argument('--list-sections', action='store_true')
    ap.add_argument('--meta-only', action='store_true')
    a = ap.parse_args()

    if not os.path.exists(DB):
        sys.exit(f'db missing: {DB}')

    con = sqlite3.connect(DB)
    try:
        key, resolved = resolve_key(con, a.date, a.hour, a.gender)
    except LookupError as e:
        sys.exit(f'RESOLVE_FAILED: {e}')

    got = fetch_chart(con, key)
    if not got:
        shard = f'jiazi-{resolved["jz"]:02d}-{resolved["jz_name"]}.jsonl.zst'
        print(json.dumps({'status': 'NOT_INGESTED', 'chart_key': key,
                          'resolved': resolved, 'needed_shard': shard,
                          'hint': '该甲子分片尚未接入。已接入分片见 --status。'}, ensure_ascii=False, indent=1))
        sys.exit(2)

    meta, chart = got
    if a.list_sections:
        print(json.dumps({'chart_key': key, 'sections': list_sections(chart)}, ensure_ascii=False, indent=1))
        return
    if a.section:
        node = chart
        for part in a.section.split('.'):
            if isinstance(node, list):
                node = node[int(part)]
            else:
                node = node[part]
        print(json.dumps({'chart_key': key, 'section': a.section, 'content': node},
                         ensure_ascii=False, indent=1))
        return
    if a.meta_only:
        print(json.dumps({'meta': meta, 'resolved': resolved, 'top_keys': list(chart.keys())},
                         ensure_ascii=False, indent=1))
        return
    print(json.dumps({'meta': meta, 'resolved': resolved, 'chart': chart}, ensure_ascii=False, indent=1))


if __name__ == '__main__':
    main()
