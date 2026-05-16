/**
 * Markdown 报告生成器
 * 基于 docs/spec/scoring.md 3.1 节
 */

import { writeFileSync, mkdirSync, existsSync } from 'fs';
import { resolve } from 'path';
import type { EvalResult, EvalCaseResult } from '../core/types.js';
import { redactText } from './redact.js';

/**
 * 生成 Markdown 报告
 * @param result EvalResult
 * @param outputDir 输出目录，默认 reports/
 * @returns 报告文件路径
 */
export function generateMarkdownReport(
  result: EvalResult,
  outputDir?: string
): string {
  const dir = outputDir || resolve(process.cwd(), 'reports');
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }

  const filePath = resolve(dir, `${result.skillName}.md`);
  const content = formatMarkdownReport(result);

  writeFileSync(filePath, content, 'utf-8');

  return filePath;
}

/**
 * 格式化 Markdown 报告内容
 */
function formatMarkdownReport(result: EvalResult): string {
  const lines: string[] = [];
  const skillName = redactText(result.skillName);

  // 标题
  lines.push(`# Skill 评估报告: ${skillName}`);
  lines.push('');
  lines.push(`生成时间: ${redactText(result.timestamp)}`);
  lines.push(`Run ID: ${redactText(result.runId)}`);
  lines.push(`opencode: ${redactText(result.opencodeVersion)}`);
  lines.push('');

  // 总览
  lines.push('## 总览');
  lines.push('');
  lines.push(`总分: ${result.totalScore}/100`);
  lines.push(`结果: ${result.passed ? 'PASSED' : 'FAILED'}`);
  lines.push(`Required cases: ${result.summary.passedRequiredCases}/${result.summary.requiredCases} passed`);
  lines.push(`Trigger accuracy: ${result.summary.triggerAccuracy}`);
  lines.push('');

  // Trigger Matrix
  lines.push('## Trigger Matrix');
  lines.push('');
  lines.push('| 指标 | 数量 |');
  lines.push('| --- | --- |');
  lines.push(`| True Positive | ${result.summary.truePositive} |`);
  lines.push(`| True Negative | ${result.summary.trueNegative} |`);
  lines.push(`| False Positive | ${result.summary.falsePositive} |`);
  lines.push(`| False Negative | ${result.summary.falseNegative} |`);
  lines.push('');

  // Case 结果表
  lines.push('## Case 结果');
  lines.push('');
  lines.push('| Case | Type | Should Trigger | Triggered | Score | Result |');
  lines.push('| --- | --- | --- | --- | --- | --- |');

  for (const caseResult of result.caseResults) {
    const triggered = caseResult.triggered === null ? 'null' : String(caseResult.triggered);
    const passed = caseResult.passed ? 'passed' : 'failed';
    lines.push(
      `| ${redactText(caseResult.id)} | ${redactText(caseResult.type)} | ${caseResult.shouldTrigger} | ${triggered} | ${caseResult.score} | ${passed} |`
    );
  }
  lines.push('');

  // 失败详情
  const failedCases = result.caseResults.filter(r => !r.passed);
  lines.push('## 失败详情');
  lines.push('');

  if (failedCases.length === 0) {
    lines.push('无 required case 失败。');
  } else {
    for (const caseResult of failedCases) {
      lines.push(`### ${redactText(caseResult.id)}`);
      lines.push('');
      lines.push(`- 类型: ${redactText(caseResult.type)}`);
      lines.push(`- 应触发: ${caseResult.shouldTrigger}`);
      lines.push(`- 实际触发: ${caseResult.triggered === null ? 'null (execution error)' : caseResult.triggered}`);
      lines.push(`- 分数: ${caseResult.score}`);
      lines.push('');

      // 失败的 checker
      const failedChecks = caseResult.checkResults.filter(r => !r.passed);
      if (failedChecks.length > 0) {
        lines.push('失败的 checks:');
        lines.push('');
        for (const check of failedChecks) {
          lines.push(`- **${redactText(check.id)}**: ${redactText(check.details)}`);
          if (check.evidence.length > 0) {
            for (const ev of check.evidence) {
              const excerpt = ev.excerpt ? `: ${redactText(ev.excerpt)}` : '';
              lines.push(`  - [${ev.kind}] ${redactText(ev.ref)}${excerpt}`);
            }
          }
        }
        lines.push('');
      }
    }
  }

  // Artifacts
  lines.push('## Artifacts');
  lines.push('');
  if (result.caseResults.length > 0) {
    const firstCase = result.caseResults[0];
    if (firstCase.execution.rawEventFile) {
      const resultFile = firstCase.execution.rawEventFile.replace(
        /\/raw-events\.jsonl$/,
        '/result.json'
      );
      lines.push(`- JSON result: ${redactText(resultFile)}`);
    }
  }
  lines.push(`- Report: reports/${skillName}.md`);
  lines.push('');

  // 资源使用
  lines.push('## 资源使用');
  lines.push('');
  lines.push(`- 执行时间: ${result.durationMs}ms`);
  lines.push(`- Input tokens: ${result.tokenUsage.inputTokens}`);
  lines.push(`- Output tokens: ${result.tokenUsage.outputTokens}`);
  lines.push(`- Total tokens: ${result.tokenUsage.totalTokens}`);
  lines.push('');

  return lines.join('\n');
}
