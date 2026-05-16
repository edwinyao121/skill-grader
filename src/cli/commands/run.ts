/**
 * run 命令
 * 运行单个 skill 的 eval suite
 */

import { resolve } from 'path';
import { evaluateSuite, type EvaluatorConfig } from '../../core/evaluator.js';
import { loadGlobalConfig } from '../../core/config-loader.js';
import { loadSkillMeta } from '../../core/skill-loader.js';
import { loadEvalSuite } from '../../core/suite-loader.js';
import { generateJsonReport } from '../../report/json.js';
import { generateMarkdownReport } from '../../report/markdown.js';
import { HistoryStore } from '../../history/store.js';
import { CacheManager, buildCacheKey } from '../../history/cache.js';
import { createHash } from 'crypto';
import type { CacheKey, EvalResult } from '../../core/types.js';

export interface RunOptions {
  case?: string;
  force?: boolean;
  concurrency?: string;
  verbose?: boolean;
  quiet?: boolean;
  config?: string;
  output?: string;
  format?: string;
  required?: boolean;
}

function stableHash(value: unknown): string {
  return createHash('sha256')
    .update(stableStringify(value))
    .digest('hex');
}

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(item => stableStringify(item)).join(',')}]`;
  }
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map(key => (
      `${JSON.stringify(key)}:${stableStringify(record[key])}`
    )).join(',')}}`;
  }
  return JSON.stringify(value);
}

function buildRunCacheKey(
  skillPath: string,
  globalConfigPath: string | undefined,
  evaluatorConfig: EvaluatorConfig
): CacheKey {
  const skill = loadSkillMeta(skillPath);
  const { suite, configHash, suiteHash } = loadEvalSuite(skillPath, globalConfigPath);
  let cases = suite.cases;
  if (evaluatorConfig.requiredOnly) {
    cases = cases.filter(c => c.required);
  }
  if (evaluatorConfig.caseIds && evaluatorConfig.caseIds.length > 0) {
    cases = cases.filter(c => evaluatorConfig.caseIds!.includes(c.id));
  }

  const cacheSeed = {
    skillMdHash: skill.skillMdHash,
    filesHash: skill.filesHash,
    configHash,
    suiteHash,
    toolVersion: '0.1.0',
    opencodeVersion: '',
  } as EvalResult;

  return buildCacheKey(cacheSeed, {
    workspaceFixtureHash: stableHash(cases.map(testCase => ({
      id: testCase.id,
      workspace: testCase.workspace ?? null,
    }))),
    rubricsHash: stableHash(cases.map(testCase => ({
      id: testCase.id,
      rubric: testCase.rubric ?? null,
    }))),
    runnerConfigHash: stableHash({
      runner: evaluatorConfig.runnerConfig,
      caseIds: evaluatorConfig.caseIds ?? null,
      requiredOnly: evaluatorConfig.requiredOnly ?? false,
      execution: evaluatorConfig.execution,
    }),
    scoringStrategyHash: stableHash(evaluatorConfig.scoring),
  });
}

