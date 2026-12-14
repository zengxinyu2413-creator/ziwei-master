/**
 * L1 → L2：唯一排盘主引擎（renhuai-lib generateChart，底层 iztro 2.6.5）
 *           → 标准化命盘事实层（Standard Chart Facts）。
 *
 * 设计原则（ARCHITECTURE_FROZEN）：
 *   1. 唯一正式排盘口径：本文件是全系统唯一调用 generateChart 的地方。
 *   2. AI 不计算星曜位置/宫位关系/四化 —— 全部由本层程序生成。
 *   3. 借星必须区分「实际安星」与「解释性借曜」：空宫只做标记 + 引用对宫实际主星，
 *      不改变真实星曜分布。
 *
 * 口径来源：CALIBER = 'renhuai-mainline-v3.1'（倪海厦《天纪》体系 / 斗数全书亮度 /
 *          月中分界闰月 / 真太阳时 + 晚子时次日）。详见 caliber_profile.json。
 */
import { generateChart } from '../../vendor/renhuai-lib/ziwei/algorithm';
import { schoolStarBrightness } from '../../vendor/renhuai-lib/ziwei/school-data';
import { SI_HUA_TABLE, STEMS, BRANCHES } from '../../vendor/renhuai-lib/ziwei/constants';
import { calibrateTime, type LateZishiRule, type TimeCalibration } from '../time/calibrate';
import type { ZiweiChart, Palace, Star } from '../../vendor/renhuai-lib/ziwei/types';

export const CALIBER_ID = 'renhuai-mainline-v3.1';
export const ENGINE_VERSION = 'renhuai-ziwei@5f124e8 / iztro@2.6.5';
export const BRIGHTNESS_SCHOOL = 'QS'; // 《斗数全书》派 —— 主流排盘默认口径

const P_NAME = ['甲','乙','丙','丁','戊','己','庚','辛','壬','癸'];
const B_NAME = ['子','丑','寅','卯','辰','巳','午','未','申','酉','戌','亥'];

/** 三方四正：本宫 / 对宫 / 三合两位（地支索引 0=子） */
export function surpalaces(branch: number) {
  return {
    self: branch,
    opposite: (branch + 6) % 12,
    trine1: (branch + 4) % 12,
    trine2: (branch + 8) % 12,
  };
}

/** 夹宫：左右各一位 */
export function flanking(branch: number) {
  return { prev: (branch + 11) % 12, next: (branch + 1) % 12 };
}

export interface StarFact {
  name: string;
  type: 'major' | 'minor' | 'lucky' | 'sha';
  brightnessRaw?: string;      // 《斗数全书》派亮度（庙/旺/得/利/平/不/陷/闲）
  brightnessZZ?: string;       // 中州派亮度（5 档）—— 研究对照用，不参与正式口径
  sihua?: '禄' | '权' | '科' | '忌';
  selfSihua?: Array<{ siHua: string; starName: string }>;
}

export interface PalaceFact {
  index: number;              // 0-11，子=0
  palaceId: string;           // 固定宫位 ID：命宫/兄弟/夫妻/子女/财帛/疾厄/迁移/仆役/官禄/田宅/福德/父母
  name: string;
  branch: number;
  branchName: string;
  stem: number;
  stemName: string;
  stars: StarFact[];
  majorStars: string[];
  luckyStars: string[];
  shaStars: string[];
  minorStars: string[];
  /** 空宫（无主星）—— 只做标记，借星见 borrowedFrom / borrowedMajorStars */
  isEmpty: boolean;
  borrowedFromBranch?: number;
  borrowedFromName?: string;
  borrowedMajorStars?: string[];
  /** 三方四正（地支索引 → 宫位名） */
  sanfang: {
    opposite: string;
    trine1: string;
    trine2: string;
    branches: number[];
  };
  /** 夹宫（地支索引 → 宫位名） */
  jia: { prev: string; next: string; prevBranch: number; nextBranch: number };
  isMingGong: boolean;
  isShenGong: boolean;
  daxianAge?: [number, number];
}

