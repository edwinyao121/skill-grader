/**
 * 历史模块入口
 */

export { HistoryStore } from './store.js';
export { diffResults } from './diff.js';
export type { DiffResult, CaseChange, SummaryChange } from './diff.js';
export { CacheManager, buildCacheKey } from './cache.js';
