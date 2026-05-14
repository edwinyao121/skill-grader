/**
 * 配置加载器
 * 负责加载、合并和校验全局配置与 skill 级配置
 */

import { readFileSync, existsSync } from 'fs';
import { resolve, dirname } from 'path';
import { parse as parseYaml } from 'yaml';
import Ajv from 'ajv';
import type { CheckConfig, ScoringConfig, EvalSuite, EvalCase, WorkspaceConfig } from './types.js';

// 错误类型
export class ConfigError extends Error {
  constructor(
    message: string,
    public readonly path?: string,
    public readonly reason?: string
  ) {
    super(message);
    this.name = 'ConfigError';
  }
}

// snake_case 到 camelCase 转换
export function snakeToCamel(str: string): string {
  return str.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase());
}

// camelCase 到 snake_case 转换
export function camelToSnake(str: string): string {
  return str.replace(/[A-Z]/g, letter => `_${letter.toLowerCase()}`);
}

// 递归转换对象键名
function convertKeys(obj: unknown, converter: (key: string) => string): unknown {
  if (Array.isArray(obj)) {
    return obj.map(item => convertKeys(item, converter));
  }
  if (obj !== null && typeof obj === 'object' && !(obj instanceof Date)) {
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
      result[converter(key)] = convertKeys(value, converter);
    }
    return result;
  }
  return obj;
}

// 转换为 camelCase
export function toCamelCase(obj: unknown): unknown {
  return convertKeys(obj, snakeToCamel);
}

// 转换为 snake_case
export function toSnakeCase(obj: unknown): unknown {
  return convertKeys(obj, camelToSnake);
}

// 全局配置接口 (snake_case)
interface RawGlobalConfig {
  version: number;
  pass_threshold?: number;
  required_case_pass_rate?: number;
  opencode: {
    runner: 'sdk' | 'cli';
    sdk_package?: string;
    npm_package?: string;
    min_version?: string;
    install_check?: boolean;
    server?: {
      mode?: 'auto' | 'external';
      base_url?: string | null;
      hostname?: string;
      port?: number;
      start_timeout_ms?: number;
    };
    cli?: {
      enabled_as_fallback?: boolean;
      command?: string;
      missing_command_exit_code?: number;
      version_command?: string;
      default_args?: string[];
    };
    model?: string | null;
    agent?: string | null;
    dangerously_skip_permissions?: boolean;
    print_logs?: boolean;
    log_level?: string;
  };
  execution: {
    timeout_ms?: number;
    concurrency?: number;
    fail_strategy?: 'abort' | 'continue' | 'retry';
    retry_count?: number;
    workspace_root?: string;
    keep_workspaces?: 'always' | 'failed' | 'never';
  };
  positive_checks: CheckConfig[];
  negative_checks: CheckConfig[];
  checker_execution?: {
    order?: string[];
    merge_strategy?: 'override' | 'append';
  };
  scoring?: {
    enabled?: boolean;
    provider?: string;
    rubric_schema?: string;
    rubrics?: string[];
  };
  output?: {
    formats?: string[];
    dir?: string;
  };
  history?: {
    dir?: string;
    retention?: number;
  };
  cache?: {
    enabled?: boolean;
    file?: string;
  };
}

// Skill 级配置接口 (snake_case)
interface RawSkillConfig {
  version: number;
  suite_id: string;
  pass_threshold?: number;
  required_case_pass_rate?: number;
  cases: Array<{
    id: string;
    title?: string;
    prompt: string;
    should_trigger: boolean;
    required?: boolean;
    type: 'explicit' | 'implicit' | 'contextual' | 'negative';
    workspace?: {
      fixtures?: Array<{
        source: string;
        target: string;
        type: 'copy' | 'symlink' | 'template';
      }>;
      clean?: boolean;
      env?: Record<string, string>;
      init_git?: boolean;
    };
    checks?: CheckConfig[];
    expected_artifacts?: string[];
    forbidden_artifacts?: string[];
    expected_commands?: string[];
    forbidden_commands?: string[];
    rubric?: string;
    tags?: string[];
  }>;
  checks?: CheckConfig[];
}

// 加载并校验 YAML 文件
function loadYamlFile(filePath: string): unknown {
  if (!existsSync(filePath)) {
    throw new ConfigError(`配置文件不存在: ${filePath}`, filePath);
  }

  try {
    const content = readFileSync(filePath, 'utf-8');
    return parseYaml(content);
  } catch (error) {
    throw new ConfigError(
      `无法解析 YAML 文件: ${filePath}`,
      filePath,
      error instanceof Error ? error.message : String(error)
    );
  }
}

// JSON Schema 校验
const ajv = new Ajv({ allErrors: true });
let globalConfigValidator: ReturnType<typeof ajv.compile> | null = null;

function getGlobalConfigValidator() {
  if (!globalConfigValidator) {
    const schemaPath = resolve(process.cwd(), 'eval.config.schema.json');
    if (existsSync(schemaPath)) {
      const schema = JSON.parse(readFileSync(schemaPath, 'utf-8'));
      globalConfigValidator = ajv.compile(schema);
    }
  }
  return globalConfigValidator;
}

