import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { writeFileSync, mkdtempSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import {
  snakeToCamel,
  camelToSnake,
  toCamelCase,
  toSnakeCase,
  loadGlobalConfig,
  loadSkillConfig,
  mergeConfigs,
  sortChecksByOrder,
  ConfigError,
} from '../../../src/core/config-loader.js';

describe('Config Loader', () => {
  let testDir: string;

  beforeEach(() => {
    testDir = mkdtempSync(join(tmpdir(), 'skill-eval-config-loader-'));
  });

  afterEach(() => {
    rmSync(testDir, { recursive: true, force: true });
  });

  describe('snakeToCamel', () => {
    it('should convert snake_case to camelCase', () => {
      expect(snakeToCamel('pass_threshold')).toBe('passThreshold');
      expect(snakeToCamel('required_case_pass_rate')).toBe('requiredCasePassRate');
      expect(snakeToCamel('workspace_root')).toBe('workspaceRoot');
    });

    it('should handle single word', () => {
      expect(snakeToCamel('version')).toBe('version');
    });

    it('should handle empty string', () => {
      expect(snakeToCamel('')).toBe('');
    });
  });

  describe('camelToSnake', () => {
    it('should convert camelCase to snake_case', () => {
      expect(camelToSnake('passThreshold')).toBe('pass_threshold');
      expect(camelToSnake('requiredCasePassRate')).toBe('required_case_pass_rate');
      expect(camelToSnake('workspaceRoot')).toBe('workspace_root');
    });

    it('should handle single word', () => {
      expect(camelToSnake('version')).toBe('version');
    });

    it('should handle empty string', () => {
      expect(camelToSnake('')).toBe('');
    });
  });

  describe('toCamelCase', () => {
    it('should convert object keys to camelCase', () => {
      const input = {
        pass_threshold: 70,
        required_case_pass_rate: 1.0,
        opencode: {
          runner: 'sdk',
          sdk_package: '@opencode-ai/sdk',
        },
      };
      const result = toCamelCase(input) as Record<string, unknown>;
      expect(result.passThreshold).toBe(70);
      expect(result.requiredCasePassRate).toBe(1.0);
      expect((result.opencode as Record<string, unknown>).sdkPackage).toBe('@opencode-ai/sdk');
    });

    it('should handle arrays', () => {
      const input = [
        { case_id: 'test', should_trigger: true },
        { case_id: 'test2', should_trigger: false },
      ];
      const result = toCamelCase(input) as Array<Record<string, unknown>>;
      expect(result[0].caseId).toBe('test');
      expect(result[0].shouldTrigger).toBe(true);
    });

    it('should handle null and undefined', () => {
      expect(toCamelCase(null)).toBeNull();
      expect(toCamelCase(undefined)).toBeUndefined();
    });
  });

  describe('toSnakeCase', () => {
    it('should convert object keys to snake_case', () => {
      const input = {
        passThreshold: 70,
        requiredCasePassRate: 1.0,
        opencode: {
          runner: 'sdk',
          sdkPackage: '@opencode-ai/sdk',
        },
      };
      const result = toSnakeCase(input) as Record<string, unknown>;
      expect(result.pass_threshold).toBe(70);
      expect(result.required_case_pass_rate).toBe(1.0);
      expect((result.opencode as Record<string, unknown>).sdk_package).toBe('@opencode-ai/sdk');
    });
  });

  describe('loadGlobalConfig', () => {
    it('should load valid global config', () => {
      const configPath = join(testDir, 'eval.config.yaml');
      writeFileSync(configPath, `
version: 1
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
negative_checks:
  - id: trigger
    enabled: true
    required: true
    weight: 70
`);
      const config = loadGlobalConfig(configPath);
      expect(config.version).toBe(1);
      expect(config.opencode.runner).toBe('sdk');
      expect(config.execution.timeout_ms).toBe(120000);
    });

    it('should throw ConfigError for missing file', () => {
      expect(() => loadGlobalConfig('/nonexistent/config.yaml')).toThrow(ConfigError);
    });

    it('should throw ConfigError for invalid YAML', () => {
      const configPath = join(testDir, 'eval.config.yaml');
      writeFileSync(configPath, 'invalid: yaml: content: [');
      expect(() => loadGlobalConfig(configPath)).toThrow(ConfigError);
    });
  });

  describe('loadSkillConfig', () => {
    it('should load valid skill config', () => {
      const evalPath = join(testDir, 'eval.yaml');
      writeFileSync(evalPath, `
version: 1
suite_id: test-suite
cases:
  - id: test-case
    type: explicit
    should_trigger: true
    prompt: "Test prompt"
`);
      const config = loadSkillConfig(testDir);
      expect(config.version).toBe(1);
      expect(config.suite_id).toBe('test-suite');
      expect(config.cases).toHaveLength(1);
    });

    it('should throw ConfigError for missing version', () => {
      const evalPath = join(testDir, 'eval.yaml');
      writeFileSync(evalPath, `
suite_id: test-suite
cases: []
`);
      expect(() => loadSkillConfig(testDir)).toThrow(ConfigError);
    });

    it('should throw ConfigError for missing suite_id', () => {
      const evalPath = join(testDir, 'eval.yaml');
      writeFileSync(evalPath, `
version: 1
cases: []
`);
      expect(() => loadSkillConfig(testDir)).toThrow(ConfigError);
    });

    it('should throw ConfigError for missing cases', () => {
      const evalPath = join(testDir, 'eval.yaml');
      writeFileSync(evalPath, `
version: 1
suite_id: test-suite
`);
      expect(() => loadSkillConfig(testDir)).toThrow(ConfigError);
    });

    it('should throw ConfigError for duplicate case ids', () => {
      const evalPath = join(testDir, 'eval.yaml');
      writeFileSync(evalPath, `
version: 1
suite_id: test-suite
cases:
  - id: test-case
    type: explicit
    should_trigger: true
    prompt: "Test prompt 1"
  - id: test-case
    type: explicit
    should_trigger: true
    prompt: "Test prompt 2"
`);
      expect(() => loadSkillConfig(testDir)).toThrow(ConfigError);
    });
  });

  describe('mergeConfigs', () => {
    it('should merge global and skill configs', () => {
      const globalConfig = {
        version: 1,
        pass_threshold: 70,
        required_case_pass_rate: 1.0,
        opencode: { runner: 'sdk' as const },
        execution: { timeout_ms: 120000, concurrency: 2 },
        positive_checks: [
          { id: 'trigger', enabled: true, required: true, weight: 30 },
        ],
        negative_checks: [
          { id: 'trigger', enabled: true, required: true, weight: 70 },
        ],
      };

      const skillConfig = {
        version: 1,
        suite_id: 'test-suite',
        pass_threshold: 80,
        cases: [
          {
            id: 'test-case',
            type: 'explicit' as const,
            should_trigger: true,
            prompt: 'Test prompt',
          },
        ],
      };

      const suite = mergeConfigs(globalConfig, skillConfig);
      expect(suite.id).toBe('test-suite');
      expect(suite.passThreshold).toBe(80);
      expect(suite.cases).toHaveLength(1);
    });

    it('should use global pass_threshold when skill does not specify', () => {
      const globalConfig = {
        version: 1,
        pass_threshold: 70,
        opencode: { runner: 'sdk' as const },
        execution: { timeout_ms: 120000, concurrency: 2 },
        positive_checks: [],
        negative_checks: [],
      };

      const skillConfig = {
        version: 1,
        suite_id: 'test-suite',
        cases: [],
      };

      const suite = mergeConfigs(globalConfig, skillConfig);
      expect(suite.passThreshold).toBe(70);
    });
  });

  describe('sortChecksByOrder', () => {
    it('should sort checks by order', () => {
      const checks = [
        { id: 'efficiency', enabled: true, weight: 5 },
        { id: 'trigger', enabled: true, weight: 30 },
        { id: 'artifact-exists', enabled: true, weight: 20 },
      ];

      const order = ['trigger', 'artifact-exists', 'efficiency'];
      const sorted = sortChecksByOrder(checks, order);

      expect(sorted[0].id).toBe('trigger');
      expect(sorted[1].id).toBe('artifact-exists');
      expect(sorted[2].id).toBe('efficiency');
    });

    it('should put unordered checks at the end', () => {
      const checks = [
        { id: 'unknown', enabled: true, weight: 10 },
        { id: 'trigger', enabled: true, weight: 30 },
      ];

      const order = ['trigger'];
      const sorted = sortChecksByOrder(checks, order);

      expect(sorted[0].id).toBe('trigger');
      expect(sorted[1].id).toBe('unknown');
    });

    it('should return original order when no order specified', () => {
      const checks = [
        { id: 'efficiency', enabled: true, weight: 5 },
        { id: 'trigger', enabled: true, weight: 30 },
      ];

      const sorted = sortChecksByOrder(checks, undefined);

      expect(sorted[0].id).toBe('efficiency');
      expect(sorted[1].id).toBe('trigger');
    });
  });
});
