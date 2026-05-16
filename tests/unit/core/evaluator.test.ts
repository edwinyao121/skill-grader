/**
 * Evaluator 模块单元测试
 * 使用 fixture 数据测试 evaluator 主流程，不依赖真实 opencode
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mkdtemp, rm } from 'fs/promises';
import { join } from 'path';
import { tmpdir } from 'os';
import { evaluateCase, evaluateSuite, EvaluatorError } from '../../../src/core/evaluator.js';
import type { CaseInput, EvaluatorConfig } from '../../../src/core/evaluator.js';
import type {
  EvalCase,
  EvalSuite,
  SkillMeta,
  ExecutionResult,
  ArtifactManifest,
  CheckConfig,
} from '../../../src/core/types.js';
import type { TraceEvent } from '../../../src/runner/types.js';

// Mock 外部依赖
vi.mock('../../../src/core/skill-loader.js', () => ({
  loadSkillMeta: vi.fn(() => ({
    name: 'test-skill',
    description: 'A test skill',
    path: '/test/skill',
    skillMdPath: '/test/skill/SKILL.md',
    skillMdHash: 'abc123',
    filesHash: 'def456',
    gitCommitHash: 'commit123',
  })),
}));

vi.mock('../../../src/core/suite-loader.js', () => ({
  loadEvalSuite: vi.fn(() => ({
    suite: {
      id: 'test-suite',
      skillName: 'test-skill',
      version: 1,
      passThreshold: 70,
      requiredCasePassRate: 1.0,
      cases: [
        {
          id: 'tp-case',
          prompt: 'Create a TypeScript project',
          shouldTrigger: true,
          required: true,
          type: 'explicit',
          expectedArtifacts: ['tsconfig.json'],
          rubric: 'Assess project quality.',
        },
        {
          id: 'tn-case',
          prompt: 'Add Tailwind to existing project',
          shouldTrigger: false,
          required: false,
          type: 'negative',
        },
      ],
      positiveChecks: [
        { id: 'trigger', required: true, weight: 1 },
        { id: 'artifact-exists', required: false, weight: 0.5 },
      ],
      negativeChecks: [
        { id: 'trigger', required: true, weight: 1 },
        { id: 'side-effects', required: true, weight: 0.5 },
      ],
      scoring: { enabled: false, passThreshold: 70 },
    },
    globalConfig: {},
    configHash: 'config123',
    suiteHash: 'suite123',
  })),
  getEffectiveChecks: vi.fn((suite: EvalSuite, caseId: string) => {
    const testCase = suite.cases.find(c => c.id === caseId);
    if (!testCase) return [];
    return testCase.shouldTrigger ? suite.positiveChecks : suite.negativeChecks;
  }),
}));

vi.mock('../../../src/workspace/workspace-manager.js', () => ({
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

vi.mock('../../../src/runner/opencode-runner.js', () => ({
  runCase: vi.fn(),
}));

vi.mock('../../../src/checkers/index.js', () => ({
  executeCheckers: vi.fn(async (_ctx: unknown, configs: CheckConfig[]) => {
    return configs.map(config => ({
      id: config.id,
      name: config.id,
      passed: true,
      required: config.required ?? false,
      score: 100,
      weight: config.weight ?? 1,
      details: 'Check passed',
      breakdown: config.id === 'trigger' ? {
        'trigger-detected': { passed: true, score: 100, detail: 'Trigger detected' },
      } : undefined,
      evidence: [],
      durationMs: 5,
    }));
  }),
  shouldRunChecker: vi.fn(() => true),
}));

function makeSkill(): SkillMeta {
  return {
    name: 'test-skill',
    description: 'A test skill',
    path: '/test/skill',
    skillMdPath: '/test/skill/SKILL.md',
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
        id: 'tp-case',
        prompt: 'Create a TypeScript project',
        shouldTrigger: true,
        required: true,
        type: 'explicit',
      },
      {
        id: 'tn-case',
        prompt: 'Add Tailwind to existing project',
        shouldTrigger: false,
        required: false,
        type: 'negative',
      },
    ],
    positiveChecks: [
      { id: 'trigger', required: true, weight: 1 },
    ],
    negativeChecks: [
      { id: 'trigger', required: true, weight: 1 },
      { id: 'side-effects', required: true, weight: 0.5 },
    ],
    scoring: { enabled: false, passThreshold: 70 },
  };
}

function makeConfig(overrides: Partial<EvaluatorConfig> = {}): EvaluatorConfig {
  return {
    skillPath: '/test/skill',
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
    ...overrides,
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

function makeManifest(): ArtifactManifest {
  return { rootDir: '/tmp/workspace', files: [] };
}

describe('evaluateCase', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('fixture 模式应使用注入数据并执行 checkers', async () => {
    const input: CaseInput = {
      case: {
        id: 'tp-case',
        prompt: 'Create a TypeScript project',
        shouldTrigger: true,
        required: true,
        type: 'explicit',
      },
      suite: makeSuite(),
      skill: makeSkill(),
      config: makeConfig(),
      fixture: {
        rawEvents: [{ source: 'sdk-sse', type: 'part.updated', part: { type: 'tool-call', tool: 'skill', args: { name: 'test-skill' } } }],
        trace: [{ type: 'skill', action: 'triggered', skillName: 'test-skill' }],
        execution: makeExecution(),
        beforeManifest: makeManifest(),
        afterManifest: makeManifest(),
      },
    };

    const result = await evaluateCase(input);

    expect(result.id).toBe('tp-case');
    expect(result.type).toBe('explicit');
    expect(result.shouldTrigger).toBe(true);
    expect(result.checkResults.length).toBeGreaterThan(0);
    expect(result.execution).toBeDefined();
  });

  it('正例触发且 checker 通过时应返回 passed=true', async () => {
    const input: CaseInput = {
      case: {
        id: 'tp-case',
        prompt: 'test',
        shouldTrigger: true,
        required: true,
        type: 'explicit',
      },
      suite: makeSuite(),
      skill: makeSkill(),
      config: makeConfig(),
      fixture: {
        rawEvents: [],
        trace: [{ type: 'skill', action: 'triggered', skillName: 'test-skill' }],
        execution: makeExecution(),
        beforeManifest: makeManifest(),
        afterManifest: makeManifest(),
      },
    };

    const result = await evaluateCase(input);
    expect(result.triggered).toBe(true);
    expect(result.passed).toBe(true);
  });

  it('负例未触发且无副作用时应返回 passed=true', async () => {
    const { executeCheckers } = await import('../../../src/checkers/index.js');
    vi.mocked(executeCheckers).mockImplementation(async (_ctx: unknown, configs: CheckConfig[]) => {
      return configs.map(config => ({
        id: config.id,
        name: config.id,
        passed: true,
        required: config.required ?? false,
        score: 100,
        weight: config.weight ?? 1,
        details: 'Check passed',
        breakdown: config.id === 'trigger' ? {
          'trigger-detected': { passed: false, score: 0, detail: 'No trigger detected' },
        } : undefined,
        evidence: [],
        durationMs: 5,
      }));
    });

    const input: CaseInput = {
      case: {
        id: 'tn-case',
        prompt: 'Add Tailwind',
        shouldTrigger: false,
        required: false,
        type: 'negative',
      },
      suite: makeSuite(),
      skill: makeSkill(),
      config: makeConfig(),
      fixture: {
        rawEvents: [],
        trace: [],
        execution: makeExecution(),
        beforeManifest: makeManifest(),
        afterManifest: makeManifest(),
      },
    };

    const result = await evaluateCase(input);
    expect(result.triggered).toBe(false);
    expect(result.passed).toBe(true);
  });

  it('执行错误时应返回 triggered=null', async () => {
    const { runCase } = await import('../../../src/runner/opencode-runner.js');
    vi.mocked(runCase).mockRejectedValue(new Error('opencode failed'));

    const input: CaseInput = {
      case: {
        id: 'tp-case',
        prompt: 'test',
        shouldTrigger: true,
        required: true,
        type: 'explicit',
      },
      suite: makeSuite(),
      skill: makeSkill(),
      config: makeConfig(),
      // 不使用 fixture，触发真实 runner
    };

    const result = await evaluateCase(input);
    expect(result.triggered).toBeNull();
    expect(result.passed).toBe(false);
    expect(result.score).toBe(0);
  });

  it('scoring.enabled=false 时不应调用 rubric client', async () => {
    const rubricClient = { complete: vi.fn(async () => '{}') };
    const input: CaseInput = {
      case: {
        id: 'tp-case',
        prompt: 'test',
        shouldTrigger: true,
        required: true,
        type: 'explicit',
        rubric: 'Assess quality.',
      },
      suite: makeSuite(),
      skill: makeSkill(),
      config: makeConfig({ rubricClient }),
      fixture: {
        rawEvents: [],
        trace: [{ type: 'skill', action: 'triggered', skillName: 'test-skill' }],
        execution: makeExecution(),
        beforeManifest: makeManifest(),
        afterManifest: makeManifest(),
      },
    };

    const result = await evaluateCase(input);

    expect(result.scoreResults).toEqual([]);
    expect(rubricClient.complete).not.toHaveBeenCalled();
  });

  it('scoring.enabled=true 时应把 rubric 结果挂到 scoreResults 且不改变 deterministic pass', async () => {
    const root = await mkdtemp(join(tmpdir(), 'skill-eval-evaluator-rubric-'));
    const execution = {
      ...makeExecution(),
      workspaceDir: root,
      rawEventFile: join(root, 'artifacts/raw-events.jsonl'),
      traceFile: join(root, 'artifacts/trace.json'),
    };
    const rubricClient = {
      complete: vi.fn(async () => JSON.stringify({
        overall_pass: false,
        score: 25,
        checks: [{ id: 'quality', pass: false, score: 25, notes: 'Weak output.' }],
      })),
    };

    const input: CaseInput = {
      case: {
        id: 'tp-case',
        prompt: 'test',
        shouldTrigger: true,
        required: true,
        type: 'explicit',
        rubric: 'Assess quality.',
      },
      suite: makeSuite(),
      skill: makeSkill(),
      config: makeConfig({
        scoring: { enabled: true, passThreshold: 70 },
        rubricClient,
      }),
      fixture: {
        rawEvents: [],
        trace: [{ type: 'skill', action: 'triggered', skillName: 'test-skill' }],
        execution,
        beforeManifest: makeManifest(),
        afterManifest: makeManifest(),
      },
    };

    const result = await evaluateCase(input);

    expect(result.passed).toBe(true);
    expect(result.score).toBe(100);
    expect(result.scoreResults[0].overallScore).toBe(25);
    expect(rubricClient.complete).toHaveBeenCalledTimes(1);
    await rm(root, { recursive: true, force: true });
  });
});

describe('evaluateSuite', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('应串联完整流程并返回 EvalResult', async () => {
    const { executeCheckers } = await import('../../../src/checkers/index.js');
    // 第一次调用（TP case）trigger 检测到触发
    // 第二次调用（TN case）trigger 未检测到触发
    let callCount = 0;
    vi.mocked(executeCheckers).mockImplementation(async (_ctx: unknown, configs: CheckConfig[]) => {
      callCount++;
      const isTp = callCount <= 1; // 第一个 case 是 TP
      return configs.map(config => ({
        id: config.id,
        name: config.id,
        passed: true,
        required: config.required ?? false,
        score: 100,
        weight: config.weight ?? 1,
        details: 'Check passed',
        breakdown: config.id === 'trigger' ? {
          'trigger-detected': {
            passed: isTp,
            score: isTp ? 100 : 0,
            detail: isTp ? 'Trigger detected' : 'No trigger',
          },
        } : undefined,
        evidence: [],
        durationMs: 5,
      }));
    });

    const config = makeConfig();
    const result = await evaluateSuite(config);

    expect(result.skillName).toBe('test-skill');
    expect(result.caseResults).toHaveLength(2);
    expect(result.summary).toBeDefined();
    expect(result.totalScore).toBeGreaterThanOrEqual(0);
    expect(result.durationMs).toBeGreaterThanOrEqual(0);
  });

  it('caseIds 过滤应只运行指定 case', async () => {
    const config = makeConfig({ caseIds: ['tp-case'] });
    const result = await evaluateSuite(config);

    expect(result.caseResults).toHaveLength(1);
    expect(result.caseResults[0].id).toBe('tp-case');
  });

  it('requiredOnly 应只运行 required cases', async () => {
    const config = makeConfig({ requiredOnly: true });
    const result = await evaluateSuite(config);

    expect(result.caseResults).toHaveLength(1);
    expect(result.caseResults[0].id).toBe('tp-case');
  });

  it('空 case 列表应抛出错误', async () => {
    const config = makeConfig({ caseIds: ['nonexistent'] });

    await expect(evaluateSuite(config)).rejects.toThrow(EvaluatorError);
  });

  it('failStrategy=retry 时应重试失败的 case 结果', async () => {
    const { executeCheckers } = await import('../../../src/checkers/index.js');
    const { runCase } = await import('../../../src/runner/opencode-runner.js');

    let triggerAttempt = 0;
    vi.mocked(executeCheckers).mockImplementation(async (_ctx: unknown, configs: CheckConfig[]) => {
      triggerAttempt++;
      const triggered = triggerAttempt > 1;

      return configs.map(config => ({
        id: config.id,
        name: config.id,
        passed: config.id !== 'trigger' || triggered,
        required: config.required ?? false,
        score: config.id !== 'trigger' || triggered ? 100 : 0,
        weight: config.weight ?? 1,
        details: triggered ? 'Check passed' : 'Trigger missing',
        breakdown: config.id === 'trigger' ? {
          'trigger-detected': {
            passed: triggered,
            score: triggered ? 100 : 0,
            detail: triggered ? 'Trigger detected' : 'No trigger',
          },
        } : undefined,
        evidence: [],
        durationMs: 5,
      }));
    });

    vi.mocked(runCase).mockResolvedValue({
      trace: [{ type: 'skill', action: 'triggered', skillName: 'test-skill' }],
      rawEvents: [],
      execution: makeExecution(),
    });

    const result = await evaluateSuite(makeConfig({
      caseIds: ['tp-case'],
      execution: {
        ...makeConfig().execution,
        failStrategy: 'retry',
        retryCount: 1,
      },
    }));

    expect(result.caseResults[0].passed).toBe(true);
    expect(runCase).toHaveBeenCalledTimes(2);
  });
});
