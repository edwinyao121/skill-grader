/**
 * opencode SDK Runner
 * 使用 @opencode-ai/sdk 控制 opencode server 和 session
 */

import { writeFile } from 'fs/promises';
import { existsSync, mkdirSync } from 'fs';
import { resolve } from 'path';
import type { ExecutionResult, TokenUsage } from '../core/types.js';
import type { TraceEvent, OpencodeRawEvent } from './types.js';
import { adaptRawEvents } from './opencode-trace-adapter.js';

// 错误类型
export class SdkRunnerError extends Error {
  constructor(
    message: string,
    public readonly code: string
  ) {
    super(message);
    this.name = 'SdkRunnerError';
  }
}

// SDK Runner 选项
export interface SdkRunnerOptions {
  prompt: string;
  workspaceDir: string;
  artifactDir: string;
  server?: {
    mode?: 'auto' | 'external';
    baseUrl?: string | null;
    hostname?: string;
    port?: number;
    startTimeoutMs?: number;
  };
  model?: string | null;
  agent?: string | null;
  timeout?: number;
  abortSignal?: AbortSignal;
}

// SDK Runner 结果
export interface SdkRunResult {
  execution: ExecutionResult;
  trace: TraceEvent[];
  rawEvents: unknown[];
}

/**
 * 确保目录存在
 */
function ensureDir(dir: string): void {
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }
}

/**
 * 保存 artifacts（raw events + trace）
 */
async function saveArtifacts(
  artifactDir: string,
  rawEvents: unknown[],
  trace: TraceEvent[]
): Promise<{ rawEventsPath: string; tracePath: string }> {
  ensureDir(artifactDir);

  const rawEventsPath = resolve(artifactDir, 'raw-events.jsonl');
  const rawEventsContent = rawEvents.map(e => JSON.stringify(e)).join('\n') + '\n';
  await writeFile(rawEventsPath, rawEventsContent, 'utf-8');

  const tracePath = resolve(artifactDir, 'trace.json');
  await writeFile(tracePath, JSON.stringify(trace, null, 2), 'utf-8');

  return { rawEventsPath, tracePath };
}

/**
 * 从 raw events 中提取 token usage
 */
function extractTokenUsage(rawEvents: unknown[]): TokenUsage {
  const tokenUsage: TokenUsage = {
    inputTokens: 0,
    outputTokens: 0,
    totalTokens: 0,
  };

  for (const event of rawEvents) {
    const e = event as any;
    if (e.type === 'usage' || (e.payload?.type === 'usage')) {
      const usage = e.payload?.properties || e;
      tokenUsage.inputTokens += usage.inputTokens || usage.input_tokens || 0;
      tokenUsage.outputTokens += usage.outputTokens || usage.output_tokens || 0;
      tokenUsage.totalTokens += usage.totalTokens || usage.total_tokens || 0;
    }
  }

  return tokenUsage;
}

function normalizeSdkEvent(event: unknown): OpencodeRawEvent {
  if (event && typeof event === 'object') {
    return {
      source: 'sdk-sse',
      ...(event as Record<string, unknown>),
    } as OpencodeRawEvent;
  }

  return {
    source: 'sdk-sse',
    type: 'unknown',
    value: event,
  } as OpencodeRawEvent;
}

/**
 * 使用 SDK 运行 opencode case
 */
