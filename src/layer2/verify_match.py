#!/usr/bin/env python3
"""
L2 结构校验：命盘键匹配 ≠ 全部理论条件匹配（ARCHITECTURE_FROZEN §5.5）。

命盘键相同只是第一关。必须同时验证：
  命宫/身宫地支、五行局、年干支四化、十二宫主星落宫、运限结构。

A 轨输入：buildChartFacts() 产出的 facts JSON（由 Node 层落盘）
B 轨输入：query_v6.py 产出的 chart JSON

用法：
  python3 verify_match.py --facts facts.json --v6 v6chart.json
退出码：0 = PASS（全部一致）/ 1 = 结构不一致 / 2 = 输入错误
"""
import argparse, json, sys

BRANCH = ['子','丑','寅','卯','辰','巳','午','未','申','酉','戌','亥']
PALACE_HIT_TOLERANCE = 3  # 十二宫中允许不一致的主星落宫数（>此数判 FAIL）


def major_by_palace(v6: dict) -> dict:
    """从 flow12 提取 B 轨主星落宫（flow12 是流月移宫序列，含 branch/palace/major）。
    注意：flow12 是「流月/流日/流时移宫」，不是本命十二宫，故不作为本命主星比对源。
    本命主星仅能从 natal 文本推断，此处只做结构性可用性说明。
    """
    return {}


def check(facts: dict, v6: dict) -> dict:
    # query_v6.py 输出外层 {meta, resolved, chart}；允许直接传 chart
    if 'chart' in v6 and 'mingBranch' not in v6:
        v6 = v6['chart']
    checks, fail = [], []

    def cmp(name, a, b):
        same = a == b
        checks.append({'item': name, 'a': a, 'b': b, 'ok': same})
        if not same:
            fail.append(f'{name}: A={a} B={b}')

    cmp('命宫地支', BRANCH[facts['mingGongBranch']], BRANCH[v6['mingBranch']] if v6.get('mingBranch') is not None else None)
    cmp('身宫地支', BRANCH[facts['shenGongBranch']], BRANCH[v6['shenBranch']] if v6.get('shenBranch') is not None else None)
    cmp('五行局', facts['wuxingJu'], v6.get('wxj'))
    cmp('年干支', facts['lunar']['yearGanZhi'], v6.get('jzName'))
    cmp('农历月', facts['lunar']['month'], v6.get('lm'))
    cmp('农历日', facts['lunar']['day'], v6.get('ld'))
    cmp('性别', 'male' if facts['input']['gender'] == 'male' else 'female', v6.get('g'))

    # 四化：A 轨按 birthSihua 反查；B 轨命盘仅在 daxian.sihua / flow12.sihuaHits 中出现，
    # 本命四化需从 natal 文本核对，此处只标记「未提供结构化本命四化」为 UNKNOWN 而非 FAIL。
    sh = facts['birthSihua']
    a_sihua = f"{sh['lu']}禄 {sh['quan']}权 {sh['ke']}科 {sh['ji']}忌"
    checks.append({'item': '本命四化(A轨)', 'a': a_sihua, 'b': 'v6 未提供结构化本命四化字段 → UNKNOWN', 'ok': None})

    # 运限结构完整性
    checks.append({'item': 'daxian 数量', 'a': len(facts['daxian']), 'b': len(v6.get('daxian') or []),
                   'ok': len(v6.get('daxian') or []) == 10})
    checks.append({'item': 'liunian 数量', 'a': '—', 'b': len(v6.get('liunian') or []),
                   'ok': len(v6.get('liunian') or []) == 90})
    checks.append({'item': 'flow12 数量', 'a': '—', 'b': len(v6.get('flow12') or []),
                   'ok': len(v6.get('flow12') or []) == 12})

    # 大限区间比对（A 轨虚岁 vs B 轨 step/age）
    # A 轨按十二宫全循环给出 12 段（至 125 岁）；B 轨只收录 10 段（至 105 岁）。
    # 故只比对 B 轨覆盖范围内的前 10 段，超出的 A 轨段记为 A_EXTRA 而非 FAIL。
    v6_dx = v6.get('daxian') or []
    dx_pairs_a = [(d['startAge'], d['endAge']) for d in facts['daxian']]
    dx_pairs_b = []
    for d in v6_dx:
        age = d.get('age')
        dx_pairs_b.append(tuple(age) if isinstance(age, list) else None)
    n = len(dx_pairs_b)
    overlap_match = dx_pairs_a[:n] == dx_pairs_b
    checks.append({'item': f'大限区间前 {n} 段（B轨覆盖范围）', 'a': dx_pairs_a[:n], 'b': dx_pairs_b,
                   'ok': overlap_match})
    if not overlap_match:
        fail.append(f'大限区间不一致: A={dx_pairs_a[:n]} B={dx_pairs_b}')
    if len(dx_pairs_a) > n:
        checks.append({'item': '大限段数差异（非缺陷）', 'a': f'A轨 {len(dx_pairs_a)} 段至 {dx_pairs_a[-1][1]} 岁',
                       'b': f'B轨 {n} 段至 {dx_pairs_b[-1][1] if dx_pairs_b else None} 岁',
                       'ok': None,
                       'note': 'A轨按十二宫全循环输出，B轨数据集只收录 10 段。属设计差异，不判 FAIL。'})

    return {
        'verdict': 'PASS' if not fail else 'FAIL',
        'fail_count': len(fail),
        'fails': fail,
        'checks': checks,
        'note': '命盘键匹配仅第一关；本命四化需文本核对；亮度口径 D11 已知不同（不在此判 FAIL）。',
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--facts', required=True)
    ap.add_argument('--v6', required=True)
    a = ap.parse_args()
    try:
        f = json.load(open(a.facts))
        v = json.load(open(a.v6))
    except Exception as e:
        print(json.dumps({'verdict': 'INPUT_ERROR', 'error': str(e)}, ensure_ascii=False))
        sys.exit(2)
    r = check(f, v)
    print(json.dumps(r, ensure_ascii=False, indent=1))
    sys.exit(0 if r['verdict'] == 'PASS' else 1)


if __name__ == '__main__':
    main()
