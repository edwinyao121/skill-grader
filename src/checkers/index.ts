/**
 * Checker Registry
 * 管理 checker 的注册、获取和执行
 */

import type { Checker, CheckerContext, CheckResult } from './types.js';
import type { CheckConfig } from '../core/types.js';
import { TriggerChecker } from './trigger.js';
import { SkillStructureChecker } from './skill-structure.js';
import { ArtifactExistsChecker } from './artifact-exists.js';
import { CommandExecChecker } from './command-exec.js';
import { ExecOrderChecker } from './exec-order.js';
import { OutputFormatChecker } from './output-format.js';
import { SideEffectsChecker } from './side-effects.js';
import { EfficiencyChecker } from './efficiency.js';

const checkerMap = new Map<string, Checker>();

// 内置 checker 注册
const builtInCheckers: Checker[] = [
  new TriggerChecker(),
  new SkillStructureChecker(),
  new ArtifactExistsChecker(),
  new CommandExecChecker(),
  new ExecOrderChecker(),
  new OutputFormatChecker(),
  new SideEffectsChecker(),
  new EfficiencyChecker(),
];

for (const checker of builtInCheckers) {
  checkerMap.set(checker.id, checker);
}

/**
 * 注册自定义 checker
 */
export function registerChecker(checker: Checker): void {
  checkerMap.set(checker.id, checker);
}

/**
 * 获取 checker
 */
export function getChecker(id: string): Checker | undefined {
  return checkerMap.get(id);
}

/**
 * 获取所有已注册的 checker
 */
export function getAllCheckers(): Checker[] {
  return Array.from(checkerMap.values());
}

/**
 * 按配置顺序执行 checkers
 * @param context checker 上下文
 * @param checkConfigs checker 配置列表（已按 order 排序）
 * @returns 执行结果列表
 */
export async function executeCheckers(
  context: CheckerContext,
  checkConfigs: CheckConfig[]
): Promise<CheckResult[]> {
  const results: CheckResult[] = [];

  for (const config of checkConfigs) {
    // 跳过禁用的 checker
    if (config.enabled === false) {
      continue;
    }

    const checker = checkerMap.get(config.id);
    if (!checker) {
      // 未知 checker 跳过
      results.push({
        id: config.id,
        name: config.id,
        passed: false,
        required: config.required ?? false,
        score: 0,
        weight: config.weight ?? 1,
        details: `Unknown checker: ${config.id}`,
        evidence: [],
        durationMs: 0,
      });
      continue;
    }

    const startTime = Date.now();
    try {
      const result = await checker.evaluate({
        ...context,
        config,
      });
      results.push({
        ...result,
        weight: config.weight ?? result.weight,
        required: config.required ?? result.required,
        durationMs: Date.now() - startTime,
      });
    } catch (error) {
      results.push({
        id: config.id,
        name: checker.name,
        passed: false,
        required: config.required ?? false,
        score: 0,
        weight: config.weight ?? 1,
        details: `Checker execution error: ${error instanceof Error ? error.message : String(error)}`,
        evidence: [],
        durationMs: Date.now() - startTime,
      });
    }
  }

  return results;
}

/**
 * 获取正例 case 的有效 checks
 * 正例使用 positiveChecks
 */
export function getPositiveChecks(
  context: CheckerContext
): CheckConfig[] {
  return context.suite.positiveChecks;
}

/**
 * 获取负例 case 的有效 checks
 * 负例使用 negativeChecks
 */
export function getNegativeChecks(
  context: CheckerContext
): CheckConfig[] {
  return context.suite.negativeChecks;
}

/**
 * 检查是否应该执行 checker（门控逻辑）
 * 正例：trigger 未触发时，后续 checker 跳过
 * 负例：trigger 误触发后，仍运行 side-effects
 */
export function shouldRunChecker(
  checkerId: string,
  isPositive: boolean,
  triggerPassed: boolean | null,
  previousResults: CheckResult[]
): boolean {
  // trigger checker 总是运行
  if (checkerId === 'trigger') {
    return true;
  }

  if (isPositive) {
    // 正例：trigger 未通过时，后续 checker 跳过
    if (triggerPassed === false) {
      return false;
    }
    return true;
  } else {
    // 负例：trigger 误触发后，仍运行 side-effects
    if (triggerPassed === false) {
      // trigger 失败（误触发），只运行 side-effects
      return checkerId === 'side-effects';
    }
    return true;
  }
}

export {
  TriggerChecker,
  SkillStructureChecker,
  ArtifactExistsChecker,
  CommandExecChecker,
  ExecOrderChecker,
  OutputFormatChecker,
  SideEffectsChecker,
  EfficiencyChecker,
};
