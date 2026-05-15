/**
 * 历史 diff 测试
 */

import { describe, it, expect } from 'vitest';
import { diffResults } from '../../../src/history/diff.js';
import type { EvalResult, EvalCaseResult } from '../../../src/core/types.js';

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

function makeCaseResult(overrides?: Partial<EvalCaseResult>): EvalCaseResult {
  return {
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
    ...overrides,
  };
}

describe('diffResults', () => {
  it('应计算分数变化', () => {
    const resultA = makeEvalResult({ totalScore: 80 });
    const resultB = makeEvalResult({ totalScore: 90, runId: '20260515-110000-bbb222' });

    const diff = diffResults(resultA, resultB);
    expect(diff.scoreChange).toBe(10);
  });

  it('应检测通过状态变化', () => {
    const resultA = makeEvalResult({ passed: true });
    const resultB = makeEvalResult({ passed: false, runId: '20260515-110000-bbb222' });

    const diff = diffResults(resultA, resultB);
    expect(diff.passedChange).toBe(false);
  });

  it('无通过状态变化时 passedChange 为 null', () => {
    const resultA = makeEvalResult({ passed: true });
    const resultB = makeEvalResult({ passed: true, runId: '20260515-110000-bbb222' });

    const diff = diffResults(resultA, resultB);
    expect(diff.passedChange).toBeNull();
  });

  it('应检测 case 分数变化', () => {
    const caseA = makeCaseResult({ id: 'case-1', score: 80 });
    const caseB = makeCaseResult({ id: 'case-1', score: 95 });

    const resultA = makeEvalResult({ caseResults: [caseA] });
    const resultB = makeEvalResult({
      caseResults: [caseB],
      runId: '20260515-110000-bbb222',
    });

    const diff = diffResults(resultA, resultB);
    expect(diff.caseChanges).toHaveLength(1);
    expect(diff.caseChanges[0].caseId).toBe('case-1');
    expect(diff.caseChanges[0].scoreChange).toBe(15);
  });

  it('应检测 case 通过状态变化', () => {
    const caseA = makeCaseResult({ id: 'case-1', passed: true });
    const caseB = makeCaseResult({ id: 'case-1', passed: false });

    const resultA = makeEvalResult({ caseResults: [caseA] });
    const resultB = makeEvalResult({
      caseResults: [caseB],
      runId: '20260515-110000-bbb222',
    });

    const diff = diffResults(resultA, resultB);
    expect(diff.caseChanges[0].passedChange).toBe(false);
  });

  it('应检测 triggered 变化', () => {
    const caseA = makeCaseResult({ id: 'case-1', triggered: true });
    const caseB = makeCaseResult({ id: 'case-1', triggered: false });

    const resultA = makeEvalResult({ caseResults: [caseA] });
    const resultB = makeEvalResult({
      caseResults: [caseB],
      runId: '20260515-110000-bbb222',
    });

    const diff = diffResults(resultA, resultB);
    expect(diff.caseChanges[0].triggeredChange).toBe(false);
  });

  it('无变化时 caseChanges 为空', () => {
    const caseA = makeCaseResult({ id: 'case-1', score: 90, passed: true });
    const caseB = makeCaseResult({ id: 'case-1', score: 90, passed: true });

    const resultA = makeEvalResult({ caseResults: [caseA] });
    const resultB = makeEvalResult({
      caseResults: [caseB],
      runId: '20260515-110000-bbb222',
    });

    const diff = diffResults(resultA, resultB);
    expect(diff.caseChanges).toHaveLength(0);
  });

  it('应检测 summary 变化', () => {
    const summaryA = {
      totalCases: 4,
      passedCases: 3,
      requiredCases: 4,
      passedRequiredCases: 3,
      truePositive: 2,
      trueNegative: 1,
      falsePositive: 0,
      falseNegative: 1,
      triggerAccuracy: 0.75,
    };
    const summaryB = {
      totalCases: 4,
      passedCases: 4,
      requiredCases: 4,
      passedRequiredCases: 4,
      truePositive: 2,
      trueNegative: 2,
      falsePositive: 0,
      falseNegative: 0,
      triggerAccuracy: 1,
    };

    const resultA = makeEvalResult({ summary: summaryA });
    const resultB = makeEvalResult({
      summary: summaryB,
      runId: '20260515-110000-bbb222',
    });

    const diff = diffResults(resultA, resultB);
    expect(diff.summaryChanges.length).toBeGreaterThan(0);

    const passedChange = diff.summaryChanges.find(c => c.field === 'passedCases');
    expect(passedChange).toBeDefined();
    expect(passedChange!.change).toBe(1);

    const accuracyChange = diff.summaryChanges.find(c => c.field === 'triggerAccuracy');
    expect(accuracyChange).toBeDefined();
    expect(accuracyChange!.change).toBe(0.25);
  });

  it('应包含两个 runId', () => {
    const resultA = makeEvalResult({ runId: 'run-a' });
    const resultB = makeEvalResult({ runId: 'run-b' });

    const diff = diffResults(resultA, resultB);
    expect(diff.runIdA).toBe('run-a');
    expect(diff.runIdB).toBe('run-b');
  });
});
