/**
 * 评分逻辑
 * 实现 WeightedAverageStrategy 和 trigger accuracy 计算
 * 基于 docs/spec/scoring.md
 */

import type {
  CheckResult,
  ScoringConfig,
  CaseScoreOutput,
  ScoringStrategy,
  EvalCaseResult,
  EvalSummary,
} from './types.js';

/**
 * WeightedAverageStrategy
 * case_score = sum(check_score * check_weight) / sum(enabled_check_weight)
 */
export class WeightedAverageStrategy implements ScoringStrategy {
  readonly id = 'weighted-average';
  readonly name = 'Weighted Average';

  calculateCaseScore(checkResults: CheckResult[], config: ScoringConfig): CaseScoreOutput {
    const enabledResults = checkResults.filter(r => r.weight > 0);

    if (enabledResults.length === 0) {
      return { score: 0, passed: false, requiredFailed: false };
    }

    // 检查是否有 required checker 失败
    const requiredFailed = checkResults.some(r => r.required && !r.passed);

    // 计算加权平均分
    let weightedSum = 0;
    let totalWeight = 0;

    for (const result of enabledResults) {
      weightedSum += result.score * result.weight;
      totalWeight += result.weight;
    }

    const score = totalWeight > 0 ? Math.round(weightedSum / totalWeight) : 0;
    const passThreshold = config.passThreshold ?? 70;

    // required checker 失败时直接不通过
    const passed = !requiredFailed && score >= passThreshold;

    return { score, passed, requiredFailed };
  }

  calculateSuiteScore(caseScores: CaseScoreOutput[], _config: ScoringConfig): number {
    if (caseScores.length === 0) return 0;

    const totalScore = caseScores.reduce((sum, cs) => sum + cs.score, 0);
    return Math.round(totalScore / caseScores.length);
  }
}

// 默认策略实例
const defaultStrategy = new WeightedAverageStrategy();

/**
 * 获取评分策略
 */
export function getScoringStrategy(strategyId?: string): ScoringStrategy {
  // 第一版只实现 weighted-average
  if (strategyId && strategyId !== 'weighted-average') {
    throw new Error(`未知的评分策略: ${strategyId}`);
  }
  return defaultStrategy;
}

/**
 * 计算单个 case 的分数
 */
export function calculateCaseScore(
  checkResults: CheckResult[],
  config: ScoringConfig
): CaseScoreOutput {
  const strategy = getScoringStrategy(config.strategy);
  return strategy.calculateCaseScore(checkResults, config);
}

/**
 * 计算 suite 总分（只取 required cases）
 */
export function calculateSuiteScore(
  caseResults: EvalCaseResult[],
  config: ScoringConfig
): number {
  const strategy = getScoringStrategy(config.strategy);
  const requiredScores = caseResults
    .filter(r => r.execution && !r.execution.timedOut) // 排除超时 case
    .map(r => ({ score: r.score, passed: r.passed, requiredFailed: false }));
  return strategy.calculateSuiteScore(requiredScores, config);
}

/**
 * 计算 trigger accuracy 和 confusion matrix
 */
export function calculateTriggerSummary(caseResults: EvalCaseResult[]): {
  truePositive: number;
  trueNegative: number;
  falsePositive: number;
  falseNegative: number;
  triggerAccuracy: number;
} {
  let tp = 0, tn = 0, fp = 0, fn = 0;
  let totalTriggerCases = 0;

  for (const result of caseResults) {
    // triggered = null 不进入计算
    if (result.triggered === null) continue;

    totalTriggerCases++;

    if (result.shouldTrigger && result.triggered) {
      tp++;
    } else if (!result.shouldTrigger && !result.triggered) {
      tn++;
    } else if (!result.shouldTrigger && result.triggered) {
      fp++;
    } else {
      fn++;
    }
  }

  const triggerAccuracy = totalTriggerCases > 0
    ? Math.round(((tp + tn) / totalTriggerCases) * 100) / 100
    : 0;

  return {
    truePositive: tp,
    trueNegative: tn,
    falsePositive: fp,
    falseNegative: fn,
    triggerAccuracy,
  };
}

/**
 * 构建 EvalSummary
 */
export function buildSummary(caseResults: EvalCaseResult[]): EvalSummary {
  const triggerSummary = calculateTriggerSummary(caseResults);

  const totalCases = caseResults.length;
  const passedCases = caseResults.filter(r => r.passed).length;
  const requiredCases = caseResults.filter(r => {
    // 从 checkResults 推断 required（case 级别的 required 在 evaluator 中处理）
    return true; // 所有 case 都参与计算，required 过滤在 evaluator 层
  }).length;
  const passedRequiredCases = caseResults.filter(r => r.passed).length;

  return {
    totalCases,
    passedCases,
    requiredCases,
    passedRequiredCases,
    ...triggerSummary,
  };
}

/**
 * 判断 suite 是否整体通过
 */
export function isSuitePassed(
  caseResults: EvalCaseResult[],
  config: {
    passThreshold: number;
    requiredCasePassRate: number;
  }
): { passed: boolean; totalScore: number; reasons: string[] } {
  const reasons: string[] = [];

  // 计算 suite score（只取 required cases）
  const requiredResults = caseResults.filter(r => r.type !== 'negative' || r.shouldTrigger);
  const suiteScore = requiredResults.length > 0
    ? Math.round(requiredResults.reduce((sum, r) => sum + r.score, 0) / requiredResults.length)
    : 0;

  // 检查 suite score 阈值
  if (suiteScore < config.passThreshold) {
    reasons.push(`suite score ${suiteScore} < threshold ${config.passThreshold}`);
  }

  // 检查 required case 通过率
  const totalRequired = caseResults.filter(r => r.type !== 'negative').length;
  const passedRequired = caseResults.filter(r => r.type !== 'negative' && r.passed).length;
  const passRate = totalRequired > 0 ? passedRequired / totalRequired : 0;

  if (passRate < config.requiredCasePassRate) {
    reasons.push(
      `required case pass rate ${(passRate * 100).toFixed(0)}% < ${(config.requiredCasePassRate * 100).toFixed(0)}%`
    );
  }

  // 检查是否有 execution error（triggered = null）
  const hasExecutionError = caseResults.some(r => r.triggered === null);
  if (hasExecutionError) {
    reasons.push('存在 execution error（triggered = null）');
  }

  return {
    passed: reasons.length === 0,
    totalScore: suiteScore,
    reasons,
  };
}
