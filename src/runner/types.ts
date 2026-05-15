/**
 * Trace Event 类型定义
 * 基于 docs/spec/types.md 第 7 节
 */

// 原始 opencode 事件
export interface OpencodeRawEvent {
  source: 'sdk-sse' | 'cli-ndjson';
  type: string;
  timestamp?: number;
  sessionID?: string;
  action?: string;
  part?: {
    type: string;
    id?: string;
    messageID?: string;
    sessionID?: string;
    action?: string;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

// 归一化后的 Trace Event 联合类型
export type TraceEvent =
  | TraceSkillEvent
  | TraceCommandEvent
  | TraceFileEvent
  | TraceMessageEvent
  | TraceUsageEvent
  | TraceErrorEvent;

export interface TraceSkillEvent {
  type: 'skill';
  action: 'triggered' | 'loaded' | 'read';
  skillName: string;
  skillPath?: string;
  timestamp?: string;
}

export interface TraceCommandEvent {
  type: 'command';
  phase: 'started' | 'completed';
  command: string;
  cwd?: string;
  exitCode?: number;
  timestamp?: string;
}

export interface TraceFileEvent {
  type: 'file';
  action: 'read' | 'write' | 'delete';
  path: string;
  timestamp?: string;
}

export interface TraceMessageEvent {
  type: 'message';
  role: 'user' | 'assistant' | 'system' | 'tool';
  content: string;
  timestamp?: string;
}

export interface TraceUsageEvent {
  type: 'usage';
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  timestamp?: string;
}

export interface TraceErrorEvent {
  type: 'error';
  message: string;
  source: 'runner' | 'adapter' | 'agent' | 'checker';
  timestamp?: string;
}
