/**
 * Exec Order Checker
 * 检查命令是否按期望顺序执行
 */

import type { Checker, CheckerContext, CheckResult, Evidence } from './types.js';
import type { TraceCommandEvent } from '../runner/types.js';

export class ExecOrderChecker implements Checker {
  id = 'exec-order';
  name = 'Exec Order Checker';

  async evaluate(context: CheckerContext): Promise<CheckResult> {
    const { testCase, trace, config } = context;
    const startTime = Date.now();
    const params = config.params ?? {};

    const expectedOrder = (params.expected_order as string[]) ?? [];
    const strict = params.strict === true;

    const evidence: Evidence[] = [];

    // 如果没有期望的顺序，直接通过
    if (expectedOrder.length === 0) {
      return {
        id: this.id,
        name: this.name,
        passed: true,
        required: config.required ?? false,
        score: 100,
        weight: config.weight ?? 1,
        details: 'No expected command order specified',
        evidence: [],
        durationMs: Date.now() - startTime,
      };
    }

    // 从 trace 中提取命令事件（按执行顺序）
    const commandEvents = trace.filter(
      (e): e is TraceCommandEvent => e.type === 'command' && e.phase === 'completed'
    );
    const executedOrder = commandEvents.map(e => e.command);

    // 计算最长公共子序列
    const lcsLength = this.longestCommonSubsequence(expectedOrder, executedOrder);
    const score = Math.round((lcsLength / expectedOrder.length) * 100);

    // 判断是否通过
    let passed: boolean;
    let details: string;

    if (strict) {
      // 严格模式：必须完全匹配顺序
      const isSubsequence = this.isSubsequence(expectedOrder, executedOrder);
      passed = isSubsequence;
      details = isSubsequence
        ? 'Commands executed in strict expected order'
        : 'Commands not executed in strict expected order';
    } else {
      // 非严格模式：LCS 长度 >= 期望长度的 50%
      passed = score >= 50;
      details = `Command order score: ${score}% (LCS: ${lcsLength}/${expectedOrder.length})`;
    }

    evidence.push({
      kind: 'command',
      ref: 'exec-order',
      excerpt: `Expected order: ${expectedOrder.join(' -> ')}`,
    });

    evidence.push({
      kind: 'command',
      ref: 'actual-order',
      excerpt: `Actual order: ${executedOrder.slice(0, 10).join(' -> ')}${executedOrder.length > 10 ? '...' : ''}`,
    });

    return {
      id: this.id,
      name: this.name,
      passed,
      required: config.required ?? false,
      score: passed ? score : 0,
      weight: config.weight ?? 1,
      details,
      breakdown: {
        'lcs-ratio': {
          passed: score >= 50,
          score,
          detail: `Longest Common Subsequence: ${lcsLength}/${expectedOrder.length}`,
        },
        ...(strict ? {
          'strict-order': {
            passed,
            score: passed ? 100 : 0,
            detail: strict ? 'Strict order check' : 'Non-strict order check',
          },
        } : {}),
      },
      evidence,
      durationMs: Date.now() - startTime,
    };
  }

  /**
   * 检查 expected 是否是 actual 的子序列
   */
  private isSubsequence(expected: string[], actual: string[]): boolean {
    let ei = 0;
    for (let ai = 0; ai < actual.length && ei < expected.length; ai++) {
      if (this.commandsMatch(expected[ei], actual[ai])) {
        ei++;
      }
    }
    return ei === expected.length;
  }

  /**
   * 计算最长公共子序列长度
   */
  private longestCommonSubsequence(expected: string[], actual: string[]): number {
    const m = expected.length;
    const n = actual.length;
    const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));

    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        if (this.commandsMatch(expected[i - 1], actual[j - 1])) {
          dp[i][j] = dp[i - 1][j - 1] + 1;
        } else {
          dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1]);
        }
      }
    }

    return dp[m][n];
  }

  /**
   * 命令匹配（支持 substring）
   */
  private commandsMatch(expected: string, actual: string): boolean {
    return actual.includes(expected) || expected.includes(actual);
  }
}