export async function runCommand(skillPath: string, options: RunOptions): Promise<number> {
  try {
    const absoluteSkillPath = resolve(skillPath);
    const globalConfigPath = options.config ? resolve(options.config) : undefined;

    // 加载全局配置
    const globalConfig = loadGlobalConfig(globalConfigPath);

    // 构建 evaluator 配置
    const evaluatorConfig: EvaluatorConfig = {
      skillPath: absoluteSkillPath,
      globalConfigPath,
      runnerConfig: {
        runner: globalConfig.opencode.runner,
        sdkPackage: globalConfig.opencode.sdk_package,
        npmPackage: globalConfig.opencode.npm_package,
        minVersion: globalConfig.opencode.min_version,
        installCheck: globalConfig.opencode.install_check,
        server: globalConfig.opencode.server ? {
          mode: globalConfig.opencode.server.mode,
          baseUrl: globalConfig.opencode.server.base_url,
          hostname: globalConfig.opencode.server.hostname,
          port: globalConfig.opencode.server.port,
          startTimeoutMs: globalConfig.opencode.server.start_timeout_ms,
        } : undefined,
        cli: globalConfig.opencode.cli ? {
          enabledAsFallback: globalConfig.opencode.cli.enabled_as_fallback,
          command: globalConfig.opencode.cli.command,
          missingCommandExitCode: globalConfig.opencode.cli.missing_command_exit_code,
          versionCommand: globalConfig.opencode.cli.version_command,
          defaultArgs: globalConfig.opencode.cli.default_args,
        } : undefined,
        model: globalConfig.opencode.model,
        agent: globalConfig.opencode.agent,
        dangerouslySkipPermissions: globalConfig.opencode.dangerously_skip_permissions,
        printLogs: globalConfig.opencode.print_logs,
        logLevel: globalConfig.opencode.log_level,
      },
      execution: {
        timeoutMs: globalConfig.execution.timeout_ms ?? 120000,
        concurrency: options.concurrency ? parseInt(options.concurrency, 10) : (globalConfig.execution.concurrency ?? 2),
        failStrategy: globalConfig.execution.fail_strategy ?? 'continue',
        retryCount: globalConfig.execution.retry_count ?? 1,
        workspaceRoot: globalConfig.execution.workspace_root ?? './artifacts/workspaces',
        keepWorkspaces: globalConfig.execution.keep_workspaces ?? 'failed',
      },
      scoring: {
        enabled: globalConfig.scoring?.enabled ?? false,
        strategy: globalConfig.scoring?.provider,
        rubricPath: globalConfig.scoring?.rubric_schema,
        passThreshold: globalConfig.pass_threshold ?? 70,
      },
      passThreshold: globalConfig.pass_threshold ?? 70,
      requiredCasePassRate: globalConfig.required_case_pass_rate ?? 1.0,
      force: options.force,
      caseIds: options.case ? [options.case] : undefined,
      requiredOnly: options.required,
    };

    const cacheEnabled = globalConfig.cache?.enabled !== false;
    const cacheManager = cacheEnabled
      ? new CacheManager(globalConfig.cache?.file)
      : null;
    const cacheKey = cacheEnabled
      ? buildRunCacheKey(absoluteSkillPath, globalConfigPath, evaluatorConfig)
      : null;

    if (!options.quiet) {
      console.log(`正在评估 skill: ${absoluteSkillPath}`);
      if (options.case) {
        console.log(`只运行 case: ${options.case}`);
      }
    }

    let result: EvalResult | null = null;
    if (cacheManager && cacheKey && !options.force) {
      result = cacheManager.get(cacheKey);
    }

    // 运行评估
    if (!result) {
      result = await evaluateSuite(evaluatorConfig);
      if (cacheManager && cacheKey) {
        cacheManager.set(cacheKey, result);
      }
    }

    // 生成报告
    const outputDir = options.output ? resolve(options.output) : globalConfig.output?.dir ?? './reports';
    const formats = options.format ? options.format.split(',') : (globalConfig.output?.formats ?? ['markdown', 'json']);

    const reportFiles: string[] = [];
    for (const fmt of formats) {
      if (fmt === 'json') {
        const file = generateJsonReport(result, outputDir);
        reportFiles.push(file);
      } else if (fmt === 'markdown') {
        const file = generateMarkdownReport(result, outputDir);
        reportFiles.push(file);
      }
    }
    result.reportFiles = reportFiles;

    // 保存到历史
    const historyStore = new HistoryStore(globalConfig.history?.dir);
    historyStore.save(result);

    // 输出结果
    if (!options.quiet) {
      console.log(`\n评估完成`);
      console.log(`总分: ${result.totalScore}/100`);
      console.log(`结果: ${result.passed ? 'PASSED' : 'FAILED'}`);
      console.log(`报告: ${reportFiles.join(', ')}`);
    }

    if (options.verbose) {
      console.log(`\nCase 详情:`);
      for (const caseResult of result.caseResults) {
        const status = caseResult.passed ? 'PASS' : 'FAIL';
        console.log(`  ${caseResult.id}: ${status} (score: ${caseResult.score})`);
      }
    }

    // 退出码: 0=通过, 1=eval完成但未通过
    return result.passed ? 0 : 1;
  } catch (error) {
    console.error(`错误: ${error instanceof Error ? error.message : String(error)}`);
    return 2; // 运行或配置错误
  }
}
