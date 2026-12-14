/**
 * 全系统唯一时间校正流程（L0）
 *
 * 禁止在别处重复校正。CLI / report.mjs / buildChartFacts 全部经由此模块。
 *
 * 复用 vendor/renhuai-lib 既有成熟模块（不重写）：
 *   true-solar-time.ts  calculateTrueSolarTime / resolveZiweiDayOffset / branchFromSolarMinutes
 *   dst-cn.ts           isChinaDST / chinaDSTRange
 *   clock-adjust.ts     shiftClock / formatClock
 *
 * 校正链：钟表时间 → (夏令时提示) → 地方平太阳时（经度） → 真太阳时（均时差） → 时辰支 + 换日偏移
 *
 * 重要边界：
 *   - 未提供经度 → corrected=false，明确标注「未校正钟表时间」，绝不默认宣称已校正
 *   - 夏令时 → 只提示，不自动减 1 小时（与上游设计一致；用户自行决定报的是哪种读数）
 *   - 真太阳时或晚子时跨日 → 折算 dayOffset，由调用方 shift 日期
 */
import {
  calculateTrueSolarTime,
  resolveZiweiDayOffset,
  shiftGregorianDate,
  formatTrueSolarClock,
  type LateZishiRule,
} from '../../vendor/renhuai-lib/ziwei/true-solar-time';
import { isChinaDST, chinaDSTRange } from '../../vendor/renhuai-lib/ziwei/dst-cn';

export type { LateZishiRule };

export interface TimeInput {
  year: number;
  month: number;
  day: number;
  /** 钟表小时 0-23（出生地当地的钟表读数） */
  clockHour: number;
  /** 钟表分钟 0-59 */
  clockMinute?: number;
  /** 出生地经度（东经为正）。不提供 = 不做真太阳时校正 */
  longitude?: number;
  /** 钟表时间所在时区标准偏移（分钟，东正西负）。默认 480 = 北京时间 UTC+8 */
  utcOffsetMinutes?: number;
  /** 晚子时流派规则，默认 next-day（视为次日） */
  lateZishi?: LateZishiRule;
}

export interface TimeCalibration {
  /** 是否真正做了真太阳时校正（有经度才为 true） */
  corrected: boolean;
  /** 校正状态标签，供报告直接引用 */
  status: 'TRUE_SOLAR' | 'CLOCK_ONLY';
  /** 人读说明 */
  note: string;

  input: {
    solarDate: { year: number; month: number; day: number };
    clockHour: number;
    clockMinute: number;
    longitude?: number;
    utcOffsetMinutes: number;
  };

  /** 经度时差（分钟） */
  longitudeCorrectionMinutes: number;
  /** 均时差（分钟） */
  equationOfTimeMinutes: number;
  totalCorrectionMinutes: number;

  /** 真太阳时读数 */
  trueSolarClock: string;
  /** 校正后实际排盘所用日期（可能已因跨日变化） */
  effectiveDate: { year: number; month: number; day: number };
  /** 相对输入日的天数偏移 */
  dayOffset: number;
  /** 校正后的时辰支索引 0-11 */
  branch: number;
  /** 是否落入晚子时（23:00-23:59） */
  lateZi: boolean;

  /** 夏令时提示（只提示，不自动调整） */
  dst: { inDST: boolean; range: { start: string; end: string } | null };

  /** 时辰边界风险：距离边界 <= 5 分钟时给出相邻候选支 */
  boundary: { nearBoundary: boolean; minutesToBoundary: number | null; adjacentBranch: number | null };

  lateZishiRule: LateZishiRule;
}

const B_NAME = ['子','丑','寅','卯','辰','巳','午','未','申','酉','戌','亥'];

/** 每个时辰支的起始分钟（以 00:00 为 0；子时跨日由 23:00-24:00 与 00:00-01:00 两段构成） */
function boundaryDistance(normalizedMinutes: number): { dist: number; adjacent: number } {
  // 时辰边界：01:00,03:00,...,23:00 以及 00:00
  const edges = [0, 60, 180, 300, 420, 540, 660, 780, 900, 1020, 1140, 1260, 1380, 1440];
  let best = Infinity, bestEdge = 0;
  for (const e of edges) {
    const d = Math.abs(normalizedMinutes - e);
    if (d < best) { best = d; bestEdge = e; }
  }
  // 相邻支：跨过该边界时落到哪个支
  const nextMinutes = (bestEdge + 1) % 1440;
  const adj = nextMinutes >= 1380 || nextMinutes < 60 ? 0 : Math.floor((nextMinutes - 60) / 120) + 1;
  return { dist: best, adjacent: adj };
}

