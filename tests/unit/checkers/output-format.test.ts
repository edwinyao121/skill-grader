import { describe, it, expect } from 'vitest';
import { OutputFormatChecker } from '../../../src/checkers/output-format.js';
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
      { type: 'message', role: 'assistant', content: '{"status": "ok", "result": 42}' },
    ],
    artifacts: { rootDir: '/tmp/workspace', files: [] },
    config: {
      id: 'output-format',
      enabled: true,
      required: false,
      weight: 10,
      params: {
        checks: [
          {
            id: 'json-check',
            type: 'json-schema',
            target: 'last-message',
            schema: { type: 'object', required: ['status', 'result'] },
          },
        ],
      },
    },
    ...overrides,
  };
}

describe('OutputFormatChecker', () => {
  const checker = new OutputFormatChecker();

  it('should have correct id and name', () => {
    expect(checker.id).toBe('output-format');
    expect(checker.name).toBe('Output Format Checker');
  });

  it('should pass for valid JSON output', async () => {
    const context = makeContext();
    const result = await checker.evaluate(context);
    expect(result.passed).toBe(true);
    expect(result.score).toBe(100);
  });

  it('should fail for invalid JSON', async () => {
    const context = makeContext({
      trace: [
        { type: 'message', role: 'assistant', content: 'not json' },
      ],
    });

    const result = await checker.evaluate(context);
    expect(result.passed).toBe(false);
  });

  it('should fail when required fields are missing', async () => {
    const context = makeContext({
      trace: [
        { type: 'message', role: 'assistant', content: '{"status": "ok"}' },
      ],
    });

    const result = await checker.evaluate(context);
    expect(result.passed).toBe(false);
  });

  it('should pass for valid regex match', async () => {
    const context = makeContext({
      trace: [
        { type: 'message', role: 'assistant', content: 'The result is 42' },
      ],
      config: {
        id: 'output-format',
        enabled: true,
        required: false,
        weight: 10,
        params: {
          checks: [
            {
              id: 'regex-check',
              type: 'regex',
              target: 'last-message',
              pattern: '\\d+',
            },
          ],
        },
      },
    });

    const result = await checker.evaluate(context);
    expect(result.passed).toBe(true);
  });

  it('should fail for regex mismatch', async () => {
    const context = makeContext({
      trace: [
        { type: 'message', role: 'assistant', content: 'no numbers here' },
      ],
      config: {
        id: 'output-format',
        enabled: true,
        required: false,
        weight: 10,
        params: {
          checks: [
            {
              id: 'regex-check',
              type: 'regex',
              target: 'last-message',
              pattern: '\\d+',
            },
          ],
        },
      },
    });

    const result = await checker.evaluate(context);
    expect(result.passed).toBe(false);
  });

  it('should pass when no checks specified', async () => {
    const context = makeContext({
      config: {
        id: 'output-format',
        enabled: true,
        required: false,
        weight: 10,
      },
    });

    const result = await checker.evaluate(context);
    expect(result.passed).toBe(true);
    expect(result.score).toBe(100);
  });

  it('should fail when no assistant messages exist', async () => {
    const context = makeContext({
      trace: [
        { type: 'message', role: 'user', content: 'hello' },
      ],
    });

    const result = await checker.evaluate(context);
    expect(result.passed).toBe(false);
  });

  it('should include breakdown', async () => {
    const context = makeContext();
    const result = await checker.evaluate(context);
    expect(result.breakdown).toBeDefined();
    expect(result.breakdown!['json-check']).toBeDefined();
  });
});
