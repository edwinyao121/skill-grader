# 核心数据模型

## 1. Skill 元数据

```typescript
interface SkillMeta {
  name: string;
  description: string;
  path: string;             // skill 目录
  skillMdPath: string;      // SKILL.md 绝对路径
  skillMdHash: string;      // SKILL.md 内容 SHA256
  filesHash: string;        // skill 目录内受跟踪文件的聚合 hash
  gitCommitHash: string | null;
}
```

## 2. Eval Suite

```typescript
interface EvalSuite {
  id: string;
  skillName: string;
  version: number;
  passThreshold: number;
  requiredCasePassRate: number; // 默认 1.0
  cases: EvalCase[];
  positiveChecks: CheckConfig[];
  negativeChecks: CheckConfig[];
  scoring: ScoringConfig;
}
```

## 3. Eval Case

```typescript
interface EvalCase {
  id: string;
  title?: string;
  prompt: string;
  shouldTrigger: boolean;
  required: boolean;             // 默认 true
  type: 'explicit' | 'implicit' | 'contextual' | 'negative';
  workspace?: WorkspaceConfig;
  checks?: CheckConfig[];        // 覆盖或追加 suite checks
  expectedArtifacts?: string[];
  forbiddenArtifacts?: string[];
  expectedCommands?: string[];
  forbiddenCommands?: string[];
  rubric?: string;
  tags?: string[];
}
```

`WorkspaceConfig` 定义：

```typescript
interface WorkspaceConfig {
  /** 预置文件或目录，相对于 workspace root */
  fixtures?: WorkspaceFixture[];
  /** 是否在运行前清空 workspace（默认 true） */
  clean?: boolean;
  /** 预置的环境变量 */
  env?: Record<string, string>;
  /** workspace 内初始 git 仓库（默认 false） */
  initGit?: boolean;
}

interface WorkspaceFixture {
  /** fixture 来源路径（相对于 skill 目录或绝对路径） */
  source: string;
  /** workspace 内目标路径（相对于 workspace root） */
  target: string;
  /** fixture 类型 */
  type: 'copy' | 'symlink' | 'template';
}
```

负例 case 通常需要预置文件到 workspace（例如"给现有 React app 加 Tailwind"需要一个已存在的 React app），`fixtures` 字段用于声明这些预置文件。

## 4. Case Result

```typescript
interface EvalCaseResult {
  id: string;
  type: EvalCase['type'];
  shouldTrigger: boolean;
  triggered: boolean | null;       // null 表示无法从 trace 判断
  triggerPassed: boolean;
  taskPassed: boolean | null;      // 负例通常为 null
  sideEffectsPassed: boolean;
  passed: boolean;
  score: number;                   // 0-100
  checkResults: CheckResult[];
  scoreResults: ScoreResult[];
  execution: ExecutionResult;
  artifacts: ArtifactManifest;
}
```

## 5. Suite Result

```typescript
interface EvalResult {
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

interface EvalSummary {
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
```

## 6. Execution Result

```typescript
interface ExecutionResult {
  runner: 'opencode';
  runnerMode: 'sdk' | 'cli';
  command?: string[];             // CLI fallback 时记录
  exitCode?: number;              // CLI fallback 时记录
  serverUrl?: string;             // SDK external/auto server 时记录
  rawEventFile: string;
  traceFile: string;
  stdoutFile?: string;
  stderrFile?: string;
  workspaceDir: string;
  durationMs: number;
  timedOut: boolean;
  tokenUsage: TokenUsage;
}
```

## 7. Trace Event

opencode 原始事件不直接作为内部契约。第一版必须通过 `opencode-trace-adapter` 归一化为以下内部事件。

第一版默认事件来源是 `@opencode-ai/sdk` 的 event subscription。CLI fallback 使用 `opencode --format json` 的 NDJSON 输出。两种来源都必须序列化保存到 `raw-events.jsonl`，并作为 adapter 调试依据。

第一版只依赖少量稳定字段：

```typescript
interface OpencodeRawEvent {
  source: 'sdk-sse' | 'cli-ndjson';
  type: string;
  timestamp?: number;
  sessionID?: string;
  part?: {
    type: string;       // step-start | step-finish | text | tool | reasoning | patch | ...
    id?: string;
    messageID?: string;
    sessionID?: string;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}
```

