import { describe, it, expect } from 'vitest';
import { ExecOrderChecker } from '../../../src/checkers/exec-order.js';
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
      { type: 'command', phase: 'completed', command: 'npm init', exitCode: 0 },
      { type: 'command', phase: 'completed', command: 'npm install', exitCode: 0 },
      { type: 'command', phase: 'completed', command: 'npm test', exitCode: 0 },
    ],
    artifacts: { rootDir: '/tmp/workspace', files: [] },
    config: {
      id: 'exec-order',
      enabled: true,
      required: false,
      weight: 10,
      params: { expected_order: ['npm init', 'npm install', 'npm test'] },
    },
    ...overrides,
  };
}

describe('ExecOrderChecker', () => {
  const checker = new ExecOrderChecker();

  it('should have correct id and name', () => {
    expect(checker.id).toBe('exec-order');
    expect(checker.name).toBe('Exec Order Checker');
  });

  it('should pass when commands are in correct order', async () => {
    const context = makeContext();
    const result = await checker.evaluate(context);
    expect(result.passed).toBe(true);
    expect(result.score).toBe(100);
  });

  it('should fail when commands are out of order (strict mode)', async () => {
    const context = makeContext({
      trace: [
        { type: 'command', phase: 'completed', command: 'npm install', exitCode: 0 },
        { type: 'command', phase: 'completed', command: 'npm init', exitCode: 0 },
        { type: 'command', phase: 'completed', command: 'npm test', exitCode: 0 },
      ],
      config: {
        id: 'exec-order',
        enabled: true,
        required: false,
        weight: 10,
        params: { expected_order: ['npm init', 'npm install', 'npm test'], strict: true },
      },
    });

    const result = await checker.evaluate(context);
    expect(result.passed).toBe(false);
  });

  it('should pass with partial order in non-strict mode', async () => {
    const context = makeContext({
      trace: [
        { type: 'command', phase: 'completed', command: 'npm install', exitCode: 0 },
        { type: 'command', phase: 'completed', command: 'npm init', exitCode: 0 },
        { type: 'command', phase: 'completed', command: 'npm test', exitCode: 0 },
      ],
    });

    const result = await checker.evaluate(context);
    // In non-strict mode, partial order (2/3) should pass (score >= 50)
    expect(result.passed).toBe(true);
  });

  it('should pass when no expected order specified', async () => {
    const context = makeContext({
      config: {
        id: 'exec-order',
        enabled: true,
        required: false,
        weight: 10,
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
    expect(result.breakdown!['lcs-ratio']).toBeDefined();
  });

  it('should support substring matching for commands', async () => {
    const context = makeContext({
      trace: [
        { type: 'command', phase: 'completed', command: 'npm init -y', exitCode: 0 },
        { type: 'command', phase: 'completed', command: 'npm install --save', exitCode: 0 },
        { type: 'command', phase: 'completed', command: 'npm test -- --run', exitCode: 0 },
      ],
    });

    const result = await checker.evaluate(context);
    expect(result.passed).toBe(true);
    expect(result.score).toBe(100);
  });
});
