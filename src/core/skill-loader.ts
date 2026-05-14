/**
 * Skill 加载器
 * 负责解析 SKILL.md 和计算 hash
 */

import { readFileSync, existsSync, readdirSync, statSync } from 'fs';
import { resolve, join, relative } from 'path';
import { createHash } from 'crypto';
import matter from 'gray-matter';
import { execSync } from 'child_process';
import type { SkillMeta } from './types.js';

// 错误类型
export class SkillLoaderError extends Error {
  constructor(
    message: string,
    public readonly skillPath?: string,
    public readonly reason?: string
  ) {
    super(message);
    this.name = 'SkillLoaderError';
  }
}

// 计算字符串的 SHA256
function sha256(content: string): string {
  return createHash('sha256').update(content).digest('hex');
}

// 获取 git commit hash
function getGitCommitHash(dir: string): string | null {
  try {
    return execSync('git rev-parse HEAD', { cwd: dir, encoding: 'utf-8' }).trim();
  } catch {
    return null;
  }
}

// 递归获取目录下所有受跟踪的文件
function getTrackedFiles(dir: string): string[] {
  const files: string[] = [];

  function walk(currentDir: string) {
    const entries = readdirSync(currentDir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = join(currentDir, entry.name);

      // 跳过隐藏文件和 node_modules
      if (entry.name.startsWith('.') || entry.name === 'node_modules') {
        continue;
      }

      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (entry.isFile()) {
        files.push(relative(dir, fullPath));
      }
    }
  }

  walk(dir);
  return files.sort();
}

// 计算 filesHash
function calculateFilesHash(skillDir: string): string {
  const files = getTrackedFiles(skillDir);
  const contents = files.map(file => {
    const content = readFileSync(join(skillDir, file), 'utf-8');
    return `${file}:${content}`;
  });
  return sha256(contents.join('\n'));
}

// 加载 skill 元数据
export function loadSkillMeta(skillPath: string): SkillMeta {
  const absolutePath = resolve(skillPath);

  if (!existsSync(absolutePath)) {
    throw new SkillLoaderError(`skill 目录不存在: ${absolutePath}`, absolutePath);
  }

  const skillMdPath = join(absolutePath, 'SKILL.md');
  if (!existsSync(skillMdPath)) {
    throw new SkillLoaderError(`SKILL.md 不存在: ${skillMdPath}`, absolutePath);
  }

  // 解析 SKILL.md front matter
  const skillMdContent = readFileSync(skillMdPath, 'utf-8');
  const { data } = matter(skillMdContent);

  if (!data.name) {
    throw new SkillLoaderError('SKILL.md 缺少 name 字段', absolutePath);
  }
  if (!data.description) {
    throw new SkillLoaderError('SKILL.md 缺少 description 字段', absolutePath);
  }

  // 计算 hash
  const skillMdHash = sha256(skillMdContent);
  const filesHash = calculateFilesHash(absolutePath);
  const gitCommitHash = getGitCommitHash(absolutePath);

  return {
    name: data.name,
    description: data.description,
    path: absolutePath,
    skillMdPath,
    skillMdHash,
    filesHash,
    gitCommitHash,
  };
}