adapter 规则：

- 未知 `type` 或 `part.type` 默认跳过，不视为错误。
- 单条 event 解析失败时生成 `TraceErrorEvent`，不丢弃整条 trace。
- `tool` event 只在工具状态完成后映射为命令或文件事件。
- SDK 事件中 `tool` 为 `skill` 且 `state.input.name` 匹配目标 skill 时，映射为 `TraceSkillEvent(action: 'triggered')`。
- 原始 raw events 始终保留，不用归一化 trace 替代。

```typescript
type TraceEvent =
  | TraceSkillEvent
  | TraceCommandEvent
  | TraceFileEvent
  | TraceMessageEvent
  | TraceUsageEvent
  | TraceErrorEvent;

interface TraceSkillEvent {
  type: 'skill';
  action: 'triggered' | 'loaded' | 'read';
  skillName: string;
  skillPath?: string;
  timestamp?: string;
}

interface TraceCommandEvent {
  type: 'command';
  phase: 'started' | 'completed';
  command: string;
  cwd?: string;
  exitCode?: number;
  timestamp?: string;
}

interface TraceFileEvent {
  type: 'file';
  action: 'read' | 'write' | 'delete';
  path: string;
  timestamp?: string;
}

interface TraceMessageEvent {
  type: 'message';
  role: 'user' | 'assistant' | 'system' | 'tool';
  content: string;
  timestamp?: string;
}

interface TraceUsageEvent {
  type: 'usage';
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  timestamp?: string;
}

interface TraceErrorEvent {
  type: 'error';
  message: string;
  source: 'runner' | 'adapter' | 'agent' | 'checker';
  timestamp?: string;
}
```

触发检测优先级：

1. SDK 事件中明确的 `skill` tool 调用
2. trace 中对目标 `SKILL.md` 的读取或注入事件
3. adapter 明确配置的 opencode event path

CLI fallback 或 SDK 事件缺失时，触发检测必须退回到可配置推断策略。默认推断信号包括：

- `tool` 事件中 `tool === 'skill'` 且输入 name 匹配目标 skill
- `tool` 事件读取了目标 skill 的 `SKILL.md`
- `text` 或 `reasoning` 事件中明确引用目标 skill name
- 配置中声明的 raw event path 命中目标 skill

如果无法判断触发状态，`triggered = null`，触发相关 case 视为执行错误，不允许默默通过。

## 8. Artifact Manifest

```typescript
interface ArtifactManifest {
  rootDir: string;
  files: {
    path: string;
    sizeBytes: number;
    sha256: string;
    kind: 'source' | 'config' | 'report' | 'log' | 'other';
  }[];
}
```

## 9. Checker 接口

```typescript
interface Checker {
  id: string;
  name: string;
  evaluate(context: CheckerContext): Promise<CheckResult>;
}

interface CheckerContext {
  skill: SkillMeta;
  suite: EvalSuite;
  testCase: EvalCase;
  execution: ExecutionResult;
  trace: TraceEvent[];
  artifacts: ArtifactManifest;
  config: CheckConfig;
}

interface CheckResult {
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

interface Evidence {
  kind: 'trace' | 'file' | 'command' | 'message' | 'metric';
  ref: string;
  excerpt?: string;
}
```

`breakdown` 是可选字段，用于返回子项级别的检查结果。例如 `artifact-exists` 可以返回每个文件的独立状态，`efficiency` 可以返回各指标的独立状态。各 checker 按需填充，不填充时 `score` 字段仍作为汇总值使用。

## 10. Score Result

```typescript
interface ScoreResult {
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
```

## 11. ScoringStrategy 接口

```typescript
interface ScoringStrategy {
  readonly id: string;
  readonly name: string;
  calculateCaseScore(checkResults: CheckResult[], config: ScoringConfig): CaseScoreOutput;
  calculateSuiteScore(caseScores: CaseScoreOutput[], config: ScoringConfig): number;
}

interface CaseScoreOutput {
  score: number;           // 0-100
  passed: boolean;
  requiredFailed: boolean; // true if any required checker failed
}
```

## 12. Cache Key

```typescript
interface CacheKey {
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
```
