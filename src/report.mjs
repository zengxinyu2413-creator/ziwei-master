#!/usr/bin/env node
/**
 * 证据链报告生成器（L5）：A 轨事实 + B 轨对照 + 口径门控 → Markdown 报告。
 *
 * 严格遵循 §7.1 双轨隔离：
 *   Stage A —— 只依据标准命盘事实层输出【命盘事实】部分（不含任何 v6 断语）
 *   Stage B —— 读取 v6 相关内容，作为【对照提示】附在报告后部
 * 报告显式区分「命盘事实（程序生成，可核验）」与「解读待推演（AI 受约束）」。
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildChartFacts } from './facts/build_facts';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const B = ['子','丑','寅','卯','辰','巳','午','未','申','酉','戌','亥'];
const STEM = ['甲','乙','丙','丁','戊','己','庚','辛','壬','癸'];

function hourToBranch(h) {
  const x = h % 24;
  if (x === 23) return 0;
  return Math.floor((x + 1) / 2) % 12;
}

function py(script, args) {
  try {
    return execFileSync('python3', [resolve(ROOT, script), ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  } catch (e) { return e.stdout || `ERROR: ${e.message}`; }
}

const [, , dateStr, hourStr, gender, ...rest] = process.argv;
if (!dateStr || !hourStr || !gender) {
  console.error('用法: node src/report.mjs 2000-06-15 6 male [--longitude=120] [--minute=30] [--late-zishi=next-day]');
  console.error('  强烈建议提供 --longitude（出生地经度），否则报告标注 CLOCK_ONLY 未做真太阳时校正');
  process.exit(1);
}

const opt = {};
for (let i = 0; i < rest.length; i++) {
  const a = rest[i];
  if (!a.startsWith('--')) continue;
  const eq = a.indexOf('=');
  if (eq > 0) opt[a.slice(2, eq)] = a.slice(eq + 1);
  else if (rest[i + 1] && !rest[i + 1].startsWith('--')) opt[a.slice(2)] = rest[++i];
  else opt[a.slice(2)] = true;
}

const [y, m, d] = dateStr.split('-').map(Number);
const hc = Number(hourStr);
const mc = opt.minute !== undefined ? Number(opt.minute) : 0;
// 经度必须显式提供；不提供则 CLOCK_ONLY，绝不默认 120° 冒充已校正
const longitude = opt.longitude !== undefined && opt.longitude !== true ? Number(opt.longitude) : undefined;
const facts = buildChartFacts({
  year: y, month: m, day: d,
  clockHour: hc, clockMinute: mc,
  gender,
  longitude,
  lateZishi: opt['late-zishi'] !== undefined && opt['late-zishi'] !== true ? opt['late-zishi'] : undefined,
});
const tc = facts.input.timeCalibration;
const branch = facts.input.birthHourBranch;

const stemName = STEM[facts.lunar.yearStem];
const L = [];
const push = (...xs) => L.push(...xs);

// ══════════ Stage A：命盘事实（仅程序计算，无 v6 内容）══════════
push(`# 紫微斗数证据链报告`);
push('');
push(`- 生成时间：${new Date().toISOString()}`);
push(`- 排盘口径：\`${facts.caliberId}\``);
push(`- 引擎：\`${facts.engine}\``);
push(`- 输入：公历 ${dateStr} ${String(hc).padStart(2,'0')}:${String(mc).padStart(2,'0')}（钟表时间）× ${gender === 'male' ? '男' : '女'}`);
push(`- 时间口径：**${tc.status}**（${tc.corrected ? '已做真太阳时校正' : '未做真太阳时校正，采用钟表时间'}）`);
push(`- 校正详情：${tc.note}`);
push(`- 排盘实际采用：${tc.effectiveDate.year}-${tc.effectiveDate.month}-${tc.effectiveDate.day} ${B[branch]}时（时辰支索引 ${branch}）`);
push(`- 农历：${facts.lunar.yearGanZhi}年 ${facts.lunar.month}月${facts.lunar.day}日${facts.lunar.isLeapMonth ? '（闰）' : ''}`);
push(`- 四柱：${(facts.lunar.fourPillars ?? []).join(' ')}`);
push(`- 五行局：${facts.wuxingJu}　命宫：${B[facts.mingGongBranch]}　身宫：${B[facts.shenGongBranch]}`);
push(`- 生年四化（${stemName}干）：${facts.birthSihua.lu}禄 ${facts.birthSihua.quan}权 ${facts.birthSihua.ke}科 ${facts.birthSihua.ji}忌`);
push('');
push(`> 本报告 Stage A 全部内容由程序从标准命盘事实层生成，可逐项复核；不含任何 v6.0 数据断语。`);
push('');
push(`## 一、十二宫事实`);
push('');
push('| 宫位 | 地支 | 宫干 | 主星 | 亮度 | 六吉 | 六煞 | 杂曜 |');
push('|---|---|---|---|---|---|---|---|');
for (const p of facts.palaces) {
  const majors = p.stars.filter(s => s.type === 'major');
  const mstr = majors.map(s => s.name).join('、') || '**空宫**';
  const bri = majors.map(s => s.brightnessRaw ?? '').join('/');
  push(`| ${p.name}${p.isMingGong ? '★' : ''}${p.isShenGong ? '◇' : ''} | ${p.branchName} | ${p.stemName} | ${mstr} | ${bri} | ${p.luckyStars.join('、')} | ${p.shaStars.join('、')} | ${p.minorStars.join('、')} |`);
}
push('');
push(`★＝命宫　◇＝身宫`);
push('');

push(`## 二、空宫与借曜`);
push('');
const empties = facts.palaces.filter(p => p.isEmpty);
if (!empties.length) push('本盘十二宫均有主星坐守，无空宫。');
else for (const p of empties) {
  push(`- **${p.name}（${p.branchName}）为空宫**：对宫为 ${p.borrowedFromName}，实际主星 ${(p.borrowedMajorStars ?? []).join('、') || '无'}。`);
  push(`  - 借曜属**解释性借用**，不改变 ${p.branchName} 宫真实星曜分布（本宫实际零主星）。`);
}
push('');

push(`## 三、三方四正矩阵`);
push('');
push('| 宫位 | 对宫 | 三合 | 三合 | 三方四正实际主星 |');
push('|---|---|---|---|---|');
for (const p of facts.palaces) {
  push(`| ${p.name} | ${p.sanfang.opposite} | ${p.sanfang.trine1} | ${p.sanfang.trine2} | ${(facts.sanfangMatrix[p.name] ?? []).join(' ') || '—'} |`);
}
push('');

push(`## 四、大限`);
push('');
push('| # | 虚岁 | 宫位 | 地支 | 四化 |');
push('|---|---|---|---|---|');
for (const dx of facts.daxian.slice(0, 12)) {
  const sh = dx.sihua ? `${dx.sihua.lu}禄 ${dx.sihua.quan}权 ${dx.sihua.ke}科 ${dx.sihua.ji}忌` : '—';
  push(`| ${dx.index + 1} | ${dx.startAge}-${dx.endAge} | ${dx.palaceName} | ${B[dx.palaceBranch]} | ${sh} |`);
}
push('');

// ══════════ 待推演清单（A 轨 AI 部分，留白待 skill 填）══════════
push(`## 五、推演待填（A 轨）`);
push('');
push(`按中州派推演顺序（§7.2）执行，每条结论须填满强制证据结构（§8.2）：`);
push('');
push('| 步骤 | 内容 | 状态 |');
push('|---|---|---|');
['1 星曜落宫实况', '2 基本星系', '3 三方四正干涉', '4 辅佐煞曜与四化', '5 格局成立与破格',
 '6 星曜性质加强/削弱/转化', '7 宫垣间干涉', '8 本命·大限·流年动态', '9 综合裁定'].forEach(s => push(`| ${s.split(' ')[0]} | ${s.slice(2)} | 待推演 |`));
push('');

// ══════════ Stage B：v6 对照（严格后置）══════════
push(`---`);
push('');
push(`## 六、B 轨 v6.0 对照（对照与遗漏检查，非结论依据）`);
push('');

const qargs = ['--date', dateStr, '--hour', String(branch), '--gender', gender];
const v6raw = py('scripts/query_v6.py', qargs);
let v6 = null;
try { v6 = JSON.parse(v6raw); } catch { /* ignore */ }

