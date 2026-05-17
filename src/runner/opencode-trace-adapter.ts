/**
 * opencode Trace Adapter
 * 将 SDK SSE 或 CLI NDJSON raw events 归一化为内部 TraceEvent[]
 */

import type { TraceEvent, OpencodeRawEvent, TraceSkillEvent } from './types.js';

/**
 * 从 raw events 文件内容解析原始事件
 */
export function parseRawEvents(
  content: string,
  source: 'sdk-sse' | 'cli-ndjson'
): OpencodeRawEvent[] {
  const lines = content.split('\n').filter(line => line.trim());
  const events: OpencodeRawEvent[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    try {
      const parsed = JSON.parse(line);
      events.push({
        source,
        ...parsed,
      });
    } catch {
      // 单条解析失败生成 error 事件
      events.push({
        source,
        type: '__parse_error__',
        _raw: line,
        _error: `Line ${i + 1}: invalid JSON`,
      });
    }
  }

  return events;
}

/**
 * 推断 skill 事件的 action 类型
 *
 * SDK 的 tool-call 事件只表示"调用了 skill 工具"，无法区分首次加载与重复触发。
 * 通过检查事件元数据来推断：
 * - 有 skillPath 或明确标记 loaded/read → 对应 action
 * - 否则 → triggered（默认）
 * - 无法判断 → triggered（保守）
 */
function inferSkillAction(raw: OpencodeRawEvent): TraceSkillEvent['action'] {
  // CLI 显式标记
  if (raw.action === 'loaded' || raw.action === 'read') {
    return raw.action;
  }
  // SDK: 如果有 skillPath 且是读取操作
  if (raw.part && (raw.part as Record<string, unknown>).action) {
    const partAction = (raw.part as Record<string, unknown>).action;
    if (partAction === 'loaded' || partAction === 'read') {
      return partAction;
    }
  }
  // 从事件类型名推断：skill.loaded / skill.read
  if (raw.type === 'skill.loaded') return 'loaded';
  if (raw.type === 'skill.read') return 'read';
  return 'triggered';
}

/**
 * 将原始 opencode 事件转换为 TraceEvent[]
 *
 * SDK SSE 事件结构（通过 event subscription 捕获）：
 * - session.created / session.updated
 * - message.created / message.updated
 * - part.created / part.updated (part.type = text | tool-call | tool-result)
 * - usage
 *
 * CLI NDJSON 事件结构（opencode run --format json）：
 * - 每行一个 JSON 对象，包含 type、timestamp 等字段
 */
export function adaptRawEvents(rawEvents: OpencodeRawEvent[]): TraceEvent[] {
  const traceEvents: TraceEvent[] = [];
  const seenCommands = new Set<string>();

  for (const raw of rawEvents) {
    try {
      const events = convertSingleEvent(raw, seenCommands);
      traceEvents.push(...events);
    } catch {
      // 转换失败生成 error 事件
      traceEvents.push({
        type: 'error',
        message: `Failed to adapt event: ${raw.type || 'unknown'}`,
        source: 'adapter',
        timestamp: raw.timestamp ? String(raw.timestamp) : undefined,
      });
    }
  }

  return traceEvents;
}

/**
 * 转换单个原始事件为 TraceEvent[]
 */