export interface ChartFacts {
  schema: 'ziwei-master/facts@1.0';
  caliberId: string;
  engine: string;
  input: {
    solar: { year: number; month: number; day: number };
    birthHourBranch: number;
    birthHourName: string;
    gender: 'male' | 'female';
    longitude?: number;
    /** L0 唯一时间校正的完整结果（可追溯） */
    timeCalibration: TimeCalibration;
  };
  lunar: {
    year: number; month: number; day: number;
    isLeapMonth: boolean;
    yearStem: number; yearBranch: number;
    yearGanZhi: string;
    fourPillars?: string[];
  };
  mingGongBranch: number;
  mingGongName: string;
  shenGongBranch: number;
  shenGongName: string;
  wuxingJu: string;
  ziweiPos: number;
  birthSihua: { stem: string; lu: string; quan: string; ke: string; ji: string };
  palaces: PalaceFact[];
  sanfangMatrix: Record<string, string[]>;
  daxian: Array<{ index: number; startAge: number; endAge: number; palaceName: string; palaceBranch: number; stemName?: string; sihua?: Record<string, string> }>;
  /** 十六宫关键映射：本命十二宫 */
  palaceIndexByName: Record<string, number>;
}

const PALACE_ORDER = ['命宫','兄弟','夫妻','子女','财帛','疾厄','迁移','仆役','官禄','田宅','福德','父母'];

function toStarFact(s: Star, branch: number): StarFact {
  return {
    name: s.name,
    type: s.type as StarFact['type'],
    brightnessRaw: s.brightnessRaw as string | undefined,
    brightnessZZ: schoolStarBrightness(s.name, branch, 'ZZ') ?? undefined,
    sihua: s.siHua as StarFact['sihua'],
  };
}

function pickType(stars: StarFact[], t: StarFact['type']) {
  return stars.filter(s => s.type === t).map(s => s.name);
}

/**
 * 唯一排盘入口。任何模块不得直接调用 generateChart。
 *
 * 时间处理：只接受「钟表时间」（可选经度），内部调用 src/time/calibrate.ts 唯一校正流程。
 * 不接受「已算好的时辰支」，避免上游各自校正产生口径串味。
 */
