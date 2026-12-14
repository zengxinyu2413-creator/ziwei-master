#!/usr/bin/env node
/**
 * ziwei-master CLI —— 统一入口（薄层：只做调度，不做命理计算）
 *
 * chart      精准排盘（输出标准事实层 JSON）
 * analyze    全盘解读（A 轨 + B 轨对照 + 口径门控）
 * palace     单宫深度分析
 * fortune    大限流年
 * compare    v6.0 同盘对照
 * evidence   原典依据检索
 * status     项目与数据状态
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildChartFacts } from './facts/build_facts';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const PY = 'python3';

const B = ['子','丑','寅','卯','辰','巳','午','未','申','酉','戌','亥'];
const STEM = ['甲','乙','丙','丁','戊','己','庚','辛','壬','癸'];

function py(script, args) {
  return execFileSync(PY, [resolve(ROOT, script), ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}

/** 钟表时间 → 时辰支索引。晚子时(23:00-23:59) 归 0 并标记 lateZi。 */
function hourToBranch(hourClock) {
  const h = hourClock % 24;
  if (h === 23) return { branch: 0, lateZi: true };
  return { branch: Math.floor((h + 1) / 2) % 12, lateZi: false };
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) {
      const k = argv[i].slice(2);
      const v = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
      out[k] = v;
    }
  }
  return out;
}

function need(o, keys) {
  for (const k of keys) if (o[k] === undefined) die(`缺少参数 --${k}`);
}

function die(msg) { console.error(`ERROR: ${msg}`); process.exit(1); }

function makeFacts(o) {
  need(o, ['date', 'gender']);
  const [y, m, d] = String(o.date).split('-').map(Number);
  if (o.hour === undefined) die('需要 --hour（出生钟表小时 0-23），可选 --minute 分钟');
  const clockHour = Number(o.hour);
  const clockMinute = o.minute !== undefined ? Number(o.minute) : 0;

  // 经度必须由用户显式提供；不提供则明确为 CLOCK_ONLY，绝不默认 120° 冒充已校正
  const longitude = o.longitude !== undefined && o.longitude !== true ? Number(o.longitude) : undefined;

  return {
    facts: buildChartFacts({
      year: y, month: m, day: d,
      clockHour, clockMinute,
      gender: String(o.gender).toLowerCase(),
      longitude,
      utcOffsetMinutes: o.utcOffset !== undefined && o.utcOffset !== true ? Number(o.utcOffset) : undefined,
      lateZishi: o.lateZishi !== undefined && o.lateZishi !== true ? String(o.lateZishi) : undefined,
    }),
    clockHour, clockMinute, longitude,
  };
}