export async function runWithSdk(options: SdkRunnerOptions): Promise<SdkRunResult> {
  const startTime = Date.now();
  const rawEvents: unknown[] = [];
  let serverUrl: string | undefined;
  let serverClose: (() => void) | undefined;
  let sessionId: string | undefined;
  let client: any;

  // 资源清理状态
  let abortHandler: (() => void) | undefined;
  let iteratorClosed = false;

  try {
    // 动态导入 SDK
    const sdk = await import('@opencode-ai/sdk');

    // 创建 server
    const serverMode = options.server?.mode || 'auto';

    if (serverMode === 'auto') {
      const serverOptions: any = {
        hostname: options.server?.hostname || '127.0.0.1',
        port: options.server?.port || 0,
        timeout: options.server?.startTimeoutMs || 30000,
      };

      const server = await sdk.createOpencodeServer(serverOptions);
      serverUrl = server.url;
      serverClose = server.close;
      client = sdk.createOpencodeClient({
        baseUrl: serverUrl,
        directory: options.workspaceDir,
      });
    } else {
      const baseUrl = options.server?.baseUrl;
      if (!baseUrl) {
        throw new SdkRunnerError(
          '外部 server 模式需要配置 base_url',
          'MISSING_BASE_URL'
        );
      }
      client = sdk.createOpencodeClient({
        baseUrl,
        directory: options.workspaceDir,
      });
      serverUrl = baseUrl;
    }

    // 创建 session
    const session = await client.session.create({
      body: {
        title: `skill-eval: ${options.prompt.slice(0, 50)}`,
      },
    });

    if (!session.data?.id) {
      throw new SdkRunnerError(
        '无法创建 session',
        'SESSION_CREATE_FAILED'
      );
    }

    sessionId = session.data.id;

    // 订阅事件流
    const eventSource = await client.event.subscribe();
    const eventStream = eventSource.stream ?? eventSource.data;

    // 收集事件
    if (eventStream && typeof eventStream[Symbol.asyncIterator] === 'function') {
      const iterator = eventStream[Symbol.asyncIterator]();

      // 发送 prompt
      const promptPromise = client.session.prompt({
        path: { id: sessionId },
        body: {
          parts: [{ type: 'text', text: options.prompt }],
          ...(options.model ? {
            model: {
              providerID: options.model.split('/')[0],
              modelID: options.model.split('/').slice(1).join('/'),
            },
          } : {}),
          ...(options.agent ? { agent: options.agent } : {}),
        },
      });

      // 超时控制
      const timeout = options.timeout || 300000;
      let timeoutId: NodeJS.Timeout | undefined;
      const timeoutPromise = new Promise<never>((_, reject) => {
        timeoutId = setTimeout(() => {
          reject(new SdkRunnerError('执行超时', 'TIMEOUT'));
        }, timeout);
      });

      // 取消信号 — 注册后在 finally 中移除
      if (options.abortSignal) {
        abortHandler = () => {
          client.session.abort({ path: { id: sessionId } }).catch(() => {});
        };
        options.abortSignal.addEventListener('abort', abortHandler);
      }

      // 收集事件直到完成
      const collectEvents = async () => {
        try {
          for await (const event of iterator) {
            rawEvents.push(normalizeSdkEvent(event));
          }
        } catch {
          // 事件流结束或被中断
        } finally {
          iteratorClosed = true;
        }
      };

      // SSE 是长连接，不能等待它自然结束；prompt 完成后短暂 drain 再关闭。
      const collectPromise = collectEvents();
      try {
        await Promise.race([
          promptPromise,
          timeoutPromise,
        ]);

        await new Promise(resolve => setTimeout(resolve, 500));
      } finally {
        if (timeoutId) {
          clearTimeout(timeoutId);
        }
        // 超时或中断后显式关闭 iterator
        if (!iteratorClosed && iterator.return) {
          try {
            await iterator.return(undefined);
          } catch {
            // 忽略关闭错误
          }
        }
        await Promise.race([
          collectPromise,
          new Promise(resolve => setTimeout(resolve, 1000)),
        ]);
      }
    } else {
      await client.session.prompt({
        path: { id: sessionId },
        body: {
          parts: [{ type: 'text', text: options.prompt }],
          ...(options.model ? {
            model: {
              providerID: options.model.split('/')[0],
              modelID: options.model.split('/').slice(1).join('/'),
            },
          } : {}),
          ...(options.agent ? { agent: options.agent } : {}),
        },
      });
    }

    // 保存 artifacts
    const trace = adaptRawEvents(rawEvents as OpencodeRawEvent[]);
    const { rawEventsPath, tracePath } = await saveArtifacts(options.artifactDir, rawEvents, trace);
    const tokenUsage = extractTokenUsage(rawEvents);

    return {
      execution: {
        runner: 'opencode',
        runnerMode: 'sdk',
        serverUrl,
        rawEventFile: rawEventsPath,
        traceFile: tracePath,
        workspaceDir: options.workspaceDir,
        durationMs: Date.now() - startTime,
        timedOut: false,
        tokenUsage,
      },
      trace,
      rawEvents,
    };
  } catch (error) {
    // 超时或错误时中止 session
    if (sessionId && client) {
      try {
        await client.session.abort({ path: { id: sessionId } });
      } catch {
        // 忽略中止错误
      }
    }

    // 保存已收集的 artifacts
    const trace = adaptRawEvents(rawEvents as OpencodeRawEvent[]);
    const { rawEventsPath, tracePath } = await saveArtifacts(options.artifactDir, rawEvents, trace).catch(() => ({
      rawEventsPath: resolve(options.artifactDir, 'raw-events.jsonl'),
      tracePath: resolve(options.artifactDir, 'trace.json'),
    }));

    if (error instanceof SdkRunnerError && error.code === 'TIMEOUT') {
      return {
        execution: {
          runner: 'opencode',
          runnerMode: 'sdk',
          serverUrl,
          rawEventFile: rawEventsPath,
          traceFile: tracePath,
          workspaceDir: options.workspaceDir,
          durationMs: Date.now() - startTime,
          timedOut: true,
          tokenUsage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
        },
        trace,
        rawEvents,
      };
    }

    throw error;
  } finally {
    // 移除 abortSignal 监听器
    if (abortHandler && options.abortSignal) {
      options.abortSignal.removeEventListener('abort', abortHandler);
    }

    // 关闭 server
    if (serverClose) {
      try {
        serverClose();
      } catch {
        // 忽略关闭错误
      }
    }
  }
}