export function buildChartFacts(input: {
  year: number; month: number; day: number;
  /** 钟表小时 0-23 */
  clockHour: number;
  /** 钟表分钟 0-59，缺省 0 */
  clockMinute?: number;
  gender: 'male' | 'female';
  longitude?: number;
  utcOffsetMinutes?: number;
  lateZishi?: LateZishiRule;
  leapMonth?: 'split' | 'prev-month' | 'next-month' | 'origin-month';
}): ChartFacts {
  // ── L0 唯一时间校正 ──────────────────────────────────────────
  const cal = calibrateTime({
    year: input.year, month: input.month, day: input.day,
    clockHour: input.clockHour, clockMinute: input.clockMinute ?? 0,
    longitude: input.longitude,
    utcOffsetMinutes: input.utcOffsetMinutes,
    lateZishi: input.lateZishi,
  });
  const birthHourBranch = cal.branch;

  const chart: ZiweiChart = generateChart(
    {
      year: cal.effectiveDate.year, month: cal.effectiveDate.month, day: cal.effectiveDate.day,
      hour: birthHourBranch, gender: input.gender,
    },
    { leapMonth: input.leapMonth ?? 'split' },
  );

  const palaceByBranch = new Map<number, Palace>();
  for (const p of chart.palaces) palaceByBranch.set(p.branch, p);

  const palaces: PalaceFact[] = chart.palaces.map(p => {
    const stars = p.stars.map(s => toStarFact(s, p.branch));
    const sf = surpalaces(p.branch);
    const jf = flanking(p.branch);
    const opposite = palaceByBranch.get(sf.opposite);
    return {
      index: p.branch,
      palaceId: PALACE_ORDER[p.name as keyof typeof PALACE_ORDER] ?? p.name,
      name: p.name,
      branch: p.branch,
      branchName: B_NAME[p.branch],
      stem: p.stem,
      stemName: P_NAME[p.stem],
      stars,
      majorStars: pickType(stars, 'major'),
      luckyStars: pickType(stars, 'lucky'),
      shaStars: pickType(stars, 'sha'),
      minorStars: pickType(stars, 'minor'),
      isEmpty: p.isEmpty ?? (pickType(stars, 'major').length === 0),
      borrowedFromBranch: p.isEmpty ? sf.opposite : undefined,
      borrowedFromName: p.isEmpty ? opposite?.name : undefined,
      borrowedMajorStars: p.isEmpty
        ? (opposite?.stars ?? []).filter((s: Star) => s.type === 'major').map((s: Star) => s.name)
        : undefined,
      sanfang: {
        opposite: opposite?.name ?? '',
        trine1: palaceByBranch.get(sf.trine1)?.name ?? '',
        trine2: palaceByBranch.get(sf.trine2)?.name ?? '',
        branches: [sf.self, sf.opposite, sf.trine1, sf.trine2],
      },
      jia: {
        prev: palaceByBranch.get(jf.prev)?.name ?? '',
        next: palaceByBranch.get(jf.next)?.name ?? '',
        prevBranch: jf.prev,
        nextBranch: jf.next,
      },
      isMingGong: p.branch === chart.mingGongBranch,
      isShenGong: p.branch === chart.shenGongBranch,
      daxianAge: p.daXianAge as [number, number] | undefined,
    };
  });

  // 三方四正矩阵（宫位名 → 实际落宫星曜，非借星）
  const sanfangMatrix: Record<string, string[]> = {};
  for (const p of palaces) {
    const branches = p.sanfang.branches;
    sanfangMatrix[p.name] = branches.flatMap(b => {
      const pal = palaceByBranch.get(b);
      return (pal?.stars ?? []).filter((s: Star) => s.type === 'major').map((s: Star) => `${s.name}@${pal!.name}`);
    });
  }

  const stem = chart.lunarInfo.yearStem;
  const sihuaRow = SI_HUA_TABLE[stem];

  const facts: ChartFacts = {
    schema: 'ziwei-master/facts@1.0',
    caliberId: CALIBER_ID,
    engine: ENGINE_VERSION,
    input: {
      solar: { year: input.year, month: input.month, day: input.day },
      birthHourBranch,
      birthHourName: B_NAME[birthHourBranch],
      gender: input.gender,
      longitude: input.longitude,
      timeCalibration: cal,
    },
    lunar: {
      year: chart.lunarInfo.lunarYear,
      month: chart.lunarInfo.lunarMonth,
      day: chart.lunarInfo.lunarDay,
      isLeapMonth: chart.lunarInfo.isLeapMonth,
      yearStem: stem,
      yearBranch: chart.lunarInfo.yearBranch,
      yearGanZhi: `${P_NAME[stem]}${B_NAME[chart.lunarInfo.yearBranch]}`,
      fourPillars: chart.lunarInfo.fourPillars,
    },
    mingGongBranch: chart.mingGongBranch,
    mingGongName: `命宫@${B_NAME[chart.mingGongBranch]}`,
    shenGongBranch: chart.shenGongBranch,
    shenGongName: `身宫@${B_NAME[chart.shenGongBranch]}`,
    wuxingJu: chart.wuxingJuName,
    ziweiPos: chart.ziweiPos,
    birthSihua: { stem: P_NAME[stem], lu: sihuaRow[0], quan: sihuaRow[1], ke: sihuaRow[2], ji: sihuaRow[3] },
    palaces,
    sanfangMatrix,
    daxian: chart.daXians.map((d, i) => ({
      index: i,
      startAge: d.startAge,
      endAge: d.endAge,
      palaceName: d.palaceName,
      palaceBranch: d.palaceBranch,
      stemName: d.stemName,
      sihua: d.siHua ? { lu: d.siHua.lu, quan: d.siHua.quan, ke: d.siHua.ke, ji: d.siHua.ji } : undefined,
    })),
    palaceIndexByName: Object.fromEntries(palaces.map(p => [p.name, p.index])),
  };
  return facts;
}

/** 由命盘事实反查某宫的三方四正宫位对象 */
export function sanfangPalaces(facts: ChartFacts, palaceName: string): PalaceFact[] {
  const p = facts.palaces.find(x => x.name === palaceName);
  if (!p) throw new Error(`no palace ${palaceName}`);
  return p.sanfang.branches.map(b => facts.palaces.find(x => x.branch === b)!);
}

/** 四化落宫反查：某四化星落在哪个宫 */
export function locateStar(facts: ChartFacts, starName: string): PalaceFact[] {
  return facts.palaces.filter(p => p.stars.some(s => s.name === starName));
}
