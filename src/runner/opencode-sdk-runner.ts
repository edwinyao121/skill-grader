/**
 * opencode SDK Runner
 * 使用 @opencode-ai/sdk 控制 opencode server 和 session
 */

import { writeFileSync } from 'fs';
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
 * 使用 SDK 运行 opencode case
 */
export async function runWithSdk(options: SdkRunnerOptions): Promise<SdkRunResult> {
  const startTime = Date.now();
  const rawEvents: unknown[] = [];
  let serverUrl: string | undefined;
  let serverClose: (() => void) | undefined;

  try {
    // 动态导入 SDK
    const sdk = await import('@opencode-ai/sdk');

    // 创建 server
    const serverMode = options.server?.mode || 'auto';
    let client: any;

    if (serverMode === 'auto') {
      // 启动本地 server
      const serverOptions: any = {
        hostname: options.server?.hostname || '127.0.0.1',
        port: options.server?.port || 0, // 随机端口
        timeout: options.server?.startTimeoutMs || 30000,
      };

      const server = await sdk.createOpencodeServer(serverOptions);
      serverUrl = server.url;
      serverClose = server.close;

      // 创建 client 连接到本地 server
      client = sdk.createOpencodeClient({ baseUrl: serverUrl });
    } else {
      // 连接外部 server
      const baseUrl = options.server?.baseUrl;
      if (!baseUrl) {
        throw new SdkRunnerError(
          '外部 server 模式需要配置 base_url',
          'MISSING_BASE_URL'
        );
      }
      client = sdk.createOpencodeClient({ baseUrl });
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

    const sessionId = session.data.id;

    // 订阅事件流
    const eventSource = await client.event.subscribe();
    const eventStream = eventSource.data;

    // 收集事件
    if (eventStream && typeof eventStream[Symbol.asyncIterator] === 'function') {
      // 使用 async iterator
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

      // 等待完成或超时
      const timeout = options.timeout || 300000; // 默认 5 分钟
      let timeoutId: NodeJS.Timeout | undefined;
      const timeoutPromise = new Promise<never>((_, reject) => {
        timeoutId = setTimeout(() => {
          reject(new SdkRunnerError('执行超时', 'TIMEOUT'));
        }, timeout);
      });

      // 取消信号
      if (options.abortSignal) {
        options.abortSignal.addEventListener('abort', () => {
          client.session.abort({ path: { id: sessionId } });
        });
      }

      // 收集事件直到完成
      const collectEvents = async () => {
        try {
          for await (const event of iterator) {
            rawEvents.push(event);
          }
        } catch {
          // 事件流结束
        }
      };

      // 并行执行
      try {
        await Promise.race([
          Promise.all([promptPromise, collectEvents()]),
          timeoutPromise,
        ]);
      } finally {
        if (timeoutId) {
          clearTimeout(timeoutId);
        }
      }
    } else {
      // 简单发送 prompt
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

    // 保存 raw events
    const rawEventsPath = resolve(options.artifactDir, 'raw-events.jsonl');
    const rawEventsContent = rawEvents.map(e => JSON.stringify(e)).join('\n') + '\n';
    writeFileSync(rawEventsPath, rawEventsContent, 'utf-8');

    // 转换为 trace events
    const trace = adaptRawEvents(rawEvents as OpencodeRawEvent[]);

    // 保存 trace
    const tracePath = resolve(options.artifactDir, 'trace.json');
    writeFileSync(tracePath, JSON.stringify(trace, null, 2), 'utf-8');

    // 计算 token usage
    const tokenUsage: TokenUsage = {
      inputTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
    };

    // 从 events 中提取 token usage
    for (const event of rawEvents) {
      const e = event as any;
      if (e.type === 'usage' || (e.payload?.type === 'usage')) {
        const usage = e.payload?.properties || e;
        tokenUsage.inputTokens += usage.inputTokens || usage.input_tokens || 0;
        tokenUsage.outputTokens += usage.outputTokens || usage.output_tokens || 0;
        tokenUsage.totalTokens += usage.totalTokens || usage.total_tokens || 0;
      }
    }

    const durationMs = Date.now() - startTime;

    return {
      execution: {
        runner: 'opencode',
        runnerMode: 'sdk',
        serverUrl,
        rawEventFile: rawEventsPath,
        traceFile: tracePath,
        workspaceDir: options.workspaceDir,
        durationMs,
        timedOut: false,
        tokenUsage,
      },
      trace,
      rawEvents,
    };
  } catch (error) {
    // 保存已收集的 raw events
    const rawEventsPath = resolve(options.artifactDir, 'raw-events.jsonl');
    const rawEventsContent = rawEvents.map(e => JSON.stringify(e)).join('\n') + '\n';
    writeFileSync(rawEventsPath, rawEventsContent, 'utf-8');

    const trace = adaptRawEvents(rawEvents as OpencodeRawEvent[]);
    const tracePath = resolve(options.artifactDir, 'trace.json');
    writeFileSync(tracePath, JSON.stringify(trace, null, 2), 'utf-8');

    // 超时处理 - 返回带 timedOut 标记的结果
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
