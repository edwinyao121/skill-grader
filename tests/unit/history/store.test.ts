/**
 * 历史存储测试
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync, existsSync, readFileSync } from 'fs';
import { resolve, join } from 'path';
import { tmpdir } from 'os';
import { HistoryStore } from '../../../src/history/store.js';
import type { EvalResult } from '../../../src/core/types.js';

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
    caseResults: [],
    summary: {
      totalCases: 2,
      passedCases: 2,
      requiredCases: 2,
      passedRequiredCases: 2,
      truePositive: 1,
      trueNegative: 1,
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

describe('HistoryStore', () => {
  let tmpDir: string;
  let store: HistoryStore;

  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), 'history-store-'));
    store = new HistoryStore(tmpDir);
  });

  afterEach(() => {
    rmSync(tmpDir, { recursive: true, force: true });
  });

  describe('save', () => {
    it('应保存 EvalResult 到历史文件', () => {
      const result = makeEvalResult();
      const filePath = store.save(result);

      expect(existsSync(filePath)).toBe(true);
      expect(filePath).toContain('test-skill');
      expect(filePath).toContain('20260515-103000-abc123');
    });

    it('应保存完整 EvalResult 数据', () => {
      const result = makeEvalResult();
      const filePath = store.save(result);
      const content = JSON.parse(readFileSync(filePath, 'utf-8'));

      expect(content.runId).toBe(result.runId);
      expect(content.skillName).toBe(result.skillName);
      expect(content.totalScore).toBe(result.totalScore);
      expect(content.passed).toBe(result.passed);
    });

    it('应创建 skill 目录', () => {
      const result = makeEvalResult();
      store.save(result);

      const skillDir = resolve(tmpDir, 'test-skill');
      expect(existsSync(skillDir)).toBe(true);
    });
  });

  describe('load', () => {
    it('应加载已保存的历史记录', () => {
      const result = makeEvalResult();
      store.save(result);

      const loaded = store.load('test-skill', '20260515-103000-abc123');
      expect(loaded).not.toBeNull();
      expect(loaded!.runId).toBe(result.runId);
      expect(loaded!.totalScore).toBe(result.totalScore);
    });

    it('不存在时返回 null', () => {
      const loaded = store.load('test-skill', 'nonexistent');
      expect(loaded).toBeNull();
    });

    it('skill 不存在时返回 null', () => {
      const loaded = store.load('nonexistent-skill', '20260515-103000-abc123');
      expect(loaded).toBeNull();
    });
  });

  describe('list', () => {
    it('应列出 skill 的历史记录', () => {
      store.save(makeEvalResult({ runId: '20260515-100000-aaa111' }));
      store.save(makeEvalResult({ runId: '20260515-110000-bbb222' }));
      store.save(makeEvalResult({ runId: '20260515-120000-ccc333' }));

      const runIds = store.list('test-skill');
      expect(runIds).toHaveLength(3);
    });

    it('应按时间倒序排列', () => {
      store.save(makeEvalResult({ runId: '20260515-100000-aaa111' }));
      store.save(makeEvalResult({ runId: '20260515-120000-ccc333' }));
      store.save(makeEvalResult({ runId: '20260515-110000-bbb222' }));

      const runIds = store.list('test-skill');
      expect(runIds[0]).toBe('20260515-120000-ccc333');
      expect(runIds[1]).toBe('20260515-110000-bbb222');
      expect(runIds[2]).toBe('20260515-100000-aaa111');
    });

    it('skill 不存在时返回空数组', () => {
      const runIds = store.list('nonexistent-skill');
      expect(runIds).toEqual([]);
    });
  });

  describe('getLatest', () => {
    it('应返回最新的历史记录', () => {
      store.save(makeEvalResult({ runId: '20260515-100000-aaa111', totalScore: 70 }));
      store.save(makeEvalResult({ runId: '20260515-120000-ccc333', totalScore: 90 }));

      const latest = store.getLatest('test-skill');
      expect(latest).not.toBeNull();
      expect(latest!.runId).toBe('20260515-120000-ccc333');
      expect(latest!.totalScore).toBe(90);
    });

    it('无历史记录时返回 null', () => {
      const latest = store.getLatest('test-skill');
      expect(latest).toBeNull();
    });
  });
});
