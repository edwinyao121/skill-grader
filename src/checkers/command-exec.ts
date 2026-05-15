/**
 * Command Exec Checker
 * 检查期望的命令是否被执行
 */

import type { Checker, CheckerContext, CheckResult, Evidence } from './types.js';
import type { TraceCommandEvent } from '../runner/types.js';

export class CommandExecChecker implements Checker {
  id = 'command-exec';
  name = 'Command Exec Checker';

  async evaluate(context: CheckerContext): Promise<CheckResult> {
    const { testCase, trace, config } = context;
    const startTime = Date.now();

    const expectedCommands = testCase.expectedCommands ?? [];
    const evidence: Evidence[] = [];
    const breakdown: Record<string, { passed: boolean; score: number; detail?: string }> = {};

    // 如果没有期望的命令，直接通过
    if (expectedCommands.length === 0) {
      return {
        id: this.id,
        name: this.name,
        passed: true,
        required: config.required ?? false,
        score: 100,
        weight: config.weight ?? 1,
        details: 'No expected commands specified',
        evidence: [],
        durationMs: Date.now() - startTime,
      };
    }

    // 从 trace 中提取命令事件
    const commandEvents = trace.filter(
      (e): e is TraceCommandEvent => e.type === 'command' && e.phase === 'completed'
    );
    const executedCommands = commandEvents.map(e => e.command);

    // 检查每个期望的命令
    let matchedCount = 0;

    for (const expectedCmd of expectedCommands) {
      const matched = this.matchCommand(expectedCmd, executedCommands);

      breakdown[expectedCmd] = {
        passed: matched,
        score: matched ? 100 : 0,
        detail: matched ? 'Command found in trace' : 'Command not found in trace',
      };

      if (matched) {
        matchedCount++;
        evidence.push({
          kind: 'command',
          ref: expectedCmd,
          excerpt: 'Command was executed',
        });
      } else {
        evidence.push({
          kind: 'command',
          ref: expectedCmd,
          excerpt: `Command not found. Executed: ${executedCommands.slice(0, 5).join(', ')}${executedCommands.length > 5 ? '...' : ''}`,
        });
      }
    }

    const score = Math.round((matchedCount / expectedCommands.length) * 100);
    const allMatched = matchedCount === expectedCommands.length;

    return {
      id: this.id,
      name: this.name,
      passed: allMatched,
      required: config.required ?? false,
      score,
      weight: config.weight ?? 1,
      details: allMatched
        ? `All ${expectedCommands.length} expected commands found`
        : `${matchedCount}/${expectedCommands.length} expected commands found`,
      breakdown,
      evidence,
      durationMs: Date.now() - startTime,
    };
  }

  /**
   * 匹配命令（支持 substring 匹配）
   */
  private matchCommand(expected: string, executed: string[]): boolean {
    // 精确匹配
    if (executed.includes(expected)) {
      return true;
    }

    // substring 匹配
    for (const cmd of executed) {
      if (cmd.includes(expected)) {
        return true;
      }
    }

    return false;
  }
}
