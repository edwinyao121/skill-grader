/**
 * Evaluator 主流程
 * 串联 loader → workspace → runner → adapter → manifest → checkers → scoring → result
 * 基于 docs/spec/scoring.md 和 docs/plan/IMPLEMENTATION_PLAN_new.md Phase 5
 */

import { randomBytes } from 'crypto';
import type {
  SkillMeta,
  EvalSuite,
  EvalCase,
  EvalCaseResult,
  EvalResult,
  ExecutionResult,
  CheckResult,
  ScoreResult,
  ArtifactManifest,
  ScoringConfig,
  CheckConfig,
} from './types.js';
import type { TraceEvent } from '../runner/types.js';
import { loadSkillMeta } from './skill-loader.js';
import { loadEvalSuite, getEffectiveChecks } from './suite-loader.js';
import {
  initializeCaseWorkspace,
  recordAfterManifest,
  saveRawEvents,
  saveTrace,
  saveRunnerLog,
  cleanupWorkspace,
} from '../workspace/workspace-manager.js';
import { adaptRawEvents } from '../runner/opencode-trace-adapter.js';
import { runCase, type RunResult, type RunnerConfig } from '../runner/opencode-runner.js';
import {
  executeCheckers,
  shouldRunChecker,
} from '../checkers/index.js';
import {
  calculateCaseScore,
  calculateSuiteScore,
  buildSummary,
  isSuitePassed,
} from './scoring.js';
import {
  inferRubricArtifactDir,
  scoreRubric,
  type RubricModelClient,
} from '../scorers/rubric-scorer.js';

// 错误类型
export class EvaluatorError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly caseId?: string
  ) {
    super(message);
    this.name = 'EvaluatorError';
  }
}

// Evaluator 配置
export interface EvaluatorConfig {
  skillPath: string;
  globalConfigPath?: string;
  runnerConfig: RunnerConfig;
  execution: {
    timeoutMs: number;
    concurrency: number;
    failStrategy: 'abort' | 'continue' | 'retry';
    retryCount: number;
    workspaceRoot: string;
    keepWorkspaces: 'always' | 'failed' | 'never';
  };
  scoring: ScoringConfig;
  passThreshold: number;
  requiredCasePassRate: number;
  force?: boolean;
  caseIds?: string[];
  requiredOnly?: boolean;
  rubricClient?: RubricModelClient;
}

// 单个 case 的执行输入（支持 fixture 注入）
export interface CaseInput {
  case: EvalCase;
  suite: EvalSuite;
  skill: SkillMeta;
  config: EvaluatorConfig;
  // fixture 模式：直接注入预计算结果
  fixture?: {
    rawEvents: unknown[];
    trace: TraceEvent[];
    execution: ExecutionResult;
    beforeManifest: ArtifactManifest;
    afterManifest: ArtifactManifest;
  };
}

/**
 * 生成 run ID
 */
function generateRunId(): string {
  const now = new Date();
  const datePart = now.toISOString().replace(/[-:T]/g, '').slice(0, 15);
  const randPart = randomBytes(3).toString('hex');
  return `${datePart}-${randPart}`;
}

/**
 * 评估单个 case
 */
