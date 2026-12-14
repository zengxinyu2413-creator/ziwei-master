/**
 * M2.1 实际运行口径审计探针（确定性，可重复运行）
 *
 * 目标：记录「实际运行口径」而非「希望采用的口径」。
 * 方法：全部结论来自真实调用 generateChart / 读取模块运行时变量，
 *       不依赖源码注释与配置文件声称。
 */
import { generateChart, resolveEffectiveLunarDate } from '../../vendor/renhuai-lib/ziwei/algorithm';
import { SI_HUA_TABLE, STEMS, BRANCHES } from '../../vendor/renhuai-lib/ziwei/constants';
import { schoolStarBrightness } from '../../vendor/renhuai-lib/ziwei/school-data';
import { astro } from 'iztro';

const B = ['子','丑','寅','卯','辰','巳','午','未','申','酉','戌','亥'];
const out: string[] = [];
const log = (s: string) => { console.log(s); out.push(s); };

// ─── 1. 十天干四化（实际 SI_HUA_TABLE）─────────────────────────
log('## 1. 十天干四化 · 实际 SI_HUA_TABLE');
const sihua: Record<string, string[]> = {};
for (let i = 0; i < STEMS.length; i++) {
  const st = STEMS[i];
  sihua[st] = SI_HUA_TABLE[i] as string[];
  log(`  ${st}: 禄=${sihua[st][0]} 权=${sihua[st][1]} 科=${sihua[st][2]} 忌=${sihua[st][3]}`);
}

// ─── 2. 盘上四化是否真按 SI_HUA_TABLE 落地 ─────────────────────
log('\n## 2. 盘上四化落地核验（每干抽一张盘）');
const sHuaOnChart: Record<string, string[]> = {};
for (const st of STEMS) {
  // 找一个该年干覆盖的公历年份
  let found = '';
  for (let y = 1984; y < 2044; y++) {
    const c: any = generateChart({ year: y, month: 6, day: 15, hour: 6, gender: 'male' });
    const stName = typeof c.lunarInfo.yearStem === 'number' ? STEMS[c.lunarInfo.yearStem] : c.lunarInfo.yearStem;
    if (stName === st) {
      const arr = c.palaces.flatMap((p: any) =>
        p.stars.filter((s: any) => s.siHua).map((s: any) => `${s.name}化${s.siHua}`));
      sHuaOnChart[st] = arr;
      const match = arr.length === 4;
      found = `  ${st}年(${y}): ${arr.join(' ')}${match ? '' : '  ⚠数量非4'}`;
      break;
    }
  }
  log(found || `  ${st}: 未取样`);
}

// ─── 3. 亮度实际来源 ────────────────────────────────────────────
log('\n## 3. 星曜亮度实际来源');
const cA = generateChart({ year: 1990, month: 5, day: 15, hour: 6, gender: 'male' });
const sampleStars = ['紫微','天机','太阳','武曲','天同','廉贞','天府','太阴','贪狼','巨门','天相','天梁','七杀','破军'];
log('  盘上 brightnessRaw（庙旺得利平不陷 体系）与各流派表对照：');
for (const n of sampleStars) {
  const hit = cA.palaces.flatMap((p: any) => p.stars).find((s: any) => s.name === n);
  if (!hit) continue;
  const br = hit.brightnessRaw ?? '—';
  const branch = cA.palaces.find((p: any) => p.stars.some((s: any) => s.name === n))!.branch;
  const qs = schoolStarBrightness(n, branch, 'QS');
  const zz = schoolStarBrightness(n, branch, 'ZZ');
  const xd1 = schoolStarBrightness(n, branch, 'XD1');
  const xd2 = schoolStarBrightness(n, branch, 'XD2');
  log(`  ${n.padEnd(3)} 落${B[branch]} 盘上=${br}  QS=${qs ?? '-'} ZZ=${zz ?? '-'} XD1=${xd1 ?? '-'} XD2=${xd2 ?? '-'}`);
}

// ─── 4. iztro 原生亮度 vs 盘上亮度 ─────────────────────────────
log('\n## 4. iztro 原生亮度（对照）');
const cI = astro.bySolar('2000-06-15', 7, '男', true, 'zh-CN');
for (const n of ['紫微','天机','太阳']) {
  const hit = cI.palaces.flatMap((p: any) => p.majorStars).find((s: any) => s.name === n);
  if (hit) log(`  ${n}: iztro原生=${hit.brightness}`);
}

