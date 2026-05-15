/**
 * 缓存测试
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'fs';
import { resolve, join } from 'path';
import { tmpdir } from 'os';
import { CacheManager, buildCacheKey } from '../../../src/history/cache.js';
import type { EvalResult, CacheKey } from '../../../src/core/types.js';

function makeEvalResult(overrides?: Partial<EvalResult>): EvalResult {
  return {
    runId: '20260515-103000-abc123',
    skillName: 'test-skill',
    skillPath: '/path/to/skill',
    timestamp: '2026-05-15T10:30:00Z',
    toolVersion: '0.1.0',
    opencodeVersion: '0.5.0',
    gitCommitHash: null,
    skillMdHash: 'abc123',
    filesHash: 'def456',
    configHash: 'ghi789',
    suiteHash: 'jkl012',
    totalScore: 85,
    passed: true,
    caseResults: [{
      id: 'test-case',
      type: 'explicit',
      shouldTrigger: true,
      triggered: true,
      triggerPassed: true,
      taskPassed: true,
      sideEffectsPassed: true,
      passed: true,
      score: 90,
      checkResults: [],
      scoreResults: [],
      execution: {
        runner: 'opencode',
        runnerMode: 'sdk',
        rawEventFile: '/raw-events.jsonl',
        traceFile: '/trace.json',
        workspaceDir: '/workspace',
        durationMs: 3000,
        timedOut: false,
        tokenUsage: { inputTokens: 50, outputTokens: 100, totalTokens: 150 },
      },
      artifacts: { rootDir: '/workspace', files: [] },
    }],
    summary: {
      totalCases: 1,
      passedCases: 1,
      requiredCases: 1,
      passedRequiredCases: 1,
      truePositive: 1,
      trueNegative: 0,
      falsePositive: 0,
      falseNegative: 0,
      triggerAccuracy: 1,
    },
    durationMs: 5000,
    tokenUsage: { inputTokens: 100, outputTokens: 200, totalTokens: 300 },
    reportFiles: [],
    ...overrides,
  };
}

function makeCacheKey(overrides?: Partial<CacheKey>): CacheKey {
  return {
    skillMdHash: 'abc123',
    filesHash: 'def456',
    configHash: 'ghi789',
    suiteHash: 'jkl012',
    workspaceFixtureHash: 'wsh001',
    rubricsHash: 'rh001',
    toolVersion: '0.1.0',
    opencodeVersion: '0.5.0',
    runnerConfigHash: 'rch001',
    scoringStrategyHash: 'ssh001',
    ...overrides,
  };
}

describe('CacheManager', () => {
  let tmpDir: string;
  let cachePath: string;
  let cache: CacheManager;

  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), 'cache-'));
    cachePath = resolve(tmpDir, '.eval-cache.json');
    cache = new CacheManager(cachePath);
  });

  afterEach(() => {
    rmSync(tmpDir, { recursive: true, force: true });
  });

  describe('get/set', () => {
    it('应缓存并检索结果', () => {
      const key = makeCacheKey();
      const result = makeEvalResult();

      cache.set(key, result);
      const cached = cache.get(key);

      expect(cached).not.toBeNull();
      expect(cached!.runId).toBe(result.runId);
      expect(cached!.totalScore).toBe(result.totalScore);
    });

    it('未命中时返回 null', () => {
      const key = makeCacheKey();
      const cached = cache.get(key);

      expect(cached).toBeNull();
    });

    it('key 不同时未命中', () => {
      const key1 = makeCacheKey({ skillMdHash: 'hash1' });
      const key2 = makeCacheKey({ skillMdHash: 'hash2' });
      const result = makeEvalResult();

      cache.set(key1, result);
      const cached = cache.get(key2);

      expect(cached).toBeNull();
    });

    it('执行错误不写入缓存', () => {
      const key = makeCacheKey();
      const result = makeEvalResult({
        caseResults: [{
          id: 'test-case',
          type: 'explicit',
          shouldTrigger: true,
          triggered: null, // execution error
          triggerPassed: false,
          taskPassed: null,
          sideEffectsPassed: false,
          passed: false,
          score: 0,
          checkResults: [],
          scoreResults: [],
          execution: {
            runner: 'opencode',
            runnerMode: 'sdk',
            rawEventFile: '',
            traceFile: '',
            workspaceDir: '',
            durationMs: 0,
            timedOut: false,
            tokenUsage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
          },
          artifacts: { rootDir: '', files: [] },
        }],
      });

      cache.set(key, result);
      const cached = cache.get(key);

      expect(cached).toBeNull();
    });

    it('应覆盖旧缓存', () => {
      const key = makeCacheKey();
      const result1 = makeEvalResult({ totalScore: 80 });
      const result2 = makeEvalResult({ totalScore: 90 });

      cache.set(key, result1);
      cache.set(key, result2);
      const cached = cache.get(key);

      expect(cached!.totalScore).toBe(90);
    });
  });

  describe('clear', () => {
    it('应清除所有缓存', () => {
      const key = makeCacheKey();
      const result = makeEvalResult();

      cache.set(key, result);
      expect(cache.size()).toBe(1);

      cache.clear();
      expect(cache.size()).toBe(0);
      expect(cache.get(key)).toBeNull();
    });
  });

  describe('size', () => {
    it('应返回缓存条目数', () => {
      expect(cache.size()).toBe(0);

      cache.set(makeCacheKey({ skillMdHash: 'hash1' }), makeEvalResult());
      expect(cache.size()).toBe(1);

      cache.set(makeCacheKey({ skillMdHash: 'hash2' }), makeEvalResult());
      expect(cache.size()).toBe(2);
    });
  });

  describe('持久化', () => {
    it('应持久化到文件', () => {
      const key = makeCacheKey();
      const result = makeEvalResult();

      cache.set(key, result);

      // 重新加载
      const cache2 = new CacheManager(cachePath);
      const cached = cache2.get(key);

      expect(cached).not.toBeNull();
      expect(cached!.runId).toBe(result.runId);
    });

    it('文件不存在时应创建新缓存', () => {
      const newCachePath = resolve(tmpDir, 'new-cache.json');
      const newCache = new CacheManager(newCachePath);

      expect(newCache.size()).toBe(0);
    });
  });
});

describe('buildCacheKey', () => {
  it('应从 EvalResult 构建 CacheKey', () => {
    const result = makeEvalResult();
    const key = buildCacheKey(result, {
      workspaceFixtureHash: 'wsh001',
      rubricsHash: 'rh001',
      runnerConfigHash: 'rch001',
      scoringStrategyHash: 'ssh001',
    });

    expect(key.skillMdHash).toBe(result.skillMdHash);
    expect(key.filesHash).toBe(result.filesHash);
    expect(key.configHash).toBe(result.configHash);
    expect(key.suiteHash).toBe(result.suiteHash);
    expect(key.toolVersion).toBe(result.toolVersion);
    expect(key.opencodeVersion).toBe(result.opencodeVersion);
    expect(key.workspaceFixtureHash).toBe('wsh001');
    expect(key.rubricsHash).toBe('rh001');
    expect(key.runnerConfigHash).toBe('rch001');
    expect(key.scoringStrategyHash).toBe('ssh001');
  });
});
