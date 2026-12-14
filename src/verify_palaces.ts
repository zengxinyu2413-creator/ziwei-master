/**
 * M1 逐宫星曜级交叉验证：A 轨 buildChartFacts vs iztro 原生 palaces。
 * 比「命宫+五行局」更严格：逐宫比对主星集合。
 *
 * 说明：renhuai-lib 封装 iztro，本项证明封装无损（含刚修正的 timeIndex 映射），
 * 不构成独立算法验证（§4.2）。
 */
import { astro } from 'iztro';
import { buildChartFacts } from './facts/build_facts';

const B = ['子','丑','寅','卯','辰','巳','午','未','申','酉','戌','亥'];
const G = (g: string) => (g === 'male' ? '男' : '女');

const cases: Array<[string, number, number, number, number, 'male'|'female']> = [
  ['普通男 1990', 1990, 5, 15, 6, 'male'],
  ['普通女 1990', 1990, 5, 15, 6, 'female'],
  ['子时 1984', 1984, 2, 2, 0, 'male'],
  ['亥时 1984', 1984, 2, 2, 11, 'female'],
  ['庚干 1990', 1990, 1, 1, 4, 'male'],
  ['壬年 1992', 1992, 8, 8, 8, 'male'],
  ['戊年 1988', 1988, 3, 3, 2, 'female'],
  ['闰月 1995', 1995, 9, 25, 5, 'male'],
  ['1900 下界', 1900, 1, 1, 0, 'male'],
  ['2049 远期', 2049, 12, 31, 10, 'female'],
  ['寅时 1975', 1975, 7, 20, 2, 'male'],
  ['午时 2001', 2001, 11, 3, 6, 'female'],
];

let palacePass = 0, palaceFail = 0;
const details: string[] = [];

for (const [label, y, m, d, h, g] of cases) {
  try {
    // h 为时辰支索引(0=子/1=丑/…/11=亥)，转钟表小时：子=0点，其余支取区间中点
    const clockHour = h === 0 ? 0 : h * 2;
    // 不传经度：本测试只验证「封装层与 iztro 内核是否一致」，不掺入真太阳时变量
    const f = buildChartFacts({ year: y, month: m, day: d, clockHour, clockMinute: 0, gender: g });
    const ti = h === 0 ? 0 : h + 1;
    const z = astro.bySolar(`${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`, ti, G(g), true, 'zh-CN');

    const zByBranch = new Map<string, string[]>();
    for (const p of z.palaces as any[]) {
      const majors = (p.majorStars ?? []).map((s: any) => s.name).sort();
      zByBranch.set(p.earthlyBranch, majors);
    }

    let mismatches: string[] = [];
    for (const p of f.palaces) {
      const a = [...p.majorStars].sort();
      const b = zByBranch.get(p.branchName) ?? [];
      if (JSON.stringify(a) !== JSON.stringify(b)) {
        mismatches.push(`${p.branchName}宫 A=[${a}] iztro=[${b}]`);
      }
    }
    if (mismatches.length === 0) { palacePass++; details.push(`PASS ${label.padEnd(12)} 12宫主星全对`); }
    else { palaceFail++; details.push(`FAIL ${label.padEnd(12)} ${mismatches.length}宫不一致: ${mismatches.slice(0,3).join(' | ')}`); }
  } catch (e: any) {
    palaceFail++;
    details.push(`ERR  ${label.padEnd(12)} ${String(e?.message ?? e).slice(0, 100)}`);
  }
}

console.log(details.join('\n'));
console.log(`\n== 逐宫主星级交叉验证 ==  盘PASS=${palacePass}  盘FAIL=${palaceFail}  合计=${cases.length}  宫位比对=${cases.length * 12}`);
console.log('注：renhuai-lib 封装 iztro（同源），本项验证封装无损，非独立算法验证。');
