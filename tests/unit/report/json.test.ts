/**
 * JSON 报告测试
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, readFileSync, rmSync } from 'fs';
import { resolve } from 'path';
import { tmpdir } from 'os';
import { join } from 'path';
import { generateJsonReport } from '../../../src/report/json.js';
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
      rawEventFile: '/artifacts/runs/abc/cases/test-case/raw-events.jsonl',
      traceFile: '/artifacts/runs/abc/cases/test-case/trace.json',
      workspaceDir: '/workspaces/abc/test-case',
      durationMs: 3000,
      timedOut: false,
      tokenUsage: { inputTokens: 50, outputTokens: 100, totalTokens: 150 },
    },
    artifacts: { rootDir: '/workspaces/abc/test-case', files: [] },
    ...overrides,
  };
}

describe('generateJsonReport', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), 'json-report-'));
  });

  afterEach(() => {
    rmSync(tmpDir, { recursive: true, force: true });
  });

  it('应生成 JSON 报告文件', () => {
    const result = makeEvalResult();
    const filePath = generateJsonReport(result, tmpDir);

    expect(filePath).toBe(resolve(tmpDir, 'test-skill.json'));
  });

  it('应使用 snake_case 字段', () => {
    const result = makeEvalResult();
    const filePath = generateJsonReport(result, tmpDir);
    const content = JSON.parse(readFileSync(filePath, 'utf-8'));

    expect(content.run_id).toBe('20260515-103000-abc123');
    expect(content.skill_name).toBe('test-skill');
    expect(content.skill_path).toBe('/path/to/skill');
    expect(content.total_score).toBe(85);
    expect(content.case_results).toEqual([]);
    expect(content.token_usage).toEqual({ input_tokens: 100, output_tokens: 200, total_tokens: 300 });
  });

  it('应包含完整 EvalResult 数据', () => {
    const result = makeEvalResult();
    const filePath = generateJsonReport(result, tmpDir);
    const content = JSON.parse(readFileSync(filePath, 'utf-8'));

    expect(content.run_id).toBe(result.runId);
    expect(content.skill_name).toBe(result.skillName);
    expect(content.timestamp).toBe(result.timestamp);
    expect(content.tool_version).toBe(result.toolVersion);
    expect(content.opencode_version).toBe(result.opencodeVersion);
    expect(content.total_score).toBe(result.totalScore);
    expect(content.passed).toBe(result.passed);
    expect(content.summary.total_cases).toBe(2);
    expect(content.summary.trigger_accuracy).toBe(1);
  });

  it('应创建不存在的输出目录', () => {
    const nestedDir = resolve(tmpDir, 'nested', 'dir');
    const result = makeEvalResult();
    const filePath = generateJsonReport(result, nestedDir);

    const content = JSON.parse(readFileSync(filePath, 'utf-8'));
    expect(content.skill_name).toBe('test-skill');
  });

  it('应脱敏 JSON 报告中的 API key、token 和 secret', () => {
    const result = makeEvalResult({
      caseResults: [
        makeCaseResult({
          checkResults: [{
            id: 'trigger',
            name: 'trigger',
            passed: false,
            required: true,
            score: 0,
            weight: 1,
            details: 'OPENAI_API_KEY=sk-test-secret github_token: ghp_testtoken',
            evidence: [{
              kind: 'message',
              ref: 'env',
              excerpt: 'DATABASE_SECRET="db-secret" normal=value',
            }],
            durationMs: 10,
          }],
        }),
      ],
    });

    const filePath = generateJsonReport(result, tmpDir);
    const content = readFileSync(filePath, 'utf-8');

    expect(content).not.toContain('sk-test-secret');
    expect(content).not.toContain('ghp_testtoken');
    expect(content).not.toContain('db-secret');
    expect(content).toContain('[REDACTED]');
    expect(content).toContain('normal=value');
  });
});