// 校验全局配置
function validateGlobalConfig(config: unknown): void {
  const validate = getGlobalConfigValidator();
  if (!validate) {
    return; // 没有 schema 则跳过校验
  }

  if (!validate(config)) {
    const errors = validate.errors || [];
    const messages = errors.map(err => {
      const path = err.instancePath || '';
      return `${path}: ${err.message}`;
    });
    throw new ConfigError(
      `全局配置校验失败:\n${messages.join('\n')}`,
      undefined,
      messages.join('; ')
    );
  }
}

// 加载全局配置
export function loadGlobalConfig(configPath?: string): RawGlobalConfig {
  const path = configPath || resolve(process.cwd(), 'eval.config.yaml');
  const config = loadYamlFile(path) as RawGlobalConfig;
  validateGlobalConfig(config);
  return config;
}

// 加载 skill 级配置
export function loadSkillConfig(skillDir: string): RawSkillConfig {
  const configPath = resolve(skillDir, 'eval.yaml');
  const config = loadYamlFile(configPath) as RawSkillConfig;

  if (!config.version) {
    throw new ConfigError('skill 配置缺少 version 字段', configPath);
  }
  if (!config.suite_id) {
    throw new ConfigError('skill 配置缺少 suite_id 字段', configPath);
  }
  if (!config.cases || !Array.isArray(config.cases)) {
    throw new ConfigError('skill 配置缺少 cases 数组', configPath);
  }

  // 检查重复 case id
  const caseIds = new Set<string>();
  for (const testCase of config.cases) {
    if (caseIds.has(testCase.id)) {
      throw new ConfigError(
        `重复的 case id: ${testCase.id}`,
        configPath
      );
    }
    caseIds.add(testCase.id);
  }

  return config;
}

// 合并配置
export function mergeConfigs(
  globalConfig: RawGlobalConfig,
  skillConfig: RawSkillConfig
): EvalSuite {
  const passThreshold = skillConfig.pass_threshold ?? globalConfig.pass_threshold ?? 70;
  const requiredCasePassRate = skillConfig.required_case_pass_rate ?? globalConfig.required_case_pass_rate ?? 1.0;

  // 转换 cases
  const cases: EvalCase[] = skillConfig.cases.map(c => ({
    id: c.id,
    title: c.title,
    prompt: c.prompt,
    shouldTrigger: c.should_trigger,
    required: c.required ?? true,
    type: c.type,
    workspace: c.workspace ? {
      fixtures: c.workspace.fixtures,
      clean: c.workspace.clean,
      env: c.workspace.env,
      initGit: c.workspace.init_git,
    } : undefined,
    checks: c.checks,
    expectedArtifacts: c.expected_artifacts,
    forbiddenArtifacts: c.forbidden_artifacts,
    expectedCommands: c.expected_commands,
    forbiddenCommands: c.forbidden_commands,
    rubric: c.rubric,
    tags: c.tags,
  }));

  // 合并 checks
  const positiveChecks = mergeChecks(
    globalConfig.positive_checks,
    skillConfig.checks,
    globalConfig.checker_execution?.merge_strategy || 'override'
  );
  const negativeChecks = mergeChecks(
    globalConfig.negative_checks,
    skillConfig.checks,
    globalConfig.checker_execution?.merge_strategy || 'override'
  );

  return {
    id: skillConfig.suite_id,
    skillName: '', // 由 skill-loader 填充
    version: skillConfig.version,
    passThreshold,
    requiredCasePassRate,
    cases,
    positiveChecks,
    negativeChecks,
    scoring: {
      enabled: globalConfig.scoring?.enabled ?? false,
      strategy: globalConfig.scoring?.provider,
      rubricPath: globalConfig.scoring?.rubric_schema,
      passThreshold: passThreshold,
    },
  };
}

// 合并 checks
function mergeChecks(
  globalChecks: CheckConfig[],
  skillChecks: CheckConfig[] | undefined,
  mergeStrategy: 'override' | 'append'
): CheckConfig[] {
  if (!skillChecks || skillChecks.length === 0) {
    return globalChecks;
  }

  if (mergeStrategy === 'append') {
    return [...globalChecks, ...skillChecks];
  }

  // override 策略
  const merged = new Map<string, CheckConfig>();
  for (const check of globalChecks) {
    merged.set(check.id, { ...check });
  }
  for (const check of skillChecks) {
    const existing = merged.get(check.id);
    if (existing) {
      merged.set(check.id, { ...existing, ...check });
    } else {
      merged.set(check.id, { ...check });
    }
  }
  return Array.from(merged.values());
}

// 按 checker_execution.order 排序 checks
export function sortChecksByOrder(
  checks: CheckConfig[],
  order: string[] | undefined
): CheckConfig[] {
  if (!order || order.length === 0) {
    return checks;
  }

  const orderMap = new Map<string, number>();
  order.forEach((id, index) => orderMap.set(id, index));

  return [...checks].sort((a, b) => {
    const orderA = orderMap.get(a.id) ?? Number.MAX_SAFE_INTEGER;
    const orderB = orderMap.get(b.id) ?? Number.MAX_SAFE_INTEGER;
    return orderA - orderB;
  });
}

// 导出配置类型
export type { RawGlobalConfig, RawSkillConfig };
