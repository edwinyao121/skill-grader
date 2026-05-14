import { describe, it, expect } from 'vitest';
import type {
  Checker,
  CheckerContext,
  CheckResult,
  Evidence,
} from '../../../src/checkers/types.js';

describe('Checker Types', () => {
  it('should export Checker interface', () => {
    const checker: Checker = {
      id: 'trigger',
      name: 'Trigger Checker',
      evaluate: async (context: CheckerContext) => ({
        id: 'trigger',
        name: 'Trigger Checker',
        passed: true,
        required: true,
        score: 100,
        weight: 30,
        details: 'Skill triggered correctly',
        evidence: [],
        durationMs: 100,
      }),
    };
    expect(checker.id).toBe('trigger');
    expect(checker.name).toBe('Trigger Checker');
  });

  it('should export CheckerContext interface', () => {
    const context: CheckerContext = {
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
        tokenUsage: {
          inputTokens: 100,
          outputTokens: 50,
          totalTokens: 150,
        },
      },
      trace: [],
      artifacts: {
        rootDir: '/tmp/workspace',
        files: [],
      },
      config: {
        id: 'trigger',
        enabled: true,
        required: true,
        weight: 30,
      },
    };
    expect(context.skill.name).toBe('test-skill');
  });

  it('should export CheckResult interface', () => {
    const result: CheckResult = {
      id: 'trigger',
      name: 'Trigger Checker',
      passed: true,
      required: true,
      score: 100,
      weight: 30,
      details: 'Skill triggered correctly',
      breakdown: {
        'trigger-detected': {
          passed: true,
          score: 100,
          detail: 'Skill was triggered',
        },
      },
      evidence: [],
      durationMs: 100,
    };
    expect(result.id).toBe('trigger');
    expect(result.breakdown).toBeDefined();
  });

  it('should export Evidence interface', () => {
    const evidence: Evidence = {
      kind: 'trace',
      ref: 'trace-event-1',
      excerpt: 'Skill tool was called',
    };
    expect(evidence.kind).toBe('trace');
  });

  it('should support all evidence kinds', () => {
    const kinds: Evidence['kind'][] = ['trace', 'file', 'command', 'message', 'metric'];
    expect(kinds).toHaveLength(5);
  });

  it('should support optional breakdown field', () => {
    const resultWithBreakdown: CheckResult = {
      id: 'artifact-exists',
      name: 'Artifact Exists Checker',
      passed: true,
      required: true,
      score: 100,
      weight: 20,
      details: 'All artifacts exist',
      breakdown: {
        'package.json': { passed: true, score: 100 },
        'src/App.tsx': { passed: true, score: 100 },
      },
      evidence: [],
      durationMs: 50,
    };
    expect(resultWithBreakdown.breakdown).toBeDefined();
    expect(Object.keys(resultWithBreakdown.breakdown!)).toHaveLength(2);
  });

  it('should support optional detail in breakdown', () => {
    const resultWithDetail: CheckResult = {
      id: 'artifact-exists',
      name: 'Artifact Exists Checker',
      passed: false,
      required: true,
      score: 50,
      weight: 20,
      details: 'Some artifacts missing',
      breakdown: {
        'package.json': { passed: true, score: 100 },
        'missing-file.txt': { passed: false, score: 0, detail: 'File not found' },
      },
      evidence: [],
      durationMs: 50,
    };
    expect(resultWithDetail.breakdown!['missing-file.txt'].detail).toBe('File not found');
  });
});
