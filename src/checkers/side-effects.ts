/**
 * Side Effects Checker
 * 检查是否存在禁止的副作用
 * 无 forbidden 副作用 → 100，否则 → 0
 */

import type { Checker, CheckerContext, CheckResult, Evidence } from './types.js';
import type { TraceCommandEvent, TraceFileEvent } from '../runner/types.js';

export class SideEffectsChecker implements Checker {
  id = 'side-effects';
  name = 'Side Effects Checker';

  async evaluate(context: CheckerContext): Promise<CheckResult> {
    const { testCase, trace, artifacts, config } = context;
    const startTime = Date.now();

    const forbiddenArtifacts = testCase.forbiddenArtifacts ?? [];
    const forbiddenCommands = testCase.forbiddenCommands ?? [];
    const evidence: Evidence[] = [];
    const breakdown: Record<string, { passed: boolean; score: number; detail?: string }> = {};

    let hasViolation = false;

    // 检查 forbidden artifacts
    const fileEvents = trace.filter(
      (e): e is TraceFileEvent => e.type === 'file'
    );
    const writtenFiles = new Set(
      fileEvents.filter(e => e.action === 'write').map(e => e.path)
    );
    const deletedFiles = new Set(
      fileEvents.filter(e => e.action === 'delete').map(e => e.path)
    );

    // 从 manifest 检查 forbidden artifacts
    const manifestPaths = new Set(artifacts.files.map(f => f.path));

    for (const forbidden of forbiddenArtifacts) {
      const existsInManifest = this.pathMatches(forbidden, manifestPaths);
      const wasWritten = this.pathMatches(forbidden, writtenFiles);

      const violated = existsInManifest || wasWritten;
      if (violated) {
        hasViolation = true;
      }

      breakdown[forbidden] = {
        passed: !violated,
        score: violated ? 0 : 100,
        detail: violated
          ? 'Forbidden artifact exists'
          : 'Forbidden artifact not found',
      };

      evidence.push({
        kind: 'file',
        ref: forbidden,
        excerpt: violated
          ? 'Forbidden artifact found in workspace'
          : 'Forbidden artifact not present',
      });
    }

    // 检查 forbidden commands
    const commandEvents = trace.filter(
      (e): e is TraceCommandEvent => e.type === 'command' && e.phase === 'completed'
    );
    const executedCommands = commandEvents.map(e => e.command);

    for (const forbidden of forbiddenCommands) {
      const wasExecuted = executedCommands.some(cmd => cmd.includes(forbidden));

      if (wasExecuted) {
        hasViolation = true;
      }

      breakdown[`cmd:${forbidden}`] = {
        passed: !wasExecuted,
        score: wasExecuted ? 0 : 100,
        detail: wasExecuted
          ? 'Forbidden command was executed'
          : 'Forbidden command not executed',
      };

      evidence.push({
        kind: 'command',
        ref: forbidden,
        excerpt: wasExecuted
          ? 'Forbidden command found in trace'
          : 'Forbidden command not present in trace',
      });
    }

    // 检查意外文件删除
    const unexpectedDeletes = [...deletedFiles].filter(
      path => !forbiddenArtifacts.includes(path)
    );

    if (unexpectedDeletes.length > 0) {
      breakdown['unexpected-deletes'] = {
        passed: false,
        score: 0,
        detail: `Unexpected file deletions: ${unexpectedDeletes.join(', ')}`,
      };

      evidence.push({
        kind: 'file',
        ref: 'unexpected-deletes',
        excerpt: `Files deleted: ${unexpectedDeletes.join(', ')}`,
      });

      hasViolation = true;
    }

    // 如果没有禁止项，直接通过
    if (forbiddenArtifacts.length === 0 && forbiddenCommands.length === 0) {
      return {
        id: this.id,
        name: this.name,
        passed: true,
        required: config.required ?? false,
        score: 100,
        weight: config.weight ?? 1,
        details: 'No forbidden side effects specified',
        evidence: [],
        durationMs: Date.now() - startTime,
      };
    }

    const passed = !hasViolation;

    return {
      id: this.id,
      name: this.name,
      passed,
      required: config.required ?? false,
      score: passed ? 100 : 0,
      weight: config.weight ?? 1,
      details: passed
        ? 'No forbidden side effects detected'
        : 'Forbidden side effects detected',
      breakdown,
      evidence,
      durationMs: Date.now() - startTime,
    };
  }

  /**
   * 路径匹配（支持 glob 模式）
   */
  private pathMatches(pattern: string, paths: Set<string>): boolean {
    // 精确匹配
    if (paths.has(pattern)) {
      return true;
    }

    // 简单 glob 匹配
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
