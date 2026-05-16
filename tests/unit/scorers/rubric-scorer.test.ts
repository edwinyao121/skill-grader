import { mkdirSync, readFileSync } from 'fs';
import { mkdtemp, readFile, rm } from 'fs/promises';
import { join } from 'path';
import { tmpdir } from 'os';
import Ajv from 'ajv';
import { describe, expect, it, vi } from 'vitest';
import {
  RubricScorerError,
  scoreRubric,
  validateRubricResult,
  type RubricModelClient,
} from '../../../src/scorers/rubric-scorer.js';
import type { EvalCase, ExecutionResult, ScoringConfig } from '../../../src/core/types.js';
import type { TraceEvent } from '../../../src/runner/types.js';

const schemaPath = join(
  process.cwd(),
  'src/scorers/schemas/rubric-result.schema.json'
);

function makeCase(overrides: Partial<EvalCase> = {}): EvalCase {
  return {
    id: 'explicit-create',
    prompt: 'Create a demo app',
    shouldTrigger: true,
    required: true,
    type: 'explicit',
    rubric: 'Assess structure and maintainability.',
    expectedArtifacts: ['package.json', 'src/App.tsx'],
    ...overrides,
  };
}

function makeExecution(workspaceDir: string): ExecutionResult {
  return {
    runner: 'opencode',
    runnerMode: 'sdk',
    rawEventFile: join(workspaceDir, 'artifacts/raw-events.jsonl'),
    traceFile: join(workspaceDir, 'artifacts/trace.json'),
    workspaceDir,
    durationMs: 250,
    timedOut: false,
    tokenUsage: { inputTokens: 10, outputTokens: 20, totalTokens: 30 },
  };
}

function makeTrace(): TraceEvent[] {
  return [
    { type: 'skill', action: 'triggered', skillName: 'demo-skill' },
    { type: 'command', phase: 'completed', command: 'npm test', exitCode: 0 },
    { type: 'file', action: 'write', path: 'package.json' },
  ];
}

function validRubricJson(score = 87): string {
  return JSON.stringify({
    overall_pass: true,
    score,
    checks: [
      { id: 'structure', pass: true, score: 90, notes: 'Expected files exist.' },
      { id: 'maintainability', pass: true, score: 84, notes: 'Readable output.' },
    ],
  });
}

describe('rubric-result schema', () => {
  it('defines overall_pass, score and checks with score range 0-100', () => {
    const schema = JSON.parse(readFileSync(schemaPath, 'utf-8'));
    const validate = new Ajv({ allErrors: true }).compile(schema);

    expect(validate({
      overall_pass: true,
      score: 100,
      checks: [{ id: 'structure', pass: true, score: 80, notes: 'ok' }],
    })).toBe(true);

    expect(validate({
      overall_pass: true,
      score: 101,
      checks: [{ id: 'structure', pass: true, score: 80, notes: 'ok' }],
    })).toBe(false);
    expect(validate.errors?.some(error => error.instancePath === '/score')).toBe(true);
  });
});

