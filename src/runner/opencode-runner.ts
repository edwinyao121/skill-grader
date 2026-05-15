/**
 * opencode Runner 外观
 * 根据配置选择 SDK 或 CLI runner
 */

import type { ExecutionResult, TokenUsage } from '../core/types.js';
import type { TraceEvent } from './types.js';
import { runWithSdk, type SdkRunnerOptions } from './opencode-sdk-runner.js';
import { runWithCli, type CliRunnerOptions } from './opencode-cli-runner.js';

// 错误类型
export class RunnerError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly runnerMode?: 'sdk' | 'cli'
  ) {
    super(message);
    this.name = 'RunnerError';
  }
}

// Runner 配置
export interface RunnerConfig {
  runner: 'sdk' | 'cli';
  sdkPackage?: string;
  npmPackage?: string;
  minVersion?: string;
  installCheck?: boolean;
  server?: {
    mode?: 'auto' | 'external';
    baseUrl?: string | null;
    hostname?: string;
    port?: number;
    startTimeoutMs?: number;
  };
  cli?: {
    enabledAsFallback?: boolean;
    command?: string;
    missingCommandExitCode?: number;
    versionCommand?: string;
    defaultArgs?: string[];
  };
  model?: string | null;
  agent?: string | null;
  dangerouslySkipPermissions?: boolean;
  printLogs?: boolean;
  logLevel?: string;
}

// Runner 选项
export interface RunOptions {
  prompt: string;
  workspaceDir: string;
  artifactDir: string;
  config: RunnerConfig;
  timeout?: number;
  abortSignal?: AbortSignal;
}

// Runner 结果
export interface RunResult {
  execution: ExecutionResult;
  trace: TraceEvent[];
  rawEvents: unknown[];
}

/**
 * 检查 opencode 安装
 */
export async function checkInstallation(config: RunnerConfig): Promise<{
  installed: boolean;
  version?: string;
  error?: string;
}> {
  if (config.runner === 'sdk') {
    return checkSdkInstallation(config);
  }
  return checkCliInstallation(config);
}

/**
 * 检查 SDK 安装
 */
async function checkSdkInstallation(config: RunnerConfig): Promise<{
  installed: boolean;
  version?: string;
  error?: string;
}> {
  try {
    // 尝试导入 SDK
    const sdkPackage = config.sdkPackage || '@opencode-ai/sdk';
    const sdk = await import(sdkPackage);

    // 检查是否有 createOpencode 或 createOpencodeClient
    if (!sdk.createOpencode && !sdk.createOpencodeClient) {
      return {
        installed: false,
        error: `SDK 包 ${sdkPackage} 缺少必要的导出`,
      };
    }

    // TODO: 检查版本
    return { installed: true };
  } catch (error) {
    return {
      installed: false,
      error: `无法导入 SDK: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

/**
 * 检查 CLI 安装
 */
async function checkCliInstallation(config: RunnerConfig): Promise<{
  installed: boolean;
  version?: string;
  error?: string;
}> {
  const { spawn } = await import('child_process');
  const command = config.cli?.command || 'opencode';

  return new Promise((resolve) => {
    const child = spawn(command, ['--version'], {
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (data: Buffer) => {
      stdout += data.toString();
    });

    child.stderr.on('data', (data: Buffer) => {
      stderr += data.toString();
    });

    child.on('close', (code) => {
      if (code === 0) {
        const version = stdout.trim();
        resolve({ installed: true, version });
      } else {
        resolve({
          installed: false,
          error: `CLI 命令 "${command}" 执行失败: ${stderr || `exit code ${code}`}`,
        });
      }
    });

    child.on('error', (error) => {
      resolve({
        installed: false,
        error: `无法执行 CLI 命令 "${command}": ${error.message}`,
      });
    });

    // 超时处理
    setTimeout(() => {
      child.kill();
      resolve({
        installed: false,
        error: `CLI 命令 "${command}" 版本检查超时`,
      });
    }, 5000);
  });
}

/**
 * 运行 opencode case
 */
export async function runCase(options: RunOptions): Promise<RunResult> {
  const { config } = options;

  // 检查安装
  if (config.installCheck !== false) {
    const installation = await checkInstallation(config);
    if (!installation.installed) {
      throw new RunnerError(
        installation.error || 'opencode 未安装',
        'INSTALLATION_MISSING',
        config.runner
      );
    }
  }

  // 根据配置选择 runner
  if (config.runner === 'sdk') {
    return runWithSdk({
      prompt: options.prompt,
      workspaceDir: options.workspaceDir,
      artifactDir: options.artifactDir,
      server: config.server,
      model: config.model,
      agent: config.agent,
      timeout: options.timeout,
      abortSignal: options.abortSignal,
    });
  }

  // CLI runner
  return runWithCli({
    prompt: options.prompt,
    workspaceDir: options.workspaceDir,
    artifactDir: options.artifactDir,
    command: config.cli?.command,
    defaultArgs: config.cli?.defaultArgs,
    model: config.model,
    agent: config.agent,
    dangerouslySkipPermissions: config.dangerouslySkipPermissions,
    printLogs: config.printLogs,
    logLevel: config.logLevel,
    timeout: options.timeout,
    abortSignal: options.abortSignal,
  });
}
