/**
 * opencode-trace-adapter 测试
 */

import { describe, it, expect } from 'vitest';
import {
  parseRawEvents,
  adaptRawEvents,
  adaptFromJsonl,
} from '../../../src/runner/opencode-trace-adapter.js';
import type { OpencodeRawEvent } from '../../../src/runner/types.js';

describe('opencode-trace-adapter', () => {
  describe('parseRawEvents', () => {
    it('should parse valid JSONL lines', () => {
      const content = '{"type":"message","content":"hello"}\n{"type":"command","command":"ls"}\n';
      const events = parseRawEvents(content, 'cli-ndjson');
      expect(events).toHaveLength(2);
      expect(events[0].source).toBe('cli-ndjson');
      expect(events[0].type).toBe('message');
    });

    it('should handle empty lines', () => {
      const content = '{"type":"a"}\n\n{"type":"b"}\n';
      const events = parseRawEvents(content, 'sdk-sse');
      expect(events).toHaveLength(2);
    });

    it('should generate parse error for invalid JSON', () => {
      const content = '{"type":"valid"}\nnot json\n{"type":"also valid"}\n';
      const events = parseRawEvents(content, 'cli-ndjson');
      expect(events).toHaveLength(3);
      expect(events[1].type).toBe('__parse_error__');
    });
  });

  describe('adaptRawEvents - SDK SSE', () => {
    it('should detect skill tool triggered', () => {
      const raw: OpencodeRawEvent[] = [
        {
          source: 'sdk-sse',
          type: 'part.updated',
          part: {
            type: 'tool-call',
            tool: 'skill',
            args: { name: 'my-skill' },
          },
        },
      ];

      const trace = adaptRawEvents(raw);
      const skillEvents = trace.filter(e => e.type === 'skill');
      expect(skillEvents).toHaveLength(1);
      expect(skillEvents[0]).toMatchObject({
        type: 'skill',
        action: 'triggered',
        skillName: 'my-skill',
      });
    });

    it('should detect command execution', () => {
      const raw: OpencodeRawEvent[] = [
        {
          source: 'sdk-sse',
          type: 'part.updated',
          part: {
            type: 'tool-call',
            tool: 'command',
            args: { command: 'npm test' },
          },
        },
      ];

      const trace = adaptRawEvents(raw);
      const cmdEvents = trace.filter(e => e.type === 'command');
      expect(cmdEvents).toHaveLength(1);
      expect(cmdEvents[0]).toMatchObject({
        type: 'command',
        command: 'npm test',
        phase: 'completed',
      });
    });

    it('should detect file write', () => {
      const raw: OpencodeRawEvent[] = [
        {
          source: 'sdk-sse',
          type: 'part.updated',
          part: {
            type: 'tool-call',
            tool: 'write',
            args: { path: '/tmp/output.txt' },
          },
        },
      ];

      const trace = adaptRawEvents(raw);
      const fileEvents = trace.filter(e => e.type === 'file');
      expect(fileEvents).toHaveLength(1);
      expect(fileEvents[0]).toMatchObject({
        type: 'file',
        action: 'write',
        path: '/tmp/output.txt',
      });
    });

    it('should detect file read', () => {
      const raw: OpencodeRawEvent[] = [
        {
          source: 'sdk-sse',
          type: 'part.updated',
          part: {
            type: 'tool-call',
            tool: 'read',
            args: { path: '/tmp/input.txt' },
          },
        },
      ];

      const trace = adaptRawEvents(raw);
      expect(trace).toHaveLength(1);
      expect(trace[0]).toMatchObject({
        type: 'file',
        action: 'read',
        path: '/tmp/input.txt',
      });
    });

    it('should extract text messages', () => {
      const raw: OpencodeRawEvent[] = [
        {
          source: 'sdk-sse',
          type: 'part.updated',
          part: {
            type: 'text',
            text: 'I will create the file now.',
          },
        },
      ];

      const trace = adaptRawEvents(raw);
      const msgEvents = trace.filter(e => e.type === 'message');
      expect(msgEvents).toHaveLength(1);
      expect(msgEvents[0]).toMatchObject({
        type: 'message',
        role: 'assistant',
        content: 'I will create the file now.',
      });
    });

    it('should deduplicate commands', () => {
      const raw: OpencodeRawEvent[] = [
        {
          source: 'sdk-sse',
          type: 'part.updated',
          part: { type: 'tool-call', tool: 'command', args: { command: 'ls' } },
        },
        {
          source: 'sdk-sse',
          type: 'part.updated',
          part: { type: 'tool-call', tool: 'command', args: { command: 'ls' } },
        },
      ];

      const trace = adaptRawEvents(raw);
      const cmdEvents = trace.filter(e => e.type === 'command');
      expect(cmdEvents).toHaveLength(1);
    });

    it('should infer skill action as loaded when part has action=loaded', () => {
      const raw: OpencodeRawEvent[] = [
        {
          source: 'sdk-sse',
          type: 'part.updated',
          part: {
            type: 'tool-call',
            tool: 'skill',
            action: 'loaded',
            args: { name: 'my-skill', path: '/skills/my-skill' },
          },
        },
      ];

      const trace = adaptRawEvents(raw);
      const skillEvents = trace.filter(e => e.type === 'skill');
      expect(skillEvents).toHaveLength(1);
      expect(skillEvents[0]).toMatchObject({
        type: 'skill',
        action: 'loaded',
        skillName: 'my-skill',
        skillPath: '/skills/my-skill',
      });
    });

    it('should infer skill action as read when part has action=read', () => {
      const raw: OpencodeRawEvent[] = [
        {
          source: 'sdk-sse',
          type: 'part.updated',
          part: {
            type: 'tool-call',
            tool: 'skill',
            action: 'read',
            args: { name: 'my-skill' },
          },
        },
      ];

      const trace = adaptRawEvents(raw);
      const skillEvents = trace.filter(e => e.type === 'skill');
      expect(skillEvents[0]).toMatchObject({
        action: 'read',
      });
    });

    it('should default skill action to triggered when no action metadata', () => {
      const raw: OpencodeRawEvent[] = [
        {
          source: 'sdk-sse',
          type: 'part.updated',
          part: {
            type: 'tool-call',
            tool: 'skill',
            args: { name: 'my-skill' },
          },
        },
      ];

      const trace = adaptRawEvents(raw);
      const skillEvents = trace.filter(e => e.type === 'skill');
      expect(skillEvents[0]).toMatchObject({
        action: 'triggered',
      });
    });

    it('should detect skill tool from real SDK message.part.updated events', () => {
      const raw: OpencodeRawEvent[] = [
        {
          source: 'sdk-sse',
          type: 'message.part.updated',
          properties: {
            part: {
              type: 'tool',
              tool: 'skill',
              state: {
                status: 'running',
                input: { name: 'find-skills' },
              },
            },
          },
        },
        {
          source: 'sdk-sse',
          type: 'message.part.updated',
          properties: {
            part: {
              type: 'text',
              text: 'Suggested weather skills from OpenClaw.',
            },
          },
        },
      ];

      const trace = adaptRawEvents(raw);

      expect(trace).toEqual(expect.arrayContaining([
        expect.objectContaining({
          type: 'skill',
          action: 'triggered',
          skillName: 'find-skills',
        }),
        expect.objectContaining({
          type: 'message',
          role: 'assistant',
          content: 'Suggested weather skills from OpenClaw.',
        }),
      ]));
    });

    it('should skip unknown event types', () => {
      const raw: OpencodeRawEvent[] = [
        { source: 'sdk-sse', type: 'unknown.event.type' },
      ];

      const trace = adaptRawEvents(raw);
      expect(trace).toHaveLength(0);
    });

    it('should handle usage events', () => {
      const raw: OpencodeRawEvent[] = [
        {
          source: 'sdk-sse',
          type: 'usage',
          inputTokens: 100,
          outputTokens: 50,
          totalTokens: 150,
        },
      ];

      const trace = adaptRawEvents(raw);
      const usageEvents = trace.filter(e => e.type === 'usage');
      expect(usageEvents).toHaveLength(1);
      expect(usageEvents[0]).toMatchObject({
        type: 'usage',
        inputTokens: 100,
        outputTokens: 50,
        totalTokens: 150,
      });
    });
  });

  describe('adaptRawEvents - CLI NDJSON', () => {
    it('should detect skill triggered', () => {
      const raw: OpencodeRawEvent[] = [
        { source: 'cli-ndjson', type: 'skill', name: 'test-skill' },
      ];

      const trace = adaptRawEvents(raw);
      expect(trace).toHaveLength(1);
      expect(trace[0]).toMatchObject({
        type: 'skill',
        action: 'triggered',
        skillName: 'test-skill',
      });
    });

    it('should detect command execution', () => {
      const raw: OpencodeRawEvent[] = [
        { source: 'cli-ndjson', type: 'command', command: 'git status' },
      ];

      const trace = adaptRawEvents(raw);
      expect(trace).toHaveLength(1);
      expect(trace[0]).toMatchObject({
        type: 'command',
        command: 'git status',
      });
    });

    it('should detect file operations', () => {
      const raw: OpencodeRawEvent[] = [
        { source: 'cli-ndjson', type: 'file.write', path: '/tmp/test.ts' },
      ];

      const trace = adaptRawEvents(raw);
      expect(trace).toHaveLength(1);
      expect(trace[0]).toMatchObject({
        type: 'file',
        action: 'write',
        path: '/tmp/test.ts',
      });
    });

    it('should detect messages', () => {
      const raw: OpencodeRawEvent[] = [
        { source: 'cli-ndjson', type: 'message', role: 'assistant', content: 'Done!' },
      ];

      const trace = adaptRawEvents(raw);
      expect(trace).toHaveLength(1);
      expect(trace[0]).toMatchObject({
        type: 'message',
        role: 'assistant',
        content: 'Done!',
      });
    });

    it('should handle parse errors', () => {
      const raw: OpencodeRawEvent[] = [
        { source: 'cli-ndjson', type: '__parse_error__', _error: 'Line 3: invalid JSON' },
      ];

      const trace = adaptRawEvents(raw);
      expect(trace).toHaveLength(1);
      expect(trace[0]).toMatchObject({
        type: 'error',
        source: 'adapter',
      });
    });

    it('should infer skill action from CLI action field', () => {
      const raw: OpencodeRawEvent[] = [
        { source: 'cli-ndjson', type: 'skill', name: 'test-skill', action: 'loaded' },
      ];

      const trace = adaptRawEvents(raw);
      expect(trace).toHaveLength(1);
      expect(trace[0]).toMatchObject({
        type: 'skill',
        action: 'loaded',
        skillName: 'test-skill',
      });
    });

    it('should handle skill.loaded event type', () => {
      const raw: OpencodeRawEvent[] = [
        { source: 'cli-ndjson', type: 'skill.loaded', skill: 'test-skill' },
      ];

      const trace = adaptRawEvents(raw);
      expect(trace).toHaveLength(1);
      expect(trace[0]).toMatchObject({
        type: 'skill',
        action: 'loaded',
      });
    });
  });

  describe('adaptFromJsonl', () => {
    it('should parse and adapt in one step', () => {
      const content = '{"type":"skill","name":"my-skill"}\n{"type":"command","command":"ls -la"}\n';
      const trace = adaptFromJsonl(content, 'cli-ndjson');

      expect(trace).toHaveLength(2);
      expect(trace[0].type).toBe('skill');
      expect(trace[1].type).toBe('command');
    });
  });
});