if (!v6) {
  push('```'); push(v6raw.slice(0, 2000)); push('```');
} else if (v6.status === 'NOT_INGESTED') {
  push(`- **未接入**：命盘键 \`${v6.chart_key}\`（${v6.resolved.jz_name}年 ${v6.resolved.lm}月${v6.resolved.ld}日）`);
  push(`- 需要分片：\`${v6.needed_shard}\``);
  push(`- 当前仅 jiazi-00（甲子）分片已入库。`);
} else {
  const tmp = `${ROOT}/.tmp`;
  if (!existsSync(tmp)) mkdirSync(tmp, { recursive: true });
  writeFileSync(`${tmp}/facts.json`, JSON.stringify(facts));
  writeFileSync(`${tmp}/v6.json`, v6raw);

  const vm = py('src/layer2/verify_match.py', ['--facts', `${tmp}/facts.json`, '--v6', `${tmp}/v6.json`]);
  const gate = py('src/layer3/caliber_gate.py', ['--year-stem', stemName, '--v6', `${tmp}/v6.json`]);
  const vmJ = JSON.parse(vm);
  const gJ = JSON.parse(gate);

  push(`### 6.1 结构校验（命盘键匹配 ≠ 全部理论条件匹配）`);
  push('');
  push(`**判定：${vmJ.verdict}**（不一致项 ${vmJ.fail_count}）`);
  push('');
  push('| 校验项 | A 轨（中州派口径） | B 轨（v6.0） | 结果 |');
  push('|---|---|---|---|');
  for (const c of vmJ.checks) {
    const fmt = v => Array.isArray(v) ? JSON.stringify(v) : String(v);
    const res = c.ok === true ? '✅' : c.ok === false ? '❌' : '⚠️ UNKNOWN';
    push(`| ${c.item} | ${fmt(c.a)} | ${fmt(c.b)} | ${res} |`);
  }
  push('');
  push(`### 6.2 口径门控（第 ${v6.meta.chart_key} 号盘）`);
  push('');
  push(`- 年干 **${gJ.year_stem}**，B 轨整体状态：**${gJ.track_b_status}**`);
  push(`- 允许参考段落：${gJ.allowed_sections.length ? gJ.allowed_sections.join('、') : '无'}`);
  push(`- 阻断段落：${gJ.blocked_sections.length ? gJ.blocked_sections.join('、') : '无'}`);
  push('');
  push('| 段落 | 状态 |');
  push('|---|---|');
  for (const [k, v] of Object.entries(gJ.natal_status)) push(`| ${k} | ${v} |`);
  push('');
  push(`> CONFLICT / UNKNOWN 段落**不得**作为正式结论依据。MATCH 亦不代表已通过中州派原典核验。`);
  push('');

  // B 轨摘录（仅供对照，标注出处）
  push(`### 6.3 B 轨原文摘录（倪海厦《天纪》体系）`);
  push('');
  const c = v6.chart;
  for (const sec of ['overview', 'personality']) {
    const status = gJ.natal_status[sec];
    const txt = c.natal?.[sec] ?? '';
    push(`**【${sec}】状态 ${status}**`);
    push('');
    push(txt.slice(0, 700) + (txt.length > 700 ? '…（截断）' : ''));
    push('');
  }
  push(`*完整原文：\`python3 scripts/query_v6.py --date ${dateStr} --hour ${branch} --gender ${gender} --section natal.overview\`*`);
}

push('');
push('---');
push('');
push('## 附：已知口径差异（data/caliber_profile.json）');
push('');
push('| ID | 项目 | A 轨 | B 轨 | 影响 |');
push('|---|---|---|---|---|');
const cp = JSON.parse(readFileSync(resolve(ROOT, 'data/caliber_profile.json'), 'utf8'));
for (const it of cp.diff_items) push(`| ${it.id} | ${it.item} | ${it.track_a} | ${it.track_b} | ${it.impact} |`);

const outDir = resolve(ROOT, 'reports');
if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true });
const outPath = resolve(outDir, `report-${dateStr}-${hc}h-${gender}.md`);
writeFileSync(outPath, L.join('\n'));
console.log(`报告已生成: ${outPath}`);
console.log(`行数: ${L.length}`);
