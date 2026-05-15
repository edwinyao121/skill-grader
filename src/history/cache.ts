/**
 * 缓存模块
 * 基于 docs/spec/scoring.md 4.2-4.3 节
 *
 * cache key 覆盖：
 * - skillMdHash, filesHash
 * - configHash, suiteHash
 * - workspaceFixtureHash
 * - rubricsHash
 * - toolVersion, opencodeVersion
 * - runnerConfigHash, scoringStrategyHash
 */

import { readFileSync, writeFileSync, existsSync } from 'fs';
import { resolve } from 'path';
import { createHash } from 'crypto';
import type { CacheKey, EvalResult } from '../core/types.js';

// 缓存条目
interface CacheEntry {
  key: CacheKey;
  keyHash: string;
  result: EvalResult;
  timestamp: string;
}

// 缓存文件结构
interface CacheFile {
  version: number;
  entries: Record<string, CacheEntry>;
}

/**
 * 缓存管理器
 */
export class CacheManager {
  private cachePath: string;
  private cache: CacheFile;

  constructor(cachePath?: string) {
    this.cachePath = cachePath || resolve(process.cwd(), '.eval-cache.json');
    this.cache = this.loadCacheFile();
  }

  /**
   * 加载缓存文件
   */
  private loadCacheFile(): CacheFile {
    if (!existsSync(this.cachePath)) {
      return { version: 1, entries: {} };
    }

    try {
      const content = readFileSync(this.cachePath, 'utf-8');
      return JSON.parse(content) as CacheFile;
    } catch {
      return { version: 1, entries: {} };
    }
  }

  /**
   * 保存缓存文件
   */
  private saveCacheFile(): void {
    writeFileSync(this.cachePath, JSON.stringify(this.cache, null, 2), 'utf-8');
  }

  /**
   * 计算 cache key 的 hash
   */
  hashKey(key: CacheKey): string {
    const sortedKey = Object.keys(key)
      .sort()
      .map(k => `${k}:${(key as unknown as Record<string, string>)[k]}`)
      .join('|');

    return createHash('sha256').update(sortedKey).digest('hex');
  }

  /**
   * 查找缓存
   * @returns 缓存的 EvalResult，未命中返回 null
   */
  get(key: CacheKey): EvalResult | null {
    const keyHash = this.hashKey(key);
    const entry = this.cache.entries[keyHash];

    if (!entry) {
      return null;
    }

    // 验证 key 完全匹配（防止 hash 碰撞）
    const keyStr = JSON.stringify(key);
    const entryKeyStr = JSON.stringify(entry.key);
    if (keyStr !== entryKeyStr) {
      return null;
    }

    return entry.result;
  }

  /**
   * 写入缓存
   * 执行错误不写入成功缓存
   */
  set(key: CacheKey, result: EvalResult): void {
    // 执行错误不写入成功缓存
    if (result.caseResults.some(r => r.triggered === null)) {
      return;
    }

    const keyHash = this.hashKey(key);

    this.cache.entries[keyHash] = {
      key,
      keyHash,
      result,
      timestamp: new Date().toISOString(),
    };

    this.saveCacheFile();
  }

  /**
   * 清除所有缓存
   */
  clear(): void {
    this.cache = { version: 1, entries: {} };
    this.saveCacheFile();
  }

  /**
   * 获取缓存条目数
   */
  size(): number {
    return Object.keys(this.cache.entries).length;
  }
}

/**
 * 从 EvalResult 构建 CacheKey
 */
export function buildCacheKey(
  result: EvalResult,
  extra: {
    workspaceFixtureHash: string;
    rubricsHash: string;
    runnerConfigHash: string;
    scoringStrategyHash: string;
  }
): CacheKey {
  return {
    skillMdHash: result.skillMdHash,
    filesHash: result.filesHash,
    configHash: result.configHash,
    suiteHash: result.suiteHash,
    workspaceFixtureHash: extra.workspaceFixtureHash,
    rubricsHash: extra.rubricsHash,
    toolVersion: result.toolVersion,
    opencodeVersion: result.opencodeVersion,
    runnerConfigHash: extra.runnerConfigHash,
    scoringStrategyHash: extra.scoringStrategyHash,
  };
}
