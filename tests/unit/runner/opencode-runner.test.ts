/**
 * opencode Runner 外观测试
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { runCase, checkInstallation, RunnerError } from '../../../src/runner/opencode-runner.js';

// Mock SDK runner
const mockRunWithSdk = vi.fn().mockResolvedValue({
  execution: {
    runner: 'opencode',
    runnerMode: 'sdk',
    serverUrl: 'http://localhost:3000',
    rawEventFile: '/tmp/raw-events.jsonl',
    traceFile: '/tmp/trace.json',
    workspaceDir: '/tmp/workspace',
    durationMs: 1000,
    timedOut: false,
    tokenUsage: { inputTokens: 100, outputTokens: 50, totalTokens: 150 },
  },
  trace: [],
  rawEvents: [],
});

// Mock CLI runner
const mockRunWithCli = vi.fn().mockResolvedValue({
  execution: {
    runner: 'opencode',
    runnerMode: 'cli',
    command: ['opencode', 'run', '--format', 'json'],
    exitCode: 0,
    rawEventFile: '/tmp/raw-events.jsonl',
    traceFile: '/tmp/trace.json',
    stdoutFile: '/tmp/stdout.log',
    stderrFile: '/tmp/stderr.log',
    workspaceDir: '/tmp/workspace',
    durationMs: 1000,
    timedOut: false,
    tokenUsage: { inputTokens: 100, outputTokens: 50, totalTokens: 150 },
  },
  trace: [],
  rawEvents: [],
});

vi.mock('../../../src/runner/opencode-sdk-runner.js', () => ({
  runWithSdk: (...args: any[]) => mockRunWithSdk(...args),
}));

vi.mock('../../../src/runner/opencode-cli-runner.js', () => ({
  runWithCli: (...args: any[]) => mockRunWithCli(...args),
}));

describe('opencode-runner', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('runCase', () => {
    it('should use SDK runner when configured', async () => {
      const result = await runCase({
        prompt: 'test prompt',
        workspaceDir: '/tmp/workspace',
        artifactDir: '/tmp/artifacts',
        config: {
          runner: 'sdk',
          installCheck: false,
        },
      });

      expect(result.execution.runnerMode).toBe('sdk');
      expect(mockRunWithSdk).toHaveBeenCalled();
    });

    it('should use CLI runner when configured', async () => {
      const result = await runCase({
        prompt: 'test prompt',
        workspaceDir: '/tmp/workspace',
        artifactDir: '/tmp/artifacts',
        config: {
          runner: 'cli',
          installCheck: false,
        },
      });

      expect(result.execution.runnerMode).toBe('cli');
      expect(mockRunWithCli).toHaveBeenCalled();
    });

    it('should pass model and agent to runner', async () => {
      await runCase({
        prompt: 'test prompt',
        workspaceDir: '/tmp/workspace',
        artifactDir: '/tmp/artifacts',
        config: {
          runner: 'sdk',
          installCheck: false,
          model: 'anthropic/claude-3-sonnet',
          agent: 'build',
        },
      });

      expect(mockRunWithSdk).toHaveBeenCalledWith(
        expect.objectContaining({
          model: 'anthropic/claude-3-sonnet',
          agent: 'build',
        })
      );
    });

    it('should pass timeout to runner', async () => {
      await runCase({
        prompt: 'test prompt',
        workspaceDir: '/tmp/workspace',
        artifactDir: '/tmp/artifacts',
        config: {
          runner: 'sdk',
          installCheck: false,
        },
        timeout: 60000,
      });

      expect(mockRunWithSdk).toHaveBeenCalledWith(
        expect.objectContaining({
          timeout: 60000,
        })
      );
    });

    it('should pass server config to SDK runner', async () => {
      await runCase({
        prompt: 'test prompt',
        workspaceDir: '/tmp/workspace',
        artifactDir: '/tmp/artifacts',
        config: {
          runner: 'sdk',
          installCheck: false,
          server: {
            mode: 'external',
            baseUrl: 'http://localhost:3000',
          },
        },
      });

      expect(mockRunWithSdk).toHaveBeenCalledWith(
        expect.objectContaining({
          server: {
            mode: 'external',
            baseUrl: 'http://localhost:3000',
          },
        })
      );
    });

    it('should pass CLI config to CLI runner', async () => {
      await runCase({
        prompt: 'test prompt',
        workspaceDir: '/tmp/workspace',
        artifactDir: '/tmp/artifacts',
        config: {
          runner: 'cli',
          installCheck: false,
          cli: {
            command: 'custom-opencode',
            defaultArgs: ['--verbose'],
          },
          dangerouslySkipPermissions: true,
          printLogs: true,
          logLevel: 'DEBUG',
        },
      });

      expect(mockRunWithCli).toHaveBeenCalledWith(
        expect.objectContaining({
          command: 'custom-opencode',
          defaultArgs: ['--verbose'],
          dangerouslySkipPermissions: true,
          printLogs: true,
          logLevel: 'DEBUG',
        })
      );
    });
  });

  describe('checkInstallation', () => {
    it('should check SDK installation', async () => {
      const result = await checkInstallation({
        runner: 'sdk',
        installCheck: true,
      });

      expect(result).toHaveProperty('installed');
    });

    it('should check CLI installation', async () => {
      const result = await checkInstallation({
        runner: 'cli',
        installCheck: true,
      });

      expect(result).toHaveProperty('installed');
    });
  });
});
