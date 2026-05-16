/**
 * Git hook 安装与脚本行为测试
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { execFileSync } from 'child_process';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { installHooks } from '../../../src/hooks/install.js';

function runGit(cwd: string, args: string[], env?: NodeJS.ProcessEnv): void {
  execFileSync('git', args, {
    cwd,
    stdio: 'ignore',
    env: { ...process.env, ...env },
  });
}

function initRepo(repoDir: string): string {
  mkdirSync(repoDir, { recursive: true });
  runGit(repoDir, ['init']);
  runGit(repoDir, ['config', 'user.name', 'Test']);
  runGit(repoDir, ['config', 'user.email', 'test@example.com']);
  return execFileSync('git', ['branch', '--show-current'], {
    cwd: repoDir,
    encoding: 'utf-8',
  }).trim();
}

function writeSkill(skillDir: string): void {
  mkdirSync(skillDir, { recursive: true });
  writeFileSync(
    join(skillDir, 'SKILL.md'),
    '---\nname: demo-skill\ndescription: demo\n---\n\n# Demo\n'
  );
  writeFileSync(join(skillDir, 'eval.yaml'), 'version: 1\nsuite_id: demo\ncases: []\n');
}

function installIn(repoDir: string): void {
  const originalCwd = process.cwd();
  process.chdir(repoDir);
  try {
    const result = installHooks();
    expect(result.success).toBe(true);
  } finally {
    process.chdir(originalCwd);
  }
}

function writeFakeNpx(fakeBinDir: string, logPath: string, exitCode = 0): void {
  mkdirSync(fakeBinDir, { recursive: true });
  const script = `#!/bin/sh\necho "$@" >> "${logPath}"\nexit ${exitCode}\n`;
  const npxPath = join(fakeBinDir, 'npx');
  writeFileSync(npxPath, script);
  execFileSync('chmod', ['755', npxPath]);
}

describe('installHooks', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = join(tmpdir(), `skill-eval-hooks-${Date.now()}-${Math.random().toString(16).slice(2)}`);
    mkdirSync(tmpDir, { recursive: true });
  });

  afterEach(() => {
    rmSync(tmpDir, { recursive: true, force: true });
  });

  it('应安装可执行的 pre-commit 和 pre-push hook', () => {
    const repoDir = join(tmpDir, 'repo');
    initRepo(repoDir);

    installIn(repoDir);

    for (const hookName of ['pre-commit', 'pre-push']) {
      const hookPath = join(repoDir, '.git/hooks', hookName);
      expect(existsSync(hookPath)).toBe(true);
      expect(statSync(hookPath).mode & 0o111).toBeGreaterThan(0);
    }
  });

  it('pre-commit 应只对 staged skill 目录运行 required cases', () => {
    const repoDir = join(tmpDir, 'repo');
    const fakeBinDir = join(tmpDir, 'fake-bin');
    const npxLog = join(tmpDir, 'npx.log');
    initRepo(repoDir);
    writeSkill(join(repoDir, '.agents/skills/demo-skill'));
    runGit(repoDir, ['add', '.']);
    runGit(repoDir, ['commit', '-m', 'init']);
    installIn(repoDir);
    writeFakeNpx(fakeBinDir, npxLog);

    writeFileSync(join(repoDir, '.agents/skills/demo-skill/eval.yaml'), 'version: 1\nsuite_id: changed\ncases: []\n');
    runGit(repoDir, ['add', '.agents/skills/demo-skill/eval.yaml']);

    execFileSync(join(repoDir, '.git/hooks/pre-commit'), {
      cwd: repoDir,
      env: { ...process.env, PATH: `${fakeBinDir}:${process.env.PATH}` },
    });

    expect(readFileSync(npxLog, 'utf-8')).toContain(
      'skill-eval run .agents/skills/demo-skill --required --quiet'
    );
  });

  it('pre-push 应对相对 upstream 变更的 skill 运行完整 suite', () => {
    const repoDir = join(tmpDir, 'repo');
    const fakeBinDir = join(tmpDir, 'fake-bin');
    const npxLog = join(tmpDir, 'npx.log');
    const baseBranch = initRepo(repoDir);
    writeSkill(join(repoDir, '.agents/skills/demo-skill'));
    runGit(repoDir, ['add', '.']);
    runGit(repoDir, ['commit', '-m', 'init']);
    runGit(repoDir, ['checkout', '-b', 'feature']);
    runGit(repoDir, ['branch', '--set-upstream-to', baseBranch]);
    installIn(repoDir);
    writeFakeNpx(fakeBinDir, npxLog);

    writeFileSync(join(repoDir, '.agents/skills/demo-skill/SKILL.md'), '# Demo changed\n');
    runGit(repoDir, ['add', '.agents/skills/demo-skill/SKILL.md']);
    runGit(repoDir, ['commit', '-m', 'change skill'], { SKILL_EVAL_SKIP: '1' });

    execFileSync(join(repoDir, '.git/hooks/pre-push'), {
      cwd: repoDir,
      env: { ...process.env, PATH: `${fakeBinDir}:${process.env.PATH}` },
    });

    const log = readFileSync(npxLog, 'utf-8');
    expect(log).toContain('skill-eval run .agents/skills/demo-skill');
    expect(log).not.toContain('--required');
  });

  it('SKILL_EVAL_SKIP=1 时应跳过 hook', () => {
    const repoDir = join(tmpDir, 'repo');
    const fakeBinDir = join(tmpDir, 'fake-bin');
    const npxLog = join(tmpDir, 'npx.log');
    initRepo(repoDir);
    writeSkill(join(repoDir, '.agents/skills/demo-skill'));
    runGit(repoDir, ['add', '.']);
    runGit(repoDir, ['commit', '-m', 'init']);
    installIn(repoDir);
    writeFakeNpx(fakeBinDir, npxLog, 1);

    writeFileSync(join(repoDir, '.agents/skills/demo-skill/eval.yaml'), 'version: 1\nsuite_id: changed\ncases: []\n');
    runGit(repoDir, ['add', '.agents/skills/demo-skill/eval.yaml']);

    execFileSync(join(repoDir, '.git/hooks/pre-commit'), {
      cwd: repoDir,
      env: {
        ...process.env,
        PATH: `${fakeBinDir}:${process.env.PATH}`,
        SKILL_EVAL_SKIP: '1',
      },
    });

    expect(existsSync(npxLog)).toBe(false);
  });
});
