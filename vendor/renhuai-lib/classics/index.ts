/**
 * 古籍原典查询库 — 入口（公开副本版）
 *
 * ⚠️ 与上游差异说明：
 *   上游 Renhuai123/ziwei-doushu 在本目录 data/ 下打包了三部明代公版典籍
 *   《骨髓赋》《紫微斗数全集》《紫微斗数全书》的摘录文本（合计约 4,100 汉字）。
 *
 *   本公开副本已移除 data/ 目录，原因：
 *     1. 本项目排盘与分析代码完全不依赖该数据，删除不影响任何功能；
 *     2. 避免在公开仓库中承载未经逐字溯源的典籍正文。
 *
 *   如需使用古籍检索功能，请自行从上游仓库
 *   https://github.com/Renhuai123/ziwei-doushu 取得 data/ 目录并放回原位置。
 *   上游以 MIT 许可发布代码，古籍本身属公版（明代刊本）。
 *
 * 本文件保留上游的查询 API 签名，以便放回 data/ 后无需修改调用方。
 */

import type { Book, Paragraph, SearchHit } from './types';

/** 所有已收录古籍（公开副本默认不含数据） */
export const ALL_BOOKS: Book[] = [];

/** 总段落数 */
export const TOTAL_PARAGRAPHS = 0;

/** 古籍数据是否已就位 */
export const CLASSICS_DATA_AVAILABLE = false;

/** 按 slug 取书 */
export function getBookBySlug(_slug: string): Book | null {
  return null;
}

/** 按章节序号取章节 */
export function getChapter(_bookSlug: string, _chapterIdx: number) {
  return null;
}

/** 按段落 id 取段落 */
export function getParagraphById(_id: string) {
  return null;
}

/**
 * 全文搜索
 *
 * 古籍数据未随公开副本分发，此处返回空集。
 * 放回 data/ 目录后请恢复上游实现。
 */
export function searchClassics(_query: string, _limit = 30): SearchHit[] {
  return [];
}

export type { Book, Chapter, Paragraph, SearchHit } from './types';
