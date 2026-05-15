/**
 * Scoring 模块单元测试
 */

import { describe, it, expect } from 'vitest';
import {
  WeightedAverageStrategy,
  calculateCaseScore,
  calculateSuiteScore,
  calculateTriggerSummary,
  buildSummary,
  isSuitePassed,
  getScoringStrategy,
} from '../../../src/core/scoring.js';
import type { CheckResult, EvalCaseResult, ScoringConfig } from '../../../src/core/types.js';

function makeCheckResult(overrides: Partial<CheckResult> = {}): CheckResult {
  return {
    id: 'test-check',
    name: 'Test Check',
    passed: true,
    required: false,
    score: 100,
    weight: 1,
    details: '',
    evidence: [],
    durationMs: 10,
    ...overrides,
  };
}

function makeCaseResult(overrides: Partial<EvalCaseResult> = {}): EvalCaseResult {
  return {
    id: 'test-case',
    type: 'explicit',
    shouldTrigger: true,
    triggered: true,
    triggerPassed: true,
    taskPassed: true,
    sideEffectsPassed: true,
    passed: true,
    score: 80,
    checkResults: [],
    scoreResults: [],
    execution: {
      runner: 'opencode',
      runnerMode: 'sdk',
      rawEventFile: '',
      traceFile: '',
      workspaceDir: '',
      durationMs: 1000,
      timedOut: false,
      tokenUsage: { inputTokens: 100, outputTokens: 50, totalTokens: 150 },
    },
    artifacts: { rootDir: '', files: [] },
    ...overrides,
  };
}

const defaultConfig: ScoringConfig = {
  enabled: true,
  passThreshold: 70,
};

describe('WeightedAverageStrategy', () => {
  it('应该正确计算加权平均分', () => {
    const strategy = new WeightedAverageStrategy();
    const checks = [
      makeCheckResult({ score: 100, weight: 1 }),
      makeCheckResult({ score: 80, weight: 0.5 }),
      makeCheckResult({ score: 60, weight: 0.3 }),
    ];

    const result = strategy.calculateCaseScore(checks, defaultConfig);
    // (100*1 + 80*0.5 + 60*0.3) / (1 + 0.5 + 0.3) = 158/1.8 = 87.78 → 88
    expect(result.score).toBe(88);
    expect(result.passed).toBe(true);
    expect(result.requiredFailed).toBe(false);
  });

  it('required checker 失败时应返回 requiredFailed=true', () => {
    const strategy = new WeightedAverageStrategy();
    const checks = [
      makeCheckResult({ id: 'trigger', passed: false, required: true, score: 0, weight: 1 }),
      makeCheckResult({ id: 'artifact', passed: true, required: false, score: 100, weight: 0.5 }),
    ];

    const result = strategy.calculateCaseScore(checks, defaultConfig);
    expect(result.requiredFailed).toBe(true);
    expect(result.passed).toBe(false);
  });

  it('分数低于阈值时应返回 passed=false', () => {
    const strategy = new WeightedAverageStrategy();
    const checks = [
      makeCheckResult({ score: 50, weight: 1 }),
    ];

    const result = strategy.calculateCaseScore(checks, { ...defaultConfig, passThreshold: 70 });
    expect(result.score).toBe(50);
    expect(result.passed).toBe(false);
  });

  it('空 check 列表应返回 0 分', () => {
    const strategy = new WeightedAverageStrategy();
    const result = strategy.calculateCaseScore([], defaultConfig);
    expect(result.score).toBe(0);
    expect(result.passed).toBe(false);
  });

  it('weight=0 的 checker 应被排除', () => {
    const strategy = new WeightedAverageStrategy();
    const checks = [
      makeCheckResult({ score: 100, weight: 1 }),
      makeCheckResult({ id: 'skipped', score: 0, weight: 0 }),
    ];

    const result = strategy.calculateCaseScore(checks, defaultConfig);
    expect(result.score).toBe(100);
  });

  it('calculateSuiteScore 应计算平均分', () => {
    const strategy = new WeightedAverageStrategy();
    const caseScores = [
      { score: 80, passed: true, requiredFailed: false },
      { score: 90, passed: true, requiredFailed: false },
      { score: 70, passed: true, requiredFailed: false },
    ];

    const result = strategy.calculateSuiteScore(caseScores, defaultConfig);
    expect(result).toBe(80); // (80+90+70)/3 = 80
  });
});

