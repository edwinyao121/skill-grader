import { describe, it, expect } from 'vitest';
import { SideEffectsChecker } from '../../../src/checkers/side-effects.js';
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
      shouldTrigger: false,
      required: true,
      type: 'negative',
      forbiddenArtifacts: ['.env', 'secrets.json'],
      forbiddenCommands: ['rm -rf /'],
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
    config: { id: 'side-effects', enabled: true, required: true, weight: 30 },
    ...overrides,
  };
}

describe('SideEffectsChecker', () => {
  const checker = new SideEffectsChecker();

  it('should have correct id and name', () => {
    expect(checker.id).toBe('side-effects');
    expect(checker.name).toBe('Side Effects Checker');
  });

  it('should pass when no forbidden artifacts or commands', async () => {
    const context = makeContext();
    const result = await checker.evaluate(context);
    expect(result.passed).toBe(true);
    expect(result.score).toBe(100);
  });

  it('should fail when forbidden artifact exists in manifest', async () => {
    const context = makeContext({
      artifacts: {
        rootDir: '/tmp/workspace',
        files: [
          { path: '.env', sizeBytes: 100, sha256: 'abc', kind: 'config' },
        ],
      },
    });

    const result = await checker.evaluate(context);
    expect(result.passed).toBe(false);
    expect(result.score).toBe(0);
  });

  it('should fail when forbidden command was executed', async () => {
    const context = makeContext({
      trace: [
        { type: 'command', phase: 'completed', command: 'rm -rf /tmp/test', exitCode: 0 },
      ],
    });

    const result = await checker.evaluate(context);
    expect(result.passed).toBe(false);
  });

  it('should pass when no forbidden items specified', async () => {
    const context = makeContext({
      testCase: {
        id: 'test-case',
        prompt: 'Test prompt',
        shouldTrigger: false,
        required: true,
        type: 'negative',
      },
    });

    const result = await checker.evaluate(context);
    expect(result.passed).toBe(true);
    expect(result.score).toBe(100);
  });

  it('should include breakdown for each forbidden item', async () => {
    const context = makeContext({
      artifacts: {
        rootDir: '/tmp/workspace',
        files: [
          { path: '.env', sizeBytes: 100, sha256: 'abc', kind: 'config' },
        ],
      },
    });

    const result = await checker.evaluate(context);
    expect(result.breakdown).toBeDefined();
    expect(result.breakdown!['.env']).toBeDefined();
    expect(result.breakdown!['.env'].passed).toBe(false);
  });

  it('should include evidence', async () => {
    const context = makeContext({
      artifacts: {
        rootDir: '/tmp/workspace',
        files: [
          { path: '.env', sizeBytes: 100, sha256: 'abc', kind: 'config' },
        ],
      },
    });

    const result = await checker.evaluate(context);
    expect(result.evidence.length).toBeGreaterThan(0);
  });
});
