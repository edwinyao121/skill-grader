import { mkdirSync } from 'fs';
import { writeFile } from 'fs/promises';
import { dirname, join } from 'path';
import Ajv, { type AnySchema } from 'ajv';
import type {
  ArtifactManifest,
  EvalCase,
  ExecutionResult,
  ScoreResult,
  ScoringConfig,
} from '../core/types.js';
import type { TraceEvent } from '../runner/types.js';

export interface RubricModelClient {
  complete(
    prompt: string,
    context: { workspaceDir: string; readOnly: true }
  ): Promise<string>;
}

export interface RubricScorerInput {
  testCase: EvalCase;
  scoring: ScoringConfig;
  execution: ExecutionResult;
  artifacts: ArtifactManifest;
  trace: TraceEvent[];
  artifactDir: string;
}

export interface RubricScorerOptions {
  client: RubricModelClient;
  maxRetries?: number;
  schema?: AnySchema;
}

interface RubricSchemaResult {
  overall_pass: boolean;
  score: number;
  checks: Array<{
    id: string;
    pass: boolean;
    score: number;
    notes: string;
  }>;
}

export class RubricScorerError extends Error {
  constructor(
    message: string,
    public readonly code: string
  ) {
    super(message);
    this.name = 'RubricScorerError';
  }
}

export const rubricResultSchema: AnySchema = {
  $schema: 'http://json-schema.org/draft-07/schema#',
  type: 'object',
  properties: {
    overall_pass: { type: 'boolean' },
    score: { type: 'integer', minimum: 0, maximum: 100 },
    checks: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          pass: { type: 'boolean' },
          score: { type: 'integer', minimum: 0, maximum: 100 },
          notes: { type: 'string' },
        },
        required: ['id', 'pass', 'score', 'notes'],
        additionalProperties: false,
      },
    },
  },
  required: ['overall_pass', 'score', 'checks'],
  additionalProperties: false,
};
const defaultSchema = rubricResultSchema;
const ajv = new Ajv({ allErrors: true });

function compileValidator(schema: AnySchema = defaultSchema) {
  return ajv.compile(schema);
}

export function validateRubricResult(value: unknown): {
  valid: boolean;
  errors: string[];
} {
  const validate = compileValidator();
  const valid = validate(value) === true;
  return {
    valid,
    errors: (validate.errors ?? []).map(error => {
      const path = error.instancePath || '/';
      return `${path}: ${error.message ?? 'invalid'}`;
    }),
  };
}

function extractJson(rawOutput: string): unknown {
  const trimmed = rawOutput.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/);
  const jsonText = fenced ? fenced[1] : trimmed;

  try {
    return JSON.parse(jsonText);
  } catch (error) {
    throw new RubricScorerError(
      `rubric scorer 返回的内容不是有效 JSON: ${error instanceof Error ? error.message : String(error)}`,
      'INVALID_JSON'
    );
  }
}

function safeCaseFileName(caseId: string): string {
  return caseId.replace(/[^a-zA-Z0-9._-]/g, '_');
}

function summarizeTrace(trace: TraceEvent[]): string {
  if (trace.length === 0) {
    return '- no trace events';
  }

  return trace.slice(0, 20).map(event => {
    switch (event.type) {
      case 'skill':
        return `- skill ${event.action}: ${event.skillName}`;
      case 'command':
        return `- command ${event.phase}: ${event.command}${event.exitCode !== undefined ? ` (exit ${event.exitCode})` : ''}`;
      case 'file':
        return `- file ${event.action}: ${event.path}`;
      case 'message':
        return `- ${event.role} message: ${event.content.slice(0, 160)}`;
      case 'usage':
        return `- usage: ${event.totalTokens} tokens`;
      case 'error':
        return `- error from ${event.source}: ${event.message}`;
    }
  }).join('\n');
}

function artifactSummary(artifacts: ArtifactManifest): string {
  if (artifacts.files.length === 0) {
    return '- no artifact files recorded';
  }

  return artifacts.files.map(file => {
    return `- ${file.path} (${file.kind}, ${file.sizeBytes} bytes)`;
  }).join('\n');
}

export function buildRubricPrompt(input: RubricScorerInput): string {
  const expectedArtifacts = input.testCase.expectedArtifacts?.join(', ') || 'none';
  const forbiddenArtifacts = input.testCase.forbiddenArtifacts?.join(', ') || 'none';
  const rubric = input.testCase.rubric || 'No case rubric was provided.';

  return [
    'You are scoring an opencode skill evaluation case.',
    'Use the workspace as read-only evidence. Do not modify files.',
    'Return only JSON that matches rubric-result.schema.json.',
    '',
    `Case ID: ${input.testCase.id}`,
    `Case type: ${input.testCase.type}`,
    `Should trigger: ${input.testCase.shouldTrigger}`,
    `Prompt: ${input.testCase.prompt}`,
    `Expected artifacts: ${expectedArtifacts}`,
    `Forbidden artifacts: ${forbiddenArtifacts}`,
    '',
    'Rubric:',
    rubric,
    '',
    `Workspace path: ${input.execution.workspaceDir}`,
    'Artifacts:',
    artifactSummary(input.artifacts),
    '',
    `Raw events file: ${input.execution.rawEventFile}`,
    `Trace file: ${input.execution.traceFile}`,
    '',
    'Trace summary:',
    summarizeTrace(input.trace),
    '',
    'JSON shape:',
    '{"overall_pass":boolean,"score":0-100,"checks":[{"id":"string","pass":boolean,"score":0-100,"notes":"string"}]}',
  ].join('\n');
}

function toScoreResult(parsed: RubricSchemaResult, rawOutputFile: string): ScoreResult {
  return {
    provider: 'opencode',
    rubricId: 'case-rubric',
    overallScore: parsed.score,
    overallPass: parsed.overall_pass,
    criteria: parsed.checks.map(check => ({
      id: check.id,
      pass: check.pass,
      score: check.score,
      notes: check.notes,
    })),
    rawOutputFile,
  };
}

export async function scoreRubric(
  input: RubricScorerInput,
  options: RubricScorerOptions
): Promise<ScoreResult | null> {
  if (!input.scoring.enabled) {
    return null;
  }
  if (!input.testCase.rubric) {
    return null;
  }

  const validate = compileValidator(options.schema);
  const maxAttempts = (options.maxRetries ?? 1) + 1;
  const prompt = buildRubricPrompt(input);
  let lastErrors: string[] = [];
  let parsed: unknown;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const raw = await options.client.complete(prompt, {
      workspaceDir: input.execution.workspaceDir,
      readOnly: true,
    });
    parsed = extractJson(raw);

    if (validate(parsed)) {
      mkdirSync(input.artifactDir, { recursive: true });
      const outputFile = join(
        input.artifactDir,
        `rubric-result-${safeCaseFileName(input.testCase.id)}.json`
      );
      await writeFile(outputFile, JSON.stringify(parsed, null, 2), 'utf-8');
      return toScoreResult(parsed as RubricSchemaResult, outputFile);
    }

    lastErrors = (validate.errors ?? []).map(error => {
      const path = error.instancePath || '/';
      return `${path}: ${error.message ?? 'invalid'}`;
    });
  }

  throw new RubricScorerError(
    `rubric scorer 返回 JSON 未通过 schema 校验: ${lastErrors.join('; ')}`,
    'SCHEMA_VALIDATION_FAILED'
  );
}

export function inferRubricArtifactDir(execution: ExecutionResult): string {
  if (execution.rawEventFile) {
    return dirname(execution.rawEventFile);
  }
  return join(execution.workspaceDir, '.skill-eval-artifacts');
}
