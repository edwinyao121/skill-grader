/**
 * Artifact Exists Checker
 * 检查期望的产物文件是否存在
 */

import type { Checker, CheckerContext, CheckResult, Evidence } from './types.js';

export class ArtifactExistsChecker implements Checker {
  id = 'artifact-exists';
  name = 'Artifact Exists Checker';

  async evaluate(context: CheckerContext): Promise<CheckResult> {
    const { testCase, artifacts, config } = context;
    const startTime = Date.now();

    const expectedArtifacts = testCase.expectedArtifacts ?? [];
    const evidence: Evidence[] = [];
    const breakdown: Record<string, { passed: boolean; score: number; detail?: string }> = {};

    // 如果没有期望的产物，直接通过
    if (expectedArtifacts.length === 0) {
      return {
        id: this.id,
        name: this.name,
        passed: true,
        required: config.required ?? false,
        score: 100,
        weight: config.weight ?? 1,
        details: 'No expected artifacts specified',
        evidence: [],
        durationMs: Date.now() - startTime,
      };
    }

    // 检查每个期望的产物
    let foundCount = 0;
    const manifestPaths = new Set(artifacts.files.map(f => f.path));

    for (const expectedPath of expectedArtifacts) {
      // 支持 glob 模式匹配
      const found = this.matchArtifact(expectedPath, manifestPaths);

      breakdown[expectedPath] = {
        passed: found,
        score: found ? 100 : 0,
        detail: found ? 'Found in manifest' : 'Not found in manifest',
      };

      if (found) {
        foundCount++;
        evidence.push({
          kind: 'file',
          ref: expectedPath,
          excerpt: 'Artifact exists in manifest',
        });
      } else {
        evidence.push({
          kind: 'file',
          ref: expectedPath,
          excerpt: 'Artifact missing from manifest',
        });
      }
    }

    const score = Math.round((foundCount / expectedArtifacts.length) * 100);
    const allFound = foundCount === expectedArtifacts.length;

    return {
      id: this.id,
      name: this.name,
      passed: allFound,
      required: config.required ?? false,
      score,
      weight: config.weight ?? 1,
      details: allFound
        ? `All ${expectedArtifacts.length} expected artifacts found`
        : `${foundCount}/${expectedArtifacts.length} expected artifacts found`,
      breakdown,
      evidence,
      durationMs: Date.now() - startTime,
    };
  }

  /**
   * 匹配产物路径（支持简单 glob 模式）
   */
  private matchArtifact(pattern: string, paths: Set<string>): boolean {
    // 精确匹配
    if (paths.has(pattern)) {
      return true;
    }

    // 简单 glob 匹配（支持 * 和 **）
    const regex = this.globToRegex(pattern);
    for (const path of paths) {
      if (regex.test(path)) {
        return true;
      }
    }

    return false;
  }

  /**
   * 将 glob 模式转换为正则表达式
   */
  private globToRegex(glob: string): RegExp {
    const escaped = glob
      .replace(/[.+^${}()|[\]\\]/g, '\\$&')
      .replace(/\*\*/g, '.*')
      .replace(/\*/g, '[^/]*')
      .replace(/\?/g, '[^/]');
    return new RegExp(`^${escaped}$`);
  }
}
