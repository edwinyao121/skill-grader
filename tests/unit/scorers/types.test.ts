import { describe, it, expect } from 'vitest';
import type {
  ScoreResult,
  ScoringStrategy,
  CaseScoreOutput,
} from '../../../src/scorers/types.js';

describe('Scorer Types', () => {
  it('should export ScoreResult interface', () => {
    const result: ScoreResult = {
      provider: 'opencode',
      rubricId: 'demo-app-quality',
      overallScore: 85,
      overallPass: true,
      criteria: [
        {
          id: 'structure',
          pass: true,
          score: 90,
          notes: 'Project structure matches requirements',
        },
        {
          id: 'conventions',
          pass: true,
          score: 80,
          notes: 'Code follows conventions',
        },
      ],
      rawOutputFile: '/tmp/rubric-output.json',
    };
    expect(result.provider).toBe('opencode');
    expect(result.overallScore).toBe(85);
  });

  it('should export ScoringStrategy interface', () => {
    const strategy: ScoringStrategy = {
      id: 'weighted',
      name: 'Weighted Scoring',
      calculateCaseScore: (checkResults, config) => ({
        score: 85,
        passed: true,
        requiredFailed: false,
      }),
      calculateSuiteScore: (caseScores, config) => 85,
    };
    expect(strategy.id).toBe('weighted');
    expect(strategy.name).toBe('Weighted Scoring');
  });

  it('should export CaseScoreOutput interface', () => {
    const output: CaseScoreOutput = {
      score: 85,
      passed: true,
      requiredFailed: false,
    };
    expect(output.score).toBe(85);
    expect(output.passed).toBe(true);
    expect(output.requiredFailed).toBe(false);
  });

  it('should support ScoreResult with multiple criteria', () => {
    const result: ScoreResult = {
      provider: 'opencode',
      rubricId: 'code-quality',
      overallScore: 75,
      overallPass: true,
      criteria: [
        { id: 'readability', pass: true, score: 80, notes: 'Good readability' },
        { id: 'performance', pass: true, score: 70, notes: 'Acceptable performance' },
        { id: 'security', pass: true, score: 75, notes: 'No security issues' },
      ],
      rawOutputFile: '/tmp/output.json',
    };
    expect(result.criteria).toHaveLength(3);
  });

  it('should support CaseScoreOutput with required failure', () => {
    const output: CaseScoreOutput = {
      score: 50,
      passed: false,
      requiredFailed: true,
    };
    expect(output.requiredFailed).toBe(true);
    expect(output.passed).toBe(false);
  });

  it('should support ScoringStrategy with case score calculation', () => {
    const strategy: ScoringStrategy = {
      id: 'weighted',
      name: 'Weighted Scoring',
      calculateCaseScore: (checkResults, config) => {
        const totalWeight = checkResults.reduce((sum, r) => sum + r.weight, 0);
        const weightedScore = checkResults.reduce((sum, r) => sum + r.score * r.weight, 0);
        const score = totalWeight > 0 ? weightedScore / totalWeight : 0;
        const requiredFailed = checkResults.some(r => r.required && !r.passed);
        return {
          score,
          passed: !requiredFailed && score >= 70,
          requiredFailed,
        };
      },
      calculateSuiteScore: (caseScores, config) => {
        const totalScore = caseScores.reduce((sum, cs) => sum + cs.score, 0);
        return totalScore / caseScores.length;
      },
    };

    const checkResults = [
      { id: 'trigger', name: 'Trigger', passed: true, required: true, score: 100, weight: 30, details: '', evidence: [], durationMs: 0 },
      { id: 'artifact', name: 'Artifact', passed: true, required: true, score: 80, weight: 20, details: '', evidence: [], durationMs: 0 },
    ];

    const caseScore = strategy.calculateCaseScore(checkResults, { enabled: false });
    expect(caseScore.score).toBe(92); // (100*30 + 80*20) / (30+20)
    expect(caseScore.passed).toBe(true);
    expect(caseScore.requiredFailed).toBe(false);
  });

  it('should support ScoringStrategy with suite score calculation', () => {
    const strategy: ScoringStrategy = {
      id: 'average',
      name: 'Average Scoring',
      calculateCaseScore: (checkResults, config) => ({
        score: 80,
        passed: true,
        requiredFailed: false,
      }),
      calculateSuiteScore: (caseScores, config) => {
        const totalScore = caseScores.reduce((sum, cs) => sum + cs.score, 0);
        return totalScore / caseScores.length;
      },
    };

    const caseScores: CaseScoreOutput[] = [
      { score: 90, passed: true, requiredFailed: false },
      { score: 80, passed: true, requiredFailed: false },
      { score: 70, passed: true, requiredFailed: false },
    ];

    const suiteScore = strategy.calculateSuiteScore(caseScores, { enabled: false });
    expect(suiteScore).toBe(80); // (90 + 80 + 70) / 3
  });
});
