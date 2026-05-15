import { describe, it, expect } from 'vitest';
import { ArtifactExistsChecker } from '../../../src/checkers/artifact-exists.js';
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
      expectedArtifacts: ['package.json', 'src/App.tsx'],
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
    artifacts: {
      rootDir: '/tmp/workspace',
      files: [
        { path: 'package.json', sizeBytes: 100, sha256: 'abc', kind: 'config' },
        { path: 'src/App.tsx', sizeBytes: 200, sha256: 'def', kind: 'source' },
      ],
    },
    config: { id: 'artifact-exists', enabled: true, required: true, weight: 20 },
    ...overrides,
  };
}

describe('ArtifactExistsChecker', () => {
  const checker = new ArtifactExistsChecker();

  it('should have correct id and name', () => {
    expect(checker.id).toBe('artifact-exists');
    expect(checker.name).toBe('Artifact Exists Checker');
  });

  it('should pass when all expected artifacts exist', async () => {
    const context = makeContext();
    const result = await checker.evaluate(context);
    expect(result.passed).toBe(true);
    expect(result.score).toBe(100);
  });

  it('should fail when some artifacts are missing', async () => {
    const context = makeContext({
      artifacts: {
        rootDir: '/tmp/workspace',
        files: [
          { path: 'package.json', sizeBytes: 100, sha256: 'abc', kind: 'config' },
        ],
      },
    });

    const result = await checker.evaluate(context);
    expect(result.passed).toBe(false);
    expect(result.score).toBe(50);
  });

  it('should pass when no expected artifacts specified', async () => {
    const context = makeContext({
      testCase: {
        id: 'test-case',
        prompt: 'Test prompt',
        shouldTrigger: true,
        required: true,
        type: 'explicit',
      },
    });

    const result = await checker.evaluate(context);
    expect(result.passed).toBe(true);
    expect(result.score).toBe(100);
  });

  it('should include breakdown with individual file status', async () => {
    const context = makeContext();
    const result = await checker.evaluate(context);
    expect(result.breakdown).toBeDefined();
    expect(result.breakdown!['package.json']).toBeDefined();
    expect(result.breakdown!['package.json'].passed).toBe(true);
    expect(result.breakdown!['src/App.tsx']).toBeDefined();
    expect(result.breakdown!['src/App.tsx'].passed).toBe(true);
  });

  it('should include evidence for missing artifacts', async () => {
    const context = makeContext({
      artifacts: {
        rootDir: '/tmp/workspace',
        files: [],
      },
    });

    const result = await checker.evaluate(context);
    expect(result.evidence.length).toBeGreaterThan(0);
    expect(result.evidence.some(e => e.excerpt?.includes('missing'))).toBe(true);
  });
});
