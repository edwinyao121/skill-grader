/**
 * opencode Runner e2e 测试
 * 需要设置环境变量 SKILL_EVAL_RUN_OPENCODE_E2E=1 才会运行
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { runCase, checkInstallation } from '../../src/runner/opencode-runner.js';
import { mkdirSync, rmSync, existsSync } from 'fs';
import { resolve } from 'path';

const shouldRunE2E = process.env.SKILL_EVAL_RUN_OPENCODE_E2E === '1';

describe.skipIf(!shouldRunE2E)('opencode-runner e2e', () => {
  const testDir = resolve(process.cwd(), '.test-e2e-runner');
  const workspaceDir = resolve(testDir, 'workspace');
  const artifactDir = resolve(testDir, 'artifacts');

  beforeAll(() => {
    // 创建测试目录
    if (existsSync(testDir)) {
      rmSync(testDir, { recursive: true, force: true });
    }
    mkdirSync(workspaceDir, { recursive: true });
    mkdirSync(artifactDir, { recursive: true });
  });

  afterAll(() => {
    // 清理测试目录
    if (existsSync(testDir)) {
      rmSync(testDir, { recursive: true, force: true });
    }
  });

  describe('checkInstallation', () => {
    it('should detect SDK installation', async () => {
      const result = await checkInstallation({
        runner: 'sdk',
        installCheck: true,
      });

      console.log('SDK installation check:', result);
      expect(result.installed).toBe(true);
    });

    it('should detect CLI installation', async () => {
      const result = await checkInstallation({
        runner: 'cli',
        installCheck: true,
      });

      console.log('CLI installation check:', result);
      // CLI 可能未安装，所以只检查返回结构
      expect(result).toHaveProperty('installed');
    });
  });

  describe('runCase with SDK', () => {
    it('should execute a simple prompt via SDK', async () => {
      const result = await runCase({
        prompt: 'Hello, what is 2+2?',
        workspaceDir,
        artifactDir,
        config: {
          runner: 'sdk',
          installCheck: true,
          server: { mode: 'auto' },
        },
        timeout: 60000, // 1 minute
      });

      console.log('SDK execution result:', {
        runnerMode: result.execution.runnerMode,
        durationMs: result.execution.durationMs,
        timedOut: result.execution.timedOut,
        tokenUsage: result.execution.tokenUsage,
      });

      expect(result.execution.runnerMode).toBe('sdk');
      expect(result.execution.timedOut).toBe(false);
      expect(result.trace).toBeDefined();
      expect(Array.isArray(result.trace)).toBe(true);
      expect(result.rawEvents).toBeDefined();
      expect(Array.isArray(result.rawEvents)).toBe(true);
    }, 120000); // 2 minutes timeout for the test
  });

  describe('runCase with CLI', () => {
    it('should execute a simple prompt via CLI', async () => {
      // 检查 CLI 是否可用
      const installation = await checkInstallation({
        runner: 'cli',
        installCheck: true,
      });

      if (!installation.installed) {
        console.log('CLI not installed, skipping test');
        return;
      }

      const result = await runCase({
        prompt: 'Hello, what is 2+2?',
        workspaceDir,
        artifactDir,
        config: {
          runner: 'cli',
          installCheck: true,
        },
        timeout: 60000, // 1 minute
      });

      console.log('CLI execution result:', {
        runnerMode: result.execution.runnerMode,
        exitCode: result.execution.exitCode,
        durationMs: result.execution.durationMs,
        timedOut: result.execution.timedOut,
        tokenUsage: result.execution.tokenUsage,
      });

      expect(result.execution.runnerMode).toBe('cli');
      expect(result.execution.timedOut).toBe(false);
      expect(result.trace).toBeDefined();
      expect(Array.isArray(result.trace)).toBe(true);
      expect(result.rawEvents).toBeDefined();
      expect(Array.isArray(result.rawEvents)).toBe(true);
    }, 120000); // 2 minutes timeout for the test
  });
});
