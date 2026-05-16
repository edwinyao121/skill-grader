/**
 * Workspace Manager
 * 负责创建 case 隔离目录、注入 fixture、记录 manifest、清理 workspace
 */

import {
  mkdirSync,
  existsSync,
  copyFileSync,
  symlinkSync,
  readFileSync,
  writeFileSync,
  rmSync,
  readdirSync,
  statSync,
} from 'fs';
import { resolve, relative, dirname, isAbsolute } from 'path';
import { generateManifest, saveManifest } from './manifest.js';
import type { WorkspaceConfig, WorkspaceFixture, ArtifactManifest } from '../core/types.js';

// 错误类型
export class WorkspaceError extends Error {
  constructor(
    message: string,
    public readonly workspaceDir?: string,
    public readonly reason?: string
  ) {
    super(message);
    this.name = 'WorkspaceError';
  }
}

/**
 * 校验 id 不包含路径遍历字符
 */
function validateId(id: string, fieldName: string): void {
  if (id.includes('..') || id.includes('/') || id.includes('\\')) {
    throw new WorkspaceError(
      `${fieldName} 包含非法路径字符: ${id}`,
      undefined,
      'path traversal detected'
    );
  }
}

function assertInsideWorkspace(workspaceDir: string, targetPath: string): void {
  const relativePath = relative(workspaceDir, targetPath);
  if (relativePath === '' || (!relativePath.startsWith('..') && !isAbsolute(relativePath))) {
    return;
  }

  throw new WorkspaceError(
    `workspace target 逃逸 workspace_root: ${targetPath}`,
    workspaceDir,
    'workspace path escaped root'
  );
}

/**
 * 创建 case workspace 目录
 */
export function createWorkspace(
  runId: string,
  caseId: string,
  workspaceRoot: string = 'artifacts/workspaces'
): string {
  validateId(runId, 'runId');
  validateId(caseId, 'caseId');
  const workspaceDir = resolve(workspaceRoot, runId, caseId);
  mkdirSync(workspaceDir, { recursive: true });
  return workspaceDir;
}

/**
 * 创建 artifact 输出目录
 */
export function createArtifactDir(
  runId: string,
  caseId: string,
  artifactRoot: string = 'artifacts/runs'
): string {
  validateId(runId, 'runId');
  validateId(caseId, 'caseId');
  const artifactDir = resolve(artifactRoot, runId, 'cases', caseId);
  mkdirSync(artifactDir, { recursive: true });
  return artifactDir;
}

/**
 * 注入 fixture 到 workspace
 */
export function injectFixtures(
  workspaceDir: string,
  fixtures: WorkspaceFixture[],
  templateVars?: Record<string, string>
): void {
  for (const fixture of fixtures) {
    const targetPath = resolve(workspaceDir, fixture.target);
    assertInsideWorkspace(resolve(workspaceDir), targetPath);
    const targetDir = dirname(targetPath);

    // 确保目标目录存在
    if (!existsSync(targetDir)) {
      mkdirSync(targetDir, { recursive: true });
    }

    switch (fixture.type) {
      case 'copy':
        if (!existsSync(fixture.source)) {
          throw new WorkspaceError(
            `fixture 源文件不存在: ${fixture.source}`,
            workspaceDir,
            fixture.source
          );
        }
        copyFileSync(fixture.source, targetPath);
        break;

      case 'symlink':
        if (!existsSync(fixture.source)) {
          throw new WorkspaceError(
            `fixture 源文件不存在: ${fixture.source}`,
            workspaceDir,
            fixture.source
          );
        }
        // 如果目标已存在则先删除
        if (existsSync(targetPath)) {
          rmSync(targetPath);
        }
        // 使用相对路径提高可移植性
        symlinkSync(relative(dirname(targetPath), resolve(fixture.source)), targetPath);
        break;

      case 'template': {
        if (!existsSync(fixture.source)) {
          throw new WorkspaceError(
            `fixture 模板文件不存在: ${fixture.source}`,
            workspaceDir,
            fixture.source
          );
        }
        let content = readFileSync(fixture.source, 'utf-8');
        if (templateVars) {
          for (const [key, value] of Object.entries(templateVars)) {
            content = content.replace(new RegExp(`\\{\\{${key}\\}\\}`, 'g'), value);
          }
        }
        writeFileSync(targetPath, content, 'utf-8');
        break;
      }

      default:
        throw new WorkspaceError(
          `未知的 fixture 类型: ${(fixture as WorkspaceFixture).type}`,
          workspaceDir
        );
    }
  }
}

