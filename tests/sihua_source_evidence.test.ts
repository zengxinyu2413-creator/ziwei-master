/**
 * 四化证据测试 — 双模式
 *
 * ══ 模式一：PUBLIC_OFFLINE_TEST（默认） ══
 *   不依赖任何私人原典文件，可在任意新机器上运行。
 *   校验：公开数据结构完整性、来源元数据自洽性、天干/四化覆盖度、
 *         页码字段合法、私有正文未被误提交。
 *   原典正文核验一律标记 SKIPPED — 绝不假装通过。
 *
 * ══ 模式二：PRIVATE_ORIGINAL_AUDIT（需本人本地原典） ══
 *   启用条件：设置环境变量 ZIWEI_ORIGINALS_DIR 指向原典目录，
 *             且目录内存在深造讲义 DOCX。
 *   执行：重建页码索引 → 逐条比对原典正文偏移 → 输出通过/失败。
 *   原典正文不会写入公开日志（只输出页码与判定）。
 *
 * 用法：
 *   npx tsx tests/sihua_source_evidence.test.ts            # 离线模式
 *   ZIWEI_ORIGINALS_DIR=/path/to/originals \
 *     npx tsx tests/sihua_source_evidence.test.ts          # 原典审计模式
 *
 * 退出码：离线模式恒为 0（除非数据结构损坏）；审计模式有失败则为 1。
 */
