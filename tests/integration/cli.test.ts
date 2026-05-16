/**
 * CLI 集成测试
 * 测试命令参数、退出码、模板生成、报告输出
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { resolve, join } from 'path';
import { existsSync, readFileSync, mkdirSync, rmSync, writeFileSync } from 'fs';
import { execFileSync } from 'child_process';

// Mock evaluator
vi.mock('../../src/core/evaluator.js', () => ({
  evaluateSuite: vi.fn(),
  evaluateCase: vi.fn(),
}));

// Mock config-loader
vi.mock('../../src/core/config-loader.js', async () => {
  const actual = await vi.importActual<typeof import('../../src/core/config-loader.js')>(
    '../../src/core/config-loader.js'
  );
  return {
    ...actual,
    loadGlobalConfig: vi.fn(),
  };
});

// Mock report modules
vi.mock('../../src/report/json.js', () => ({
  generateJsonReport: vi.fn(() => '/tmp/reports/test-skill.json'),
}));

vi.mock('../../src/report/markdown.js', () => ({
  generateMarkdownReport: vi.fn(() => '/tmp/reports/test-skill.md'),
}));

// Mock HistoryStore as a class
vi.mock('../../src/history/store.js', () => {
  class MockHistoryStore {
    save = vi.fn();
    load = vi.fn();
    list = vi.fn(() => []);
    getLatest = vi.fn(() => null);
  }
  return { HistoryStore: MockHistoryStore };
});

// Mock CacheManager as a class
vi.mock('../../src/history/cache.js', () => {
  const cacheGetMock = vi.fn(() => null);
  const cacheSetMock = vi.fn();
  const cacheClearMock = vi.fn();
  const cacheSizeMock = vi.fn(() => 0);
  const buildCacheKeyMock = vi.fn(() => ({}));

  class MockCacheManager {
    get = cacheGetMock;
    set = cacheSetMock;
    clear = cacheClearMock;
    size = cacheSizeMock;
  }
  return {
    CacheManager: MockCacheManager,
    buildCacheKey: buildCacheKeyMock,
    __cacheMocks: {
      get: cacheGetMock,
      set: cacheSetMock,
      clear: cacheClearMock,
      size: cacheSizeMock,
      buildCacheKey: buildCacheKeyMock,
    },
  };
});

const fixturesDir = resolve(__dirname, '../fixtures');
const goodSkillPath = resolve(fixturesDir, 'skills/good-skill');
const configPath = resolve(fixturesDir, 'configs/eval.config.yaml');

// 临时目录用于测试文件生成
const tmpDir = resolve(__dirname, '../tmp-cli-test');

// 构建一个标准的 mock EvalResult
function makeEvalResult(overrides: Partial<{
  passed: boolean;
  totalScore: number;
}> = {}) {
  return {
    runId: 'test-run-001',
    skillName: 'good-skill',
    skillPath: goodSkillPath,
    timestamp: new Date().toISOString(),
    toolVersion: '0.1.0',
    opencodeVersion: '1.14.0',
    gitCommitHash: null,
    skillMdHash: 'abc',
    filesHash: 'def',
    configHash: 'ghi',
    suiteHash: 'jkl',
    totalScore: overrides.totalScore ?? 85,
    passed: overrides.passed ?? true,
    caseResults: [],
    summary: {
      totalCases: 2,
      passedCases: overrides.passed !== false ? 2 : 1,
      requiredCases: 2,
      passedRequiredCases: overrides.passed !== false ? 2 : 1,
      truePositive: 1,
      trueNegative: 1,
      falsePositive: 0,
      falseNegative: 0,
      triggerAccuracy: 1.0,
    },
    durationMs: 5000,
    tokenUsage: { inputTokens: 100, outputTokens: 50, totalTokens: 150 },
    reportFiles: [],
  };
}

// 标准 mock 全局配置
function makeGlobalConfig() {
  return {
    version: 1,
    pass_threshold: 70,
    required_case_pass_rate: 1.0,
    opencode: {
      runner: 'sdk' as const,
      sdk_package: '@opencode-ai/sdk',
      npm_package: 'opencode-ai',
      min_version: '1.14.0',
      install_check: false,
      server: {
        mode: 'auto' as const,
        base_url: null,
        hostname: '127.0.0.1',
        port: 4096,
        start_timeout_ms: 5000,
      },
      cli: {
        enabled_as_fallback: true,
        command: 'opencode',
        missing_command_exit_code: 2,
        version_command: 'opencode --version',
        default_args: ['run', '--format', 'json'],
      },
      model: null,
      agent: null,
      dangerously_skip_permissions: false,
      print_logs: false,
      log_level: 'INFO',
    },
    execution: {
      timeout_ms: 60000,
      concurrency: 2,
      fail_strategy: 'continue' as const,
      retry_count: 1,
      workspace_root: 'artifacts/workspaces',
      keep_workspaces: 'failed' as const,
    },
    positive_checks: [
      { id: 'trigger', required: true, weight: 1.0 },
    ],
    negative_checks: [
      { id: 'trigger', required: true, weight: 1.0 },
    ],
    scoring: { enabled: false },
    output: { formats: ['json', 'markdown'], dir: 'reports' },
    history: { dir: 'history', retention: 30 },
    cache: { enabled: true, file: '.eval-cache.json' },
  };
}

describe('CLI 集成测试', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    if (!existsSync(tmpDir)) {
      mkdirSync(tmpDir, { recursive: true });
    }
  });

  afterEach(() => {
    if (existsSync(tmpDir)) {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  describe('run 命令', () => {
    it('应能运行 eval suite 并返回正确退出码', async () => {
      const { runCommand } = await import('../../src/cli/commands/run.js');
      const { evaluateSuite } = await import('../../src/core/evaluator.js');
      const { loadGlobalConfig } = await import('../../src/core/config-loader.js');

      vi.mocked(loadGlobalConfig).mockReturnValue(makeGlobalConfig() as any);
      vi.mocked(evaluateSuite).mockResolvedValue(makeEvalResult() as any);

      const exitCode = await runCommand(goodSkillPath, {
        config: configPath,
        quiet: true,
      });

      expect(exitCode).toBe(0);
      expect(evaluateSuite).toHaveBeenCalled();
    });

    it('评估未通过时应返回退出码 1', async () => {
      const { runCommand } = await import('../../src/cli/commands/run.js');
      const { evaluateSuite } = await import('../../src/core/evaluator.js');
      const { loadGlobalConfig } = await import('../../src/core/config-loader.js');

      vi.mocked(loadGlobalConfig).mockReturnValue(makeGlobalConfig() as any);
      vi.mocked(evaluateSuite).mockResolvedValue(
        makeEvalResult({ passed: false, totalScore: 45 }) as any
      );

      const exitCode = await runCommand(goodSkillPath, {
        config: configPath,
        quiet: true,
      });

      expect(exitCode).toBe(1);
    });

    it('配置错误时应返回退出码 2', async () => {
      const { runCommand } = await import('../../src/cli/commands/run.js');
      const { loadGlobalConfig } = await import('../../src/core/config-loader.js');

      vi.mocked(loadGlobalConfig).mockImplementation(() => {
        throw new Error('配置文件不存在');
      });

      const exitCode = await runCommand(goodSkillPath, {
        config: '/nonexistent/config.yaml',
        quiet: true,
      });

      expect(exitCode).toBe(2);
    });

    it('应支持 --case 选项过滤 case', async () => {
      const { runCommand } = await import('../../src/cli/commands/run.js');
      const { evaluateSuite } = await import('../../src/core/evaluator.js');
      const { loadGlobalConfig } = await import('../../src/core/config-loader.js');

      vi.mocked(loadGlobalConfig).mockReturnValue(makeGlobalConfig() as any);
      vi.mocked(evaluateSuite).mockResolvedValue(
        makeEvalResult({ totalScore: 90 }) as any
      );

      const exitCode = await runCommand(goodSkillPath, {
        case: 'explicit-create',
        config: configPath,
        quiet: true,
      });

      expect(exitCode).toBe(0);
      expect(evaluateSuite).toHaveBeenCalledWith(
        expect.objectContaining({
          caseIds: ['explicit-create'],
        })
      );
    });

    it('应支持 --required 只运行 required cases', async () => {
      const { runCommand } = await import('../../src/cli/commands/run.js');
      const { evaluateSuite } = await import('../../src/core/evaluator.js');
      const { loadGlobalConfig } = await import('../../src/core/config-loader.js');

      vi.mocked(loadGlobalConfig).mockReturnValue(makeGlobalConfig() as any);
      vi.mocked(evaluateSuite).mockResolvedValue(makeEvalResult() as any);

      const exitCode = await runCommand(goodSkillPath, {
        required: true,
        config: configPath,
        quiet: true,
      } as any);

      expect(exitCode).toBe(0);
      expect(evaluateSuite).toHaveBeenCalledWith(
        expect.objectContaining({
          requiredOnly: true,
        })
      );
    });

    it('缓存命中时应跳过 evaluator 并生成报告', async () => {
      const { runCommand } = await import('../../src/cli/commands/run.js');
      const { evaluateSuite } = await import('../../src/core/evaluator.js');
      const { loadGlobalConfig } = await import('../../src/core/config-loader.js');
      const { generateJsonReport } = await import('../../src/report/json.js');
      const cacheModule = await import('../../src/history/cache.js') as any;

      const cachedResult = makeEvalResult({ totalScore: 99 });
      vi.mocked(loadGlobalConfig).mockReturnValue(makeGlobalConfig() as any);
      cacheModule.__cacheMocks.get.mockReturnValueOnce(cachedResult);

      const exitCode = await runCommand(goodSkillPath, {
        config: configPath,
        quiet: true,
      });

      expect(exitCode).toBe(0);
      expect(cacheModule.__cacheMocks.get).toHaveBeenCalledOnce();
      expect(evaluateSuite).not.toHaveBeenCalled();
      expect(generateJsonReport).toHaveBeenCalledWith(cachedResult, 'reports');
    });

    it('缓存未命中时应写入成功结果', async () => {
      const { runCommand } = await import('../../src/cli/commands/run.js');
      const { evaluateSuite } = await import('../../src/core/evaluator.js');
      const { loadGlobalConfig } = await import('../../src/core/config-loader.js');
      const cacheModule = await import('../../src/history/cache.js') as any;

      const result = makeEvalResult();
      vi.mocked(loadGlobalConfig).mockReturnValue(makeGlobalConfig() as any);
      vi.mocked(evaluateSuite).mockResolvedValue(result as any);

      const exitCode = await runCommand(goodSkillPath, {
        config: configPath,
        quiet: true,
      });

      expect(exitCode).toBe(0);
      expect(cacheModule.__cacheMocks.get).toHaveBeenCalledOnce();
      expect(cacheModule.__cacheMocks.set).toHaveBeenCalledWith(expect.any(Object), result);
    });

    it('--force 应跳过缓存读取但仍更新缓存', async () => {
      const { runCommand } = await import('../../src/cli/commands/run.js');
      const { evaluateSuite } = await import('../../src/core/evaluator.js');
      const { loadGlobalConfig } = await import('../../src/core/config-loader.js');
      const cacheModule = await import('../../src/history/cache.js') as any;

      const result = makeEvalResult();
      vi.mocked(loadGlobalConfig).mockReturnValue(makeGlobalConfig() as any);
      vi.mocked(evaluateSuite).mockResolvedValue(result as any);

      const exitCode = await runCommand(goodSkillPath, {
        config: configPath,
        force: true,
        quiet: true,
      });

      expect(exitCode).toBe(0);
      expect(cacheModule.__cacheMocks.get).not.toHaveBeenCalled();
      expect(cacheModule.__cacheMocks.set).toHaveBeenCalledWith(expect.any(Object), result);
    });

    it('通过 CLI 入口解析时应把 --required 传给 run 命令', async () => {
      const { program } = await import('../../src/cli/index.js');
      const { evaluateSuite } = await import('../../src/core/evaluator.js');
      const { loadGlobalConfig } = await import('../../src/core/config-loader.js');

      vi.mocked(loadGlobalConfig).mockReturnValue(makeGlobalConfig() as any);
      vi.mocked(evaluateSuite).mockResolvedValue(makeEvalResult() as any);

      const exitSpy = vi.spyOn(process, 'exit').mockImplementation(((code?: number) => {
        throw new Error(`process.exit:${code}`);
      }) as never);

      await expect(
        program.parseAsync(['run', goodSkillPath, '--required', '--quiet'], {
          from: 'user',
        })
      ).rejects.toThrow('process.exit:0');

      expect(evaluateSuite).toHaveBeenCalledWith(
        expect.objectContaining({
          requiredOnly: true,
        })
      );

      exitSpy.mockRestore();
    });

    it('通过 CLI 入口解析时应把通用 --config 传给 run 命令', async () => {
      const { program } = await import('../../src/cli/index.js');
      const { evaluateSuite } = await import('../../src/core/evaluator.js');
      const { loadGlobalConfig } = await import('../../src/core/config-loader.js');

      vi.mocked(loadGlobalConfig).mockReturnValue(makeGlobalConfig() as any);
      vi.mocked(evaluateSuite).mockResolvedValue(makeEvalResult() as any);

      const exitSpy = vi.spyOn(process, 'exit').mockImplementation(((code?: number) => {
        throw new Error(`process.exit:${code}`);
      }) as never);

      await expect(
        program.parseAsync(['--config', configPath, 'run', goodSkillPath, '--quiet'], {
          from: 'user',
        })
      ).rejects.toThrow('process.exit:0');

      expect(loadGlobalConfig).toHaveBeenCalledWith(configPath);
      expect(evaluateSuite).toHaveBeenCalledWith(
        expect.objectContaining({
          globalConfigPath: configPath,
        })
      );

      exitSpy.mockRestore();
    });
  });

  describe('lint 命令', () => {
    it('有效配置应返回退出码 0', async () => {
      const { lintCommand } = await import('../../src/cli/commands/lint.js');

      const exitCode = await lintCommand(configPath);
      expect(exitCode).toBe(0);
    });

    it('不存在的路径应返回退出码 1', async () => {
      const { lintCommand } = await import('../../src/cli/commands/lint.js');

      const exitCode = await lintCommand('/nonexistent/path');
      expect(exitCode).toBe(1);
    });

    it('有效 skill 目录应返回退出码 0', async () => {
      const { lintCommand } = await import('../../src/cli/commands/lint.js');

      const exitCode = await lintCommand(goodSkillPath);
      expect(exitCode).toBe(0);
    });
  });

  describe('scan 命令', () => {
    it('应扫描 skill 目录并运行每个 suite', async () => {
      const { scanCommand } = await import('../../src/cli/commands/scan.js');
      const { evaluateSuite } = await import('../../src/core/evaluator.js');
      const { loadGlobalConfig } = await import('../../src/core/config-loader.js');

      const skillA = join(tmpDir, 'skills/a');
      const skillB = join(tmpDir, 'skills/nested/b');
      mkdirSync(skillA, { recursive: true });
      mkdirSync(skillB, { recursive: true });
      writeFileSync(join(skillA, 'SKILL.md'), '---\nname: a\ndescription: A\n---\n');
      writeFileSync(join(skillB, 'SKILL.md'), '---\nname: b\ndescription: B\n---\n');
      writeFileSync(join(skillA, 'eval.yaml'), 'version: 1\nsuite_id: a\ncases: []\n');
      writeFileSync(join(skillB, 'eval.yaml'), 'version: 1\nsuite_id: b\ncases: []\n');

      vi.mocked(loadGlobalConfig).mockReturnValue(makeGlobalConfig() as any);
      vi.mocked(evaluateSuite).mockResolvedValue(makeEvalResult() as any);

      const exitCode = await scanCommand(join(tmpDir, 'skills'), {
        config: configPath,
        quiet: true,
      });

      expect(exitCode).toBe(0);
      expect(evaluateSuite).toHaveBeenCalledTimes(2);
      expect(evaluateSuite).toHaveBeenCalledWith(expect.objectContaining({ skillPath: skillA }));
      expect(evaluateSuite).toHaveBeenCalledWith(expect.objectContaining({ skillPath: skillB }));
    });
  });

  describe('case 命令', () => {
    it('应只运行指定 case', async () => {
      const { caseCommand } = await import('../../src/cli/commands/case.js');
      const { evaluateSuite } = await import('../../src/core/evaluator.js');
      const { loadGlobalConfig } = await import('../../src/core/config-loader.js');

      vi.mocked(loadGlobalConfig).mockReturnValue(makeGlobalConfig() as any);
      vi.mocked(evaluateSuite).mockResolvedValue(makeEvalResult() as any);

      const exitCode = await caseCommand(goodSkillPath, 'explicit-create', {
        config: configPath,
      });

      expect(exitCode).toBe(0);
      expect(evaluateSuite).toHaveBeenCalledWith(
        expect.objectContaining({ caseIds: ['explicit-create'] })
      );
    });
  });

  describe('init 命令', () => {
    it('应生成全局配置模板', async () => {
      const { initCommand } = await import('../../src/cli/commands/init.js');

      const originalCwd = process.cwd();
      process.chdir(tmpDir);

      const exitCode = await initCommand();

      expect(exitCode).toBe(0);
      expect(existsSync(join(tmpDir, 'eval.config.yaml'))).toBe(true);

      const content = readFileSync(join(tmpDir, 'eval.config.yaml'), 'utf-8');
      expect(content).toContain('version:');
      expect(content).toContain('opencode:');
      expect(content).toContain('positive_checks:');

      process.chdir(originalCwd);
    });

    it('配置已存在时应返回退出码 1', async () => {
      const { initCommand } = await import('../../src/cli/commands/init.js');

      const originalCwd = process.cwd();
      process.chdir(tmpDir);

      writeFileSync(join(tmpDir, 'eval.config.yaml'), 'existing config');

      const exitCode = await initCommand();

      expect(exitCode).toBe(1);

      process.chdir(originalCwd);
    });
  });

  describe('init-skill 命令', () => {
    it('应为有效 skill 生成 eval.yaml 模板', async () => {
      const { initSkillCommand } = await import('../../src/cli/commands/init-skill.js');

      const tmpSkillDir = join(tmpDir, 'test-skill');
      mkdirSync(tmpSkillDir, { recursive: true });
      writeFileSync(
        join(tmpSkillDir, 'SKILL.md'),
        '---\nname: test-skill\ndescription: A test skill\n---\n\n# Test Skill\n'
      );

      const exitCode = await initSkillCommand(tmpSkillDir);

      expect(exitCode).toBe(0);
      expect(existsSync(join(tmpSkillDir, 'eval.yaml'))).toBe(true);

      const content = readFileSync(join(tmpSkillDir, 'eval.yaml'), 'utf-8');
      expect(content).toContain('version:');
      expect(content).toContain('cases:');
    });

    it('eval.yaml 已存在时应返回退出码 1', async () => {
      const { initSkillCommand } = await import('../../src/cli/commands/init-skill.js');

      const tmpSkillDir = join(tmpDir, 'test-skill-2');
      mkdirSync(tmpSkillDir, { recursive: true });
      writeFileSync(
        join(tmpSkillDir, 'SKILL.md'),
        '---\nname: test-skill\ndescription: A test skill\n---\n\n# Test Skill\n'
      );
      writeFileSync(join(tmpSkillDir, 'eval.yaml'), 'existing config');

      const exitCode = await initSkillCommand(tmpSkillDir);

      expect(exitCode).toBe(1);
    });

    it('无效 skill 目录应返回退出码 1', async () => {
      const { initSkillCommand } = await import('../../src/cli/commands/init-skill.js');

      const exitCode = await initSkillCommand('/nonexistent/path');
      expect(exitCode).toBe(1);
    });
  });

  describe('report 命令', () => {
    it('无历史记录时应返回退出码 2', async () => {
      const { reportCommand } = await import('../../src/cli/commands/report.js');

      const exitCode = await reportCommand('nonexistent-skill', {});
      expect(exitCode).toBe(2);
    });
  });

  describe('history 命令', () => {
    it('无历史记录时应返回退出码 0', async () => {
      const { historyCommand } = await import('../../src/cli/commands/history.js');

      const exitCode = await historyCommand('nonexistent-skill');
      expect(exitCode).toBe(0);
    });
  });

  describe('hook 命令', () => {
    it('未知操作应返回退出码 2', async () => {
      const { hookCommand } = await import('../../src/cli/commands/hook.js');

      const exitCode = await hookCommand('unknown');
      expect(exitCode).toBe(2);
    });

    it('pre-commit 应在只修改 eval.yaml 时触发对应 skill 的评估', async () => {
      const { installHooks } = await import('../../src/hooks/install.js');

      const repoDir = join(tmpDir, 'hook-repo');
      const fakeBinDir = join(tmpDir, 'fake-bin');
      const skillDir = join(repoDir, '.agents/skills/demo-skill');
      mkdirSync(skillDir, { recursive: true });
      mkdirSync(fakeBinDir, { recursive: true });

      execFileSync('git', ['init'], { cwd: repoDir, stdio: 'ignore' });
      writeFileSync(
        join(skillDir, 'SKILL.md'),
        '---\nname: demo-skill\ndescription: demo\n---\n\n# Demo\n'
      );
      writeFileSync(join(skillDir, 'eval.yaml'), 'version: 1\nsuite_id: demo\ncases: []\n');
      execFileSync('git', ['add', '.'], { cwd: repoDir });
      execFileSync(
        'git',
        ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-m', 'init'],
        { cwd: repoDir, stdio: 'ignore' }
      );

      const originalCwd = process.cwd();
      process.chdir(repoDir);
      const installResult = installHooks();
      process.chdir(originalCwd);
      expect(installResult.success).toBe(true);

      const npxLog = join(tmpDir, 'npx.log');
      writeFileSync(
        join(fakeBinDir, 'npx'),
        `#!/bin/sh\necho "$@" >> "${npxLog}"\nexit 0\n`
      );
      execFileSync('chmod', ['755', join(fakeBinDir, 'npx')]);

      writeFileSync(join(skillDir, 'eval.yaml'), 'version: 1\nsuite_id: demo\ncases:\n  - id: changed\n');
      execFileSync('git', ['add', join('.agents/skills/demo-skill/eval.yaml')], { cwd: repoDir });

      execFileSync(join(repoDir, '.git/hooks/pre-commit'), {
        cwd: repoDir,
        env: { ...process.env, PATH: `${fakeBinDir}:${process.env.PATH}` },
      });

      expect(readFileSync(npxLog, 'utf-8')).toContain(
        'skill-eval run .agents/skills/demo-skill --required --quiet'
      );
    });
  });

  describe('退出码', () => {
    it('退出码 0: 通过', async () => {
      const { runCommand } = await import('../../src/cli/commands/run.js');
      const { evaluateSuite } = await import('../../src/core/evaluator.js');
      const { loadGlobalConfig } = await import('../../src/core/config-loader.js');

      vi.mocked(loadGlobalConfig).mockReturnValue(makeGlobalConfig() as any);
      vi.mocked(evaluateSuite).mockResolvedValue(
        makeEvalResult({ passed: true, totalScore: 100 }) as any
      );

      const exitCode = await runCommand(goodSkillPath, { config: configPath, quiet: true });
      expect(exitCode).toBe(0);
    });

    it('退出码 1: eval 完成但未通过', async () => {
      const { runCommand } = await import('../../src/cli/commands/run.js');
      const { evaluateSuite } = await import('../../src/core/evaluator.js');
      const { loadGlobalConfig } = await import('../../src/core/config-loader.js');

      vi.mocked(loadGlobalConfig).mockReturnValue(makeGlobalConfig() as any);
      vi.mocked(evaluateSuite).mockResolvedValue(
        makeEvalResult({ passed: false, totalScore: 30 }) as any
      );

      const exitCode = await runCommand(goodSkillPath, { config: configPath, quiet: true });
      expect(exitCode).toBe(1);
    });

    it('退出码 2: 运行或配置错误', async () => {
      const { runCommand } = await import('../../src/cli/commands/run.js');
      const { loadGlobalConfig } = await import('../../src/core/config-loader.js');

      vi.mocked(loadGlobalConfig).mockImplementation(() => {
        throw new Error('配置文件不存在');
      });

      const exitCode = await runCommand('/nonexistent', { quiet: true });
      expect(exitCode).toBe(2);
    });
  });
});
