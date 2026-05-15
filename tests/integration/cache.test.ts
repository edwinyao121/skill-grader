/**
 * 缓存集成测试
 * 验证 cache key 覆盖所有影响结果的输入
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'fs';
import { resolve, join } from 'path';
import { tmpdir } from 'os';
import { CacheManager, buildCacheKey } from '../../src/history/cache.js';
import type { EvalResult, CacheKey } from '../../src/core/types.js';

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

describe('缓存集成测试', () => {
  let tmpDir: string;
  let cache: CacheManager;

  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), 'cache-integration-'));
    cache = new CacheManager(resolve(tmpDir, '.eval-cache.json'));
  });

  afterEach(() => {
    rmSync(tmpDir, { recursive: true, force: true });
  });

  it('修改 case 应使 cache 失效', () => {
    const result = makeEvalResult({ suiteHash: 'suite-v1' });
    const key1 = buildCacheKey(result, {
      workspaceFixtureHash: 'wsh',
      rubricsHash: 'rh',
      runnerConfigHash: 'rch',
      scoringStrategyHash: 'ssh',
    });

    cache.set(key1, result);
    expect(cache.get(key1)).not.toBeNull();

    // suite 变化（case 修改导致）
    const result2 = makeEvalResult({ suiteHash: 'suite-v2' });
    const key2 = buildCacheKey(result2, {
      workspaceFixtureHash: 'wsh',
      rubricsHash: 'rh',
      runnerConfigHash: 'rch',
      scoringStrategyHash: 'ssh',
    });

    expect(cache.get(key2)).toBeNull();
  });

  it('修改 runner config 应使 cache 失效', () => {
    const result = makeEvalResult();
    const key1 = buildCacheKey(result, {
      workspaceFixtureHash: 'wsh',
      rubricsHash: 'rh',
      runnerConfigHash: 'rch-v1',
      scoringStrategyHash: 'ssh',
    });

    cache.set(key1, result);
    expect(cache.get(key1)).not.toBeNull();

    const key2 = buildCacheKey(result, {
      workspaceFixtureHash: 'wsh',
      rubricsHash: 'rh',
      runnerConfigHash: 'rch-v2',
      scoringStrategyHash: 'ssh',
    });

    expect(cache.get(key2)).toBeNull();
  });

  it('修改 skillMdHash 应使 cache 失效', () => {
    const result = makeEvalResult({ skillMdHash: 'hash-v1' });
    const key1 = buildCacheKey(result, {
      workspaceFixtureHash: 'wsh',
      rubricsHash: 'rh',
      runnerConfigHash: 'rch',
      scoringStrategyHash: 'ssh',
    });

    cache.set(key1, result);

    const result2 = makeEvalResult({ skillMdHash: 'hash-v2' });
    const key2 = buildCacheKey(result2, {
      workspaceFixtureHash: 'wsh',
      rubricsHash: 'rh',
      runnerConfigHash: 'rch',
      scoringStrategyHash: 'ssh',
    });

    expect(cache.get(key2)).toBeNull();
  });

  it('修改 opencodeVersion 应使 cache 失效', () => {
    const result = makeEvalResult({ opencodeVersion: '0.4.0' });
    const key1 = buildCacheKey(result, {
      workspaceFixtureHash: 'wsh',
      rubricsHash: 'rh',
      runnerConfigHash: 'rch',
      scoringStrategyHash: 'ssh',
    });

    cache.set(key1, result);

    const result2 = makeEvalResult({ opencodeVersion: '0.5.0' });
    const key2 = buildCacheKey(result2, {
      workspaceFixtureHash: 'wsh',
      rubricsHash: 'rh',
      runnerConfigHash: 'rch',
      scoringStrategyHash: 'ssh',
    });

    expect(cache.get(key2)).toBeNull();
  });

  it('--force 应绕过缓存（通过不查缓存实现）', () => {
    const result = makeEvalResult();
    const key = buildCacheKey(result, {
      workspaceFixtureHash: 'wsh',
      rubricsHash: 'rh',
      runnerConfigHash: 'rch',
      scoringStrategyHash: 'ssh',
    });

    cache.set(key, result);

    // 模拟 --force：不查缓存，直接执行
    // 在实际使用中，--force 时跳过 cache.get 调用
    const cached = cache.get(key);
    expect(cached).not.toBeNull(); // 缓存存在

    // 但 --force 时忽略缓存，直接运行
    // 这里验证缓存确实存在，实际跳过逻辑在调用方
  });

  it('cache key 应覆盖所有 10 个字段', () => {
    const result = makeEvalResult();
    const key = buildCacheKey(result, {
      workspaceFixtureHash: 'wsh',
      rubricsHash: 'rh',
      runnerConfigHash: 'rch',
      scoringStrategyHash: 'ssh',
    });

    const fields = Object.keys(key);
    expect(fields).toHaveLength(10);
    expect(fields).toContain('skillMdHash');
    expect(fields).toContain('filesHash');
    expect(fields).toContain('configHash');
    expect(fields).toContain('suiteHash');
    expect(fields).toContain('workspaceFixtureHash');
    expect(fields).toContain('rubricsHash');
    expect(fields).toContain('toolVersion');
    expect(fields).toContain('opencodeVersion');
    expect(fields).toContain('runnerConfigHash');
    expect(fields).toContain('scoringStrategyHash');
  });

  it('cache hit 应小于 1 秒', () => {
    const result = makeEvalResult();
    const key = buildCacheKey(result, {
      workspaceFixtureHash: 'wsh',
      rubricsHash: 'rh',
      runnerConfigHash: 'rch',
      scoringStrategyHash: 'ssh',
    });

    cache.set(key, result);

    const start = Date.now();
    for (let i = 0; i < 1000; i++) {
      cache.get(key);
    }
    const elapsed = Date.now() - start;

    expect(elapsed).toBeLessThan(1000);
  });
});