describe('calculateCaseScore', () => {
  it('应使用默认策略', () => {
    const checks = [makeCheckResult({ score: 85, weight: 1 })];
    const result = calculateCaseScore(checks, defaultConfig);
    expect(result.score).toBe(85);
  });
});

describe('calculateTriggerSummary', () => {
  it('应正确计算 TP/TN/FP/FN', () => {
    const results = [
      makeCaseResult({ shouldTrigger: true, triggered: true }),   // TP
      makeCaseResult({ shouldTrigger: true, triggered: true }),   // TP
      makeCaseResult({ shouldTrigger: false, triggered: false }), // TN
      makeCaseResult({ shouldTrigger: false, triggered: true }),  // FP
      makeCaseResult({ shouldTrigger: true, triggered: false }),  // FN
    ];

    const summary = calculateTriggerSummary(results);
    expect(summary.truePositive).toBe(2);
    expect(summary.trueNegative).toBe(1);
    expect(summary.falsePositive).toBe(1);
    expect(summary.falseNegative).toBe(1);
    expect(summary.triggerAccuracy).toBe(0.6); // (2+1)/5
  });

  it('triggered=null 不应进入计算', () => {
    const results = [
      makeCaseResult({ shouldTrigger: true, triggered: true }),
      makeCaseResult({ shouldTrigger: true, triggered: null }),
    ];

    const summary = calculateTriggerSummary(results);
    expect(summary.truePositive).toBe(1);
    expect(summary.triggerAccuracy).toBe(1); // 只有 1 个有效 case
  });

  it('空列表应返回 0', () => {
    const summary = calculateTriggerSummary([]);
    expect(summary.triggerAccuracy).toBe(0);
  });
});

describe('isSuitePassed', () => {
  it('所有条件满足时应通过', () => {
    const results = [
      makeCaseResult({ score: 80, passed: true, type: 'explicit' }),
      makeCaseResult({ score: 90, passed: true, type: 'explicit' }),
    ];

    const result = isSuitePassed(results, { passThreshold: 70, requiredCasePassRate: 1.0 });
    expect(result.passed).toBe(true);
    expect(result.reasons).toHaveLength(0);
  });

  it('suite score 低于阈值时应失败', () => {
    const results = [
      makeCaseResult({ score: 50, passed: false, type: 'explicit' }),
    ];

    const result = isSuitePassed(results, { passThreshold: 70, requiredCasePassRate: 1.0 });
    expect(result.passed).toBe(false);
    expect(result.reasons.some(r => r.includes('suite score'))).toBe(true);
  });

  it('有 execution error 时应失败', () => {
    const results = [
      makeCaseResult({ score: 80, passed: true, triggered: null }),
    ];

    const result = isSuitePassed(results, { passThreshold: 70, requiredCasePassRate: 1.0 });
    expect(result.passed).toBe(false);
    expect(result.reasons.some(r => r.includes('execution error'))).toBe(true);
  });
});

describe('getScoringStrategy', () => {
  it('应返回默认策略', () => {
    const strategy = getScoringStrategy();
    expect(strategy.id).toBe('weighted-average');
  });

  it('应返回指定策略', () => {
    const strategy = getScoringStrategy('weighted-average');
    expect(strategy.id).toBe('weighted-average');
  });

  it('未知策略应抛出错误', () => {
    expect(() => getScoringStrategy('unknown')).toThrow('未知的评分策略');
  });
});