export async function evaluateCase(input: CaseInput): Promise<EvalCaseResult> {
  const { case: testCase, suite, skill, config, fixture } = input;

  let trace: TraceEvent[];
  let execution: ExecutionResult;
  let rawEvents: unknown[];
  let beforeManifest: ArtifactManifest;
  let afterManifest: ArtifactManifest;
  let workspaceDir: string;
  let artifactDir: string;

  if (fixture) {
    // Fixture 模式：使用注入的数据
    trace = fixture.trace;
    execution = fixture.execution;
    rawEvents = fixture.rawEvents;
    beforeManifest = fixture.beforeManifest;
    afterManifest = fixture.afterManifest;
    workspaceDir = execution.workspaceDir;
    artifactDir = execution.rawEventFile.replace(/\/raw-events\.jsonl$/, '');
  } else {
    // 真实执行模式
    const runId = generateRunId();

    // 初始化 workspace
    const ws = initializeCaseWorkspace(
      runId,
      testCase.id,
      testCase.workspace,
      { workspaceRoot: config.execution.workspaceRoot }
    );
    workspaceDir = ws.workspaceDir;
    artifactDir = ws.artifactDir.replace(/\/cases\/.*$/, `/cases/${testCase.id}`);
    beforeManifest = ws.beforeManifest;

    // 运行 opencode
    let runResult: RunResult;
    try {
      runResult = await runCase({
        prompt: testCase.prompt,
        workspaceDir,
        artifactDir,
        config: config.runnerConfig,
        timeout: config.execution.timeoutMs,
      });
    } catch (error) {
      // 运行失败：构造 execution error 结果
      return {
        id: testCase.id,
        type: testCase.type,
        shouldTrigger: testCase.shouldTrigger,
        triggered: null,
        triggerPassed: false,
        taskPassed: null,
        sideEffectsPassed: false,
        passed: false,
        score: 0,
        checkResults: [],
        scoreResults: [],
        execution: {
          runner: 'opencode',
          runnerMode: config.runnerConfig.runner,
          rawEventFile: '',
          traceFile: '',
          workspaceDir,
          durationMs: 0,
          timedOut: false,
          tokenUsage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
        },
        artifacts: { rootDir: workspaceDir, files: [] },
      };
    }

    trace = runResult.trace;
    execution = runResult.execution;
    rawEvents = runResult.rawEvents;

    // 保存 artifacts
    saveRawEvents(artifactDir, rawEvents);
    saveTrace(artifactDir, trace);
    afterManifest = recordAfterManifest(workspaceDir, artifactDir);
  }

  // 获取 effective checks
  const checkConfigs = getEffectiveChecks(suite, testCase.id);

  // 构建 checker context
  const checkerContext = {
    skill,
    suite,
    testCase,
    execution,
    trace,
    artifacts: afterManifest,
    config: checkConfigs[0] || { id: '', weight: 1 },
  };

  // 执行 checkers（带门控逻辑）
  const checkResults: CheckResult[] = [];
  let triggerPassed: boolean | null = null;
  let actualTriggered: boolean | null = null;

  for (const checkConfig of checkConfigs) {
    // 门控逻辑
    if (!shouldRunChecker(
      checkConfig.id,
      testCase.shouldTrigger,
      triggerPassed,
      checkResults
    )) {
      // 跳过的 checker 记录为 skipped
      checkResults.push({
        id: checkConfig.id,
        name: checkConfig.id,
        passed: true,
        required: checkConfig.required ?? false,
        score: 100,
        weight: checkConfig.weight ?? 1,
        details: 'Skipped: trigger gate',
        evidence: [],
        durationMs: 0,
      });
      continue;
    }

    // 执行单个 checker
    const results = await executeCheckers(checkerContext, [checkConfig]);
    for (const result of results) {
      checkResults.push(result);

      // 从 trigger checker 提取实际触发状态
      if (checkConfig.id === 'trigger') {
        triggerPassed = result.passed;
        // breakdown['trigger-detected'].passed 表示是否真正检测到触发
        const triggerDetected = result.breakdown?.['trigger-detected'];
        if (triggerDetected) {
          actualTriggered = triggerDetected.passed ? true : false;
        } else {
          actualTriggered = null;
        }
      }
    }
  }

  // 评分
  const caseScoreOutput = calculateCaseScore(checkResults, config.scoring);
  const scoreResults: ScoreResult[] = [];
  if (config.scoring.enabled && config.rubricClient) {
    try {
      const rubricResult = await scoreRubric(
        {
          testCase,
          scoring: config.scoring,
          execution,
          artifacts: afterManifest,
          trace,
          artifactDir: inferRubricArtifactDir(execution),
        },
        { client: config.rubricClient }
      );
      if (rubricResult) {
        scoreResults.push(rubricResult);
      }
    } catch {
      // Rubric scoring is auxiliary and must not override deterministic failures.
    }
  }

  // 清理 workspace
  cleanupWorkspace(
    workspaceDir,
    config.execution.keepWorkspaces,
    caseScoreOutput.passed
  );

  return {
    id: testCase.id,
    type: testCase.type,
    shouldTrigger: testCase.shouldTrigger,
    triggered: actualTriggered,
    triggerPassed: triggerPassed ?? false,
    taskPassed: caseScoreOutput.passed,
    sideEffectsPassed: !checkResults.some(r => r.id === 'side-effects' && !r.passed),
    passed: caseScoreOutput.passed,
    score: caseScoreOutput.score,
    checkResults,
    scoreResults,
    execution,
    artifacts: afterManifest,
  };
}

/**
 * 评估整个 suite
 */
