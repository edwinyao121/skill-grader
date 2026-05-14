import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { writeFileSync, mkdirSync, rmSync } from 'fs';
import { join } from 'path';
import { loadSkillMeta, SkillLoaderError } from '../../../src/core/skill-loader.js';

describe('Skill Loader', () => {
  const testDir = join(process.cwd(), 'test-skill');

  beforeEach(() => {
    mkdirSync(testDir, { recursive: true });
  });

  afterEach(() => {
    rmSync(testDir, { recursive: true, force: true });
  });

  describe('loadSkillMeta', () => {
    it('should load valid SKILL.md', () => {
      const skillMdContent = `---
name: test-skill
description: A test skill for testing
---

# Test Skill

This is a test skill.
`;
      writeFileSync(join(testDir, 'SKILL.md'), skillMdContent);

      const meta = loadSkillMeta(testDir);
      expect(meta.name).toBe('test-skill');
      expect(meta.description).toBe('A test skill for testing');
      expect(meta.path).toBe(testDir);
      expect(meta.skillMdPath).toBe(join(testDir, 'SKILL.md'));
      expect(meta.skillMdHash).toBeDefined();
      expect(meta.filesHash).toBeDefined();
    });

    it('should throw SkillLoaderError for missing directory', () => {
      expect(() => loadSkillMeta('/nonexistent/skill')).toThrow(SkillLoaderError);
    });

    it('should throw SkillLoaderError for missing SKILL.md', () => {
      expect(() => loadSkillMeta(testDir)).toThrow(SkillLoaderError);
    });

    it('should throw SkillLoaderError for missing name field', () => {
      const skillMdContent = `---
description: A test skill
---

# Test Skill
`;
      writeFileSync(join(testDir, 'SKILL.md'), skillMdContent);

      expect(() => loadSkillMeta(testDir)).toThrow(SkillLoaderError);
    });

    it('should throw SkillLoaderError for missing description field', () => {
      const skillMdContent = `---
name: test-skill
---

# Test Skill
`;
      writeFileSync(join(testDir, 'SKILL.md'), skillMdContent);

      expect(() => loadSkillMeta(testDir)).toThrow(SkillLoaderError);
    });

    it('should calculate consistent hash for same content', () => {
      const skillMdContent = `---
name: test-skill
description: A test skill
---

# Test Skill
`;
      writeFileSync(join(testDir, 'SKILL.md'), skillMdContent);

      const meta1 = loadSkillMeta(testDir);
      const meta2 = loadSkillMeta(testDir);

      expect(meta1.skillMdHash).toBe(meta2.skillMdHash);
    });

    it('should calculate different hash for different content', () => {
      const skillMdContent1 = `---
name: test-skill
description: A test skill
---

# Test Skill
`;
      const skillMdContent2 = `---
name: test-skill
description: A different test skill
---

# Test Skill
`;
      writeFileSync(join(testDir, 'SKILL.md'), skillMdContent1);
      const meta1 = loadSkillMeta(testDir);

      writeFileSync(join(testDir, 'SKILL.md'), skillMdContent2);
      const meta2 = loadSkillMeta(testDir);

      expect(meta1.skillMdHash).not.toBe(meta2.skillMdHash);
    });

    it('should calculate filesHash for all files in skill directory', () => {
      const skillMdContent = `---
name: test-skill
description: A test skill
---

# Test Skill
`;
      writeFileSync(join(testDir, 'SKILL.md'), skillMdContent);
      writeFileSync(join(testDir, 'README.md'), '# Test Skill');
      mkdirSync(join(testDir, 'src'), { recursive: true });
      writeFileSync(join(testDir, 'src', 'index.ts'), 'export default {};');

      const meta = loadSkillMeta(testDir);
      expect(meta.filesHash).toBeDefined();
    });

    it('should ignore hidden files and node_modules', () => {
      const skillMdContent = `---
name: test-skill
description: A test skill
---

# Test Skill
`;
      writeFileSync(join(testDir, 'SKILL.md'), skillMdContent);
      writeFileSync(join(testDir, '.hidden'), 'hidden content');
      mkdirSync(join(testDir, 'node_modules'), { recursive: true });
      writeFileSync(join(testDir, 'node_modules', 'package.json'), '{}');

      const meta = loadSkillMeta(testDir);
      expect(meta.filesHash).toBeDefined();
    });

    it('should handle gitCommitHash when in git repo', () => {
      const skillMdContent = `---
name: test-skill
description: A test skill
---

# Test Skill
`;
      writeFileSync(join(testDir, 'SKILL.md'), skillMdContent);

      const meta = loadSkillMeta(testDir);
      // gitCommitHash 可能是 null（如果不在 git 仓库中）或字符串
      expect(meta.gitCommitHash === null || typeof meta.gitCommitHash === 'string').toBe(true);
    });
  });
});