/**
 * 全系统唯一时间校正入口。
 * 返回确定性结果；不做任何隐式假设。
 */
export function calibrateTime(input: TimeInput): TimeCalibration {
  const clockMinute = input.clockMinute ?? 0;
  const utcOffsetMinutes = input.utcOffsetMinutes ?? 480;
  const lateZishiRule: LateZishiRule = input.lateZishi ?? 'next-day';
  const hasLongitude = input.longitude !== undefined && Number.isFinite(input.longitude);

  const solar = calculateTrueSolarTime({
    year: input.year, month: input.month, day: input.day,
    clockHour: input.clockHour, clockMinute,
    longitude: hasLongitude ? input.longitude : undefined,
    utcOffsetMinutes,
  });

  const dayOffset = resolveZiweiDayOffset(solar, lateZishiRule);
  const effectiveDate = shiftGregorianDate({ year: input.year, month: input.month, day: input.day }, dayOffset);
  const lateZi = solar.branch === 0 && solar.normalizedMinutes >= 1380;

  const bd = boundaryDistance(solar.normalizedMinutes);
  const nearBoundary = bd.dist <= 5;

  const inDST = isChinaDST(input.year, input.month, input.day);
  const dstRange = inDST ? chinaDSTRange(input.year) : null;

  const parts: string[] = [];
  if (!hasLongitude) {
    parts.push('未提供经度 → 未做真太阳时校正，直接采用钟表时间');
  } else {
    parts.push(`经度 ${input.longitude}° → 经度时差 ${solar.longitudeCorrectionMinutes.toFixed(1)} 分`);
    parts.push(`均时差 ${solar.equationOfTimeMinutes.toFixed(1)} 分`);
    parts.push(`合计 ${solar.totalCorrectionMinutes.toFixed(1)} 分 → 真太阳时 ${formatTrueSolarClock(solar)}`);
  }
  if (dayOffset !== 0) parts.push(`跨日 ${dayOffset > 0 ? '+' : ''}${dayOffset} 天 → 排盘日 ${effectiveDate.year}-${effectiveDate.month}-${effectiveDate.day}`);
  if (lateZi) parts.push(`晚子时（23:00-23:59），按 ${lateZishiRule} 规则处理`);
  if (inDST) parts.push(`⚠ 该日处于中国夏令时期间（${dstRange?.start} 至 ${dstRange?.end}），未自动减 1 小时，请确认所报为夏令时读数还是已换算标准时`);
  if (nearBoundary) parts.push(`⚠ 距时辰边界仅 ${bd.dist.toFixed(1)} 分钟，边界敏感，建议同时核对 ${B_NAME[bd.adjacent]}时候选盘`);

  return {
    corrected: hasLongitude,
    status: hasLongitude ? 'TRUE_SOLAR' : 'CLOCK_ONLY',
    note: parts.join('；'),
    input: {
      solarDate: { year: input.year, month: input.month, day: input.day },
      clockHour: input.clockHour, clockMinute,
      longitude: input.longitude, utcOffsetMinutes,
    },
    longitudeCorrectionMinutes: solar.longitudeCorrectionMinutes,
    equationOfTimeMinutes: solar.equationOfTimeMinutes,
    totalCorrectionMinutes: solar.totalCorrectionMinutes,
    trueSolarClock: formatTrueSolarClock(solar),
    effectiveDate,
    dayOffset,
    branch: solar.branch,
    lateZi,
    dst: { inDST, range: dstRange },
    boundary: {
      nearBoundary,
      minutesToBoundary: nearBoundary ? bd.dist : null,
      adjacentBranch: nearBoundary ? bd.adjacent : null,
    },
    lateZishiRule,
  };
}

/** 钟表小时 → 时辰支（不做真太阳时校正时使用；23 点归晚子时支 0） */
export function clockHourToBranch(clockHour: number): { branch: number; lateZi: boolean } {
  const h = ((clockHour % 24) + 24) % 24;
  if (h === 23) return { branch: 0, lateZi: true };
  return { branch: Math.floor((h + 1) / 2) % 12, lateZi: false };
}
