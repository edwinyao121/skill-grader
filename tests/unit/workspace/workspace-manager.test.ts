/**
 * workspace-manager 测试
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdirSync, writeFileSync, rmSync, existsSync, readFileSync } from 'fs';
import { resolve } from 'path';
import {
  createWorkspace,
  createArtifactDir,
  injectFixtures,
  recordBeforeManifest,
  recordAfterManifest,
  saveRawEvents,
  saveTrace,
  saveRunnerLog,
  cleanupWorkspace,
  initializeCaseWorkspace,
  WorkspaceError,
} from '../../../src/workspace/workspace-manager.js';

const TEST_ROOT = resolve(import.meta.dirname, '../../fixtures/.tmp-workspace');

describe('workspace-manager', () => {
  beforeEach(() => {
    if (existsSync(TEST_ROOT)) {
      rmSync(TEST_ROOT, { recursive: true, force: true });
    }
    mkdirSync(TEST_ROOT, { recursive: true });
  });

  afterEach(() => {
    if (existsSync(TEST_ROOT)) {
      rmSync(TEST_ROOT, { recursive: true, force: true });
    }
  });

  describe('createWorkspace', () => {
    it('should create workspace directory', () => {
      const dir = createWorkspace('run-001', 'case-a', resolve(TEST_ROOT, 'workspaces'));
      expect(existsSync(dir)).toBe(true);
      expect(dir).toContain('run-001');
      expect(dir).toContain('case-a');
    });

    it('should reject runId with path traversal', () => {
      expect(() =>
        createWorkspace('../../etc', 'case-a', resolve(TEST_ROOT, 'workspaces'))
      ).toThrow(WorkspaceError);
    });

    it('should reject caseId with path traversal', () => {
      expect(() =>
        createWorkspace('run-001', '../../../etc/passwd', resolve(TEST_ROOT, 'workspaces'))
      ).toThrow(WorkspaceError);
    });

    it('should reject ids containing slashes', () => {
      expect(() =>
        createWorkspace('run/001', 'case-a', resolve(TEST_ROOT, 'workspaces'))
      ).toThrow(WorkspaceError);
    });
  });

  describe('createArtifactDir', () => {
    it('should create artifact directory structure', () => {
      const dir = createArtifactDir('run-001', 'case-a', resolve(TEST_ROOT, 'runs'));
      expect(existsSync(dir)).toBe(true);
      expect(dir).toContain('cases');
      expect(dir).toContain('case-a');
    });
  });

  describe('injectFixtures', () => {
    let workspaceDir: string;

    beforeEach(() => {
      workspaceDir = resolve(TEST_ROOT, 'ws');
      mkdirSync(workspaceDir, { recursive: true });
    });

    it('should copy fixture files', () => {
      const sourceFile = resolve(TEST_ROOT, 'source.txt');
      writeFileSync(sourceFile, 'fixture content');

      injectFixtures(workspaceDir, [
        { source: sourceFile, target: 'copied.txt', type: 'copy' },
      ]);

      const copied = resolve(workspaceDir, 'copied.txt');
      expect(existsSync(copied)).toBe(true);
      expect(readFileSync(copied, 'utf-8')).toBe('fixture content');
    });

    it('should create symlinks', () => {
      const sourceFile = resolve(TEST_ROOT, 'source.txt');
      writeFileSync(sourceFile, 'link target');

      injectFixtures(workspaceDir, [
        { source: sourceFile, target: 'link.txt', type: 'symlink' },
      ]);

      const linkPath = resolve(workspaceDir, 'link.txt');
      expect(existsSync(linkPath)).toBe(true);
      expect(readFileSync(linkPath, 'utf-8')).toBe('link target');
    });

    it('should process templates with variable substitution', () => {
      const templateFile = resolve(TEST_ROOT, 'template.txt');
      writeFileSync(templateFile, 'Hello {{name}}, welcome to {{project}}!');

      injectFixtures(
        workspaceDir,
        [{ source: templateFile, target: 'output.txt', type: 'template' }],
        { name: 'Alice', project: 'skill-eval' }
      );

      const output = resolve(workspaceDir, 'output.txt');
      expect(readFileSync(output, 'utf-8')).toBe('Hello Alice, welcome to skill-eval!');
    });

    it('should throw on missing source file', () => {
      expect(() =>
        injectFixtures(workspaceDir, [
          { source: '/nonexistent/file.txt', target: 'target.txt', type: 'copy' },
        ])
      ).toThrow(WorkspaceError);
    });

    it('should create target directories if needed', () => {
      const sourceFile = resolve(TEST_ROOT, 'source.txt');
      writeFileSync(sourceFile, 'nested');

      injectFixtures(workspaceDir, [
        { source: sourceFile, target: 'deep/nested/file.txt', type: 'copy' },
      ]);

      expect(existsSync(resolve(workspaceDir, 'deep/nested/file.txt'))).toBe(true);
    });

    it('should reject fixture targets outside workspace', () => {
      const sourceFile = resolve(TEST_ROOT, 'source.txt');
      writeFileSync(sourceFile, 'escape');

      expect(() =>
        injectFixtures(workspaceDir, [
          { source: sourceFile, target: '../escaped.txt', type: 'copy' },
        ])
      ).toThrow(WorkspaceError);

      expect(existsSync(resolve(TEST_ROOT, 'escaped.txt'))).toBe(false);
    });

    it('should throw on unknown fixture type', () => {
      const sourceFile = resolve(TEST_ROOT, 'source.txt');
      writeFileSync(sourceFile, 'content');

      expect(() =>
        injectFixtures(workspaceDir, [
          { source: sourceFile, target: 'target.txt', type: 'unknown' as any },
        ])
      ).toThrow(WorkspaceError);
    });
  });

  describe('manifest recording', () => {
    it('should record before manifest', () => {
      const workspaceDir = resolve(TEST_ROOT, 'ws');
      const artifactDir = resolve(TEST_ROOT, 'artifacts');
      mkdirSync(workspaceDir, { recursive: true });
      mkdirSync(artifactDir, { recursive: true });
      writeFileSync(resolve(workspaceDir, 'file.txt'), 'content');

      const manifest = recordBeforeManifest(workspaceDir, artifactDir);

      expect(manifest.files).toHaveLength(1);
      expect(existsSync(resolve(artifactDir, 'manifest.before.json'))).toBe(true);
    });

    it('should record after manifest', () => {
      const workspaceDir = resolve(TEST_ROOT, 'ws');
      const artifactDir = resolve(TEST_ROOT, 'artifacts');
      mkdirSync(workspaceDir, { recursive: true });
      mkdirSync(artifactDir, { recursive: true });
      writeFileSync(resolve(workspaceDir, 'file.txt'), 'modified');

      const manifest = recordAfterManifest(workspaceDir, artifactDir);

      expect(manifest.files).toHaveLength(1);
      expect(existsSync(resolve(artifactDir, 'manifest.after.json'))).toBe(true);
    });
  });

  describe('save functions', () => {
    let artifactDir: string;

    beforeEach(() => {
      artifactDir = resolve(TEST_ROOT, 'artifacts');
      mkdirSync(artifactDir, { recursive: true });
    });

    it('should save raw events as JSONL', () => {
      const events = [
        { type: 'message', content: 'hello' },
        { type: 'command', command: 'ls' },
      ];

      const filePath = saveRawEvents(artifactDir, events, 'jsonl');
      expect(existsSync(filePath)).toBe(true);

      const lines = readFileSync(filePath, 'utf-8').trim().split('\n');
      expect(lines).toHaveLength(2);
      expect(JSON.parse(lines[0]).type).toBe('message');
    });

    it('should save raw events as JSON', () => {
      const events = [{ type: 'test' }];
      const filePath = saveRawEvents(artifactDir, events, 'json');
      expect(existsSync(filePath)).toBe(true);
    });

    it('should save trace', () => {
      const trace = [{ type: 'skill', action: 'triggered', skillName: 'test' }];
      const filePath = saveTrace(artifactDir, trace);
      expect(existsSync(filePath)).toBe(true);
    });

    it('should save runner log', () => {
      const filePath = saveRunnerLog(artifactDir, 'runner output');
      expect(existsSync(filePath)).toBe(true);
      expect(readFileSync(filePath, 'utf-8')).toBe('runner output');
    });
  });

  describe('cleanupWorkspace', () => {
    let workspaceDir: string;

    beforeEach(() => {
      workspaceDir = resolve(TEST_ROOT, 'ws-to-clean');
      mkdirSync(workspaceDir, { recursive: true });
      writeFileSync(resolve(workspaceDir, 'file.txt'), 'content');
    });

    it('should keep workspace when policy is always', () => {
      cleanupWorkspace(workspaceDir, 'always');
      expect(existsSync(workspaceDir)).toBe(true);
    });

    it('should remove workspace when policy is never', () => {
      cleanupWorkspace(workspaceDir, 'never');
      expect(existsSync(workspaceDir)).toBe(false);
    });

    it('should remove workspace when policy is failed and case passed', () => {
      cleanupWorkspace(workspaceDir, 'failed', true);
      expect(existsSync(workspaceDir)).toBe(false);
    });

    it('should keep workspace when policy is failed and case failed', () => {
      cleanupWorkspace(workspaceDir, 'failed', false);
      expect(existsSync(workspaceDir)).toBe(true);
    });

    it('should keep workspace when policy is failed and result unknown', () => {
      cleanupWorkspace(workspaceDir, 'failed');
      expect(existsSync(workspaceDir)).toBe(true);
    });

    it('should handle non-existent workspace gracefully', () => {
      cleanupWorkspace('/nonexistent/path', 'never');
      // should not throw
    });
  });

  describe('initializeCaseWorkspace', () => {
    it('should create workspace and artifact dirs with manifest', () => {
      const sourceFile = resolve(TEST_ROOT, 'fixture.txt');
      writeFileSync(sourceFile, 'fixture data');

      const result = initializeCaseWorkspace('run-001', 'case-a', {
        fixtures: [{ source: sourceFile, target: 'data.txt', type: 'copy' }],
      }, {
        workspaceRoot: resolve(TEST_ROOT, 'workspaces'),
        artifactRoot: resolve(TEST_ROOT, 'runs'),
      });

      expect(existsSync(result.workspaceDir)).toBe(true);
      expect(existsSync(result.artifactDir)).toBe(true);
      expect(result.beforeManifest.files).toHaveLength(1);
      expect(result.beforeManifest.files[0].path).toBe('data.txt');
    });

    it('should work without fixtures', () => {
      const result = initializeCaseWorkspace('run-001', 'case-b', undefined, {
        workspaceRoot: resolve(TEST_ROOT, 'workspaces'),
        artifactRoot: resolve(TEST_ROOT, 'runs'),
      });

      expect(existsSync(result.workspaceDir)).toBe(true);
      expect(result.beforeManifest.files).toHaveLength(0);
    });
  });
});
