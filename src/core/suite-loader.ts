/**
 * Suite 加载器
 * 负责加载和合并 eval suite 配置
 */

import { resolve } from 'path';
import { createHash } from 'crypto';
import type { EvalSuite } from './types.js';
import {
  loadGlobalConfig,
  loadSkillConfig,
  mergeConfigs,
  sortChecksByOrder,
  type RawGlobalConfig,
} from './config-loader.js';

// 计算对象的 SHA256
function sha256(obj: unknown): string {
  const content = JSON.stringify(obj, Object.keys(obj as Record<string, unknown>).sort());
  return createHash('sha256').update(content).digest('hex');
}

// 加载 eval suite
export function loadEvalSuite(
  skillDir: string,
  globalConfigPath?: string
): { suite: EvalSuite; globalConfig: RawGlobalConfig; configHash: string; suiteHash: string } {
  // 加载全局配置
  const globalConfig = loadGlobalConfig(globalConfigPath);

  // 加载 skill 级配置
  const skillConfig = loadSkillConfig(skillDir);

  // 合并配置
  const suite = mergeConfigs(globalConfig, skillConfig);

  // 按 checker_execution.order 排序 checks
  const checkerOrder = globalConfig.checker_execution?.order;
  suite.positiveChecks = sortChecksByOrder(suite.positiveChecks, checkerOrder);
  suite.negativeChecks = sortChecksByOrder(suite.negativeChecks, checkerOrder);

  // 计算 hash
  const configHash = sha256(globalConfig);
  const suiteHash = sha256(skillConfig);

  return {
    suite,
    globalConfig,
    configHash,
    suiteHash,
  };
}

// 获取 case 的有效 checks
export function getEffectiveChecks(
  suite: EvalSuite,
  caseId: string
): EvalSuite['positiveChecks'] | EvalSuite['negativeChecks'] {
  const testCase = suite.cases.find(c => c.id === caseId);
  if (!testCase) {
    throw new Error(`case 不存在: ${caseId}`);
  }

  // 根据 case 类型选择基础 checks
  const baseChecks = testCase.shouldTrigger
    ? suite.positiveChecks
    : suite.negativeChecks;

  // 如果 case 有自定义 checks，合并
  if (testCase.checks && testCase.checks.length > 0) {
    const merged = new Map<string, typeof baseChecks[0]>();
    for (const check of baseChecks) {
      merged.set(check.id, { ...check });
    }
    for (const check of testCase.checks) {
      const existing = merged.get(check.id);
      if (existing) {
        merged.set(check.id, { ...existing, ...check });
      } else {
        merged.set(check.id, { ...check });
      }
    }
    return Array.from(merged.values());
  }

  return baseChecks;
}
