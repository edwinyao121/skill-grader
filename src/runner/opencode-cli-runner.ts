/**
 * opencode CLI Runner
 * 使用 opencode CLI 作为 fallback
 */

import { spawn } from 'child_process';
import { writeFileSync } from 'fs';
import { resolve as resolvePath } from 'path';
import type { ExecutionResult, TokenUsage } from '../core/types.js';
import type { TraceEvent, OpencodeRawEvent } from './types.js';
import { adaptRawEvents, parseRawEvents } from './opencode-trace-adapter.js';

// 错误类型
export class CliRunnerError extends Error {
  constructor(
    message: string,
    public readonly code: string
  ) {
    super(message);
    this.name = 'CliRunnerError';
  }
}

// CLI Runner 选项
export interface CliRunnerOptions {
  prompt: string;
  workspaceDir: string;
  artifactDir: string;
  command?: string;
  defaultArgs?: string[];
  model?: string | null;
  agent?: string | null;
  dangerouslySkipPermissions?: boolean;
  printLogs?: boolean;
  logLevel?: string;
  timeout?: number;
  abortSignal?: AbortSignal;
}

// CLI Runner 结果
export interface CliRunResult {
  execution: ExecutionResult;
  trace: TraceEvent[];
  rawEvents: unknown[];
}

/**
 * 使用 CLI 运行 opencode case
 */
export async function runWithCli(options: CliRunnerOptions): Promise<CliRunResult> {
  const startTime = Date.now();
  const command = options.command || 'opencode';

  // 构建命令参数
  const args: string[] = ['run', '--format', 'json', '--dir', options.workspaceDir, options.prompt];

  // 添加可选参数
  if (options.model) {
    args.push('--model', options.model);
  }
  if (options.agent) {
    args.push('--agent', options.agent);
  }
  if (options.dangerouslySkipPermissions) {
    args.push('--dangerously-skip-permissions');
  }
  if (options.printLogs) {
    args.push('--print-logs');
  }
  if (options.logLevel) {
    args.push('--log-level', options.logLevel);
  }

  // 添加默认参数
  if (options.defaultArgs) {
    args.push(...options.defaultArgs);
  }

  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: ['pipe', 'pipe', 'pipe'],
      cwd: options.workspaceDir,
    });

    let stdout = '';
    let stderr = '';
    const rawEvents: unknown[] = [];

    // NDJSON 行缓冲：处理跨 chunk 的行
    let stdoutBuffer = '';

    child.stdout.on('data', (data: Buffer) => {
      const chunk = data.toString();
      stdout += chunk;
      stdoutBuffer += chunk;

      // 按换行符分割，保留最后一个不完整的行在 buffer 中
      const lines = stdoutBuffer.split('\n');
      stdoutBuffer = lines.pop() ?? ''; // 最后一个元素可能是不完整的行

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const event = JSON.parse(trimmed);
          rawEvents.push(event);
        } catch {
          // 忽略解析错误
        }
      }
    });

    // flush 处理：进程结束时处理 buffer 中剩余的内容
    const flushBuffer = () => {
      const trimmed = stdoutBuffer.trim();
      if (trimmed) {
        try {
          const event = JSON.parse(trimmed);
          rawEvents.push(event);
        } catch {
          // 忽略
        }
      }
      stdoutBuffer = '';
    };

    child.stderr.on('data', (data: Buffer) => {
      stderr += data.toString();
    });

    // 超时处理：先 SIGTERM，2 秒后 SIGKILL 兜底
    const timeout = options.timeout || 300000; // 默认 5 分钟
    let timeoutId: NodeJS.Timeout | undefined;
    let sigkillTimeoutId: NodeJS.Timeout | undefined;
    let timedOut = false;

    timeoutId = setTimeout(() => {
      timedOut = true;
      child.kill('SIGTERM');
      // SIGTERM 后 2 秒仍未退出则 SIGKILL
      sigkillTimeoutId = setTimeout(() => {
        try {
          child.kill('SIGKILL');
        } catch {
          // 进程可能已退出
        }
      }, 2000);
      reject(new CliRunnerError('执行超时', 'TIMEOUT'));
    }, timeout);

    // 取消信号
    if (options.abortSignal) {
      options.abortSignal.addEventListener('abort', () => {
        child.kill('SIGTERM');
      });
    }

    child.on('close', (code) => {
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
      if (sigkillTimeoutId) {
        clearTimeout(sigkillTimeoutId);
      }

      // flush buffer 中剩余的不完整行
      flushBuffer();

      // 保存 raw events
      const rawEventsPath = resolvePath(options.artifactDir, 'raw-events.jsonl');
      const rawEventsContent = rawEvents.map(e => JSON.stringify(e)).join('\n') + '\n';
      writeFileSync(rawEventsPath, rawEventsContent, 'utf-8');

      // 转换为 trace events
      const trace = adaptRawEvents(rawEvents as OpencodeRawEvent[]);

      // 保存 trace
      const tracePath = resolvePath(options.artifactDir, 'trace.json');
      writeFileSync(tracePath, JSON.stringify(trace, null, 2), 'utf-8');

      // 保存 stdout/stderr
      const stdoutPath = resolvePath(options.artifactDir, 'stdout.log');
      writeFileSync(stdoutPath, stdout, 'utf-8');

      const stderrPath = resolvePath(options.artifactDir, 'stderr.log');
      writeFileSync(stderrPath, stderr, 'utf-8');

      // 计算 token usage
      const tokenUsage: TokenUsage = {
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
      };

      for (const event of rawEvents) {
        const e = event as any;
        if (e.type === 'usage') {
          tokenUsage.inputTokens += e.inputTokens || e.input_tokens || 0;
          tokenUsage.outputTokens += e.outputTokens || e.output_tokens || 0;
          tokenUsage.totalTokens += e.totalTokens || e.total_tokens || 0;
        }
      }

      const durationMs = Date.now() - startTime;

      resolve({
        execution: {
          runner: 'opencode',
          runnerMode: 'cli',
          command: [command, ...args],
          exitCode: code ?? undefined,
          rawEventFile: rawEventsPath,
          traceFile: tracePath,
          stdoutFile: stdoutPath,
          stderrFile: stderrPath,
          workspaceDir: options.workspaceDir,
          durationMs,
          timedOut: false,
          tokenUsage,
        },
        trace,
        rawEvents,
      });
    });

    child.on('error', (error) => {
      if (timeoutId) {
        clearTimeout(timeoutId);
      }

      if (error.message.includes('ENOENT')) {
        reject(new CliRunnerError(
          `CLI 命令 "${command}" 不存在`,
          'COMMAND_NOT_FOUND'
        ));
      } else {
        reject(new CliRunnerError(
          `CLI 执行失败: ${error.message}`,
          'EXECUTION_ERROR'
        ));
      }
    });
  });
}