describe('scoreRubric', () => {
  it('builds a prompt with case, rubric, artifact paths and trace summary', async () => {
    const root = await mkdtemp(join(tmpdir(), 'skill-eval-rubric-'));
    const artifactDir = join(root, 'artifacts');
    mkdirSync(artifactDir, { recursive: true });
    const complete = vi.fn(async () => validRubricJson());
    const client: RubricModelClient = { complete };

    const result = await scoreRubric({
      testCase: makeCase(),
      scoring: { enabled: true, rubricPath: schemaPath },
      execution: makeExecution(root),
      artifacts: {
        rootDir: root,
        files: [
          { path: 'package.json', sizeBytes: 12, sha256: 'a', kind: 'config' },
          { path: 'src/App.tsx', sizeBytes: 24, sha256: 'b', kind: 'source' },
        ],
      },
      trace: makeTrace(),
      artifactDir,
    }, { client });

    expect(result?.overallScore).toBe(87);
    expect(result?.overallPass).toBe(true);
    expect(result?.criteria).toHaveLength(2);
    expect(result?.rawOutputFile).toBe(join(artifactDir, 'rubric-result-explicit-create.json'));

    const [prompt, context] = complete.mock.calls[0];
    expect(prompt).toContain('Case ID: explicit-create');
    expect(prompt).toContain('Prompt: Create a demo app');
    expect(prompt).toContain('Rubric:');
    expect(prompt).toContain('Assess structure and maintainability.');
    expect(prompt).toContain('Artifacts:');
    expect(prompt).toContain('package.json');
    expect(prompt).toContain('Trace summary:');
    expect(prompt).toContain('skill triggered: demo-skill');
    expect(context).toEqual({ workspaceDir: root, readOnly: true });

    await expect(readFile(result!.rawOutputFile, 'utf-8')).resolves.toContain('"overall_pass"');
    await rm(root, { recursive: true, force: true });
  });

  it('validates scorer JSON and retries once after a schema failure', async () => {
    const root = await mkdtemp(join(tmpdir(), 'skill-eval-rubric-'));
    const artifactDir = join(root, 'artifacts');
    mkdirSync(artifactDir, { recursive: true });
    const complete = vi
      .fn()
      .mockResolvedValueOnce(JSON.stringify({ overall_pass: true, score: 120, checks: [] }))
      .mockResolvedValueOnce(validRubricJson(76));

    const result = await scoreRubric({
      testCase: makeCase(),
      scoring: { enabled: true, rubricPath: schemaPath },
      execution: makeExecution(root),
      artifacts: { rootDir: root, files: [] },
      trace: makeTrace(),
      artifactDir,
    }, { client: { complete } });

    expect(complete).toHaveBeenCalledTimes(2);
    expect(result?.overallScore).toBe(76);
    await rm(root, { recursive: true, force: true });
  });

  it('throws after the retry also fails schema validation', async () => {
    const root = await mkdtemp(join(tmpdir(), 'skill-eval-rubric-'));
    const artifactDir = join(root, 'artifacts');
    mkdirSync(artifactDir, { recursive: true });
    const client: RubricModelClient = {
      complete: vi.fn(async () => JSON.stringify({ overall_pass: true, score: -1, checks: [] })),
    };

    await expect(scoreRubric({
      testCase: makeCase(),
      scoring: { enabled: true, rubricPath: schemaPath },
      execution: makeExecution(root),
      artifacts: { rootDir: root, files: [] },
      trace: makeTrace(),
      artifactDir,
    }, { client })).rejects.toThrow(RubricScorerError);

    await rm(root, { recursive: true, force: true });
  });

  it('does not call the client when scoring is disabled by default', async () => {
    const root = await mkdtemp(join(tmpdir(), 'skill-eval-rubric-'));
    const client: RubricModelClient = { complete: vi.fn(async () => validRubricJson()) };

    const result = await scoreRubric({
      testCase: makeCase(),
      scoring: { enabled: false } satisfies ScoringConfig,
      execution: makeExecution(root),
      artifacts: { rootDir: root, files: [] },
      trace: makeTrace(),
      artifactDir: join(root, 'artifacts'),
    }, { client });

    expect(result).toBeNull();
    expect(client.complete).not.toHaveBeenCalled();
    await rm(root, { recursive: true, force: true });
  });

  it('exposes schema validation for parsed rubric results', () => {
    expect(validateRubricResult({
      overall_pass: false,
      score: 0,
      checks: [{ id: 'quality', pass: false, score: 0, notes: 'missing' }],
    }).valid).toBe(true);

    expect(validateRubricResult({
      overall_pass: false,
      score: 0,
      checks: [{ id: 'quality', pass: false, score: 101, notes: 'missing' }],
    }).valid).toBe(false);
  });
});
