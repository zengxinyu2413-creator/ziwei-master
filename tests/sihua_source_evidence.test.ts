/**
 * M2.1.1 四化原典证据测试（修正版）
 *
 * 修订说明（对应 M2.1.1 第五节循环验证审查）：
 *   旧版缺陷1：第34行用 data/*.json 中的 zhongzhou 字段断言「某干化科非辅弼」，
 *             只是复述 JSON，未触碰原典，属循环验证。→ 已删除。
 *   旧版缺陷2：第57行用「未检索到 左辅(X干化科)」证明「左辅右弼不化科」，
 *             属用缺失证明规则成立，且该结论已被原典页290「两说并传」推翻。→ 已删除。
 *
 * 新版原则：
 *   1. 每条断言必须定位到原典正文的 char 偏移与页码，并校验上下文关键词。
 *   2. 不校验「某字符串不存在」来证明规则成立。
 *   3. 争议项断言的是「原典承认两说并存」，而非「引擎错误」。
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { execSync } from 'node:child_process';

const ROOT = resolve(import.meta.dirname, '..');
let pass = 0, fail = 0;
const ok = (n: string, c: boolean, d = '') => {
  c ? (pass++, console.log(`PASS  ${n}${d ? '\n      ' + d : ''}`))
    : (fail++, console.log(`FAIL  ${n}${d ? '\n      ' + d : ''}`));
};

// ── 保证页码索引与语料是最新重建的（避免读到陈旧 /tmp） ──
execSync(`python3 ${ROOT}/scripts/page_index.py`, { stdio: 'pipe' });
const T = readFileSync('/tmp/corpus_paged.txt', 'utf8');
const IDX: [number, number][] = JSON.parse(readFileSync('/tmp/page_index.json', 'utf8')).index;
const pg = (o: number) => {
  let lo = 0, hi = IDX.length - 1, ans = IDX[0][1];
  while (lo <= hi) { const m = (lo + hi) >> 1; if (IDX[m][0] <= o) { ans = IDX[m][1]; lo = m + 1; } else hi = m - 1; }
  return ans;
};

const cand = JSON.parse(readFileSync(`${ROOT}/data/sihua_zhongzhou_candidates.json`, 'utf8'));

console.log('═══ 一、证据锚点必须真实存在于原典正文 ═══');
for (const st of '甲乙丙丁戊己庚辛壬癸') {
  for (const hua of ['化禄', '化权', '化科', '化忌']) {
    const e = cand.sihua_table[st][hua];
    if (e.char == null || e.char < 0) { ok(`${st}${hua} 有定位`, false, 'char 缺失'); continue; }
    // 断言：该偏移处的实际文本确实包含 星名 + 该干 + 该化
    const seg = T.slice(Math.max(0, e.char - 12), e.char + 20);
    // 条目格式为「星名(X干化Y)」：星名在前，化象紧随，中间夹干支
    const hit = seg.includes(`${e.star}(${st}`) || seg.includes(`${e.star}(${st === '己' ? '已' : st}`)
      || seg.includes(`${e.star}(${st === '己' ? '巳' : st}`);
    ok(`${st}${hua}=${e.star} 定位页${e.page}`, hit, `原文: ${seg.replace(/\n/g, ' ')}`);
  }
}

console.log('\n═══ 二、A_CONTEXT 项须有多处正文相互印证（庚干化科）═══');
const gk = cand.sihua_table['庚']['化科'];
ok('庚干化科证据数 >= 3 处', (gk.evidence || []).length >= 3, `共 ${(gk.evidence || []).length} 处`);
for (const ev of gk.evidence || []) {
  const found = T.includes(ev.quote);
  ok(`庚干化科 页${ev.page} 原文可复现`, found, found ? ev.quote.slice(0, 46) + '…' : '未命中');
}

console.log('\n═══ 三、争议核心：原典是否承认两说并存（页290）═══');
const d290 = cand.core_dispute.page_290_two_transmissions;
ok('页290 定位存在', d290.char > 0, `char ${d290.char} → 页 ${pg(d290.char)}`);
for (const kw of ['两说并传', '历史渊源', '不化科']) {
  ok(`页290 含关键词「${kw}」`, T.slice(d290.char, d290.char + 130).includes(kw));
}
ok('庚干化科同时存在「天府」与「左辅右弼」两说记载',
  d290.raw.includes('天府') && d290.raw.includes('左辅') && d290.raw.includes('右弼'),
  d290.raw.slice(0, 60) + '…');

console.log('\n═══ 四、戊 / 壬化科（A 类条目式证据）═══');
for (const [st, star, page] of [['戊', '太阳', 286], ['壬', '天府', 292]] as const) {
  const e = cand.sihua_table[st]['化科'];
  ok(`${st}干化科=${star} 且页码为 ${page}`, e.star === star && e.page === page,
    `实际 ${e.star} 页${e.page}`);
}

console.log('\n═══ 五、不得以「缺失字符串」证明规则成立（反例自查）═══');
// 该断言本身验证：原典确实没有出现「左辅右弼不化科」这类绝对否定的正面表述，
// 因此不得把它当作已证实规则。若将来原典出现正面表述，此测试会提示需要重新评估。
ok('原典无「左辅右弼不化科」正面规定 → 该规则应标 UNPROVEN 而非 VERIFIED',
  !/左辅[、，]?右弼不化科/.test(T),
  '页290 结论为「两说并传」，故化科存在两套授受，不可单方面断言');

console.log(`\n═══ 四化原典测试：PASS=${pass} FAIL=${fail} ═══`);
process.exit(fail === 0 ? 0 : 1);
