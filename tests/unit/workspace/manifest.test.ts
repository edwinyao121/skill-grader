/**
 * manifest 生成器测试
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdirSync, writeFileSync, rmSync, existsSync, readFileSync } from 'fs';
import { resolve } from 'path';
import { generateManifest, saveManifest } from '../../../src/workspace/manifest.js';

const TEST_DIR = resolve(import.meta.dirname, '../../fixtures/.tmp-manifest');

describe('manifest', () => {
  beforeEach(() => {
    if (existsSync(TEST_DIR)) {
      rmSync(TEST_DIR, { recursive: true, force: true });
    }
    mkdirSync(TEST_DIR, { recursive: true });
  });

  afterEach(() => {
    if (existsSync(TEST_DIR)) {
      rmSync(TEST_DIR, { recursive: true, force: true });
    }
  });

  describe('generateManifest', () => {
    it('should generate manifest for empty directory', () => {
      const manifest = generateManifest(TEST_DIR);
      expect(manifest.rootDir).toBe(TEST_DIR);
      expect(manifest.files).toEqual([]);
    });

    it('should detect files with correct metadata', () => {
      writeFileSync(resolve(TEST_DIR, 'test.ts'), 'console.log("hello")');
      writeFileSync(resolve(TEST_DIR, 'config.yaml'), 'key: value');

      const manifest = generateManifest(TEST_DIR);
      expect(manifest.files).toHaveLength(2);

      const tsFile = manifest.files.find(f => f.path === 'test.ts');
      expect(tsFile).toBeDefined();
      expect(tsFile!.kind).toBe('source');
      expect(tsFile!.sizeBytes).toBeGreaterThan(0);
      expect(tsFile!.sha256).toMatch(/^[a-f0-9]{64}$/);

      const yamlFile = manifest.files.find(f => f.path === 'config.yaml');
      expect(yamlFile).toBeDefined();
      expect(yamlFile!.kind).toBe('config');
    });

    it('should detect nested files', () => {
      mkdirSync(resolve(TEST_DIR, 'src'));
      writeFileSync(resolve(TEST_DIR, 'src/index.ts'), 'export {}');

      const manifest = generateManifest(TEST_DIR);
      expect(manifest.files).toHaveLength(1);
      expect(manifest.files[0].path).toBe('src/index.ts');
    });

    it('should skip hidden directories', () => {
      mkdirSync(resolve(TEST_DIR, '.hidden'));
      writeFileSync(resolve(TEST_DIR, '.hidden/secret.txt'), 'secret');
      writeFileSync(resolve(TEST_DIR, 'visible.txt'), 'visible');

      const manifest = generateManifest(TEST_DIR);
      expect(manifest.files).toHaveLength(1);
      expect(manifest.files[0].path).toBe('visible.txt');
    });

    it('should skip node_modules', () => {
      mkdirSync(resolve(TEST_DIR, 'node_modules'));
      writeFileSync(resolve(TEST_DIR, 'node_modules/pkg.js'), 'module.exports = {}');
      writeFileSync(resolve(TEST_DIR, 'index.js'), 'require("./node_modules/pkg")');

      const manifest = generateManifest(TEST_DIR);
      expect(manifest.files).toHaveLength(1);
      expect(manifest.files[0].path).toBe('index.js');
    });

    it('should classify file types correctly', () => {
      writeFileSync(resolve(TEST_DIR, 'app.ts'), '');
      writeFileSync(resolve(TEST_DIR, 'style.css'), '');
      writeFileSync(resolve(TEST_DIR, 'output.log'), '');
      writeFileSync(resolve(TEST_DIR, 'report.md'), '');
      writeFileSync(resolve(TEST_DIR, 'data.json'), '');
      writeFileSync(resolve(TEST_DIR, 'readme.txt'), '');
      writeFileSync(resolve(TEST_DIR, 'image.png'), '');

      const manifest = generateManifest(TEST_DIR);
      const kindMap = new Map(manifest.files.map(f => [f.path, f.kind]));

      expect(kindMap.get('app.ts')).toBe('source');
      expect(kindMap.get('style.css')).toBe('other');
      expect(kindMap.get('output.log')).toBe('log');
      expect(kindMap.get('report.md')).toBe('report');
      expect(kindMap.get('data.json')).toBe('config');
      expect(kindMap.get('readme.txt')).toBe('log');
      expect(kindMap.get('image.png')).toBe('other');
    });

    it('should sort files by path', () => {
      writeFileSync(resolve(TEST_DIR, 'z.txt'), '');
      writeFileSync(resolve(TEST_DIR, 'a.txt'), '');
      writeFileSync(resolve(TEST_DIR, 'm.txt'), '');

      const manifest = generateManifest(TEST_DIR);
      expect(manifest.files.map(f => f.path)).toEqual(['a.txt', 'm.txt', 'z.txt']);
    });

    it('should produce stable sha256 for same content', () => {
      writeFileSync(resolve(TEST_DIR, 'stable.txt'), 'same content');

      const m1 = generateManifest(TEST_DIR);
      const m2 = generateManifest(TEST_DIR);

      expect(m1.files[0].sha256).toBe(m2.files[0].sha256);
    });

    it('should produce different sha256 for different content', () => {
      writeFileSync(resolve(TEST_DIR, 'a.txt'), 'content A');
      writeFileSync(resolve(TEST_DIR, 'b.txt'), 'content B');

      const manifest = generateManifest(TEST_DIR);
      const shaA = manifest.files.find(f => f.path === 'a.txt')!.sha256;
      const shaB = manifest.files.find(f => f.path === 'b.txt')!.sha256;

      expect(shaA).not.toBe(shaB);
    });
  });

  describe('saveManifest', () => {
    it('should save manifest as JSON file', () => {
      writeFileSync(resolve(TEST_DIR, 'test.txt'), 'hello');
      const manifest = generateManifest(TEST_DIR);

      const outputPath = resolve(TEST_DIR, 'manifest.json');
      saveManifest(manifest, outputPath);

      expect(existsSync(outputPath)).toBe(true);
      const saved = JSON.parse(readFileSync(outputPath, 'utf-8'));
      expect(saved.rootDir).toBe(TEST_DIR);
      expect(saved.files).toHaveLength(1);
    });
  });
});
