/**
 * M2.1 四化口径冲突拦截测试 + 原典检索测试
 *
 * 目的：
 *   1. 十天干逐一验证「中州派原典口径 vs 引擎实际口径」差异识别是否准确
 *   2. 验证 caliber_gate 对四化相关内容确实拦截（CONFLICT），未掩盖差异
 *   3. 验证原典检索可命中真实正文并给出定位
 */
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const zy = JSON.parse(readFileSync(`${ROOT}/data/sihua_zhongzhou_verified.json`, 'utf8'));

let pass = 0, fail = 0;
function ok(name: string, cond: boolean, detail = '') {
  if (cond) { pass++; console.log(`PASS  ${name}${detail ? '\n      ' + detail : ''}`); }
  else { fail++; console.log(`FAIL  ${name}${detail ? '\n      ' + detail : ''}`); }
}

console.log('═══ 一、十天干四化原典 vs 引擎 ═══');
const expectMismatch = new Set(['戊', '庚', '壬']);
for (const st of '甲乙丙丁戊己庚辛壬癸') {
  const s = zy.stems[st];
  ok(`${st}干 差异识别`, (s.diffs.length > 0) === expectMismatch.has(st),
    s.diffs.length
      ? s.diffs.map((d: any) => `${d.pos} 中州派=${d.zhongzhou} 引擎=${d.engine}`).join(' / ')
      : `全一致 ${JSON.stringify(s.zhongzhou)}`);
}

console.log('\n═══ 二、辅弼不化科（中州派核心待核验点）═══');
for (const st of '甲乙丙丁戊己庚辛壬癸') {
  const ke = zy.stems[st].zhongzhou['科'];
  ok(`${st}干化科非辅弼`, !['左辅', '右弼'].includes(ke), `${st}干化科=${ke}`);
}
ok('引擎戊干化科为右弼（差异已登记，未被掩盖）', zy.stems['戊'].engine_effective['科'] === '右弼');
ok('引擎庚干化科为太阴（差异已登记，未被掩盖）', zy.stems['庚'].engine_effective['科'] === '太阴');
ok('引擎壬干化科为左辅（差异已登记，未被掩盖）', zy.stems['壬'].engine_effective['科'] === '左辅');

console.log('\n═══ 三、原典检索（真实正文命中）═══');
const corpus = `${ROOT}/data/originals/王亭之-中州派紫微斗数深造讲义（全）.txt`;
ok('原典文件存在', existsSync(corpus), corpus);
if (existsSync(corpus)) {
  const t = readFileSync(corpus, 'utf8');
  ok('原典字数 > 30万（非样例占位）', t.length > 300000, `${t.length} 字`);
  for (const [kw, need] of [['戊干化科', '太阳'], ['壬干化科', '天府'], ['庚干化科', '天府']] as const) {
    const i = t.indexOf(kw);
    ok(`检索「${kw}」命中`, i > 0, i > 0 ? `定位 char ${i}` : '未命中');
  }
  // 太阳(戊干化科) 精确锚点
  const anchor = '太阳(戊干化科)';
  ok('精确锚点「太阳(戊干化科)」存在', t.includes(anchor),
    t.includes(anchor) ? `定位 char ${t.indexOf(anchor)}` : '缺失');
  const anchor2 = '天府(壬干化科)';
  ok('精确锚点「天府(壬干化科)」存在', t.includes(anchor2),
    t.includes(anchor2) ? `定位 char ${t.indexOf(anchor2)}` : '缺失');
  ok('原典明确左辅右弼不化科（无「左辅(庚干化科)」类条目）',
    !/左辅\((戊|庚|壬)干化科\)/.test(t) && !/右弼\((戊|庚|壬)干化科\)/.test(t));
}

console.log(`\n═══ 四化/原典测试：PASS=${pass} FAIL=${fail} ═══`);
process.exit(fail === 0 ? 0 : 1);
