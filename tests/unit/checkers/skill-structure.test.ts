import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { writeFileSync, mkdirSync, rmSync } from 'fs';
import { join } from 'path';
import { SkillStructureChecker } from '../../../src/checkers/skill-structure.js';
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
    config: { id: 'skill-structure', enabled: true, required: false, weight: 10 },
    ...overrides,
  };
}

describe('SkillStructureChecker', () => {
  const checker = new SkillStructureChecker();
  const testDir = join(process.cwd(), 'test-skill-structure');

  beforeEach(() => {
    mkdirSync(testDir, { recursive: true });
  });

  afterEach(() => {
    rmSync(testDir, { recursive: true, force: true });
  });

  it('should have correct id and name', () => {
    expect(checker.id).toBe('skill-structure');
    expect(checker.name).toBe('Skill Structure Checker');
  });

  it('should pass for well-structured SKILL.md', async () => {
    const skillPath = join(testDir, 'SKILL.md');
    writeFileSync(skillPath, `---
name: test-skill
description: A test skill for testing
---

## Parameters

- param1: First parameter
- param2: Second parameter

## Scope

Use this skill when testing.

## Example

\`\`\`
/test-skill hello
\`\`\`
`);

    const context = makeContext({
      skill: {
        name: 'test-skill',
        description: 'A test skill',
        path: testDir,
        skillMdPath: skillPath,
        skillMdHash: 'abc123',
        filesHash: 'def456',
        gitCommitHash: null,
      },
    });

    const result = await checker.evaluate(context);
    expect(result.passed).toBe(true);
    expect(result.score).toBe(100);
  });

  it('should fail for minimal SKILL.md', async () => {
    const skillPath = join(testDir, 'SKILL.md');
    writeFileSync(skillPath, '# Minimal Skill\n\nJust a description.');

    const context = makeContext({
      skill: {
        name: 'test-skill',
        description: 'A test skill',
        path: testDir,
        skillMdPath: skillPath,
        skillMdHash: 'abc123',
        filesHash: 'def456',
        gitCommitHash: null,
      },
    });

    const result = await checker.evaluate(context);
    expect(result.passed).toBe(false);
    expect(result.score).toBeLessThan(100);
  });

  it('should fail when SKILL.md does not exist', async () => {
    const context = makeContext({
      skill: {
        name: 'test-skill',
        description: 'A test skill',
        path: testDir,
        skillMdPath: join(testDir, 'nonexistent.md'),
        skillMdHash: 'abc123',
        filesHash: 'def456',
        gitCommitHash: null,
      },
    });

    const result = await checker.evaluate(context);
    expect(result.passed).toBe(false);
    expect(result.score).toBe(0);
  });

  it('should include breakdown with individual check results', async () => {
    const skillPath = join(testDir, 'SKILL.md');
    writeFileSync(skillPath, `---
name: test-skill
description: A test skill
---

## Parameters

- param1: First parameter
`);

    const context = makeContext({
      skill: {
        name: 'test-skill',
        description: 'A test skill',
        path: testDir,
        skillMdPath: skillPath,
        skillMdHash: 'abc123',
        filesHash: 'def456',
        gitCommitHash: null,
      },
    });

    const result = await checker.evaluate(context);
    expect(result.breakdown).toBeDefined();
    expect(result.breakdown!['has-name']).toBeDefined();
    expect(result.breakdown!['has-description']).toBeDefined();
    expect(result.breakdown!['has-front-matter']).toBeDefined();
  });
});
