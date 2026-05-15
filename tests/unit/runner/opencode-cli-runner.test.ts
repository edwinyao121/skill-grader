/**
 * opencode CLI Runner 测试
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { runWithCli, CliRunnerError } from '../../../src/runner/opencode-cli-runner.js';

// Mock child_process
const mockSpawn = vi.fn();
vi.mock('child_process', () => ({
  spawn: (...args: any[]) => mockSpawn(...args),
}));

// Mock file system
vi.mock('fs', () => ({
  writeFileSync: vi.fn(),
}));

describe('opencode-cli-runner', () => {
  let mockChild: any;

  beforeEach(() => {
    vi.clearAllMocks();

    // Create mock child process
    mockChild = {
      stdout: {
        on: vi.fn(),
      },
      stderr: {
        on: vi.fn(),
      },
      on: vi.fn(),
      kill: vi.fn(),
    };

    mockSpawn.mockReturnValue(mockChild);
  });

  // Helper to setup event handlers and return them
  function setupEventHandlers() {
    const eventHandlers: Record<string, Function> = {};
    mockChild.on.mockImplementation((event: string, callback: Function) => {
      eventHandlers[event] = callback;
    });

    const stdoutHandlers: Record<string, Function> = {};
    mockChild.stdout.on.mockImplementation((event: string, callback: Function) => {
      stdoutHandlers[event] = callback;
    });

    const stderrHandlers: Record<string, Function> = {};
    mockChild.stderr.on.mockImplementation((event: string, callback: Function) => {
      stderrHandlers[event] = callback;
    });

    return { eventHandlers, stdoutHandlers, stderrHandlers };
  }

  describe('runWithCli', () => {
    it('should spawn opencode with correct arguments', async () => {
      const { eventHandlers, stdoutHandlers } = setupEventHandlers();

      const resultPromise = runWithCli({
        prompt: 'test prompt',
        workspaceDir: '/tmp/workspace',
        artifactDir: '/tmp/artifacts',
      });

      // 触发事件
      if (stdoutHandlers['data']) {
        stdoutHandlers['data'](Buffer.from('{"type":"session.idle"}\n'));
      }
      if (eventHandlers['close']) {
        eventHandlers['close'](0);
      }

      await resultPromise;

      expect(mockSpawn).toHaveBeenCalledWith(
        'opencode',
        ['run', '--format', 'json', '--dir', '/tmp/workspace', 'test prompt'],
        expect.objectContaining({
          stdio: ['pipe', 'pipe', 'pipe'],
          cwd: '/tmp/workspace',
        })
      );
    });

    it('should use custom command when specified', async () => {
      const { eventHandlers } = setupEventHandlers();

      const resultPromise = runWithCli({
        prompt: 'test prompt',
        workspaceDir: '/tmp/workspace',
        artifactDir: '/tmp/artifacts',
        command: 'custom-opencode',
      });

      // 触发 close 事件
      if (eventHandlers['close']) {
        eventHandlers['close'](0);
      }

      await resultPromise;

      expect(mockSpawn).toHaveBeenCalledWith(
        'custom-opencode',
        expect.any(Array),
        expect.any(Object)
      );
    });

    it('should add model and agent arguments', async () => {
      const { eventHandlers } = setupEventHandlers();

      const resultPromise = runWithCli({
        prompt: 'test prompt',
        workspaceDir: '/tmp/workspace',
        artifactDir: '/tmp/artifacts',
        model: 'anthropic/claude-3-sonnet',
        agent: 'build',
      });

      // 触发 close 事件
      if (eventHandlers['close']) {
        eventHandlers['close'](0);
      }

      await resultPromise;

      expect(mockSpawn).toHaveBeenCalledWith(
        'opencode',
        expect.arrayContaining([
          '--model', 'anthropic/claude-3-sonnet',
          '--agent', 'build',
        ]),
        expect.any(Object)
      );
    });

    it('should add dangerously-skip-permissions flag', async () => {
      const { eventHandlers } = setupEventHandlers();

      const resultPromise = runWithCli({
        prompt: 'test prompt',
        workspaceDir: '/tmp/workspace',
        artifactDir: '/tmp/artifacts',
        dangerouslySkipPermissions: true,
      });

      // 触发 close 事件
      if (eventHandlers['close']) {
        eventHandlers['close'](0);
      }

      await resultPromise;

      expect(mockSpawn).toHaveBeenCalledWith(
        'opencode',
        expect.arrayContaining(['--dangerously-skip-permissions']),
        expect.any(Object)
      );
    });

    it('should add print-logs flag', async () => {
      const { eventHandlers } = setupEventHandlers();

      const resultPromise = runWithCli({
        prompt: 'test prompt',
        workspaceDir: '/tmp/workspace',
        artifactDir: '/tmp/artifacts',
        printLogs: true,
      });

      // 触发 close 事件
      if (eventHandlers['close']) {
        eventHandlers['close'](0);
      }

      await resultPromise;

      expect(mockSpawn).toHaveBeenCalledWith(
        'opencode',
        expect.arrayContaining(['--print-logs']),
        expect.any(Object)
      );
    });

    it('should add log-level argument', async () => {
      const { eventHandlers } = setupEventHandlers();

      const resultPromise = runWithCli({
        prompt: 'test prompt',
        workspaceDir: '/tmp/workspace',
        artifactDir: '/tmp/artifacts',
        logLevel: 'DEBUG',
      });

      // 触发 close 事件
      if (eventHandlers['close']) {
        eventHandlers['close'](0);
      }

      await resultPromise;

      expect(mockSpawn).toHaveBeenCalledWith(
        'opencode',
        expect.arrayContaining(['--log-level', 'DEBUG']),
        expect.any(Object)
      );
    });

    it('should handle command not found error', async () => {
      const { eventHandlers } = setupEventHandlers();

      const resultPromise = runWithCli({
        prompt: 'test prompt',
        workspaceDir: '/tmp/workspace',
        artifactDir: '/tmp/artifacts',
      });

      // 触发 error 事件
      if (eventHandlers['error']) {
        eventHandlers['error'](new Error('ENOENT'));
      }

      await expect(resultPromise).rejects.toThrow('CLI 命令 "opencode" 不存在');
    });

    it('should return execution result with correct structure', async () => {
      const { eventHandlers, stdoutHandlers } = setupEventHandlers();

      const resultPromise = runWithCli({
        prompt: 'test prompt',
        workspaceDir: '/tmp/workspace',
        artifactDir: '/tmp/artifacts',
      });

      // 触发事件
      if (stdoutHandlers['data']) {
        stdoutHandlers['data'](Buffer.from('{"type":"session.idle"}\n'));
      }
      if (eventHandlers['close']) {
        eventHandlers['close'](0);
      }

      const result = await resultPromise;

      expect(result).toHaveProperty('execution');
      expect(result).toHaveProperty('trace');
      expect(result).toHaveProperty('rawEvents');

      expect(result.execution).toMatchObject({
        runner: 'opencode',
        runnerMode: 'cli',
        command: ['opencode', 'run', '--format', 'json', '--dir', '/tmp/workspace', 'test prompt'],
        exitCode: 0,
        workspaceDir: '/tmp/workspace',
      });
    });

    it('should handle timeout with SIGTERM then SIGKILL', async () => {
      setupEventHandlers();

      await expect(
        runWithCli({
          prompt: 'test prompt',
          workspaceDir: '/tmp/workspace',
          artifactDir: '/tmp/artifacts',
          timeout: 100,
        })
      ).rejects.toThrow('执行超时');

      expect(mockChild.kill).toHaveBeenCalledWith('SIGTERM');
    });

    it('should handle NDJSON events split across chunks', async () => {
      const { eventHandlers, stdoutHandlers } = setupEventHandlers();

      const resultPromise = runWithCli({
        prompt: 'test prompt',
        workspaceDir: '/tmp/workspace',
        artifactDir: '/tmp/artifacts',
      });

      // 模拟 NDJSON 行跨 chunk 分割
      if (stdoutHandlers['data']) {
        // 第一个 chunk: 不完整的 JSON 行
        stdoutHandlers['data'](Buffer.from('{"type":"message","conte'));
        // 第二个 chunk: 补全第一行 + 完整的第二行
        stdoutHandlers['data'](Buffer.from('nt":"hello"}\n{"type":"command","cmd":"ls"}\n'));
      }
      if (eventHandlers['close']) {
        eventHandlers['close'](0);
      }

      const result = await resultPromise;

      // 两个事件都应该被解析
      expect(result.rawEvents).toHaveLength(2);
      expect(result.rawEvents[0]).toMatchObject({ type: 'message', content: 'hello' });
      expect(result.rawEvents[1]).toMatchObject({ type: 'command', cmd: 'ls' });
    });

    it('should flush remaining buffer on process close', async () => {
      const { eventHandlers, stdoutHandlers } = setupEventHandlers();

      const resultPromise = runWithCli({
        prompt: 'test prompt',
        workspaceDir: '/tmp/workspace',
        artifactDir: '/tmp/artifacts',
      });

      if (stdoutHandlers['data']) {
        // 发送不以换行符结尾的数据
        stdoutHandlers['data'](Buffer.from('{"type":"session.idle"}'));
      }
      if (eventHandlers['close']) {
        eventHandlers['close'](0);
      }

      const result = await resultPromise;

      // buffer 中的数据应该在 close 时被 flush
      expect(result.rawEvents).toHaveLength(1);
      expect(result.rawEvents[0]).toMatchObject({ type: 'session.idle' });
    });

    it('should handle non-zero exit code', async () => {
      const { eventHandlers } = setupEventHandlers();

      const resultPromise = runWithCli({
        prompt: 'test prompt',
        workspaceDir: '/tmp/workspace',
        artifactDir: '/tmp/artifacts',
      });

      // 触发 close 事件
      if (eventHandlers['close']) {
        eventHandlers['close'](1);
      }

      const result = await resultPromise;

      expect(result.execution.exitCode).toBe(1);
    });
  });
});
