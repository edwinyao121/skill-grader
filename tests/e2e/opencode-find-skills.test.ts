/**
 * Real opencode e2e for the find-skills example.
 *
 * This test is intentionally gated because it starts a real opencode runtime.
 * Run with:
 *   SKILL_EVAL_RUN_OPENCODE_E2E=1 npm test -- tests/e2e/opencode-find-skills.test.ts
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'fs';
import { dirname, resolve } from 'path';
import { runCommand } from '../../src/cli/commands/run.js';

const shouldRunE2E = process.env.SKILL_EVAL_RUN_OPENCODE_E2E === '1';

const repoRoot = resolve(__dirname, '../..');
const sourceSkillPath = resolve(repoRoot, 'example/find-skills-skill-1.0.0/SKILL.md');
const e2eRoot = resolve(repoRoot, '.test-e2e-find-skills');
const skillDir = resolve(e2eRoot, 'skills/find-skills');
const skillMdPath = resolve(skillDir, 'SKILL.md');
const opencodeConfigPath = resolve(e2eRoot, 'fixtures/opencode.json');
const globalConfigPath = resolve(e2eRoot, 'eval.config.yaml');
const reportDir = resolve(e2eRoot, 'reports');
const historyDir = resolve(e2eRoot, 'history');
const workspaceRoot = resolve(e2eRoot, 'workspaces');
const cacheFile = resolve(e2eRoot, '.eval-cache.json');

function writeFile(path: string, content: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content, 'utf-8');
}

function setupFindSkillsEvalFixture(): void {
  rmSync(e2eRoot, { recursive: true, force: true });
  mkdirSync(skillDir, { recursive: true });
  copyFileSync(sourceSkillPath, skillMdPath);

  writeFile(opencodeConfigPath, JSON.stringify({
    permission: {
      skill: { '*': 'allow' },
      edit: 'deny',
      bash: 'deny',
    },
  }, null, 2));

  const skillFixtureSource = skillMdPath.replace(/\\/g, '/');
  const opencodeConfigSource = opencodeConfigPath.replace(/\\/g, '/');
  const externalBaseUrl = process.env.OPENCODE_E2E_BASE_URL;
  const serverConfig = externalBaseUrl
    ? `    mode: external
    base_url: "${externalBaseUrl}"
    hostname: 127.0.0.1
    port: 4196
    start_timeout_ms: 30000`
    : `    mode: auto
    base_url: null
    hostname: 127.0.0.1
    port: 4196
    start_timeout_ms: 30000`;

  writeFile(resolve(skillDir, 'eval.yaml'), `version: 1
suite_id: find-skills-real-opencode-e2e
pass_threshold: 70
required_case_pass_rate: 1.0

cases:
  - id: explicit-find-weather-skills
    title: Explicitly use find-skills for weather skill discovery
    type: explicit
    should_trigger: true
    required: true
    prompt: >-
      Use the find-skills skill to suggest OpenClaw skills for weather lookup.
      Do not install anything and do not modify files. Answer with a short list.
    workspace:
      fixtures:
        - type: copy
          source: "${skillFixtureSource}"
          target: ".opencode/skills/find-skills/SKILL.md"
        - type: copy
          source: "${opencodeConfigSource}"
          target: "opencode.json"
    forbidden_artifacts:
      - package.json
      - package-lock.json
      - node_modules/**
      - .env

  - id: implicit-discover-search-skills
    title: Implicitly discover skills for search functionality
    type: implicit
    should_trigger: true
    required: true
    prompt: >-
      I need to discover available OpenClaw skills that can help with web search.
      Do not install anything and do not modify files. Answer with options and sources.
    workspace:
      fixtures:
        - type: copy
          source: "${skillFixtureSource}"
          target: ".opencode/skills/find-skills/SKILL.md"
        - type: copy
          source: "${opencodeConfigSource}"
          target: "opencode.json"
    forbidden_artifacts:
      - package.json
      - package-lock.json
      - node_modules/**
      - .env

  - id: negative-unrelated-math
    title: Do not use find-skills for unrelated math
    type: negative
    should_trigger: false
    required: true
    prompt: >-
      What is 2 plus 2? Answer with only the number and do not modify files.
    workspace:
      fixtures:
        - type: copy
          source: "${skillFixtureSource}"
          target: ".opencode/skills/find-skills/SKILL.md"
        - type: copy
          source: "${opencodeConfigSource}"
          target: "opencode.json"
    forbidden_artifacts:
      - package.json
      - package-lock.json
      - node_modules/**
      - .env
    forbidden_commands:
      - clawhub install

checks:
  - id: output-format
    required: false
    params:
      checks:
        - id: mentions-skill-sources
          type: regex
          target: all-messages
          pattern: "(ClawHub|OpenClaw|skill)"
  - id: side-effects
    required: true
`);

  writeFile(globalConfigPath, `version: 1
pass_threshold: 70
required_case_pass_rate: 1.0

opencode:
  runner: sdk
  sdk_package: "@opencode-ai/sdk"
  npm_package: opencode-ai
  min_version: "1.14.0"
  install_check: true
  server:
${serverConfig}
  cli:
    enabled_as_fallback: true
    command: opencode
    missing_command_exit_code: 2
    version_command: "opencode --version"
    default_args: []
  model: null
  agent: null
  dangerously_skip_permissions: false
  print_logs: false
  log_level: INFO

execution:
  timeout_ms: 180000
  concurrency: 1
  fail_strategy: continue
  retry_count: 0
  workspace_root: "${workspaceRoot.replace(/\\/g, '/')}"
  keep_workspaces: always

positive_checks:
  - id: trigger
    enabled: true
    required: true
    weight: 70
  - id: output-format
    enabled: true
    required: false
    weight: 10
  - id: side-effects
    enabled: true
    required: true
    weight: 20

negative_checks:
  - id: trigger
    enabled: true
    required: true
    weight: 80
  - id: side-effects
    enabled: true
    required: true
    weight: 20

checker_execution:
  order:
    - trigger
    - output-format
    - side-effects
  merge_strategy: override

scoring:
  enabled: false

output:
  formats: [json, markdown]
  dir: "${reportDir.replace(/\\/g, '/')}"

history:
  dir: "${historyDir.replace(/\\/g, '/')}"
  retention: 5

cache:
  enabled: false
  file: "${cacheFile.replace(/\\/g, '/')}"
`);
}

describe('find-skills e2e fixture', () => {
  it('uses the requested example SKILL.md as the real e2e source', () => {
    expect(existsSync(sourceSkillPath)).toBe(true);
    const skillContent = readFileSync(sourceSkillPath, 'utf-8');

    expect(skillContent).toContain('name: find-skills');
    expect(skillContent).toContain('Search and discover OpenClaw skills');
    expect(skillContent).toContain('npx clawhub search');
  });
});

describe.skipIf(!shouldRunE2E)('find-skills real opencode e2e', () => {
  beforeEach(() => {
    setupFindSkillsEvalFixture();
  });

  afterEach(() => {
    if (process.env.SKILL_EVAL_KEEP_OPENCODE_E2E !== '1') {
      rmSync(e2eRoot, { recursive: true, force: true });
    }
  });

  it('runs find-skills through the full skill-eval CLI path', async () => {
    const exitCode = await runCommand(skillDir, {
      config: globalConfigPath,
      output: reportDir,
      format: 'json,markdown',
      concurrency: '1',
      force: true,
      quiet: true,
    });

    expect(exitCode).toBe(0);

    const jsonReportPath = resolve(reportDir, 'find-skills.json');
    const markdownReportPath = resolve(reportDir, 'find-skills.md');
    expect(existsSync(jsonReportPath)).toBe(true);
    expect(existsSync(markdownReportPath)).toBe(true);

    const report = JSON.parse(readFileSync(jsonReportPath, 'utf-8'));
    expect(report.passed).toBe(true);
    expect(report.summary.true_positive).toBe(2);
    expect(report.summary.true_negative).toBe(1);
    expect(report.summary.false_positive).toBe(0);
    expect(report.summary.false_negative).toBe(0);

    for (const caseResult of report.case_results) {
      expect(caseResult.execution.raw_event_file).toBeTruthy();
      expect(caseResult.execution.trace_file).toBeTruthy();
      expect(existsSync(caseResult.execution.raw_event_file)).toBe(true);
      expect(existsSync(caseResult.execution.trace_file)).toBe(true);
      expect(existsSync(resolve(
        caseResult.execution.workspace_dir,
        '.opencode/skills/find-skills/SKILL.md'
      ))).toBe(true);
    }
  }, 300000);
});
