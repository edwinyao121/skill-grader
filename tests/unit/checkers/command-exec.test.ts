import { describe, it, expect } from 'vitest';
import { CommandExecChecker } from '../../../src/checkers/command-exec.js';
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
      expectedCommands: ['npm install', 'npm test'],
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
    config: { id: 'command-exec', enabled: true, required: true, weight: 20 },
    ...overrides,
  };
}

describe('CommandExecChecker', () => {
  const checker = new CommandExecChecker();

  it('should have correct id and name', () => {
    expect(checker.id).toBe('command-exec');
    expect(checker.name).toBe('Command Exec Checker');
  });

  it('should pass when all expected commands are executed', async () => {
    const context = makeContext();
    const result = await checker.evaluate(context);
    expect(result.passed).toBe(true);
    expect(result.score).toBe(100);
  });

  it('should fail when some commands are missing', async () => {
    const context = makeContext({
      trace: [
        { type: 'command', phase: 'completed', command: 'npm install', exitCode: 0 },
      ],
    });

    const result = await checker.evaluate(context);
    expect(result.passed).toBe(false);
    expect(result.score).toBe(50);
  });

  it('should pass when no expected commands specified', async () => {
    const context = makeContext({
      testCase: {
        id: 'test-case',
        prompt: 'Test prompt',
        shouldTrigger: true,
        required: true,
        type: 'explicit',
      },
      trace: [],
    });

    const result = await checker.evaluate(context);
    expect(result.passed).toBe(true);
    expect(result.score).toBe(100);
  });

  it('should support substring matching', async () => {
    const context = makeContext({
      trace: [
        { type: 'command', phase: 'completed', command: 'npm install --save-dev vitest', exitCode: 0 },
        { type: 'command', phase: 'completed', command: 'npm test -- --run', exitCode: 0 },
      ],
    });

    const result = await checker.evaluate(context);
    expect(result.passed).toBe(true);
  });

  it('should not match started commands', async () => {
    const context = makeContext({
      trace: [
        { type: 'command', phase: 'started', command: 'npm install' },
      ],
    });

    const result = await checker.evaluate(context);
    expect(result.passed).toBe(false);
  });

  it('should include breakdown with individual command status', async () => {
    const context = makeContext();
    const result = await checker.evaluate(context);
    expect(result.breakdown).toBeDefined();
    expect(result.breakdown!['npm install']).toBeDefined();
    expect(result.breakdown!['npm install'].passed).toBe(true);
  });
});