import { readFileSync, existsSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';

const ROOT = resolve(import.meta.dirname, '..');
let pass = 0, fail = 0, skip = 0;

const ok = (n: string, c: boolean, d = '') => {
  c ? (pass++, console.log(`PASS  ${n}${d ? '\n      ' + d : ''}`))
    : (fail++, console.log(`FAIL  ${n}${d ? '\n      ' + d : ''}`));
};
const skipped = (n: string, why: string) => {
  skip++;
  console.log(`SKIP  ${n}\n      NOT_VERIFIED: ${why}`);
};

const candPath = join(ROOT, 'data/sihua_zhongzhou_candidates.json');
if (!existsSync(candPath)) {
  console.log(`FATAL 找不到公开四化表：${candPath}`);
  process.exit(1);
}
const cand = JSON.parse(readFileSync(candPath, 'utf8'));

const STEMS = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'];
const HUAS = ['化禄', '化权', '化科', '化忌'];

// ─────────────────────────────────────────────────────────────
// 原典是否可用
// ─────────────────────────────────────────────────────────────
const ORIG_DIR = process.env.ZIWEI_ORIGINALS_DIR || '';
const DOCX = process.env.ZIWEI_DOCX
  || (ORIG_DIR ? join(ORIG_DIR, '王亭之-中州派紫微斗数深造讲义（全）.docx') : '');
const HAS_ORIGINAL = !!DOCX && existsSync(DOCX);
const MODE = HAS_ORIGINAL ? 'PRIVATE_ORIGINAL_AUDIT' : 'PUBLIC_OFFLINE_TEST';

console.log(`\n══ 模式：${MODE} ══`);
if (!HAS_ORIGINAL) {
  console.log('   未检测到本地原典 → 原典正文核验将标记 SKIPPED（NOT_VERIFIED）');
  console.log('   如需完整核验：ZIWEI_ORIGINALS_DIR=/你的/原典目录 npx tsx tests/sihua_source_evidence.test.ts');
}

// ═════════════════════════════════════════════════════════════
// 第一部分：公开数据结构（两模式均执行）
// ═════════════════════════════════════════════════════════════
console.log('\n═══ 一、四化表结构完整性（公开可验证）═══');

const tbl = cand.sihua_table || {};
let entries = 0, missing: string[] = [];
for (const st of STEMS) {
  if (!tbl[st]) { missing.push(st); continue; }
  for (const h of HUAS) {
    const e = tbl[st][h];
    if (!e || !e.star) { missing.push(`${st}${h}`); continue; }
    entries++;
    ok(`${st}${h}=${e.star}`,
      typeof e.star === 'string' && e.star.length > 0
        && Number.isInteger(e.page) && e.page > 0 && e.page <= 700,
      `页${e.page} 类型${e.type || '未标'}`);
  }
}
ok('十天干×四化 = 40 项齐全', entries === 40 && missing.length === 0,
  missing.length ? `缺失：${missing.join(',')}` : `共 ${entries} 项`);

console.log('\n═══ 二、证据类型合法且可分级 ═══');
const VALID_TYPES = ['A', 'A_CONTEXT', 'B', 'C', 'D'];
const typeCount: Record<string, number> = {};
for (const st of STEMS) {
  for (const h of HUAS) {
    const t = tbl[st]?.[h]?.type;
    if (!t) { ok(`${st}${h} 有证据类型`, false, '缺少 type'); continue; }
    typeCount[t] = (typeCount[t] || 0) + 1;
    ok(`${st}${h} 类型 ${t} 合法`, VALID_TYPES.includes(t));
  }
}
// 仅 A / A_CONTEXT 可进入正式规则
const formal = (typeCount['A'] || 0) + (typeCount['A_CONTEXT'] || 0);
ok('存在可入正式规则的 A 类证据', formal > 0, `A=${typeCount['A'] || 0} A_CONTEXT=${typeCount['A_CONTEXT'] || 0}，不可入规则=${entries - formal}`);

console.log('\n═══ 三、页码元数据可复现定位 ═══');
// 每条证据都应有页码；有 char 偏移的应能与页码索引对齐
const withChar = STEMS.flatMap(st => HUAS.map(h => tbl[st]?.[h]))
  .filter((e: any) => e && Number.isInteger(e.char) && e.char >= 0);
ok('证据项含字符偏移（可复现定位）', withChar.length > 0,
  `${withChar.length}/40 项带 char 偏移`);
ok('页码单调前提：偏移均非负', withChar.every((e: any) => e.char >= 0));

console.log('\n═══ 四、私有正文不得随公开版分发 ═══');
// 公开版必须已剔除全部原典直引正文
const raw = readFileSync(candPath, 'utf8');
for (const forbidden of ['ctx', 'quote', 'raw', 'evidence']) {
  ok(`公开版无 "${forbidden}" 正文字段`,
    !new RegExp(`"${forbidden}"\\s*:`).test(raw));
}
// 最长连续中文串应远小于大段转载阈值
const longest = Math.max(
  0,
  ...(raw.match(/[\u4e00-\u9fff]{8,}/g) || []).map((s: string) => s.length)
);
ok('无大段连续中文（<80 字，排除正文转载）', longest < 80, `最长连续中文 ${longest} 字`);

console.log('\n═══ 五、庚干化科争议已登记而非擅自裁定 ═══');
const dispute = cand.core_dispute || {};
ok('庚干化科争议有登记', !!dispute.issue, dispute.issue || '缺失');
ok('争议状态为待人工裁定', dispute.resolution === 'PENDING_USER_DECISION',
  `resolution=${dispute.resolution}`);
ok('庚干化科双说均已记录（天府 / 左辅右弼）',
  /天府/.test(dispute.summary || '') && /左辅/.test(dispute.summary || ''),
  '不得单方面断言引擎错误');

// ═════════════════════════════════════════════════════════════
// 第二部分：原典正文核验（仅 PRIVATE_ORIGINAL_AUDIT）
// ═════════════════════════════════════════════════════════════
console.log('\n═══ 六、原典正文逐条核验 ═══');

if (!HAS_ORIGINAL) {
  skipped('原典正文偏移比对', '本地无原典 DOCX；设置 ZIWEI_ORIGINALS_DIR 后重跑');
  skipped('页290 两说并存原文复核', '同上');
  skipped('戊/壬化科 A 类条目复核', '同上');
  skipped('「左辅右弼不化科」反例自查', '同上');
} else {
  const pagedTxt = join(tmpdir(), 'zw_audit_corpus.txt');
  const pageIdx = join(tmpdir(), 'zw_audit_pageidx.json');

  console.log('    → 重建页码索引（此步需数秒，不输出正文）');
  execFileSync('python3', [join(ROOT, 'scripts/page_index.py')], {
    stdio: 'pipe',
    env: { ...process.env, ZIWEI_DOCX: DOCX,
           ZIWEI_PAGED_TXT: pagedTxt, ZIWEI_PAGE_INDEX: pageIdx },
  });

  const T = readFileSync(pagedTxt, 'utf8');
  const IDX: [number, number][] = JSON.parse(readFileSync(pageIdx, 'utf8')).index;
  const pg = (o: number) => {
    let lo = 0, hi = IDX.length - 1, ans = IDX[0][1];
    while (lo <= hi) {
      const m = (lo + hi) >> 1;
      if (IDX[m][0] <= o) { ans = IDX[m][1]; lo = m + 1; } else hi = m - 1;
    }
    return ans;
  };

  // 6.1 偏移锚点必须命中原典正文
  let anchorHit = 0, anchorTotal = 0;
  for (const st of STEMS) {
    for (const h of HUAS) {
      const e = tbl[st][h];
      if (!e || !Number.isInteger(e.char) || e.char < 0) continue;
      anchorTotal++;
      const seg = T.slice(Math.max(0, e.char - 12), e.char + 20);
      const hit = seg.includes(`${e.star}(${st}`)
        || seg.includes(`${e.star}(${st === '己' ? '已' : st}`)
        || seg.includes(`${e.star}(${st === '己' ? '巳' : st}`);
      if (hit) anchorHit++;
      ok(`${st}${h}=${e.star} 定位页${e.page}`,
        hit && pg(e.char) === e.page,
        hit ? `偏移+页码一致（页${pg(e.char)}）` : `偏移未命中正文`);
    }
  }
  ok('全部带偏移条目命中率 100%', anchorHit === anchorTotal,
    `${anchorHit}/${anchorTotal}`);

  // 6.2 页290 两说并存
  const p290 = T.indexOf('两说并传');
  ok('页290「两说并传」原文可定位', p290 > 0 && pg(p290) >= 288 && pg(p290) <= 292,
    p290 > 0 ? `实际页码 ${pg(p290)}` : '未找到');

  // 6.3 戊/壬化科 A 类条目
  for (const [st, star, page] of [['戊', '太阳', 286], ['壬', '天府', 292]] as const) {
    const e = tbl[st]['化科'];
    ok(`${st}干化科=${star} 页码 ${page}`,
      e.star === star && e.page === page, `实际 ${e.star} 页${e.page}`);
  }

  // 6.4 反例自查
  ok('原典无「左辅右弼不化科」正面规定 → 标 UNPROVEN 而非 VERIFIED',
    !/左辅[、，]?右弼不化科/.test(T),
    '页290 结论为「两说并传」，不可单方面断言');
}

// ═════════════════════════════════════════════════════════════
console.log(`\n═══ 四化证据测试（${MODE}）：PASS=${pass} FAIL=${fail} SKIP=${skip} ═══`);
if (skip > 0) {
  console.log(`注意：${skip} 项原典正文核验为 NOT_VERIFIED，未通过原典验证。`);
  console.log('      这些项不得在正式报告中表述为「已过原典核验」。');
}
process.exit(fail === 0 ? 0 : 1);
