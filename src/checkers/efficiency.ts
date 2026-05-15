/**
 * Efficiency Checker
 * 检查命令数量和 token 使用是否超限
 * 超出按比例扣减
 */

import type { Checker, CheckerContext, CheckResult, Evidence } from './types.js';
import type { TraceCommandEvent, TraceUsageEvent } from '../runner/types.js';

export class EfficiencyChecker implements Checker {
  id = 'efficiency';
  name = 'Efficiency Checker';

  async evaluate(context: CheckerContext): Promise<CheckResult> {
    const { trace, execution, config } = context;
    const startTime = Date.now();
    const params = config.params ?? {};

    const maxCommands = params.max_commands as number | undefined;
    const maxTotalTokens = params.max_total_tokens as number | undefined;
    const evidence: Evidence[] = [];
    const breakdown: Record<string, { passed: boolean; score: number; detail?: string }> = {};

    let totalScore = 0;
    let checkCount = 0;

    // 检查命令数量
    if (maxCommands !== undefined) {
      const commandEvents = trace.filter(
        (e): e is TraceCommandEvent => e.type === 'command' && e.phase === 'completed'
      );
      const commandCount = commandEvents.length;
      const passed = commandCount <= maxCommands;
      const ratio = passed ? 1 : Math.min(1, maxCommands / commandCount);
      const score = Math.round(ratio * 100);

      breakdown['command-count'] = {
        passed,
        score,
        detail: `${commandCount} commands executed (max: ${maxCommands})`,
      };

      evidence.push({
        kind: 'metric',
        ref: 'command-count',
        excerpt: `${commandCount}/${maxCommands} commands`,
      });

      totalScore += score;
      checkCount++;
    }

    // 检查 token 使用
    if (maxTotalTokens !== undefined) {
      // 优先从 trace 中获取 usage 事件
      const usageEvents = trace.filter(
        (e): e is TraceUsageEvent => e.type === 'usage'
      );

      let totalTokens: number;
      if (usageEvents.length > 0) {
        totalTokens = usageEvents.reduce((sum, e) => sum + e.totalTokens, 0);
      } else {
        // 从 execution 结果中获取
        totalTokens = execution.tokenUsage.totalTokens;
      }

      const passed = totalTokens <= maxTotalTokens;
      const ratio = passed ? 1 : Math.min(1, maxTotalTokens / totalTokens);
      const score = Math.round(ratio * 100);

      breakdown['token-usage'] = {
        passed,
        score,
        detail: `${totalTokens} tokens used (max: ${maxTotalTokens})`,
      };

      evidence.push({
        kind: 'metric',
        ref: 'token-usage',
        excerpt: `${totalTokens}/${maxTotalTokens} tokens`,
      });

      totalScore += score;
      checkCount++;
    }

    // 如果没有效率限制，直接通过
    if (checkCount === 0) {
      return {
        id: this.id,
        name: this.name,
        passed: true,
        required: config.required ?? false,
        score: 100,
        weight: config.weight ?? 1,
        details: 'No efficiency limits specified',
        evidence: [],
        durationMs: Date.now() - startTime,
      };
    }

    const score = Math.round(totalScore / checkCount);
    const passed = score >= 50;

    return {
      id: this.id,
      name: this.name,
      passed,
      required: config.required ?? false,
      score,
      weight: config.weight ?? 1,
      details: passed
        ? `Efficiency score: ${score}%`
        : `Efficiency score below threshold: ${score}%`,
      breakdown,
      evidence,
      durationMs: Date.now() - startTime,
    };
  }
}