export async function evaluateSuite(
  config: EvaluatorConfig
): Promise<EvalResult> {
  const startTime = Date.now();

  // 加载 skill 元数据
  const skill = loadSkillMeta(config.skillPath);

  // 加载 eval suite
  const { suite, configHash, suiteHash } = loadEvalSuite(
    config.skillPath,
    config.globalConfigPath
  );
  suite.skillName = skill.name;

  // 过滤 case
  let cases = suite.cases;
  if (config.requiredOnly) {
    cases = cases.filter(c => c.required);
  }
  if (config.caseIds && config.caseIds.length > 0) {
    cases = cases.filter(c => config.caseIds!.includes(c.id));
  }

  if (cases.length === 0) {
    throw new EvaluatorError('没有可执行的 case', 'NO_CASES');
  }

  // 并发执行 cases
  const concurrency = config.execution.concurrency;
  const caseResults: EvalCaseResult[] = [];
  let aborted = false;

  // 分批执行
  for (let i = 0; i < cases.length; i += concurrency) {
    if (aborted) break;

    const batch = cases.slice(i, i + concurrency);
    const batchPromises = batch.map(testCase => {
      const input: CaseInput = {
        case: testCase,
        suite,
        skill,
        config,
      };

      const retryCount = config.execution.failStrategy === 'retry'
        ? config.execution.retryCount
        : 0;
      return executeWithRetry(input, retryCount);
    });

    const batchResults = await Promise.allSettled(batchPromises);

    for (let j = 0; j < batchResults.length; j++) {
      const result = batchResults[j];
      const testCase = batch[j];

      if (result.status === 'fulfilled') {
        caseResults.push(result.value);

        // fail strategy: abort
        if (
          config.execution.failStrategy === 'abort' &&
          !result.value.passed &&
          testCase.required
        ) {
          aborted = true;
          break;
        }
      } else {
        // Promise rejected
        caseResults.push({
          id: testCase.id,
          type: testCase.type,
          shouldTrigger: testCase.shouldTrigger,
          triggered: null,
          triggerPassed: false,
          taskPassed: null,
          sideEffectsPassed: false,
          passed: false,
          score: 0,
          checkResults: [],
          scoreResults: [],
          execution: {
            runner: 'opencode',
            runnerMode: config.runnerConfig.runner,
            rawEventFile: '',
            traceFile: '',
            workspaceDir: '',
            durationMs: 0,
            timedOut: false,
            tokenUsage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
          },
          artifacts: { rootDir: '', files: [] },
        });

        if (
          config.execution.failStrategy === 'abort' &&
          testCase.required
        ) {
          aborted = true;
          break;
        }
      }
    }
  }

  // 构建 summary
  const summary = buildSummary(caseResults);

  // 计算 suite score
  const totalScore = calculateSuiteScore(caseResults, config.scoring);

  // 判断 suite 是否通过
  const suiteResult = isSuitePassed(caseResults, {
    passThreshold: config.passThreshold,
    requiredCasePassRate: config.requiredCasePassRate,
  });

  const durationMs = Date.now() - startTime;

  // 汇总 token usage
  const tokenUsage = caseResults.reduce(
    (acc, r) => ({
      inputTokens: acc.inputTokens + r.execution.tokenUsage.inputTokens,
      outputTokens: acc.outputTokens + r.execution.tokenUsage.outputTokens,
      totalTokens: acc.totalTokens + r.execution.tokenUsage.totalTokens,
    }),
    { inputTokens: 0, outputTokens: 0, totalTokens: 0 }
  );

  return {
    runId: generateRunId(),
    skillName: skill.name,
    skillPath: config.skillPath,
    timestamp: new Date().toISOString(),
    toolVersion: '0.1.0',
    opencodeVersion: '', // 由 runner 填充
    gitCommitHash: skill.gitCommitHash,
    skillMdHash: skill.skillMdHash,
    filesHash: skill.filesHash,
    configHash,
    suiteHash,
    totalScore,
    passed: suiteResult.passed,
    caseResults,
    summary,
    durationMs,
    tokenUsage,
    reportFiles: [],
  };
}

/**
 * 带重试的 case 执行
 */
async function executeWithRetry(
  input: CaseInput,
  retryCount: number
): Promise<EvalCaseResult> {
  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= retryCount; attempt++) {
    try {
      const result = await evaluateCase(input);
      if (result.passed || attempt >= retryCount) {
        return result;
      }
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      if (attempt < retryCount) {
        // 重试前等待一小段时间
        await new Promise(resolve => setTimeout(resolve, 100 * (attempt + 1)));
      }
    }
  }

  throw lastError ?? new EvaluatorError('case 重试后仍未通过', 'CASE_RETRY_FAILED', input.case.id);
}
