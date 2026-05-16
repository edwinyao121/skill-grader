/**
 * report 命令
 * 根据历史记录重新生成报告，不启动 opencode
 */

import { resolve } from 'path';
import { HistoryStore } from '../../history/store.js';
import { generateJsonReport } from '../../report/json.js';
import { generateMarkdownReport } from '../../report/markdown.js';
import { loadGlobalConfig } from '../../core/config-loader.js';

export interface ReportOptions {
  config?: string;
  output?: string;
  format?: string;
}

export async function reportCommand(
  skillName: string,
  options: ReportOptions
): Promise<number> {
  try {
    const globalConfig = options.config ? loadGlobalConfig(resolve(options.config)) : null;
    const historyStore = new HistoryStore(globalConfig?.history?.dir);
    const latestResult = historyStore.getLatest(skillName);

    if (!latestResult) {
      console.error(`错误: 未找到 skill "${skillName}" 的历史记录`);
      return 2;
    }

    const outputDir = options.output
      ? resolve(options.output)
      : (globalConfig?.output?.dir ?? './reports');
    const formats = options.format
      ? options.format.split(',')
      : (globalConfig?.output?.formats ?? ['markdown', 'json']);

    const reportFiles: string[] = [];
    for (const fmt of formats) {
      if (fmt === 'json') {
        const file = generateJsonReport(latestResult, outputDir);
        reportFiles.push(file);
      } else if (fmt === 'markdown') {
        const file = generateMarkdownReport(latestResult, outputDir);
        reportFiles.push(file);
      }
    }

    console.log(`报告已生成:`);
    for (const file of reportFiles) {
      console.log(`  ${file}`);
    }

    return 0;
  } catch (error) {
    console.error(`错误: ${error instanceof Error ? error.message : String(error)}`);
    return 2;
  }
}