const cmds = {
  chart(o) {
    const { facts } = makeFacts(o);
    // 时间校正说明由 L0 层生成，此处不再覆写（避免两处口径漂移）
    if (o.json !== false) console.log(JSON.stringify(facts, null, 1));
    return facts;
  },

  status() {
    console.log(py('scripts/ingest_v6.py', ['--status']));
  },

  compare(o) {
    need(o, ['date', 'gender']);
    const { facts } = makeFacts(o);
    const tmp = `${ROOT}/.tmp`;
    if (!existsSync(tmp)) mkdirSync(tmp, { recursive: true });
    const fp = `${tmp}/facts.json`;
    writeFileSync(fp, JSON.stringify(facts));
    const qargs = ['--date', o.date, '--hour', String(facts.input.birthHourBranch), '--gender', o.gender];
    let v6out;
    try {
      v6out = py('scripts/query_v6.py', qargs);
    } catch (e) {
      console.log(e.stdout || e.message);
      return;
    }
    let parsed;
    try { parsed = JSON.parse(v6out); } catch { console.log(v6out); return; }
    if (parsed.status === 'NOT_INGESTED') { console.log(v6out); return; }
    const vp = `${tmp}/v6.json`;
    writeFileSync(vp, v6out);
    console.log('=== 结构校验 ===');
    try {
      console.log(py('src/layer2/verify_match.py', ['--facts', fp, '--v6', vp]));
    } catch (e) { console.log(e.stdout || e.message); }
    console.log('\n=== 口径门控 ===');
    const stem = STEM[facts.lunar.yearStem];
    try {
      console.log(py('src/layer3/caliber_gate.py', ['--year-stem', stem, '--v6', vp]));
    } catch (e) { console.log(e.stdout || e.message); }
  },

  analyze(o) {
    console.log('analyze：A 轨推演由 Agent 按 skill §7.2 九步顺序生成，须先落盘再读 B 轨。');
    console.log('下一步：npx tsx src/report.mjs <date> <hour> <gender>');
  },

  /** 单宫深度分析：输出该宫的全部确定性事实 + 三方四正 + 邻宫夹持 */
  palace(o) {
    const { facts } = makeFacts(o);
    if (!o.name) {
      console.log('可用宫位：' + facts.palaces.map(p => p.name).join('、'));
      return;
    }
    const p = facts.palaces.find(x => x.name === o.name);
    if (!p) die(`未找到宫位「${o.name}」。可用：${facts.palaces.map(x => x.name).join('、')}`);
    const idx = facts.palaces.indexOf(p);
    const prev = facts.palaces[(idx + 11) % 12];
    const next = facts.palaces[(idx + 1) % 12];

    console.log(`## ${p.name}宫（${p.branchName}）宫干 ${p.stemName}`);
    console.log(`命宫=${p.isMingGong ? '是' : '否'}  身宫=${p.isShenGong ? '是' : '否'}  空宫=${p.isEmpty ? '是' : '否'}`);
    console.log('');
    console.log('主星：' + (p.stars.filter(s => s.type === 'major').map(s => `${s.name}(${s.brightnessRaw ?? '—'})`).join('、') || '无（空宫）'));
    if (p.isEmpty) console.log(`借曜：对宫 ${p.borrowedFromName} 实际主星 ${(p.borrowedMajorStars ?? []).join('、') || '无'}（解释性借用，不改变本宫星曜）`);
    console.log('六吉：' + (p.luckyStars.join('、') || '无'));
    console.log('六煞：' + (p.shaStars.join('、') || '无'));
    console.log('杂曜：' + (p.minorStars.join('、') || '无'));
    console.log('');
    console.log('四化落宫：' + (p.stars.filter(s => s.sihua).map(s => `${s.name}化${s.sihua}`).join('、') || '无'));
    console.log('');
    console.log('三方四正：');
    console.log(`  对宫 ${p.sanfang.opposite} / 三合 ${p.sanfang.trine1} / 三合 ${p.sanfang.trine2}`);
    console.log('  实际会照主星：' + ((facts.sanfangMatrix[p.name] ?? []).join(' ') || '—'));
    console.log('');
    console.log(`夹宫：${prev.name}（${prev.branchName}）← ${p.name} → ${next.name}（${next.branchName}）`);
    console.log(`  左夹主星：${prev.stars.filter(s => s.type === 'major').map(s => s.name).join('、') || '空宫'}`);
    console.log(`  右夹主星：${next.stars.filter(s => s.type === 'major').map(s => s.name).join('、') || '空宫'}`);
    console.log('');
    console.log('大限落此宫：' + (facts.daxian.filter(d => d.palaceName === p.name).map(d => `${d.startAge}-${d.endAge}岁`).join('、') || '无'));
  },

  /** 大限流年：输出某虚岁所在大限、该大限四化、流年干支 */
  fortune(o) {
    const { facts } = makeFacts(o);
    const age = o.age !== undefined ? Number(o.age) : null;
    console.log('### 大限表');
    for (const dx of facts.daxian) {
      const mark = age !== null && age >= dx.startAge && age <= dx.endAge ? '  ← 当前' : '';
      const sh = dx.sihua ? ` | ${dx.sihua.lu}禄 ${dx.sihua.quan}权 ${dx.sihua.ke}科 ${dx.sihua.ji}忌` : '';
      console.log(`  ${String(dx.startAge).padStart(3)}-${String(dx.endAge).padEnd(3)}岁  ${dx.palaceName}（${B[dx.palaceBranch]}）${sh}${mark}`);
    }
    if (age === null) {
      console.log('');
      console.log('提示：加 --age <虚岁> 可查看当年具体大限与流年。');
      return;
    }
    const dx = facts.daxian.find(d => age >= d.startAge && age <= d.endAge);
    if (!dx) die(`虚岁 ${age} 超出大限表范围（${facts.daxian[0].startAge}-${facts.daxian.at(-1).endAge}）`);
    console.log('');
    console.log(`### 虚岁 ${age}`);
    console.log(`大限：${dx.startAge}-${dx.endAge}岁 → ${dx.palaceName}宫（${B[dx.palaceBranch]}）`);
    if (dx.sihua) console.log(`大限四化：${dx.sihua.lu}禄 ${dx.sihua.quan}权 ${dx.sihua.ke}科 ${dx.sihua.ji}忌`);
    // 流年干支：虚岁 age 对应公历年 = 出生公历年 + (age - 1)
    const birthY = facts.input.solar.year;
    const gy = Number(o.year) || birthY + age - 1;
    const stemIdx = (gy - 4) % 10, brIdx = (gy - 4) % 12;
    console.log(`流年：${gy} 年 ${STEM[(stemIdx + 10) % 10]}${B[(brIdx + 12) % 12]}`);
    console.log(`注释：流年四化与叠宫关系需 A 轨按原典推演，本命令只给确定性干支。`);
  },

  help() {
    console.log(`ziwei-master 用法：
  node src/cli.mjs chart   --date 2000-06-15 --hour 6 --gender male [--longitude 120]
  node src/cli.mjs palace  --date 2000-06-15 --hour 6 --gender male --name 命宫
  node src/cli.mjs fortune --date 2000-06-15 --hour 6 --gender male [--age 35]
  node src/cli.mjs compare --date 2000-06-15 --hour 6 --gender male
  node src/cli.mjs status`);
  },
};

const [, , cmd, ...rest] = process.argv;
const o = parseArgs(rest);
(cmds[cmd] || cmds.help)(o);
