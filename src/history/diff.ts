/**
 * 历史 diff
 * 比较两次运行的结果差异
 * 基于 docs/spec/scoring.md
 */

import type { EvalResult, EvalCaseResult } from '../core/types.js';

/**
 * 差异类型
 */
export interface DiffResult {
  runIdA: string;
  runIdB: string;
  scoreChange: number;
  passedChange: boolean | null; // null = 无变化
  caseChanges: CaseChange[];
  summaryChanges: SummaryChange[];
}

export interface CaseChange {
  caseId: string;
  scoreChange: number;
  passedChange: boolean | null;
  triggeredChange: boolean | null | undefined; // undefined = 无变化
}

export interface SummaryChange {
  field: string;
  valueA: number;
  valueB: number;
  change: number;
}

/**
 * 比较两次运行的结果差异
 */
export function diffResults(resultA: EvalResult, resultB: EvalResult): DiffResult {
  const caseChanges = diffCaseResults(resultA.caseResults, resultB.caseResults);
  const summaryChanges = diffSummary(resultA.summary, resultB.summary);

  return {
    runIdA: resultA.runId,
    runIdB: resultB.runId,
    scoreChange: resultB.totalScore - resultA.totalScore,
    passedChange: resultA.passed !== resultB.passed ? resultB.passed : null,
    caseChanges,
    summaryChanges,
  };
}

/**
 * 比较 case 结果
 */
function diffCaseResults(
  casesA: EvalCaseResult[],
  casesB: EvalCaseResult[]
): CaseChange[] {
  const mapA = new Map(casesA.map(c => [c.id, c]));
  const mapB = new Map(casesB.map(c => [c.id, c]));

  const allIds = new Set([...mapA.keys(), ...mapB.keys()]);
  const changes: CaseChange[] = [];

  for (const id of allIds) {
    const a = mapA.get(id);
    const b = mapB.get(id);

    if (!a || !b) continue; // 只在两边都存在时比较

    const scoreChange = b.score - a.score;
    const passedChange = a.passed !== b.passed ? b.passed : null;
    const triggeredChange = a.triggered !== b.triggered ? b.triggered : undefined;

    if (scoreChange !== 0 || passedChange !== null || triggeredChange !== undefined) {
      changes.push({
        caseId: id,
        scoreChange,
        passedChange,
        triggeredChange,
      });
    }
  }

  return changes;
}

/**
 * 比较 summary
 */
function diffSummary(
  summaryA: EvalResult['summary'],
  summaryB: EvalResult['summary']
): SummaryChange[] {
  const changes: SummaryChange[] = [];

  const fields = [
    'totalCases',
    'passedCases',
    'requiredCases',
    'passedRequiredCases',
    'truePositive',
    'trueNegative',
    'falsePositive',
    'falseNegative',
    'triggerAccuracy',
  ] as const;

  for (const field of fields) {
    const valueA = summaryA[field];
    const valueB = summaryB[field];
    const change = valueB - valueA;

    if (change !== 0) {
      changes.push({
        field,
        valueA,
        valueB,
        change,
      });
    }
  }

  return changes;
}
