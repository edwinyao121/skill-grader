import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { writeFileSync, mkdirSync, rmSync } from 'fs';
import { join } from 'path';
import { loadEvalSuite, getEffectiveChecks } from '../../../src/core/suite-loader.js';

describe('Suite Loader', () => {
  const testDir = join(process.cwd(), 'test-suite');
  const configDir = join(process.cwd(), 'test-configs');

  beforeEach(() => {
    mkdirSync(testDir, { recursive: true });
    mkdirSync(configDir, { recursive: true });
  });

  afterEach(() => {
    rmSync(testDir, { recursive: true, force: true });
    rmSync(configDir, { recursive: true, force: true });
  });

  describe('loadEvalSuite', () => {
    it('should load and merge global and skill configs', () => {
      // 创建全局配置
      const globalConfigPath = join(configDir, 'eval.config.yaml');
      writeFileSync(globalConfigPath, `
version: 1
pass_threshold: 70
opencode:
  runner: sdk
execution:
  timeout_ms: 120000
  concurrency: 2
positive_checks:
  - id: trigger
    enabled: true
    required: true
    weight: 30
  - id: artifact-exists
    enabled: true
    required: true
    weight: 20
negative_checks:
  - id: trigger
    enabled: true
    required: true
    weight: 70
  - id: side-effects
    enabled: true
    required: true
    weight: 30
checker_execution:
  order:
    - trigger
    - artifact-exists
    - side-effects
`);

      // 创建 skill 配置
      const skillConfigPath = join(testDir, 'eval.yaml');
      writeFileSync(skillConfigPath, `
version: 1
suite_id: test-suite
pass_threshold: 80
cases:
  - id: positive-case
    type: explicit
    should_trigger: true
    prompt: "Test prompt"
    expected_artifacts:
      - package.json
  - id: negative-case
    type: negative
    should_trigger: false
    prompt: "Negative prompt"
    forbidden_artifacts:
      - package.json
`);

      const { suite, configHash, suiteHash } = loadEvalSuite(testDir, globalConfigPath);

      expect(suite.id).toBe('test-suite');
      expect(suite.passThreshold).toBe(80);
      expect(suite.cases).toHaveLength(2);
      expect(suite.positiveChecks).toHaveLength(2);
      expect(suite.negativeChecks).toHaveLength(2);
      expect(configHash).toBeDefined();
      expect(suiteHash).toBeDefined();
    });

    it('should sort checks by checker_execution.order', () => {
      const globalConfigPath = join(configDir, 'eval.config.yaml');
      writeFileSync(globalConfigPath, `
version: 1
opencode:
  runner: sdk
execution:
  timeout_ms: 120000
  concurrency: 2
positive_checks:
  - id: efficiency
    enabled: true
    weight: 5
  - id: trigger
    enabled: true
    weight: 30
  - id: artifact-exists
    enabled: true
    weight: 20
negative_checks:
  - id: trigger
    enabled: true
    weight: 70
checker_execution:
  order:
    - trigger
    - artifact-exists
    - efficiency
`);

      const skillConfigPath = join(testDir, 'eval.yaml');
      writeFileSync(skillConfigPath, `
version: 1
suite_id: test-suite
cases: []
`);

      const { suite } = loadEvalSuite(testDir, globalConfigPath);

      expect(suite.positiveChecks[0].id).toBe('trigger');
      expect(suite.positiveChecks[1].id).toBe('artifact-exists');
      expect(suite.positiveChecks[2].id).toBe('efficiency');
    });

    it('should use default pass_threshold when not specified in skill config', () => {
      const globalConfigPath = join(configDir, 'eval.config.yaml');
      writeFileSync(globalConfigPath, `
version: 1
pass_threshold: 70
opencode:
  runner: sdk
execution:
  timeout_ms: 120000
  concurrency: 2
positive_checks: []
negative_checks: []
`);

      const skillConfigPath = join(testDir, 'eval.yaml');
      writeFileSync(skillConfigPath, `
version: 1
suite_id: test-suite
cases: []
`);

      const { suite } = loadEvalSuite(testDir, globalConfigPath);
      expect(suite.passThreshold).toBe(70);
    });
  });

  describe('getEffectiveChecks', () => {
    it('should return positive checks for positive case', () => {
      const suite = {
        id: 'test-suite',
        skillName: 'test-skill',
        version: 1,
        passThreshold: 70,
        requiredCasePassRate: 1.0,
        cases: [
          {
            id: 'positive-case',
            prompt: 'Test prompt',
            shouldTrigger: true,
            required: true,
            type: 'explicit' as const,
          },
        ],
        positiveChecks: [
          { id: 'trigger', enabled: true, required: true, weight: 30 },
          { id: 'artifact-exists', enabled: true, required: true, weight: 20 },
        ],
        negativeChecks: [
          { id: 'trigger', enabled: true, required: true, weight: 70 },
        ],
        scoring: { enabled: false },
      };

      const checks = getEffectiveChecks(suite, 'positive-case');
      expect(checks).toHaveLength(2);
      expect(checks[0].id).toBe('trigger');
      expect(checks[1].id).toBe('artifact-exists');
    });

    it('should return negative checks for negative case', () => {
      const suite = {
        id: 'test-suite',
        skillName: 'test-skill',
        version: 1,
        passThreshold: 70,
        requiredCasePassRate: 1.0,
        cases: [
          {
            id: 'negative-case',
            prompt: 'Test prompt',
            shouldTrigger: false,
            required: true,
            type: 'negative' as const,
          },
        ],
        positiveChecks: [
          { id: 'trigger', enabled: true, required: true, weight: 30 },
        ],
        negativeChecks: [
          { id: 'trigger', enabled: true, required: true, weight: 70 },
          { id: 'side-effects', enabled: true, required: true, weight: 30 },
        ],
        scoring: { enabled: false },
      };

      const checks = getEffectiveChecks(suite, 'negative-case');
      expect(checks).toHaveLength(2);
      expect(checks[0].id).toBe('trigger');
      expect(checks[1].id).toBe('side-effects');
    });

    it('should merge case-level checks with suite checks', () => {
      const suite = {
        id: 'test-suite',
        skillName: 'test-skill',
        version: 1,
        passThreshold: 70,
        requiredCasePassRate: 1.0,
        cases: [
          {
            id: 'test-case',
            prompt: 'Test prompt',
            shouldTrigger: true,
            required: true,
            type: 'explicit' as const,
            checks: [
              { id: 'artifact-exists', enabled: true, weight: 50 },
              { id: 'custom-check', enabled: true, weight: 10 },
            ],
          },
        ],
        positiveChecks: [
          { id: 'trigger', enabled: true, required: true, weight: 30 },
          { id: 'artifact-exists', enabled: true, required: true, weight: 20 },
        ],
        negativeChecks: [],
        scoring: { enabled: false },
      };

      const checks = getEffectiveChecks(suite, 'test-case');
      expect(checks).toHaveLength(3);

      const triggerCheck = checks.find(c => c.id === 'trigger');
      expect(triggerCheck).toBeDefined();
      expect(triggerCheck!.weight).toBe(30);

      const artifactCheck = checks.find(c => c.id === 'artifact-exists');
      expect(artifactCheck).toBeDefined();
      expect(artifactCheck!.weight).toBe(50); // 被 case 级覆盖

      const customCheck = checks.find(c => c.id === 'custom-check');
      expect(customCheck).toBeDefined();
      expect(customCheck!.weight).toBe(10);
    });

    it('should throw error for non-existent case', () => {
      const suite = {
        id: 'test-suite',
        skillName: 'test-skill',
        version: 1,
        passThreshold: 70,
        requiredCasePassRate: 1.0,
        cases: [],
        positiveChecks: [],
        negativeChecks: [],
        scoring: { enabled: false },
      };

      expect(() => getEffectiveChecks(suite, 'non-existent')).toThrow();
    });
  });
});
