/**
 * Git hook 集成测试
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { execFileSync } from 'child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { installHooks } from '../../src/hooks/install.js';

function runGit(cwd: string, args: string[], env?: NodeJS.ProcessEnv): void {
  execFileSync('git', args, {
    cwd,
    stdio: 'ignore',
    env: { ...process.env, ...env },
  });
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

describe('git hooks', () => {
  let tmpDir: string;
  let repoDir: string;
  let fakeBinDir: string;
  let npxLog: string;

  beforeEach(() => {
    tmpDir = join(tmpdir(), `skill-eval-hooks-it-${Date.now()}-${Math.random().toString(16).slice(2)}`);
    repoDir = join(tmpDir, 'repo');
    fakeBinDir = join(tmpDir, 'fake-bin');
    npxLog = join(tmpDir, 'npx.log');

    mkdirSync(join(repoDir, '.agents/skills/demo-skill'), { recursive: true });
    mkdirSync(fakeBinDir, { recursive: true });
    runGit(repoDir, ['init']);
    runGit(repoDir, ['config', 'user.name', 'Test']);
    runGit(repoDir, ['config', 'user.email', 'test@example.com']);
    writeFileSync(
      join(repoDir, '.agents/skills/demo-skill/SKILL.md'),
      '---\nname: demo-skill\ndescription: demo\n---\n\n# Demo\n'
    );
    writeFileSync(join(repoDir, '.agents/skills/demo-skill/eval.yaml'), 'version: 1\nsuite_id: demo\ncases: []\n');
    runGit(repoDir, ['add', '.']);
    runGit(repoDir, ['commit', '-m', 'init']);
    installIn(repoDir);
  });

  afterEach(() => {
    rmSync(tmpDir, { recursive: true, force: true });
  });

  it('变更 skill 且 eval 失败时 pre-commit 应阻止 commit', () => {
    writeFileSync(
      join(fakeBinDir, 'npx'),
      `#!/bin/sh\necho "$@" >> "${npxLog}"\nexit 1\n`
    );
    execFileSync('chmod', ['755', join(fakeBinDir, 'npx')]);
    writeFileSync(join(repoDir, '.agents/skills/demo-skill/eval.yaml'), 'version: 1\nsuite_id: changed\ncases: []\n');
    runGit(repoDir, ['add', '.agents/skills/demo-skill/eval.yaml']);

    expect(() =>
      runGit(repoDir, ['commit', '-m', 'change eval'], {
        PATH: `${fakeBinDir}:${process.env.PATH}`,
      })
    ).toThrow();

    expect(readFileSync(npxLog, 'utf-8')).toContain(
      'skill-eval run .agents/skills/demo-skill --required --quiet'
    );
  });

  it('SKILL_EVAL_SKIP=1 可跳过失败 hook 并完成 commit', () => {
    writeFileSync(
      join(fakeBinDir, 'npx'),
      `#!/bin/sh\necho "$@" >> "${npxLog}"\nexit 1\n`
    );
    execFileSync('chmod', ['755', join(fakeBinDir, 'npx')]);
    writeFileSync(join(repoDir, '.agents/skills/demo-skill/eval.yaml'), 'version: 1\nsuite_id: changed\ncases: []\n');
    runGit(repoDir, ['add', '.agents/skills/demo-skill/eval.yaml']);

    runGit(repoDir, ['commit', '-m', 'skip hook'], {
      PATH: `${fakeBinDir}:${process.env.PATH}`,
      SKILL_EVAL_SKIP: '1',
    });

    expect(existsSync(npxLog)).toBe(false);
    const latest = execFileSync('git', ['log', '--oneline', '-1'], {
      cwd: repoDir,
      encoding: 'utf-8',
    });
    expect(latest).toContain('skip hook');
  });
});
