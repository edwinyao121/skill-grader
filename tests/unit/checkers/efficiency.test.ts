import { describe, it, expect } from 'vitest';
import { EfficiencyChecker } from '../../../src/checkers/efficiency.js';
import type { CheckerContext } from '../../../src/checkers/types.js';

function makeContext(overrides: Partial<CheckerContext> = {}): CheckerContext {
  return {
    skill: {
      name: 'test-skill',
      description: 'A test skill',
      path: '/path/to/skill',
      skillMdPath: '/path/to/skill/SKILL.md',
      skillMdHash: 'abc123',
      filesHash: 'def456',
      gitCommitHash: null,
    },
    suite: {
      id: 'test-suite',
      skillName: 'test-skill',
      version: 1,
      passThreshold: 70,
      requiredCasePassRate: 1.0,
      cases: [],
      positiveChecks: [],
      negativeChecks: [],
      scoring: { enabled: false },
    },
    testCase: {
      id: 'test-case',
      prompt: 'Test prompt',
      shouldTrigger: true,
      required: true,
      type: 'explicit',
    },
    execution: {
      runner: 'opencode',
      runnerMode: 'sdk',
      rawEventFile: 'raw-events.jsonl',
      traceFile: 'trace.json',
      workspaceDir: '/tmp/workspace',
      durationMs: 1000,
      timedOut: false,
      tokenUsage: { inputTokens: 100, outputTokens: 50, totalTokens: 150 },
    },
    trace: [
      { type: 'command', phase: 'completed', command: 'npm install', exitCode: 0 },
      { type: 'command', phase: 'completed', command: 'npm test', exitCode: 0 },
    ],
    artifacts: { rootDir: '/tmp/workspace', files: [] },
    config: {
      id: 'efficiency',
      enabled: true,
      required: false,
      weight: 5,
      params: { max_commands: 10, max_total_tokens: 10000 },
    },
    ...overrides,
  };
}

describe('EfficiencyChecker', () => {
  const checker = new EfficiencyChecker();

  it('should have correct id and name', () => {
    expect(checker.id).toBe('efficiency');
    expect(checker.name).toBe('Efficiency Checker');
  });

  it('should pass when within limits', async () => {
    const context = makeContext();
    const result = await checker.evaluate(context);
    expect(result.passed).toBe(true);
    expect(result.score).toBe(100);
  });

  it('should deduct score when exceeding command limit', async () => {
    const context = makeContext({
      trace: [
        { type: 'command', phase: 'completed', command: 'cmd1', exitCode: 0 },
        { type: 'command', phase: 'completed', command: 'cmd2', exitCode: 0 },
        { type: 'command', phase: 'completed', command: 'cmd3', exitCode: 0 },
        { type: 'command', phase: 'completed', command: 'cmd4', exitCode: 0 },
        { type: 'command', phase: 'completed', command: 'cmd5', exitCode: 0 },
      ],
      config: {
        id: 'efficiency',
        enabled: true,
        required: false,
        weight: 5,
        params: { max_commands: 3 },
      },
    });

    const result = await checker.evaluate(context);
    expect(result.score).toBeLessThan(100);
    expect(result.score).toBe(60); // 3/5 = 60%
  });

  it('should deduct score when exceeding token limit', async () => {
    const context = makeContext({
      execution: {
        runner: 'opencode',
        runnerMode: 'sdk',
        rawEventFile: 'raw-events.jsonl',
        traceFile: 'trace.json',
        workspaceDir: '/tmp/workspace',
        durationMs: 1000,
        timedOut: false,
        tokenUsage: { inputTokens: 5000, outputTokens: 6000, totalTokens: 11000 },
      },
      config: {
        id: 'efficiency',
        enabled: true,
        required: false,
        weight: 5,
        params: { max_total_tokens: 10000 },
      },
    });

    const result = await checker.evaluate(context);
    expect(result.score).toBeLessThan(100);
  });

  it('should pass when no limits specified', async () => {
    const context = makeContext({
      config: {
        id: 'efficiency',
        enabled: true,
        required: false,
        weight: 5,
      },
    });

    const result = await checker.evaluate(context);
    expect(result.passed).toBe(true);
    expect(result.score).toBe(100);
  });

  it('should include breakdown', async () => {
    const context = makeContext();
    const result = await checker.evaluate(context);
    expect(result.breakdown).toBeDefined();
    expect(result.breakdown!['command-count']).toBeDefined();
    expect(result.breakdown!['token-usage']).toBeDefined();
  });

  it('should use trace usage events when available', async () => {
    const context = makeContext({
      trace: [
        { type: 'usage', inputTokens: 3000, outputTokens: 2000, totalTokens: 5000 },
      ],
    });

    const result = await checker.evaluate(context);
    expect(result.passed).toBe(true);
  });
});
