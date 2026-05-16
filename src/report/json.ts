/**
 * JSON 报告生成器
 * 序列化 EvalResult，字段使用 snake_case
 * 基于 docs/spec/scoring.md 3.2 节
 */

import { writeFileSync, mkdirSync, existsSync } from 'fs';
import { resolve } from 'path';
import type { EvalResult } from '../core/types.js';
import { toSnakeCase } from '../core/config-loader.js';
import { redactForReport } from './redact.js';

/**
 * 生成 JSON 报告
 * @param result EvalResult
 * @param outputDir 输出目录，默认 reports/
 * @returns 报告文件路径
 */
export function generateJsonReport(
  result: EvalResult,
  outputDir?: string
): string {
  const dir = outputDir || resolve(process.cwd(), 'reports');
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }

  const filePath = resolve(dir, `${result.skillName}.json`);

  // 转为 snake_case 并序列化
  const snakeResult = redactForReport(toSnakeCase(result));
  const content = JSON.stringify(snakeResult, null, 2);

  writeFileSync(filePath, content, 'utf-8');

  return filePath;
}
