/**
 * M2.1 时间校正自动化测试
 *
 * 关键要求：必须验证「最终实际传给排盘引擎的参数」，而非仅测试换算函数。
 * 做法：直接调用 buildChartFacts（唯一排盘入口），断言其 timeCalibration 与出盘结果。
 */
import { calibrateTime } from '../src/time/calibrate';
import { buildChartFacts } from '../src/facts/build_facts';

const B = ['子','丑','寅','卯','辰','巳','午','未','申','酉','戌','亥'];
let pass = 0, fail = 0;
const results: { name: string; ok: boolean; detail: string }[] = [];

function check(name: string, cond: boolean, detail: string) {
  if (cond) { pass++; results.push({ name, ok: true, detail }); }
  else { fail++; results.push({ name, ok: false, detail }); }
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}\n      ${detail}`);
}

const mingBranchOf = (f: any) => f.palaces.find((p: any) => p.isMingGong).branch;

// ─── T1 早子时 00:00 ─────────────────────────────────────────
{
  const cal = calibrateTime({ year: 1990, month: 5, day: 15, clockHour: 0, clockMinute: 0 });
  const f: any = buildChartFacts({ year: 1990, month: 5, day: 15, clockHour: 0, gender: 'male' });
  check('T1 早子时 00:00 → 子支(0)且不跨日',
    cal.branch === 0 && cal.dayOffset === 0 && f.input.birthHourBranch === 0 && cal.lateZi === false,
    `branch=${cal.branch}(${B[cal.branch]}) dayOffset=${cal.dayOffset} lateZi=${cal.lateZi} 实际引擎hour=${f.input.birthHourBranch} 命宫=${B[mingBranchOf(f)]}`);
}

// ─── T2 晚子时 23:00 ─────────────────────────────────────────
{
  const cal = calibrateTime({ year: 1990, month: 5, day: 15, clockHour: 23, clockMinute: 0 });
  const f: any = buildChartFacts({ year: 1990, month: 5, day: 15, clockHour: 23, gender: 'male' });
  const eff = cal.effectiveDate;
  check('T2 晚子时 23:00 → 子支 + 跨日 next-day',
    cal.branch === 0 && cal.lateZi === true && cal.dayOffset === 1
      && eff.day === 16 && eff.month === 5,
    `branch=${cal.branch}(${B[cal.branch]}) lateZi=${cal.lateZi} dayOffset=${cal.dayOffset} 排盘日=${eff.year}-${eff.month}-${eff.day} 实际引擎hour=${f.input.birthHourBranch}`);
}

// ─── T3 23:59 仍属晚子时 ─────────────────────────────────────
{
  const cal = calibrateTime({ year: 1990, month: 5, day: 15, clockHour: 23, clockMinute: 59 });
  check('T3 23:59 晚子时边界',
    cal.branch === 0 && cal.lateZi === true && cal.dayOffset === 1,
    `branch=${cal.branch} lateZi=${cal.lateZi} dayOffset=${cal.dayOffset} trueSolar=${cal.trueSolarClock}`);
}

// ─── T4 01:00 丑时起点 ──────────────────────────────────────
{
  const cal = calibrateTime({ year: 1990, month: 5, day: 15, clockHour: 1, clockMinute: 0 });
  check('T4 01:00 → 丑支(1)，不跨日',
    cal.branch === 1 && cal.dayOffset === 0 && cal.lateZi === false,
    `branch=${cal.branch}(${B[cal.branch]}) dayOffset=${cal.dayOffset}`);
}

// ─── T5 00:59 仍早子时 vs 01:00 丑时 ────────────────────────
{
  const a = calibrateTime({ year: 1990, month: 5, day: 15, clockHour: 0, clockMinute: 59 });
  const b = calibrateTime({ year: 1990, month: 5, day: 15, clockHour: 1, clockMinute: 0 });
  check('T5 00:59(子) vs 01:00(丑) 时辰边界切换',
    a.branch === 0 && b.branch === 1,
    `00:59→${B[a.branch]} / 01:00→${B[b.branch]}`);
}

// ─── T6 03:00 寅时起点 ──────────────────────────────────────
{
  const a = calibrateTime({ year: 1990, month: 5, day: 15, clockHour: 2, clockMinute: 59 });
  const b = calibrateTime({ year: 1990, month: 5, day: 15, clockHour: 3, clockMinute: 0 });
  check('T6 02:59(丑) vs 03:00(寅) 边界',
    a.branch === 1 && b.branch === 2,
    `02:59→${B[a.branch]} / 03:00→${B[b.branch]}`);
}

// ─── T7 经度导致跨时辰（乌鲁木齐 87.6°E vs 北京 116.4°E）────
{
  // 东经每度 4 分钟；乌鲁木齐比 120° 慢 129.6 分钟
  const xj = calibrateTime({ year: 1990, month: 5, day: 15, clockHour: 1, clockMinute: 0, longitude: 87.6 });
  const bj = calibrateTime({ year: 1990, month: 5, day: 15, clockHour: 1, clockMinute: 0, longitude: 116.4 });
  check('T7 经度差异导致跨时辰/跨日',
    xj.corrected && xj.normalizedCheck !== false && xj.branch !== bj.branch,
    `乌鲁木齐01:00→${B[xj.branch]}(校正${xj.totalCorrectionMinutes.toFixed(1)}分,dayOff=${xj.dayOffset}) / 北京01:00→${B[bj.branch]}(校正${bj.totalCorrectionMinutes.toFixed(1)}分)`);
}

// ─── T8 未提供经度 → 不得宣称已校正 ─────────────────────────
{
  const cal = calibrateTime({ year: 1990, month: 5, day: 15, clockHour: 10 });
  const f: any = buildChartFacts({ year: 1990, month: 5, day: 15, clockHour: 10, gender: 'male' });
  check('T8 无经度 → corrected=false / CLOCK_ONLY 且明确标注',
    cal.corrected === false && cal.status === 'CLOCK_ONLY'
      && f.input.timeCalibration.corrected === false
      && cal.note.includes('未提供经度'),
    `status=${cal.status} corrected=${cal.corrected} note="${cal.note}"`);
}

// ─── T9 夏令时历史日期（1988-06-15 处于 DST）─────────────────
{
  const cal = calibrateTime({ year: 1988, month: 6, day: 15, clockHour: 10 });
  check('T9 1988-06-15 识别为夏令时且只提示不自动减 1 小时',
    cal.dst.inDST === true && cal.totalCorrectionMinutes === 0 && cal.note.includes('夏令时'),
    `inDST=${cal.dst.inDST} range=${JSON.stringify(cal.dst.range)} 校正=${cal.totalCorrectionMinutes}分(应为0，不减1小时)`);
}

// ─── T10 非夏令时年份（1995）─────────────────────────────────
{
  const cal = calibrateTime({ year: 1995, month: 6, day: 15, clockHour: 10 });
  check('T10 1995-06-15 不在中国夏令时表内',
    cal.dst.inDST === false,
    `inDST=${cal.dst.inDST}`);
}

// ─── T11 真太阳时导致跨日（西经/极西经度 + 早子时）───────────
{
  // 乌鲁木齐 00:30 + 校正 -129.6分 ≈ 前一日 22:19 → 跨回前一日
  const cal = calibrateTime({ year: 1990, month: 5, day: 15, clockHour: 0, clockMinute: 30, longitude: 87.6 });
  check('T11 真太阳时跨日（00:30 乌鲁木齐 → 前一日 22 时许）',
    cal.corrected === true && cal.dayOffset === -1 && cal.branch === 11,
    `校正=${cal.totalCorrectionMinutes.toFixed(1)}分 真太阳时=${cal.trueSolarClock} dayOffset=${cal.dayOffset} branch=${cal.branch}(${B[cal.branch]})`);
}

// ─── T12 引擎参数确实随校正变化（非同值假通过）───────────────
{
  const noLong: any = buildChartFacts({ year: 1990, month: 5, day: 15, clockHour: 1, gender: 'male' });
  const withLong: any = buildChartFacts({ year: 1990, month: 5, day: 15, clockHour: 1, gender: 'male', longitude: 87.6 });
  const changed = noLong.input.birthHourBranch !== withLong.input.birthHourBranch
    || mingBranchOf(noLong) !== mingBranchOf(withLong);
  check('T12 经度校正真实改变引擎参数（非假通过）',
    changed,
    `无经度hour=${noLong.input.birthHourBranch}命宫=${B[mingBranchOf(noLong)]} / 有经度hour=${withLong.input.birthHourBranch}命宫=${B[mingBranchOf(withLong)]}`);
}

// ─── T13 分钟级时间传入 ─────────────────────────────────────
{
  const a = calibrateTime({ year: 1990, month: 5, day: 15, clockHour: 10, clockMinute: 30 });
  const b = calibrateTime({ year: 1990, month: 5, day: 15, clockHour: 10, clockMinute: 30, longitude: 120 });
  check('T13 分钟级输入被采纳（120°E 时经度差 0，均时差改变读数）',
    a.input.clockMinute === 30 && Math.abs(b.equationOfTimeMinutes) > 0,
    `分钟=${a.input.clockMinute} 120°经度差=${b.longitudeCorrectionMinutes} 均时差=${b.equationOfTimeMinutes.toFixed(2)}分`);
}

// ─── T14 晚子时规则可切换（current-day）─────────────────────
{
  const nd = calibrateTime({ year: 1990, month: 5, day: 15, clockHour: 23, lateZishi: 'next-day' });
  const cd = calibrateTime({ year: 1990, month: 5, day: 15, clockHour: 23, lateZishi: 'current-day' });
  check('T14 晚子时规则 next-day vs current-day 可区分',
    nd.dayOffset === 1 && cd.dayOffset === 0,
    `next-day dayOffset=${nd.dayOffset} / current-day dayOffset=${cd.dayOffset}`);
}

// ─── T15 时辰边界风险提示 ───────────────────────────────────
{
  const cal = calibrateTime({ year: 1990, month: 5, day: 15, clockHour: 12, clockMinute: 58, longitude: 120 });
  check('T15 距边界 ≤5 分钟给出风险提示',
    cal.boundary.nearBoundary === true,
    `nearBoundary=${cal.boundary.nearBoundary} dist=${cal.boundary.minutesToBoundary} 邻支=${B[cal.boundary.adjacentBranch ?? 0]}`);
}

console.log(`\n═══ 时间校正测试：PASS=${pass} FAIL=${fail} ═══`);
import { writeFileSync } from 'fs';
writeFileSync('/tmp/test_time_results.json', JSON.stringify({ pass, fail, results }, null, 2));
process.exit(fail === 0 ? 0 : 1);
