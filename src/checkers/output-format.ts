/**
 * Output Format Checker
 * 检查输出格式是否符合 JSON Schema 或 regex
 */

import type { Checker, CheckerContext, CheckResult, Evidence } from './types.js';
import type { TraceMessageEvent } from '../runner/types.js';

interface OutputCheck {
  id: string;
  type: 'json-schema' | 'regex';
  target: 'last-message' | 'all-messages';
  schema?: Record<string, unknown>;
  pattern?: string;
  description?: string;
}

export class OutputFormatChecker implements Checker {
  id = 'output-format';
  name = 'Output Format Checker';

  async evaluate(context: CheckerContext): Promise<CheckResult> {
    const { trace, config } = context;
    const startTime = Date.now();
    const params = config.params ?? {};

    const checks = (params.checks as OutputCheck[]) ?? [];
    const evidence: Evidence[] = [];
    const breakdown: Record<string, { passed: boolean; score: number; detail?: string }> = {};

    // 如果没有格式检查，直接通过
    if (checks.length === 0) {
      return {
        id: this.id,
        name: this.name,
        passed: true,
        required: config.required ?? false,
        score: 100,
        weight: config.weight ?? 1,
        details: 'No output format checks specified',
        evidence: [],
        durationMs: Date.now() - startTime,
      };
    }

    // 从 trace 中提取消息事件
    const messageEvents = trace.filter(
      (e): e is TraceMessageEvent => e.type === 'message'
    );

    let passedCount = 0;

    for (const check of checks) {
      const result = this.executeCheck(check, messageEvents);
      breakdown[check.id] = result;

      if (result.passed) {
        passedCount++;
      }

      evidence.push({
        kind: 'message',
        ref: check.id,
        excerpt: result.detail ?? (result.passed ? 'Check passed' : 'Check failed'),
      });
    }

    const score = Math.round((passedCount / checks.length) * 100);
    const allPassed = passedCount === checks.length;

    return {
      id: this.id,
      name: this.name,
      passed: allPassed,
      required: config.required ?? false,
      score,
      weight: config.weight ?? 1,
      details: allPassed
        ? `All ${checks.length} output format checks passed`
        : `${passedCount}/${checks.length} output format checks passed`,
      breakdown,
      evidence,
      durationMs: Date.now() - startTime,
    };
  }

  /**
   * 执行单个格式检查
   */
  private executeCheck(
    check: OutputCheck,
    messages: TraceMessageEvent[]
  ): { passed: boolean; score: number; detail?: string } {
    // 获取目标消息内容
    const contents = this.getTargetContents(check.target, messages);

    if (contents.length === 0) {
      return {
        passed: false,
        score: 0,
        detail: 'No messages found to check',
      };
    }

    for (const content of contents) {
      if (check.type === 'json-schema') {
        const result = this.validateJsonSchema(content, check.schema!);
        if (!result.passed) {
          return result;
        }
      } else if (check.type === 'regex') {
        const result = this.validateRegex(content, check.pattern!);
        if (!result.passed) {
          return result;
        }
      }
    }

    return {
      passed: true,
      score: 100,
      detail: `${check.type} validation passed`,
    };
  }

  /**
   * 获取目标消息内容
   */
  private getTargetContents(
    target: OutputCheck['target'],
    messages: TraceMessageEvent[]
  ): string[] {
    const assistantMessages = messages
      .filter(m => m.role === 'assistant')
      .map(m => m.content);

    if (target === 'last-message') {
      const last = assistantMessages[assistantMessages.length - 1];
      return last ? [last] : [];
    }

    return assistantMessages;
  }

  /**
   * 验证 JSON Schema
   */
  private validateJsonSchema(
    content: string,
    schema: Record<string, unknown>
  ): { passed: boolean; score: number; detail?: string } {
    try {
      const parsed = JSON.parse(content);
      // 简单的 schema 验证（检查 required 字段）
      const required = schema.required as string[] | undefined;
      if (required) {
        for (const field of required) {
          if (!(field in parsed)) {
            return {
              passed: false,
              score: 0,
              detail: `Missing required field: ${field}`,
            };
          }
        }
      }

      // 检查 type
      const type = schema.type as string | undefined;
      if (type === 'object' && typeof parsed !== 'object') {
        return {
          passed: false,
          score: 0,
          detail: 'Expected object type',
        };
      }

      return {
        passed: true,
        score: 100,
        detail: 'JSON Schema validation passed',
      };
    } catch {
      return {
        passed: false,
        score: 0,
        detail: 'Content is not valid JSON',
      };
    }
  }

  /**
   * 验证 regex
   */
  private validateRegex(
    content: string,
    pattern: string
  ): { passed: boolean; score: number; detail?: string } {
    try {
      const regex = new RegExp(pattern, 's');
      const passed = regex.test(content);
      return {
        passed,
        score: passed ? 100 : 0,
        detail: passed ? 'Regex match found' : `No match for pattern: ${pattern}`,
      };
    } catch {
      return {
        passed: false,
        score: 0,
        detail: `Invalid regex pattern: ${pattern}`,
      };
    }
  }
}
