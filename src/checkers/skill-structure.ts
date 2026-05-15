/**
 * Skill Structure Checker
 * 检查 SKILL.md 结构完整性
 * 基于 TRACE 维度：参数文档、适用范围、使用示例等
 */

import type { Checker, CheckerContext, CheckResult, Evidence } from './types.js';

interface StructureCheckItem {
  id: string;
  name: string;
  check: (content: string) => boolean;
  detail: string;
}

// TRACE 维度检查项
const structureChecks: StructureCheckItem[] = [
  {
    id: 'has-name',
    name: 'Has name in front matter',
    check: (content) => /^---[\s\S]*?name:\s*.+[\s\S]*?---/.test(content),
    detail: 'SKILL.md should have a name field in front matter',
  },
  {
    id: 'has-description',
    name: 'Has description in front matter',
    check: (content) => /^---[\s\S]*?description:\s*.+[\s\S]*?---/.test(content),
    detail: 'SKILL.md should have a description field in front matter',
  },
  {
    id: 'has-parameters',
    name: 'Has parameters documentation',
    check: (content) => /##\s*(Parameters|参数|Arguments|Args)/i.test(content) || /`param/i.test(content),
    detail: 'SKILL.md should document parameters',
  },
  {
    id: 'has-scope',
    name: 'Has scope/usage context',
    check: (content) => /##\s*(Scope|适用范围|When to use|Usage|Context)/i.test(content) || /trigger|适用/i.test(content),
    detail: 'SKILL.md should define when to use this skill',
  },
  {
    id: 'has-examples',
    name: 'Has usage examples',
    check: (content) => /##\s*(Example|示例|Usage Example|Sample)/i.test(content) || /```[\s\S]*?```/.test(content),
    detail: 'SKILL.md should include usage examples',
  },
  {
    id: 'has-front-matter',
    name: 'Has valid front matter',
    check: (content) => /^---[\s\S]*?---/.test(content),
    detail: 'SKILL.md should have YAML front matter',
  },
];

export class SkillStructureChecker implements Checker {
  id = 'skill-structure';
  name = 'Skill Structure Checker';

  async evaluate(context: CheckerContext): Promise<CheckResult> {
    const { skill, config } = context;
    const startTime = Date.now();

    const evidence: Evidence[] = [];
    const breakdown: Record<string, { passed: boolean; score: number; detail?: string }> = {};

    // 读取 SKILL.md 内容（通过 skill 路径）
    let skillContent = '';
    try {
      const { readFileSync } = await import('fs');
      skillContent = readFileSync(skill.skillMdPath, 'utf-8');
    } catch {
      return {
        id: this.id,
        name: this.name,
        passed: false,
        required: config.required ?? false,
        score: 0,
        weight: config.weight ?? 1,
        details: `Cannot read SKILL.md at ${skill.skillMdPath}`,
        evidence: [{
          kind: 'file',
          ref: skill.skillMdPath,
          excerpt: 'File not found or not readable',
        }],
        durationMs: Date.now() - startTime,
      };
    }

    // 执行结构检查
    let passedCount = 0;
    const totalChecks = structureChecks.length;

    for (const check of structureChecks) {
      const passed = check.check(skillContent);
      breakdown[check.id] = {
        passed,
        score: passed ? 100 : 0,
        detail: passed ? `${check.name} - OK` : check.detail,
      };

      if (passed) {
        passedCount++;
      }

      evidence.push({
        kind: 'file',
        ref: `${skill.skillMdPath}#${check.id}`,
        excerpt: passed ? `${check.name}: passed` : `${check.name}: ${check.detail}`,
      });
    }

    const score = Math.round((passedCount / totalChecks) * 100);
    const allPassed = passedCount === totalChecks;

    return {
      id: this.id,
      name: this.name,
      passed: allPassed,
      required: config.required ?? false,
      score,
      weight: config.weight ?? 1,
      details: allPassed
        ? 'All structure checks passed'
        : `${passedCount}/${totalChecks} structure checks passed`,
      breakdown,
      evidence,
      durationMs: Date.now() - startTime,
    };
  }
}
