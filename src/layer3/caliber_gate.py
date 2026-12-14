#!/usr/bin/env python3
"""
L3 口径过滤与规则竞争：B 轨（v6.0）内容按 A 轨口径降级/放行。

规则来源：data/caliber_profile.json 的 diff_items + gate_rules。
本模块只做「标记」，不改原文本、不推断缺失口径。

用法：
  python3 caliber_gate.py --year-stem 庚 --text "..."            # 判定单段
  python3 caliber_gate.py --year-stem 庚 --v6 v6.json            # 整盘判定
"""
import argparse, json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PROFILE = os.path.join(ROOT, 'data', 'caliber_profile.json')

# 逐条精确判定所需的口径矩阵（与 diff_items 联动；未知即 UNKNOWN）
FOUR_HUA_BY_STEM = {
    # stem: A轨(中州派,待原典核验)  B轨(斗数全书/天纪)
    '甲': (('廉贞禄','破军权','武曲科','太阳忌'), ('廉贞禄','破军权','武曲科','太阳忌')),
    '乙': (('天机禄','天梁权','紫微科','太阴忌'), ('天机禄','天梁权','紫微科','太阴忌')),
    '丙': (('天同禄','天机权','文昌科','廉贞忌'), ('天同禄','天机权','文昌科','廉贞忌')),
    '丁': (('太阴禄','天同权','天机科','巨门忌'), ('太阴禄','天同权','天机科','巨门忌')),
    '戊': (('贪狼禄','太阴权','太阳科','天机忌'), ('贪狼禄','太阴权','太阳科','天机忌')),
    '己': (('武曲禄','贪狼权','天梁科','文曲忌'), ('武曲禄','贪狼权','天梁科','文曲忌')),
    '庚': (('太阳禄','武曲权','天府科','天同忌'), ('太阳禄','武曲权','太阴科','天同忌')),  # 争议：科星
    '辛': (('巨门禄','太阳权','文曲科','文昌忌'), ('巨门禄','太阳权','文曲科','文昌忌')),
    '壬': (('天梁禄','紫微权','天府科','武曲忌'), ('天梁禄','紫微权','天府科','武曲忌')),
    '癸': (('破军禄','巨门权','太阴科','贪狼忌'), ('破军禄','巨门权','太阴科','贪狼忌')),
}

# 文本中出现这些题面词，说明该段依赖对应口径
SECTION_TRIGGERS = {
    'brightness': re.compile(r'庙|旺|得地|利益|平|不|落陷|陷'),
    'sihua': re.compile(r'化禄|化权|化科|化忌'),
    'leap': re.compile(r'闰月|闰'),
    'hour': re.compile(r'子时|晚子|早子'),
    'truesolar': re.compile(r'真太阳时|平太阳时|夏令时'),
}


def sihua_status(stem: str) -> str:
    pair = FOUR_HUA_BY_STEM.get(stem)
    if not pair:
        return 'UNKNOWN'
    a, b = pair
    return 'MATCH' if a == b else 'CONFLICT'


def classify(stem: str, text: str = '') -> dict:
    """对一段 B 轨文本给出整体口径状态与理由。"""
    reasons = []
    overall = 'MATCH'

    sh = sihua_status(stem)

    # 安全修复（PUBLIC_GITHUB_03_FINAL）：
    # 原实现用「文本是否出现四化关键词」决定是否检查四化差异，
    # 导致不含「化禄/化权」等字样的文本在庚干一律以 MATCH 放行 —— 
    # 但庚干 A/B 两轨科星本就冲突（A 天府 / B 太阴），
    # 任何庚年命盘的本命、大限、流年解读都潜在受影响，
    # 不能因为文字表面没提到「化」就当作无冲突。
    # 因此：四化口径冲突与文本内容无关，必须无条件传播。
    if sh == 'CONFLICT':
        reasons.append(f'D01/D02-D04 四化：{stem}干 A轨与B轨不一致（庚干科星：A天府 / B太阴）')
        overall = 'CONFLICT'
    else:
        reasons.append(f'D01 四化：{stem}干两轨一致')

    # D11 亮度：两轨流派不同（ZZ 5 档 vs QS 7 档）→ 凡涉及亮度描写一律降级
    if text and SECTION_TRIGGERS['brightness'].search(text):
        reasons.append('D11 亮度：A轨中州派5档 / B轨斗数全书7档，取舍不同 → 亮度类断语降级')
        if overall == 'MATCH':
            overall = 'PARTIAL_MATCH'

    # D07 真太阳时：B 轨生成口径未明示 → 时辰边界盘无法确认
    reasons.append('D07 真太阳时：B轨生成口径未明示（UNKNOWN），出生时刻接近时辰边界时须列候选盘')

    if not reasons:
        reasons.append('未触发已知差异项')
    return {'stem': stem, 'status': overall, 'reasons': reasons}


def gate_whole_chart(stem: str, v6_chart: dict) -> dict:
    out = {
        'track_b_status': sihua_status(stem),
        'year_stem': stem,
        'natal_status': {},
        'blocked_sections': [],
        'allowed_sections': [],
    }
    for name, text in (v6_chart.get('natal') or {}).items():
        c = classify(stem, text)
        out['natal_status'][name] = c['status']
        (out['blocked_sections'] if c['status'] in ('CONFLICT', 'UNKNOWN') else out['allowed_sections']).append(name)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--year-stem', required=True)
    ap.add_argument('--text', default='')
    ap.add_argument('--v6', help='v6 chart JSON 文件')
    a = ap.parse_args()
    if a.v6:
        chart = json.load(open(a.v6))
        # query_v6.py 输出外层 {meta, resolved, chart}
        if 'chart' in chart and 'natal' not in chart:
            chart = chart['chart']
        print(json.dumps(gate_whole_chart(a.year_stem, chart), ensure_ascii=False, indent=1))
    else:
        print(json.dumps(classify(a.year_stem, a.text), ensure_ascii=False, indent=1))


if __name__ == '__main__':
    main()
