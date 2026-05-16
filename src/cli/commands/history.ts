/**
 * history 命令
 * 查看历史结果和趋势
 */

import { HistoryStore } from '../../history/store.js';
import { diffResults } from '../../history/diff.js';
import { loadGlobalConfig } from '../../core/config-loader.js';
import { resolve } from 'path';

export interface HistoryOptions {
  config?: string;
}

export async function historyCommand(
  skillName: string,
  options: HistoryOptions = {}
): Promise<number> {
  try {
    const globalConfig = options.config ? loadGlobalConfig(resolve(options.config)) : null;
    const historyStore = new HistoryStore(globalConfig?.history?.dir);
    const runIds = historyStore.list(skillName);

    if (runIds.length === 0) {
      console.log(`未找到 skill "${skillName}" 的历史记录`);
      return 0;
    }

    console.log(`Skill: ${skillName}`);
    console.log(`历史记录: ${runIds.length} 次运行\n`);

    // 显示最近的运行
    const latest = historyStore.load(skillName, runIds[0]);
    if (latest) {
      console.log(`最近一次运行:`);
      console.log(`  Run ID: ${latest.runId}`);
      console.log(`  时间: ${latest.timestamp}`);
      console.log(`  总分: ${latest.totalScore}/100`);
      console.log(`  结果: ${latest.passed ? 'PASSED' : 'FAILED'}`);
      console.log(`  Cases: ${latest.summary.passedCases}/${latest.summary.totalCases} passed`);
      console.log(`  Trigger: TP=${latest.summary.truePositive} TN=${latest.summary.trueNegative} FP=${latest.summary.falsePositive} FN=${latest.summary.falseNegative}`);
    }

    // 如果有两次以上运行，显示趋势
    if (runIds.length >= 2) {
      const previous = historyStore.load(skillName, runIds[1]);
      if (latest && previous) {
        const diff = diffResults(previous, latest);

        console.log(`\n趋势 (与上次相比):`);
        console.log(`  分数变化: ${diff.scoreChange > 0 ? '+' : ''}${diff.scoreChange.toFixed(1)}`);
        if (diff.passedChange !== null) {
          console.log(`  结果变化: ${diff.passedChange ? 'PASSED' : 'FAILED'}`);
        }

        if (diff.caseChanges.length > 0) {
          console.log(`  Case 变化:`);
          for (const change of diff.caseChanges) {
            const scoreStr = change.scoreChange > 0 ? `+${change.scoreChange.toFixed(1)}` : change.scoreChange.toFixed(1);
            const passedStr = change.passedChange !== null ? (change.passedChange ? ' → PASS' : ' → FAIL') : '';
            console.log(`    ${change.caseId}: ${scoreStr}${passedStr}`);
          }
        }
      }
    }

    // 列出所有运行
    console.log(`\n所有运行:`);
    for (const runId of runIds.slice(0, 10)) {
      const result = historyStore.load(skillName, runId);
      if (result) {
        const status = result.passed ? 'PASS' : 'FAIL';
        console.log(`  ${runId}  ${status}  ${result.totalScore}/100  ${result.timestamp}`);
      }
    }

    if (runIds.length > 10) {
      console.log(`  ... 还有 ${runIds.length - 10} 条记录`);
    }

    return 0;
  } catch (error) {
    console.error(`错误: ${error instanceof Error ? error.message : String(error)}`);
    return 2;
  }
}
