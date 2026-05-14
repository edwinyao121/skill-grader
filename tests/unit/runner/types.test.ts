import { describe, it, expect } from 'vitest';
import type {
  OpencodeRawEvent,
  TraceEvent,
  TraceSkillEvent,
  TraceCommandEvent,
  TraceFileEvent,
  TraceMessageEvent,
  TraceUsageEvent,
  TraceErrorEvent,
} from '../../../src/runner/types.js';

describe('Runner Types', () => {
  it('should export OpencodeRawEvent interface', () => {
    const event: OpencodeRawEvent = {
      source: 'sdk-sse',
      type: 'message',
      timestamp: Date.now(),
      sessionID: 'session-123',
      part: {
        type: 'tool',
        id: 'tool-1',
        messageID: 'msg-1',
      },
    };
    expect(event.source).toBe('sdk-sse');
    expect(event.type).toBe('message');
  });

  it('should export TraceSkillEvent interface', () => {
    const event: TraceSkillEvent = {
      type: 'skill',
      action: 'triggered',
      skillName: 'test-skill',
      skillPath: '/path/to/skill',
      timestamp: '2024-01-01T00:00:00Z',
    };
    expect(event.type).toBe('skill');
    expect(event.action).toBe('triggered');
  });

  it('should export TraceCommandEvent interface', () => {
    const event: TraceCommandEvent = {
      type: 'command',
      phase: 'completed',
      command: 'npm install',
      cwd: '/tmp/workspace',
      exitCode: 0,
      timestamp: '2024-01-01T00:00:00Z',
    };
    expect(event.type).toBe('command');
    expect(event.phase).toBe('completed');
  });

  it('should export TraceFileEvent interface', () => {
    const event: TraceFileEvent = {
      type: 'file',
      action: 'write',
      path: '/tmp/workspace/package.json',
      timestamp: '2024-01-01T00:00:00Z',
    };
    expect(event.type).toBe('file');
    expect(event.action).toBe('write');
  });

  it('should export TraceMessageEvent interface', () => {
    const event: TraceMessageEvent = {
      type: 'message',
      role: 'assistant',
      content: 'I will help you with that.',
      timestamp: '2024-01-01T00:00:00Z',
    };
    expect(event.type).toBe('message');
    expect(event.role).toBe('assistant');
  });

  it('should export TraceUsageEvent interface', () => {
    const event: TraceUsageEvent = {
      type: 'usage',
      inputTokens: 100,
      outputTokens: 50,
      totalTokens: 150,
      timestamp: '2024-01-01T00:00:00Z',
    };
    expect(event.type).toBe('usage');
    expect(event.totalTokens).toBe(150);
  });

  it('should export TraceErrorEvent interface', () => {
    const event: TraceErrorEvent = {
      type: 'error',
      message: 'Something went wrong',
      source: 'adapter',
      timestamp: '2024-01-01T00:00:00Z',
    };
    expect(event.type).toBe('error');
    expect(event.source).toBe('adapter');
  });

  it('should support TraceEvent union type', () => {
    const events: TraceEvent[] = [
      { type: 'skill', action: 'triggered', skillName: 'test-skill' },
      { type: 'command', phase: 'completed', command: 'npm install' },
      { type: 'file', action: 'write', path: '/tmp/file.txt' },
      { type: 'message', role: 'user', content: 'Hello' },
      { type: 'usage', inputTokens: 100, outputTokens: 50, totalTokens: 150 },
      { type: 'error', message: 'Error', source: 'runner' },
    ];
    expect(events).toHaveLength(6);
  });

  it('should support sdk-sse source', () => {
    const event: OpencodeRawEvent = {
      source: 'sdk-sse',
      type: 'message',
    };
    expect(event.source).toBe('sdk-sse');
  });

  it('should support cli-ndjson source', () => {
    const event: OpencodeRawEvent = {
      source: 'cli-ndjson',
      type: 'tool',
    };
    expect(event.source).toBe('cli-ndjson');
  });

  it('should support all trace event actions for skill', () => {
    const actions: TraceSkillEvent['action'][] = ['triggered', 'loaded', 'read'];
    expect(actions).toHaveLength(3);
  });

  it('should support all trace event phases for command', () => {
    const phases: TraceCommandEvent['phase'][] = ['started', 'completed'];
    expect(phases).toHaveLength(2);
  });

  it('should support all trace event actions for file', () => {
    const actions: TraceFileEvent['action'][] = ['read', 'write', 'delete'];
    expect(actions).toHaveLength(3);
  });

  it('should support all trace event roles for message', () => {
    const roles: TraceMessageEvent['role'][] = ['user', 'assistant', 'system', 'tool'];
    expect(roles).toHaveLength(4);
  });

  it('should support all trace error sources', () => {
    const sources: TraceErrorEvent['source'][] = ['runner', 'adapter', 'agent', 'checker'];
    expect(sources).toHaveLength(4);
  });
});
