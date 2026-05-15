/**
 * Artifact Manifest 生成
 * 记录 workspace 中文件的路径、大小、SHA256 和类型
 */

import { readdirSync, statSync, readFileSync, writeFileSync } from 'fs';
import { resolve, relative, extname } from 'path';
import { createHash } from 'crypto';
import type { ArtifactManifest } from '../core/types.js';

// 根据扩展名判断文件类型
function classifyFile(filePath: string): ArtifactManifest['files'][number]['kind'] {
  const ext = extname(filePath).toLowerCase();
  const configExts = ['.yaml', '.yml', '.json', '.toml', '.ini', '.env'];
  const logExts = ['.log', '.txt'];
  const reportExts = ['.md', '.html'];

  if (configExts.includes(ext)) return 'config';
  if (logExts.includes(ext)) return 'log';
  if (reportExts.includes(ext)) return 'report';
  if (['.ts', '.js', '.tsx', '.jsx', '.py', '.go', '.rs'].includes(ext)) return 'source';
  return 'other';
}

// 递归收集目录中的文件
function collectFiles(dir: string, baseDir: string): string[] {
  const results: string[] = [];
  const entries = readdirSync(dir, { withFileTypes: true });

  for (const entry of entries) {
    const fullPath = resolve(dir, entry.name);
    if (entry.isDirectory()) {
      // 跳过隐藏目录和 node_modules
      if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
      results.push(...collectFiles(fullPath, baseDir));
    } else if (entry.isFile()) {
      results.push(fullPath);
    }
  }

  return results;
}

// 计算文件的 SHA256
function computeSha256(filePath: string): string {
  const content = readFileSync(filePath);
  return createHash('sha256').update(content).digest('hex');
}

/**
 * 生成 workspace 的 artifact manifest
 */
export function generateManifest(workspaceDir: string): ArtifactManifest {
  const files = collectFiles(workspaceDir, workspaceDir)
    .map(filePath => {
      const stat = statSync(filePath);
      return {
        path: relative(workspaceDir, filePath),
        sizeBytes: stat.size,
        sha256: computeSha256(filePath),
        kind: classifyFile(filePath),
      };
    })
    .sort((a, b) => a.path.localeCompare(b.path));

  return {
    rootDir: workspaceDir,
    files,
  };
}

/**
 * 将 manifest 保存为 JSON 文件
 */
export function saveManifest(manifest: ArtifactManifest, outputPath: string): void {
  writeFileSync(outputPath, JSON.stringify(manifest, null, 2), 'utf-8');
}
