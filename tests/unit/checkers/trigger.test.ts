import { describe, it, expect } from 'vitest';
import { TriggerChecker } from '../../../src/checkers/trigger.js';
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
    trace: [],
    artifacts: { rootDir: '/tmp/workspace', files: [] },
    config: { id: 'trigger', enabled: true, required: true, weight: 30 },
    ...overrides,
  };
}

describe('TriggerChecker', () => {
  const checker = new TriggerChecker();

  it('should have correct id and name', () => {
    expect(checker.id).toBe('trigger');
    expect(checker.name).toBe('Trigger Checker');
  });

  it('should pass when positive case triggers', async () => {
    const context = makeContext({
      trace: [
        { type: 'skill', action: 'triggered', skillName: 'test-skill' },
      ],
    });

    const result = await checker.evaluate(context);
    expect(result.passed).toBe(true);
    expect(result.score).toBe(100);
  });

  it('should fail when positive case does not trigger', async () => {
    const context = makeContext({
      trace: [],
    });

    const result = await checker.evaluate(context);
    expect(result.passed).toBe(false);
    expect(result.score).toBe(0);
  });

  it('should pass when negative case does not trigger', async () => {
    const context = makeContext({
      testCase: {
        id: 'neg-case',
        prompt: 'Test prompt',
        shouldTrigger: false,
        required: true,
        type: 'negative',
      },
      trace: [],
    });

    const result = await checker.evaluate(context);
    expect(result.passed).toBe(true);
    expect(result.score).toBe(100);
  });

  it('should fail when negative case triggers', async () => {
    const context = makeContext({
      testCase: {
        id: 'neg-case',
        prompt: 'Test prompt',
        shouldTrigger: false,
        required: true,
        type: 'negative',
      },
      trace: [
        { type: 'skill', action: 'triggered', skillName: 'test-skill' },
      ],
    });

    const result = await checker.evaluate(context);
    expect(result.passed).toBe(false);
    expect(result.score).toBe(0);
  });

  it('should fail when triggered state is null', async () => {
    const context = makeContext({
      trace: [
        { type: 'skill', action: 'loaded', skillName: 'test-skill' },
      ],
    });

    const result = await checker.evaluate(context);
    expect(result.passed).toBe(false);
    expect(result.details).toContain('Unable to determine');
  });

  it('should include evidence', async () => {
    const context = makeContext({
      trace: [
        { type: 'skill', action: 'triggered', skillName: 'test-skill' },
      ],
    });

    const result = await checker.evaluate(context);
    expect(result.evidence.length).toBeGreaterThan(0);
    expect(result.evidence[0].kind).toBe('trace');
  });

  it('should include breakdown', async () => {
    const context = makeContext({
      trace: [
        { type: 'skill', action: 'triggered', skillName: 'test-skill' },
      ],
    });

    const result = await checker.evaluate(context);
    expect(result.breakdown).toBeDefined();
    expect(result.breakdown!['trigger-detected']).toBeDefined();
    expect(result.breakdown!['should-trigger']).toBeDefined();
  });
});
