/**
 * M2.1 独立标准盘验证框架
 *
 * 与 src/verify_palaces.ts 的区别（不可混淆）：
 *   verify_palaces.ts  : Renhuai 封装 vs iztro 内核 —— 同源一致性，非独立验证
 *   本文件              : 引入「外部可追溯标准答案」—— 才叫独立验证
 *
 * 标准盘准入规则（任一不满足即不得作为标准答案）：
 *   1. 必须记录来源（书籍/网站/本人提供的权威排盘），可复核
 *   2. 必须记录排盘口径（流派、真太阳时、早晚子时、闰月）
 *   3. 不得由 AI 生成预期值，不得由本引擎自行产出预期值
 *
 * 当前状态：无独立标准盘。
 *   iztro 与 renhuai-lib 同源，二者比对只证明「封装无损」。
 *   在引入外部标准盘之前，「排盘计算正确性」只能表述为
 *   「与 iztro 2.6.5 一致」，不得表述为「算法已验证」。
 *
 * 用法：
 *   npx tsx tests/independent_validation.ts
 *   npx tsx tests/independent_validation.ts standards.json
 */
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildChartFacts } from '../src/facts/build_facts';

const ROOT = resolve(import.meta.dirname, '..');

interface StandardChart {
  /** 标准盘来源（书名/网址/提供者），必填 */
  source: string;
  /** 排盘口径说明，必填 */
  caliber: string;
  input: {
    year: number; month: number; day: number;
    clockHour: number; clockMinute?: number;
    gender: 'male' | 'female';
    longitude?: number;
  };
  /** 权威排盘给出的预期值 */
  expected: {
    mingGongBranch: string;     // 命宫地支，如 "子"
    shenGongBranch?: string;    // 身宫地支
    wuxingJu?: string;          // 五行局，如 "水二局"
    /** 各宫主星，键为宫名 */
    palaceStars?: Record<string, string[]>;
  };
}

const B = ['子','丑','寅','卯','辰','巳','午','未','申','酉','戌','亥'];

function validate(std: StandardChart, idx: number) {
  const problems: string[] = [];
  if (!std.source || std.source.trim().length < 4) problems.push('缺少可追溯来源');
  if (!std.caliber || std.caliber.trim().length < 4) problems.push('缺少口径说明');
  if (!std.expected?.mingGongBranch) problems.push('缺少命宫预期值');
  if (problems.length) {
    console.log(`REJECT  #${idx + 1} ${problems.join('；')} —— 不得作为标准答案`);
    return { rejected: true, pass: 0, fail: 0 };
  }

  const f: any = buildChartFacts(std.input);
  let pass = 0, fail = 0;
  const chk = (name: string, got: any, want: any) => {
    if (got === want) { pass++; console.log(`PASS    ${name} = ${got}`); }
    else { fail++; console.log(`FAIL    ${name} 期望 ${want} 实际 ${got}`); }
  };

  const ming = f.palaces.find((p: any) => p.isMingGong);
  chk('命宫地支', B[ming.branch], std.expected.mingGongBranch);

  if (std.expected.shenGongBranch) {
    const shen = f.palaces.find((p: any) => p.isShenGong);
    chk('身宫地支', shen ? B[shen.branch] : '(无)', std.expected.shenGongBranch);
  }
  if (std.expected.wuxingJu) {
    chk('五行局', f.fiveElementsClass, std.expected.wuxingJu);
  }
  if (std.expected.palaceStars) {
    for (const [pname, want] of Object.entries(std.expected.palaceStars)) {
      const p = f.palaces.find((x: any) => x.name === pname);
      const got = p ? p.majorStars.map((s: any) => s.name).sort() : [];
      const w = [...want].sort();
      if (JSON.stringify(got) === JSON.stringify(w)) {
        pass++; console.log(`PASS    ${pname}主星 = ${got.join('、') || '(空宫)'}`);
      } else {
        fail++;
        console.log(`FAIL    ${pname}主星 期望 ${w.join('、') || '(空宫)'} 实际 ${got.join('、') || '(空宫)'}`);
      }
    }
  }
  return { rejected: false, pass, fail };
}

// ── 主流程 ──
const stdPath = process.argv[2] ? resolve(process.argv[2]) : resolve(ROOT, 'tests/standards.json');

console.log('═══ 独立标准盘验证 ═══');
console.log('规则：标准盘必须有可追溯来源与口径；AI 生成的预期值一律不采信。\n');

if (!existsSync(stdPath)) {
  console.log('⚠️  未找到标准盘文件：' + stdPath + '\n');
  console.log('结论：NO_INDEPENDENT_STANDARD');
  console.log('说明：当前不存在外部可追溯标准盘，因此「排盘计算正确性」');
  console.log('      只能报告为「与 iztro 2.6.5 一致（封装无损）」，');
  console.log('      不得表述为「算法已验证」或「排盘已独立验证」。');
  console.log('\n如需建立标准盘，请创建 tests/standards.json，格式见本文件 StandardChart 接口，');
  console.log('并在 source 字段写明可复核来源、caliber 字段写明排盘口径。');
  process.exit(0);
}

const standards: StandardChart[] = JSON.parse(readFileSync(stdPath, 'utf8'));
let tp = 0, tf = 0, rejected = 0;
standards.forEach((s, i) => {
  const r = validate(s, i);
  if (r.rejected) rejected++;
  tp += r.pass; tf += r.fail;
});

console.log(`\n== 结果：标准盘 ${standards.length} 张（拒绝 ${rejected}）PASS=${tp} FAIL=${tf} ==`);
if (rejected > 0) {
  console.log('被拒绝的标准盘缺少来源或口径，其结论不得采用。');
}
process.exit(tf === 0 ? 0 : 1);
