import { describe, it, expect } from 'vitest';
import {
  registerChecker,
  getChecker,
  getAllCheckers,
  executeCheckers,
  getPositiveChecks,
  getNegativeChecks,
  shouldRunChecker,
} from '../../../src/checkers/index.js';
import type { Checker, CheckerContext, CheckResult } from '../../../src/checkers/types.js';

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
      positiveChecks: [
        { id: 'trigger', enabled: true, required: true, weight: 30 },
        { id: 'artifact-exists', enabled: true, required: true, weight: 20 },
      ],
      negativeChecks: [
        { id: 'trigger', enabled: true, required: true, weight: 70 },
        { id: 'side-effects', enabled: true, required: true, weight: 30 },
      ],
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
    trace: [],
    artifacts: { rootDir: '/tmp/workspace', files: [] },
    config: { id: 'trigger', enabled: true, required: true, weight: 30 },
    ...overrides,
  };
}

describe('Checker Registry', () => {
  it('should have all built-in checkers registered', () => {
    const checkers = getAllCheckers();
    expect(checkers.length).toBeGreaterThanOrEqual(8);

    const ids = checkers.map(c => c.id);
    expect(ids).toContain('trigger');
    expect(ids).toContain('skill-structure');
    expect(ids).toContain('artifact-exists');
    expect(ids).toContain('command-exec');
    expect(ids).toContain('exec-order');
    expect(ids).toContain('output-format');
    expect(ids).toContain('side-effects');
    expect(ids).toContain('efficiency');
  });

  it('should get checker by id', () => {
    const trigger = getChecker('trigger');
    expect(trigger).toBeDefined();
    expect(trigger!.id).toBe('trigger');
  });

  it('should return undefined for unknown checker', () => {
    const unknown = getChecker('nonexistent');
    expect(unknown).toBeUndefined();
  });

  it('should register custom checker', () => {
    const customChecker: Checker = {
      id: 'custom',
      name: 'Custom Checker',
      evaluate: async (): Promise<CheckResult> => ({
        id: 'custom',
        name: 'Custom Checker',
        passed: true,
        required: false,
        score: 100,
        weight: 1,
        details: 'Custom check passed',
        evidence: [],
        durationMs: 0,
      }),
    };

    registerChecker(customChecker);
    const retrieved = getChecker('custom');
    expect(retrieved).toBeDefined();
    expect(retrieved!.id).toBe('custom');
  });
});

describe('executeCheckers', () => {
  it('should execute checkers in order', async () => {
    const context = makeContext({
      trace: [
        { type: 'skill', action: 'triggered', skillName: 'test-skill' },
      ],
      artifacts: {
        rootDir: '/tmp/workspace',
        files: [],
      },
      testCase: {
        id: 'test-case',
        prompt: 'Test prompt',
        shouldTrigger: true,
        required: true,
        type: 'explicit',
      },
    });

    const results = await executeCheckers(context, [
      { id: 'trigger', enabled: true, required: true, weight: 30 },
    ]);

    expect(results).toHaveLength(1);
    expect(results[0].id).toBe('trigger');
  });

  it('should skip disabled checkers', async () => {
    const context = makeContext();
    const results = await executeCheckers(context, [
      { id: 'trigger', enabled: false, required: true, weight: 30 },
    ]);

    expect(results).toHaveLength(0);
  });

  it('should handle unknown checker', async () => {
    const context = makeContext();
    const results = await executeCheckers(context, [
      { id: 'unknown-checker', enabled: true, required: false, weight: 1 },
    ]);

    expect(results).toHaveLength(1);
    expect(results[0].passed).toBe(false);
    expect(results[0].details).toContain('Unknown checker');
  });
});

describe('getPositiveChecks', () => {
  it('should return positive checks from suite', () => {
    const context = makeContext();
    const checks = getPositiveChecks(context);
    expect(checks).toHaveLength(2);
    expect(checks[0].id).toBe('trigger');
  });
});

describe('getNegativeChecks', () => {
  it('should return negative checks from suite', () => {
    const context = makeContext();
    const checks = getNegativeChecks(context);
    expect(checks).toHaveLength(2);
    expect(checks[0].id).toBe('trigger');
  });
});

describe('shouldRunChecker', () => {
  it('should always run trigger checker', () => {
    expect(shouldRunChecker('trigger', true, null, [])).toBe(true);
    expect(shouldRunChecker('trigger', false, null, [])).toBe(true);
  });

  it('should skip non-trigger checkers when positive case trigger failed', () => {
    expect(shouldRunChecker('artifact-exists', true, false, [])).toBe(false);
  });

  it('should run non-trigger checkers when positive case trigger passed', () => {
    expect(shouldRunChecker('artifact-exists', true, true, [])).toBe(true);
  });

  it('should only run side-effects when negative case trigger failed (误触发)', () => {
    expect(shouldRunChecker('side-effects', false, false, [])).toBe(true);
    expect(shouldRunChecker('artifact-exists', false, false, [])).toBe(false);
  });

  it('should run all checkers when negative case trigger passed', () => {
    expect(shouldRunChecker('side-effects', false, true, [])).toBe(true);
    expect(shouldRunChecker('artifact-exists', false, true, [])).toBe(true);
  });
});
