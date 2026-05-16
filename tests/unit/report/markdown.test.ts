/**
 * Markdown 报告测试
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, readFileSync, rmSync } from 'fs';
import { resolve } from 'path';
import { tmpdir } from 'os';
import { join } from 'path';
import { generateMarkdownReport } from '../../../src/report/markdown.js';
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

describe('generateMarkdownReport', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), 'md-report-'));
  });

  afterEach(() => {
    rmSync(tmpDir, { recursive: true, force: true });
  });

  it('应生成 Markdown 报告文件', () => {
    const result = makeEvalResult();
    const filePath = generateMarkdownReport(result, tmpDir);

    expect(filePath).toBe(resolve(tmpDir, 'test-skill.md'));
  });

  it('应包含标题和总览', () => {
    const result = makeEvalResult();
    const filePath = generateMarkdownReport(result, tmpDir);
    const content = readFileSync(filePath, 'utf-8');

    expect(content).toContain('# Skill 评估报告: test-skill');
    expect(content).toContain('Run ID: 20260515-103000-abc123');
    expect(content).toContain('总分: 85/100');
    expect(content).toContain('结果: PASSED');
    expect(content).toContain('Trigger accuracy: 1');
  });

  it('应包含 Trigger Matrix', () => {
    const result = makeEvalResult();
    const filePath = generateMarkdownReport(result, tmpDir);
    const content = readFileSync(filePath, 'utf-8');

    expect(content).toContain('## Trigger Matrix');
    expect(content).toContain('| True Positive | 1 |');
    expect(content).toContain('| True Negative | 1 |');
    expect(content).toContain('| False Positive | 0 |');
    expect(content).toContain('| False Negative | 0 |');
  });

  it('应包含 Case 结果表', () => {
    const caseResult = makeCaseResult();
    const result = makeEvalResult({ caseResults: [caseResult] });
    const filePath = generateMarkdownReport(result, tmpDir);
    const content = readFileSync(filePath, 'utf-8');

    expect(content).toContain('## Case 结果');
    expect(content).toContain('| test-case | explicit | true | true | 90 | passed |');
  });

  it('应处理 triggered=null 的 case', () => {
    const caseResult = makeCaseResult({ triggered: null, passed: false, score: 0 });
    const result = makeEvalResult({ caseResults: [caseResult] });
    const filePath = generateMarkdownReport(result, tmpDir);
    const content = readFileSync(filePath, 'utf-8');

    expect(content).toContain('| null |');
    expect(content).toContain('| failed |');
  });

  it('应显示失败详情', () => {
    const caseResult = makeCaseResult({
      passed: false,
      score: 30,
      checkResults: [{
        id: 'trigger',
        name: 'trigger',
        passed: false,
        required: true,
        score: 0,
        weight: 1,
        details: 'Skill 未被触发',
        evidence: [{ kind: 'trace', ref: 'trace.json', excerpt: 'no skill event' }],
        durationMs: 10,
      }],
    });
    const result = makeEvalResult({ caseResults: [caseResult] });
    const filePath = generateMarkdownReport(result, tmpDir);
    const content = readFileSync(filePath, 'utf-8');

    expect(content).toContain('## 失败详情');
    expect(content).toContain('### test-case');
    expect(content).toContain('**trigger**: Skill 未被触发');
    expect(content).toContain('[trace] trace.json: no skill event');
  });

  it('应在失败详情中脱敏 API key、token 和 secret', () => {
    const caseResult = makeCaseResult({
      passed: false,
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
    });
    const result = makeEvalResult({ caseResults: [caseResult] });
    const filePath = generateMarkdownReport(result, tmpDir);
    const content = readFileSync(filePath, 'utf-8');

    expect(content).not.toContain('sk-test-secret');
    expect(content).not.toContain('ghp_testtoken');
    expect(content).not.toContain('db-secret');
    expect(content).toContain('[REDACTED]');
    expect(content).toContain('normal=value');
  });

  it('无失败时显示无失败', () => {
    const result = makeEvalResult();
    const filePath = generateMarkdownReport(result, tmpDir);
    const content = readFileSync(filePath, 'utf-8');

    expect(content).toContain('无 required case 失败。');
  });

  it('应包含资源使用', () => {
    const result = makeEvalResult();
    const filePath = generateMarkdownReport(result, tmpDir);
    const content = readFileSync(filePath, 'utf-8');

    expect(content).toContain('## 资源使用');
    expect(content).toContain('执行时间: 5000ms');
    expect(content).toContain('Input tokens: 100');
    expect(content).toContain('Output tokens: 200');
    expect(content).toContain('Total tokens: 300');
  });

  it('应创建不存在的输出目录', () => {
    const nestedDir = resolve(tmpDir, 'nested', 'dir');
    const result = makeEvalResult();
    const filePath = generateMarkdownReport(result, nestedDir);

    const content = readFileSync(filePath, 'utf-8');
    expect(content).toContain('# Skill 评估报告: test-skill');
  });
});
