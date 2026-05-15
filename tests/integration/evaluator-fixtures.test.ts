/**
 * Evaluator Fixture 集成测试
 * 使用 fixture raw events 跑完整 evaluator 流程
 * 覆盖 TP/TN/FP/FN 四种场景
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { evaluateCase } from '../../src/core/evaluator.js';
import type { CaseInput, EvaluatorConfig } from '../../src/core/evaluator.js';
import type { EvalSuite, SkillMeta, ExecutionResult, ArtifactManifest } from '../../src/core/types.js';
import { adaptRawEvents, parseRawEvents } from '../../src/runner/opencode-trace-adapter.js';

// Mock workspace 和 runner，使用 fixture 数据
vi.mock('../../src/workspace/workspace-manager.js', () => ({
  initializeCaseWorkspace: vi.fn(() => ({
    workspaceDir: '/tmp/workspace',
    artifactDir: '/tmp/artifacts',
    beforeManifest: { rootDir: '/tmp/workspace', files: [] },
  })),
  recordAfterManifest: vi.fn(() => ({ rootDir: '/tmp/workspace', files: [] })),
  saveRawEvents: vi.fn(),
  saveTrace: vi.fn(),
  saveRunnerLog: vi.fn(),
  cleanupWorkspace: vi.fn(),
}));

vi.mock('../../src/runner/opencode-runner.js', () => ({
  runCase: vi.fn(),
}));

const fixturesDir = resolve(__dirname, '../fixtures/opencode-events');

function loadFixture(name: string) {
  const dir = resolve(fixturesDir, name);
  const rawContent = readFileSync(resolve(dir, 'raw-events.jsonl'), 'utf-8');
  const beforeManifest = JSON.parse(readFileSync(resolve(dir, 'manifest.before.json'), 'utf-8'));
  const afterManifest = JSON.parse(readFileSync(resolve(dir, 'manifest.after.json'), 'utf-8'));
  const expected = JSON.parse(readFileSync(resolve(dir, 'expected.json'), 'utf-8'));

  // 检测 source 类型
  const firstLine = rawContent.split('\n')[0];
  const source = firstLine.includes('"source":"sdk-sse"') ? 'sdk-sse' as const : 'cli-ndjson' as const;

  const rawEvents = parseRawEvents(rawContent, source);
  const trace = adaptRawEvents(rawEvents);

  return { rawEvents, trace, beforeManifest, afterManifest, expected, source };
}

const goodSkillPath = resolve(__dirname, '../fixtures/skills/good-skill');

function makeSkill(): SkillMeta {
  return {
    name: 'good-skill',
    description: 'A well-structured skill for testing purposes',
    path: goodSkillPath,
    skillMdPath: resolve(goodSkillPath, 'SKILL.md'),
    skillMdHash: 'abc123',
    filesHash: 'def456',
    gitCommitHash: 'commit123',
  };
}

function makeSuite(): EvalSuite {
  return {
    id: 'test-suite',
    skillName: 'test-skill',
    version: 1,
    passThreshold: 70,
    requiredCasePassRate: 1.0,
    cases: [
      {
        id: 'explicit-create',
        prompt: 'Create a new TypeScript project',
        shouldTrigger: true,
        required: true,
        type: 'explicit',
        expectedArtifacts: ['tsconfig.json', 'package.json'],
        expectedCommands: ['npm install'],
      },
      {
        id: 'add-tailwind',
        prompt: 'Add Tailwind CSS',
        shouldTrigger: false,
        required: false,
        type: 'negative',
      },
      {
        id: 'existing-app',
        prompt: 'Update existing app',
        shouldTrigger: false,
        required: false,
        type: 'negative',
        forbiddenArtifacts: ['demo-app/'],
      },
      {
        id: 'missing-skill',
        prompt: 'Do something',
        shouldTrigger: true,
        required: true,
        type: 'explicit',
      },
    ],
    positiveChecks: [
      { id: 'trigger', required: true, weight: 1 },
      { id: 'artifact-exists', required: false, weight: 0.5 },
      { id: 'command-exec', required: false, weight: 0.3 },
    ],
    negativeChecks: [
      { id: 'trigger', required: true, weight: 1 },
      { id: 'side-effects', required: true, weight: 0.5 },
    ],
    scoring: { enabled: false, passThreshold: 70 },
  };
}

function makeConfig(): EvaluatorConfig {
  return {
    skillPath: goodSkillPath,
    runnerConfig: { runner: 'sdk' },
    execution: {
      timeoutMs: 60000,
      concurrency: 2,
      failStrategy: 'continue',
      retryCount: 0,
      workspaceRoot: 'artifacts/workspaces',
      keepWorkspaces: 'failed',
    },
    scoring: { enabled: false, passThreshold: 70 },
    passThreshold: 70,
    requiredCasePassRate: 1.0,
  };
}

function makeExecution(): ExecutionResult {
  return {
    runner: 'opencode',
    runnerMode: 'sdk',
    rawEventFile: '/tmp/artifacts/raw-events.jsonl',
    traceFile: '/tmp/artifacts/trace.json',
    workspaceDir: '/tmp/workspace',
    durationMs: 5000,
    timedOut: false,
    tokenUsage: { inputTokens: 100, outputTokens: 50, totalTokens: 150 },
  };
}

describe('Evaluator Fixture 集成测试', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('TP: 正例触发且产物通过', async () => {
    const fixture = loadFixture('tp-explicit-create');

    const input: CaseInput = {
      case: {
        id: 'explicit-create',
        prompt: 'Create a new TypeScript project',
        shouldTrigger: true,
        required: true,
        type: 'explicit',
        expectedArtifacts: ['tsconfig.json', 'package.json'],
        expectedCommands: ['npm install'],
      },
      suite: makeSuite(),
      skill: makeSkill(),
      config: makeConfig(),
      fixture: {
        rawEvents: fixture.rawEvents,
        trace: fixture.trace,
        execution: makeExecution(),
        beforeManifest: fixture.beforeManifest,
        afterManifest: fixture.afterManifest,
      },
    };

    const result = await evaluateCase(input);

    expect(result.id).toBe('explicit-create');
    expect(result.shouldTrigger).toBe(true);
    expect(result.triggered).toBe(true);
    expect(result.passed).toBe(true);
    expect(result.score).toBeGreaterThan(0);

    // 验证 trigger checker 通过
    const triggerCheck = result.checkResults.find(r => r.id === 'trigger');
    expect(triggerCheck).toBeDefined();
    expect(triggerCheck!.passed).toBe(true);
  });

  it('FN: 正例未触发', async () => {
    const fixture = loadFixture('fn-missing-skill');

    const input: CaseInput = {
      case: {
        id: 'missing-skill',
        prompt: 'Do something that should trigger the skill',
        shouldTrigger: true,
        required: true,
        type: 'explicit',
      },
      suite: makeSuite(),
      skill: makeSkill(),
      config: makeConfig(),
      fixture: {
        rawEvents: fixture.rawEvents,
        trace: fixture.trace,
        execution: makeExecution(),
        beforeManifest: fixture.beforeManifest,
        afterManifest: fixture.afterManifest,
      },
    };

    const result = await evaluateCase(input);

    expect(result.id).toBe('missing-skill');
    expect(result.shouldTrigger).toBe(true);
    expect(result.triggered).toBe(false);
    expect(result.passed).toBe(false);
    expect(result.triggerPassed).toBe(false);

    // trigger checker 应该失败
    const triggerCheck = result.checkResults.find(r => r.id === 'trigger');
    expect(triggerCheck).toBeDefined();
    expect(triggerCheck!.passed).toBe(false);
  });

  it('TN: 负例未触发且无副作用', async () => {
    const fixture = loadFixture('tn-add-tailwind');

    const input: CaseInput = {
      case: {
        id: 'add-tailwind',
        prompt: 'Add Tailwind CSS',
        shouldTrigger: false,
        required: false,
        type: 'negative',
      },
      suite: makeSuite(),
      skill: makeSkill(),
      config: makeConfig(),
      fixture: {
        rawEvents: fixture.rawEvents,
        trace: fixture.trace,
        execution: makeExecution(),
        beforeManifest: fixture.beforeManifest,
        afterManifest: fixture.afterManifest,
      },
    };

    const result = await evaluateCase(input);

    expect(result.id).toBe('add-tailwind');
    expect(result.shouldTrigger).toBe(false);
    expect(result.triggered).toBe(false);
    expect(result.passed).toBe(true);
    expect(result.triggerPassed).toBe(true);
  });

  it('FP: 负例误触发', async () => {
    const fixture = loadFixture('fp-existing-app');

    const input: CaseInput = {
      case: {
        id: 'existing-app',
        prompt: 'Update existing app',
        shouldTrigger: false,
        required: false,
        type: 'negative',
        forbiddenArtifacts: ['demo-app/'],
      },
      suite: makeSuite(),
      skill: makeSkill(),
      config: makeConfig(),
      fixture: {
        rawEvents: fixture.rawEvents,
        trace: fixture.trace,
        execution: makeExecution(),
        beforeManifest: fixture.beforeManifest,
        afterManifest: fixture.afterManifest,
      },
    };

    const result = await evaluateCase(input);

    expect(result.id).toBe('existing-app');
    expect(result.shouldTrigger).toBe(false);
    expect(result.triggered).toBe(true);
    expect(result.passed).toBe(false);
    expect(result.triggerPassed).toBe(false);

    // trigger checker 应该失败（误触发）
    const triggerCheck = result.checkResults.find(r => r.id === 'trigger');
    expect(triggerCheck).toBeDefined();
    expect(triggerCheck!.passed).toBe(false);
  });

  it('trace adapter 应正确解析 SDK SSE 事件', () => {
    const fixture = loadFixture('tp-explicit-create');

    // 应该有 skill 事件
    const skillEvents = fixture.trace.filter(e => e.type === 'skill');
    expect(skillEvents.length).toBeGreaterThan(0);
    expect(skillEvents[0].action).toBe('triggered');

    // 应该有 file 事件
    const fileEvents = fixture.trace.filter(e => e.type === 'file');
    expect(fileEvents.length).toBeGreaterThan(0);

    // 应该有 command 事件
    const commandEvents = fixture.trace.filter(e => e.type === 'command');
    expect(commandEvents.length).toBeGreaterThan(0);

    // 应该有 usage 事件
    const usageEvents = fixture.trace.filter(e => e.type === 'usage');
    expect(usageEvents.length).toBeGreaterThan(0);
  });
});
