import { describe, it, expect } from 'vitest';
import type {
  SkillMeta,
  EvalSuite,
  EvalCase,
  EvalCaseResult,
  EvalResult,
  ExecutionResult,
  CheckResult,
  CheckConfig,
  WorkspaceConfig,
  WorkspaceFixture,
  ArtifactManifest,
  TokenUsage,
  EvalSummary,
  ScoringConfig,
} from '../../../src/core/types.js';

describe('Core Types', () => {
  it('should export SkillMeta interface', () => {
    const skill: SkillMeta = {
      name: 'test-skill',
      description: 'A test skill',
      path: '/path/to/skill',
      skillMdPath: '/path/to/skill/SKILL.md',
      skillMdHash: 'abc123',
      filesHash: 'def456',
      gitCommitHash: null,
    };
    expect(skill.name).toBe('test-skill');
  });

  it('should export EvalSuite interface', () => {
    const suite: EvalSuite = {
      id: 'test-suite',
      skillName: 'test-skill',
      version: 1,
      passThreshold: 70,
      requiredCasePassRate: 1.0,
      cases: [],
      positiveChecks: [],
      negativeChecks: [],
      scoring: {
        enabled: false,
      },
    };
    expect(suite.id).toBe('test-suite');
  });

  it('should export EvalCase interface', () => {
    const testCase: EvalCase = {
      id: 'test-case',
      prompt: 'Test prompt',
      shouldTrigger: true,
      required: true,
      type: 'explicit',
    };
    expect(testCase.id).toBe('test-case');
  });

  it('should export EvalCaseResult interface', () => {
    const result: EvalCaseResult = {
      id: 'test-case',
      type: 'explicit',
      shouldTrigger: true,
      triggered: true,
      triggerPassed: true,
      taskPassed: true,
      sideEffectsPassed: true,
      passed: true,
      score: 100,
      checkResults: [],
      scoreResults: [],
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
      artifacts: {
        rootDir: '/tmp/workspace',
        files: [],
      },
    };
    expect(result.passed).toBe(true);
  });

  it('should export EvalResult interface', () => {
    const result: EvalResult = {
      runId: 'run-123',
      skillName: 'test-skill',
      skillPath: '/path/to/skill',
      timestamp: '2024-01-01T00:00:00Z',
      toolVersion: '1.0.0',
      opencodeVersion: '1.14.0',
      gitCommitHash: null,
      skillMdHash: 'abc123',
      filesHash: 'def456',
      configHash: 'ghi789',
      suiteHash: 'jkl012',
      totalScore: 85,
      passed: true,
      caseResults: [],
      summary: {
        totalCases: 1,
        passedCases: 1,
        requiredCases: 1,
        passedRequiredCases: 1,
        truePositive: 1,
        trueNegative: 0,
        falsePositive: 0,
        falseNegative: 0,
        triggerAccuracy: 1.0,
      },
      durationMs: 5000,
      tokenUsage: {
        inputTokens: 1000,
        outputTokens: 500,
        totalTokens: 1500,
      },
      reportFiles: [],
    };
    expect(result.runId).toBe('run-123');
  });

  it('should export ExecutionResult interface', () => {
    const execution: ExecutionResult = {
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
    };
    expect(execution.runner).toBe('opencode');
  });

  it('should export CheckResult interface', () => {
    const result: CheckResult = {
      id: 'trigger',
      name: 'Trigger Check',
      passed: true,
      required: true,
      score: 100,
      weight: 30,
      details: 'Skill triggered correctly',
      evidence: [],
      durationMs: 100,
    };
    expect(result.id).toBe('trigger');
  });

  it('should export CheckConfig interface', () => {
    const config: CheckConfig = {
      id: 'trigger',
      enabled: true,
      weight: 30,
      required: true,
    };
    expect(config.id).toBe('trigger');
  });

  it('should export WorkspaceConfig interface', () => {
    const config: WorkspaceConfig = {
      fixtures: [],
      clean: true,
      env: {},
      initGit: false,
    };
    expect(config.clean).toBe(true);
  });

  it('should export WorkspaceFixture interface', () => {
    const fixture: WorkspaceFixture = {
      source: './fixtures/app',
      target: 'app',
      type: 'copy',
    };
    expect(fixture.type).toBe('copy');
  });

  it('should export ArtifactManifest interface', () => {
    const manifest: ArtifactManifest = {
      rootDir: '/tmp/workspace',
      files: [
        {
          path: 'package.json',
          sizeBytes: 100,
          sha256: 'abc123',
          kind: 'config',
        },
      ],
    };
    expect(manifest.files).toHaveLength(1);
  });

  it('should export TokenUsage interface', () => {
    const usage: TokenUsage = {
      inputTokens: 100,
      outputTokens: 50,
      totalTokens: 150,
    };
    expect(usage.totalTokens).toBe(150);
  });

  it('should export EvalSummary interface', () => {
    const summary: EvalSummary = {
      totalCases: 4,
      passedCases: 3,
      requiredCases: 2,
      passedRequiredCases: 2,
      truePositive: 1,
      trueNegative: 1,
      falsePositive: 0,
      falseNegative: 1,
      triggerAccuracy: 0.75,
    };
    expect(summary.triggerAccuracy).toBe(0.75);
  });

  it('should export ScoringConfig interface', () => {
    const config: ScoringConfig = {
      enabled: false,
      strategy: 'weighted',
      passThreshold: 70,
    };
    expect(config.enabled).toBe(false);
  });
});