/**
 * 记录 before manifest
 */
export function recordBeforeManifest(
  workspaceDir: string,
  artifactDir: string
): ArtifactManifest {
  const manifest = generateManifest(workspaceDir);
  saveManifest(manifest, resolve(artifactDir, 'manifest.before.json'));
  return manifest;
}

/**
 * 记录 after manifest
 */
export function recordAfterManifest(
  workspaceDir: string,
  artifactDir: string
): ArtifactManifest {
  const manifest = generateManifest(workspaceDir);
  saveManifest(manifest, resolve(artifactDir, 'manifest.after.json'));
  return manifest;
}

/**
 * 保存 raw events 到 artifact 目录
 */
export function saveRawEvents(
  artifactDir: string,
  events: unknown[],
  format: 'jsonl' | 'json' = 'jsonl'
): string {
  const filePath = resolve(artifactDir, `raw-events.${format}`);

  if (format === 'jsonl') {
    const content = events.map(e => JSON.stringify(e)).join('\n') + '\n';
    writeFileSync(filePath, content, 'utf-8');
  } else {
    writeFileSync(filePath, JSON.stringify(events, null, 2), 'utf-8');
  }

  return filePath;
}

/**
 * 保存 trace 到 artifact 目录
 */
export function saveTrace(artifactDir: string, trace: unknown[]): string {
  const filePath = resolve(artifactDir, 'trace.json');
  writeFileSync(filePath, JSON.stringify(trace, null, 2), 'utf-8');
  return filePath;
}

/**
 * 保存 runner log
 */
export function saveRunnerLog(artifactDir: string, log: string): string {
  const filePath = resolve(artifactDir, 'runner.log');
  writeFileSync(filePath, log, 'utf-8');
  return filePath;
}

/**
 * 清理 workspace
 */
export function cleanupWorkspace(
  workspaceDir: string,
  keepPolicy: 'always' | 'failed' | 'never',
  casePassed?: boolean
): void {
  // always 保留，never 删除
  if (keepPolicy === 'always') return;
  if (keepPolicy === 'never') {
    if (existsSync(workspaceDir)) {
      rmSync(workspaceDir, { recursive: true, force: true });
    }
    return;
  }

  // failed 策略：只在通过时删除
  if (keepPolicy === 'failed' && casePassed === true) {
    if (existsSync(workspaceDir)) {
      rmSync(workspaceDir, { recursive: true, force: true });
    }
  }
}

/**
 * 完整的 workspace 初始化流程
 */
export function initializeCaseWorkspace(
  runId: string,
  caseId: string,
  config: WorkspaceConfig | undefined,
  options: {
    workspaceRoot?: string;
    artifactRoot?: string;
    templateVars?: Record<string, string>;
  } = {}
): { workspaceDir: string; artifactDir: string; beforeManifest: ArtifactManifest } {
  const workspaceDir = createWorkspace(runId, caseId, options.workspaceRoot);
  const artifactDir = createArtifactDir(runId, caseId, options.artifactRoot);

  // 注入 fixture
  if (config?.fixtures && config.fixtures.length > 0) {
    injectFixtures(workspaceDir, config.fixtures, options.templateVars);
  }

  // 记录 before manifest
  const beforeManifest = recordBeforeManifest(workspaceDir, artifactDir);

  return { workspaceDir, artifactDir, beforeManifest };
}
