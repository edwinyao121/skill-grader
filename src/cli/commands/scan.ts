/**
 * scan 命令
 * 扫描目录下所有 skills 并运行 eval suite
 */

import { resolve, join } from 'path';
import { readdirSync, existsSync, statSync } from 'fs';
import { runCommand, type RunOptions } from './run.js';

export interface ScanOptions {
  concurrency?: string;
  verbose?: boolean;
  quiet?: boolean;
  config?: string;
  output?: string;
  format?: string;
}

/**
 * 扫描目录下包含 SKILL.md 的子目录
 */
function findSkillDirs(dir: string): string[] {
  const skillDirs: string[] = [];

  const entries = readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith('.') || entry.name === 'node_modules') {
      continue;
    }

    const fullPath = join(dir, entry.name);
    const skillMdPath = join(fullPath, 'SKILL.md');
    if (existsSync(skillMdPath)) {
      skillDirs.push(fullPath);
    }

    // 递归扫描子目录
    skillDirs.push(...findSkillDirs(fullPath));
  }

  return skillDirs;
}

export async function scanCommand(dir: string, options: ScanOptions): Promise<number> {
  try {
    const absoluteDir = resolve(dir);

    if (!existsSync(absoluteDir)) {
      console.error(`错误: 目录不存在: ${absoluteDir}`);
      return 2;
    }

    // 查找所有 skill 目录
    const skillDirs = findSkillDirs(absoluteDir);

    if (skillDirs.length === 0) {
      console.log(`未找到包含 SKILL.md 的 skill 目录`);
      return 0;
    }

    if (!options.quiet) {
      console.log(`找到 ${skillDirs.length} 个 skill:`);
      for (const dir of skillDirs) {
        console.log(`  ${dir}`);
      }
      console.log('');
    }

    // 并发控制
    const concurrency = options.concurrency ? parseInt(options.concurrency, 10) : 1;
    let exitCode = 0;

    // 分批执行
    for (let i = 0; i < skillDirs.length; i += concurrency) {
      const batch = skillDirs.slice(i, i + concurrency);
      const results = await Promise.all(
        batch.map(skillDir => {
          const runOptions: RunOptions = {
            verbose: options.verbose,
            quiet: options.quiet,
            config: options.config,
            output: options.output,
            format: options.format,
          };
          return runCommand(skillDir, runOptions);
        })
      );

      // 取最差的退出码
      for (const code of results) {
        if (code > exitCode) {
          exitCode = code;
        }
      }
    }

    return exitCode;
  } catch (error) {
    console.error(`错误: ${error instanceof Error ? error.message : String(error)}`);
    return 2;
  }
}
