/**
 * 核心数据模型定义
 * 基于 docs/spec/types.md
 */

// 1. Skill 元数据
export interface SkillMeta {
  name: string;
  description: string;
  path: string;
  skillMdPath: string;
  skillMdHash: string;
  filesHash: string;
  gitCommitHash: string | null;
}

// 2. Eval Suite
export interface EvalSuite {
  id: string;
  skillName: string;
  version: number;
  passThreshold: number;
  requiredCasePassRate: number;
  cases: EvalCase[];
  positiveChecks: CheckConfig[];
  negativeChecks: CheckConfig[];
  scoring: ScoringConfig;
}

// 3. Eval Case
export interface EvalCase {
  id: string;
  title?: string;
  prompt: string;
  shouldTrigger: boolean;
  required: boolean;
  type: 'explicit' | 'implicit' | 'contextual' | 'negative';
  workspace?: WorkspaceConfig;
  checks?: CheckConfig[];
  expectedArtifacts?: string[];
  forbiddenArtifacts?: string[];
  expectedCommands?: string[];
  forbiddenCommands?: string[];
  rubric?: string;
  tags?: string[];
}

// Workspace 配置
export interface WorkspaceConfig {
  fixtures?: WorkspaceFixture[];
  clean?: boolean;
  env?: Record<string, string>;
  initGit?: boolean;
}

export interface WorkspaceFixture {
  source: string;
  target: string;
  type: 'copy' | 'symlink' | 'template';
}

// 4. Case Result
export interface EvalCaseResult {
  id: string;
  type: EvalCase['type'];
  shouldTrigger: boolean;
  triggered: boolean | null;
  triggerPassed: boolean;
  taskPassed: boolean | null;
  sideEffectsPassed: boolean;
  passed: boolean;
  score: number;
  checkResults: CheckResult[];
  scoreResults: ScoreResult[];
  execution: ExecutionResult;
  artifacts: ArtifactManifest;
}

// CheckResult (用于 EvalCaseResult)
export interface CheckResult {
  id: string;
  name: string;
  passed: boolean;
  required: boolean;
  score: number;
  weight: number;
  details: string;
  breakdown?: Record<string, { passed: boolean; score: number; detail?: string }>;
  evidence: Evidence[];
  durationMs: number;
}

export interface Evidence {
  kind: 'trace' | 'file' | 'command' | 'message' | 'metric';
  ref: string;
  excerpt?: string;
}

// ScoreResult (用于 EvalCaseResult)
export interface ScoreResult {
  provider: 'opencode';
  rubricId: string;
  overallScore: number;
  overallPass: boolean;
  criteria: {
    id: string;
    pass: boolean;
    score: number;
    notes: string;
  }[];
  rawOutputFile: string;
}

// 5. Suite Result
export interface EvalResult {
  runId: string;
  skillName: string;
  skillPath: string;
  timestamp: string;
  toolVersion: string;
  opencodeVersion: string;
  gitCommitHash: string | null;
  skillMdHash: string;
  filesHash: string;
  configHash: string;
  suiteHash: string;
  totalScore: number;
  passed: boolean;
  caseResults: EvalCaseResult[];
  summary: EvalSummary;
  durationMs: number;
  tokenUsage: TokenUsage;
  reportFiles: string[];
}

export interface EvalSummary {
  totalCases: number;
  passedCases: number;
  requiredCases: number;
  passedRequiredCases: number;
  truePositive: number;
  trueNegative: number;
  falsePositive: number;
  falseNegative: number;
  triggerAccuracy: number;
}

// 6. Execution Result
export interface ExecutionResult {
  runner: 'opencode';
  runnerMode: 'sdk' | 'cli';
  command?: string[];
  exitCode?: number;
  serverUrl?: string;
  rawEventFile: string;
  traceFile: string;
  stdoutFile?: string;
  stderrFile?: string;
  workspaceDir: string;
  durationMs: number;
  timedOut: boolean;
  tokenUsage: TokenUsage;
}

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

// 8. Artifact Manifest
export interface ArtifactManifest {
  rootDir: string;
  files: {
    path: string;
    sizeBytes: number;
    sha256: string;
    kind: 'source' | 'config' | 'report' | 'log' | 'other';
  }[];
}

// CheckConfig
export interface CheckConfig {
  id: string;
  enabled?: boolean;
  weight?: number;
  required?: boolean;
  params?: Record<string, unknown>;
}

// ScoringConfig
export interface ScoringConfig {
  enabled: boolean;
  strategy?: string;
  rubricPath?: string;
  passThreshold?: number;
}

// ScoringStrategy
export interface ScoringStrategy {
  readonly id: string;
  readonly name: string;
  calculateCaseScore(checkResults: CheckResult[], config: ScoringConfig): CaseScoreOutput;
  calculateSuiteScore(caseScores: CaseScoreOutput[], config: ScoringConfig): number;
}

export interface CaseScoreOutput {
  score: number;
  passed: boolean;
  requiredFailed: boolean;
}

// 12. Cache Key
export interface CacheKey {
  skillMdHash: string;
  filesHash: string;
  configHash: string;
  suiteHash: string;
  workspaceFixtureHash: string;
  rubricsHash: string;
  toolVersion: string;
  opencodeVersion: string;
  runnerConfigHash: string;
  scoringStrategyHash: string;
}