function convertSingleEvent(
  raw: OpencodeRawEvent,
  seenCommands: Set<string>
): TraceEvent[] {
  const events: TraceEvent[] = [];
  const timestamp = raw.timestamp ? String(raw.timestamp) : undefined;
  const properties = (raw as Record<string, unknown>).properties as Record<string, unknown> | undefined;
  const rawPart = raw.part ?? (properties?.part as OpencodeRawEvent['part'] | undefined);

  // SDK SSE 事件处理
  if (raw.source === 'sdk-sse') {
    // part.updated / part.created 事件
    if ((
      raw.type === 'part.updated' ||
      raw.type === 'part.created' ||
      raw.type === 'message.part.updated' ||
      raw.type === 'message.part.created'
    ) && rawPart) {
      const part = rawPart as { type: string; [key: string]: unknown };

      // skill tool 调用
      if (part.type === 'tool-call' || part.type === 'tool') {
        const toolName = (part as Record<string, unknown>).tool as string;
        const state = (part as Record<string, unknown>).state as Record<string, unknown> | undefined;
        const toolArgs = (
          (part as Record<string, unknown>).args ??
          (part as Record<string, unknown>).input ??
          state?.input ??
          {}
        ) as Record<string, unknown>;

        if (toolName === 'skill' && toolArgs) {
          const skillName = (toolArgs.name as string) || (toolArgs.skill as string);
          if (!skillName) {
            return events;
          }
          const action = inferSkillAction(raw);
          events.push({
            type: 'skill',
            action,
            skillName,
            skillPath: (toolArgs.path as string) || (toolArgs.skill_path as string) || undefined,
            timestamp,
          });
        }

        // 命令执行
        if (toolName === 'command' || toolName === 'execute_command' || toolName === 'bash') {
          const cmd = (toolArgs.command as string) || (toolArgs.cmd as string) || '';
          if (cmd && !seenCommands.has(cmd)) {
            seenCommands.add(cmd);
            events.push({
              type: 'command',
              phase: 'completed',
              command: cmd,
              timestamp,
            });
          }
        }

        // 文件操作
        if (toolName === 'write' || toolName === 'create_file') {
          const filePath = (toolArgs.path as string) || (toolArgs.file_path as string) || (toolArgs.filePath as string) || '';
          if (filePath) {
            events.push({
              type: 'file',
              action: 'write',
              path: filePath,
              timestamp,
            });
          }
        }

        if (toolName === 'read' || toolName === 'read_file') {
          const filePath = (toolArgs.path as string) || (toolArgs.file_path as string) || (toolArgs.filePath as string) || '';
          if (filePath) {
            events.push({
              type: 'file',
              action: 'read',
              path: filePath,
              timestamp,
            });
          }
        }
      }

      // 文本消息
      if (part.type === 'text') {
        const text = (part as Record<string, unknown>).text as string;
        if (text) {
          events.push({
            type: 'message',
            role: 'assistant',
            content: text.slice(0, 500), // 截断长文本
            timestamp,
          });
        }
      }
    }

    // usage 事件
    if (raw.type === 'usage' || (raw.type === 'part.updated' && (raw as Record<string, unknown>).usage)) {
      const usage = ((raw as Record<string, unknown>).usage || raw) as Record<string, unknown>;
      if (typeof usage.inputTokens === 'number' || typeof usage.input_tokens === 'number') {
        events.push({
          type: 'usage',
          inputTokens: (usage.inputTokens as number) || (usage.input_tokens as number) || 0,
          outputTokens: (usage.outputTokens as number) || (usage.output_tokens as number) || 0,
          totalTokens: (usage.totalTokens as number) || (usage.total_tokens as number) || 0,
          timestamp,
        });
      }
    }

    return events;
  }

  // CLI NDJSON 事件处理
  if (raw.source === 'cli-ndjson') {
    const eventType = raw.type as string;

    // skill 相关事件
    if (eventType === 'skill' || eventType === 'skill.triggered' || eventType === 'skill.loaded' || eventType === 'skill.read') {
      const skillName = (raw.skill as string) || (raw.name as string) || 'unknown';
      const action = inferSkillAction(raw);
      events.push({
        type: 'skill',
        action,
        skillName,
        skillPath: (raw.path as string) || (raw.skill_path as string) || undefined,
        timestamp,
      });
    }

    // 命令执行
    if (eventType === 'command' || eventType === 'command.exec') {
      const cmd = (raw.command as string) || (raw.cmd as string) || '';
      if (cmd && !seenCommands.has(cmd)) {
        seenCommands.add(cmd);
        events.push({
          type: 'command',
          phase: (raw.phase as 'started' | 'completed') || 'completed',
          command: cmd,
          exitCode: raw.exitCode as number | undefined,
          timestamp,
        });
      }
    }

    // 文件操作
    if (eventType === 'file' || eventType === 'file.write' || eventType === 'file.read') {
      const action = eventType.includes('write') ? 'write' : eventType.includes('read') ? 'read' : (raw.action as 'read' | 'write' | 'delete');
      events.push({
        type: 'file',
        action,
        path: (raw.path as string) || '',
        timestamp,
      });
    }

    // 消息
    if (eventType === 'message') {
      events.push({
        type: 'message',
        role: (raw.role as 'user' | 'assistant' | 'system' | 'tool') || 'assistant',
        content: ((raw.content as string) || '').slice(0, 500),
        timestamp,
      });
    }

    // usage
    if (eventType === 'usage') {
      events.push({
        type: 'usage',
        inputTokens: (raw.inputTokens as number) || (raw.input_tokens as number) || 0,
        outputTokens: (raw.outputTokens as number) || (raw.output_tokens as number) || 0,
        totalTokens: (raw.totalTokens as number) || (raw.total_tokens as number) || 0,
        timestamp,
      });
    }

    // 解析错误
    if (eventType === '__parse_error__') {
      events.push({
        type: 'error',
        message: (raw._error as string) || 'Parse error',
        source: 'adapter',
        timestamp,
      });
    }

    return events;
  }

  // 未知来源，跳过
  return events;
}

/**
 * 从 JSONL 内容直接适配为 TraceEvent[]
 */
export function adaptFromJsonl(
  content: string,
  source: 'sdk-sse' | 'cli-ndjson'
): TraceEvent[] {
  const rawEvents = parseRawEvents(content, source);
  return adaptRawEvents(rawEvents);
}