// ─── 5. 闰月 split 实际行为 ────────────────────────────────────
log('\n## 5. 闰月 split 实际行为（2020 闰四月，初一=5/23，十五=6/6）');
const leapRows: any[] = [];
for (const d of ['2020-05-23','2020-06-06','2020-06-07','2020-06-08']) {
  const [y,m,dd] = d.split('-').map(Number);
  const c = generateChart({ year: y, month: m, day: dd, hour: 6, gender: 'male' }, { leapMonth: 'split' });
  const mg = c.palaces.find((p: any) => p.name === '命宫')!;
  const eff = resolveEffectiveLunarDate(y, m, dd, 'split');
  leapRows.push({ date: d, effMonth: eff.lunarMonth, effDay: eff.lunarDay, mingBranch: B[mg.branch] });
  log(`  ${d} 生效农历=${eff.lunarMonth}/${eff.lunarDay} 命宫支=${B[mg.branch]} 主星=${mg.stars.filter((s:any)=>s.type==='major').map((s:any)=>s.name).join('')}`);
}

// ─── 6. 运限四化口径 ───────────────────────────────────────────
log('\n## 6. 运限（大限/流年）四化口径');
const c6 = generateChart({ year: 1990, month: 5, day: 15, hour: 6, gender: 'male' });
const natalSihua = c6.palaces.flatMap((p: any) => p.stars.filter((s: any) => s.siHua).map((s: any) => `${s.name}化${s.siHua}`)).sort().join(' ');
log(`  本命四化: ${natalSihua}`);
const dxs = (c6 as any).daXians;
log(`  daXians 段数: ${Array.isArray(dxs) ? dxs.length : 'N/A'}`);
if (Array.isArray(dxs) && dxs.length) {
  log(`  daXians[0] keys: ${Object.keys(dxs[0]).join(',')}`);
  log(`  daXians[0] 内容: ${JSON.stringify(dxs[0]).slice(0, 200)}`);
}

// ─── 7. 火铃天马地空安星（抽样） ────────────────────────────────
log('\n## 7. 火铃天马地空实际落宫（2000-06-15 午时）');
for (const n of ['火星','铃星','天马','地空','地劫']) {
  const p = cA.palaces.find((pp: any) => pp.stars.some((s: any) => s.name === n));
  if (p) log(`  ${n} → ${p.name}(${B[p.branch]})`);
}

// ─── 8. 时辰映射（timeIndex 语义）─────────────────────────────
log('\n## 8. 时辰映射语义');
for (const h of [0, 1, 11]) {
  const c = generateChart({ year: 1990, month: 5, day: 15, hour: h, gender: 'male' });
  log(`  hour=${h} → 命宫支=${B[c.palaces.find((p:any)=>p.name==='命宫')!.branch]} 时支=${B[c.lunarInfo.hourBranch] ?? '?'}`);
}

// ─── 输出 JSON ────────────────────────────────────────────────
const result = {
  generatedAt: new Date().toISOString(),
  engine: 'iztro@2.6.5 via vendor/renhuai-lib',
  tenStemSihua: sihua,
  sihuaOnChart: sHuaOnChart,
  brightnessSamples: sampleStars.map(n => {
    const hit = cA.palaces.flatMap((p: any) => p.stars).find((s: any) => s.name === n);
    if (!hit) return null;
    const branch = cA.palaces.find((p: any) => p.stars.some((s: any) => s.name === n))!.branch;
    return {
      star: n, branch: B[branch],
      onChart: hit.brightnessRaw ?? null,
      onChart3: hit.brightness ?? null,
      QS: schoolStarBrightness(n, branch, 'QS'),
      ZZ: schoolStarBrightness(n, branch, 'ZZ'),
      XD1: schoolStarBrightness(n, branch, 'XD1'),
      XD2: schoolStarBrightness(n, branch, 'XD2'),
    };
  }).filter(Boolean),
  leapSplit: leapRows,
};

import { writeFileSync } from 'fs';
writeFileSync('/tmp/effective_caliber_raw.json', JSON.stringify(result, null, 2));
log('\n[raw json] /tmp/effective_caliber_raw.json');
