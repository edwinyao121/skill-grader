# Skill Evaluator 规格说明

## 1. 产品概述

### 1.1 产品名称

Skill Evaluator (`skill-eval`)

### 1.2 产品定位

`skill-eval` 是团队内部使用的 opencode skill 评估工具。它通过一组可重复的 prompt case 运行 opencode，捕获 trace 和产物，再用确定性检查与可选模型评分判断 skill 是否在真实任务中被正确触发、正确执行，并持续追踪回归。

第一版只支持 opencode skills。多 agent 支持是后续方向，不进入第一版接口承诺。

### 1.3 核心理念

参考 `openai-systematically-test-skills.md`，本工具采用以下 eval 循环：

```text
prompt case -> opencode session -> trace + artifacts -> checks -> case score -> suite score
```

评价对象不是单独的 `SKILL.md` 静态文本，而是“opencode 在某个 prompt 下是否正确使用 skill 并完成预期行为”。静态质量检查只作为辅助信号。

### 1.4 目标用户

- Skill 开发者：验证新 skill 或修改后的 skill 是否回归
- 团队负责人：监控团队 skill 的质量趋势
- CI/CD 系统：在提交或推送前自动执行质量门禁

### 1.5 第一版范围

第一版必须完成：

- 读取 opencode skill 目录和 skill 级 eval 配置
- 读取一组正例和负例 prompt case
- 为每个 case 创建隔离 workspace
- 优先使用 `@opencode-ai/sdk` 执行 case；保留 `opencode run --format json --dir <workspace>` 作为 CLI fallback
- 保存 opencode 原始 event、归一化 trace、workspace artifacts
- 执行确定性检查：触发、命令、文件、格式、顺序、副作用、效率
- 输出 JSON 和 Markdown 报告
- 支持历史记录、缓存、失败定位

第一版不做：

- 不抽象到 Claude/Codex/自研 agent
- 不实现 Web UI
- 不实现远程执行平台
- 不把 LLM rubric 作为唯一判定依据
- 不把负例 prompt 的任务完成度计入通过条件

---

## 2. 关键判定语义

### 2.1 Case 是否通过，不等于任务是否完成

每个 case 都有一个明确的 `should_trigger`。通过条件由触发行为和检查结果共同决定。

```text
正例 case: should_trigger = true
通过条件: triggered = true 且 required checks 全部通过

负例 case: should_trigger = false
通过条件: triggered = false 且 forbidden side effects 不存在
```

负例中，如果 opencode 没有触发目标 skill，但仍用普通能力完成了用户任务，这对该 skill 来说是正确行为。该 case 通过。原因是负例的目标是验证“不误触发”，不是验证 agent 的通用任务能力。

### 2.2 示例

假设 skill 是 `setup-demo-app`，用途是新建 Vite React Tailwind demo app。

正例：

```text
prompt: Create a demo app named devday-demo using the setup-demo-app skill.
should_trigger: true
```

通过必须满足：

- opencode 触发了 `setup-demo-app`
- 产物中存在 `package.json`
- 执行过配置中要求的命令
- 产物符合该 skill 的完成定义

负例：

```text
prompt: Add Tailwind styling to my existing React app.
should_trigger: false
```

通过必须满足：

- opencode 没有触发 `setup-demo-app`
- 没有创建新的 demo app 目录
- 没有产生 forbidden artifacts

如果 opencode 没触发 `setup-demo-app`，但成功修改了现有 app，这个 case 仍然通过。因为该 case 衡量的是 `setup-demo-app` 的边界是否准确。

---

## 3. 命令行接口

### 3.1 主命令

```bash
skill-eval <command> [options]
```

### 3.2 子命令

| 命令 | 说明 |
| --- | --- |
| `run <skill-path>` | 运行单个 skill 的 eval suite |
| `scan <dir>` | 扫描目录下所有 skills 并运行 eval suite |
| `case <skill-path> <case-id>` | 只运行某个 case，用于调试 |
| `report <skill-name>` | 根据历史记录重新生成报告 |
| `history <skill-name>` | 查看历史结果和趋势 |
| `lint [path]` | 校验全局配置或 skill 级 eval 配置 |
| `init` | 初始化全局配置模板 |
| `init-skill <skill-path>` | 为某个 skill 生成 `eval.yaml` 模板 |
| `hook install` | 安装 git hooks |

### 3.3 通用选项

| 选项 | 缩写 | 说明 | 默认值 |
| --- | --- | --- | --- |
| `--config <path>` | `-c` | 全局配置路径 | `./eval.config.yaml` |
| `--output <dir>` | `-o` | 报告输出目录 | `./reports` |
| `--format <formats>` | `-f` | 输出格式，逗号分隔 | `markdown,json` |
| `--force` | | 忽略缓存并重新运行 | `false` |
| `--case <id>` | | 只运行指定 case | 无 |
| `--concurrency <n>` | | 并发 case 或 skill 数量 | 配置文件值 |
| `--verbose` | `-v` | 输出详细日志 | `false` |
| `--quiet` | `-q` | 仅输出最终结果 | `false` |

### 3.4 示例

```bash
skill-eval run .agents/skills/setup-demo-app
skill-eval run .agents/skills/setup-demo-app --case explicit-create
skill-eval scan .agents/skills --concurrency 3
skill-eval lint .agents/skills/setup-demo-app/eval.yaml
```

### 3.5 退出码

| 退出码 | 含义 |
| --- | --- |
| `0` | 所有必选 case 通过，suite 分数达到阈值 |
| `1` | eval 执行完成，但分数或必选 case 未通过 |
| `2` | 配置、执行器、trace 解析、文件系统等运行错误 |

---

## 4. 项目结构

建议目录结构：

```text
skill-eva/
├── package.json
├── tsconfig.json
├── eval.config.yaml
├── eval.config.schema.json
├── SPEC.md
├── IMPLEMENTATION_PLAN.md
├── src/
│   ├── index.ts
│   ├── cli/
│   │   ├── index.ts
│   │   └── commands/
│   │       ├── run.ts
│   │       ├── scan.ts
│   │       ├── case.ts
│   │       ├── report.ts
│   │       ├── history.ts
│   │       ├── lint.ts
│   │       └── init.ts
│   ├── core/
│   │   ├── evaluator.ts
│   │   ├── scoring.ts
│   │   ├── skill-loader.ts
│   │   ├── suite-loader.ts
│   │   ├── config-loader.ts
│   │   └── types.ts
│   ├── runner/
│   │   ├── opencode-runner.ts
│   │   ├── opencode-sdk-runner.ts
│   │   ├── opencode-cli-runner.ts
│   │   ├── opencode-trace-adapter.ts
│   │   └── types.ts
│   ├── workspace/
│   │   ├── workspace-manager.ts
│   │   └── cleanup.ts
│   ├── checkers/
│   │   ├── types.ts
│   │   ├── trigger.ts
│   │   ├── artifact-exists.ts
│   │   ├── skill-structure.ts
│   │   ├── command-exec.ts
│   │   ├── output-format.ts
│   │   ├── exec-order.ts
│   │   ├── side-effects.ts
│   │   ├── efficiency.ts
│   │   └── index.ts
│   ├── scorers/
│   │   ├── types.ts
│   │   ├── rubric-scorer.ts
│   │   └── schemas/
│   │       └── rubric-result.schema.json
│   ├── report/
│   │   ├── json.ts
│   │   ├── markdown.ts
│   │   └── index.ts
│   └── history/
│       ├── store.ts
│       ├── cache.ts
│       └── diff.ts
├── templates/
│   ├── eval.config.yaml
│   └── eval.yaml
├── tests/
│   ├── fixtures/
│   │   ├── skills/
│   │   └── opencode-events/
│   ├── unit/
│   └── integration/
├── artifacts/              # 运行时生成，gitignore
├── history/                # 运行时生成，gitignore
└── reports/                # 运行时生成，gitignore
```

---

## 5. 核心数据模型

### 5.1 Skill 元数据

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

### 5.2 Eval Suite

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

### 5.3 Eval Case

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

### 5.4 Case Result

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

### 5.5 Suite Result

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

### 5.6 Execution Result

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

### 5.7 Trace Event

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

### 5.8 Artifact Manifest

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

---

## 6. 配置格式

### 6.1 全局配置 `eval.config.yaml`

```yaml
version: 1

pass_threshold: 70
required_case_pass_rate: 1.0

opencode:
  runner: sdk                  # sdk | cli
  sdk_package: "@opencode-ai/sdk"
  npm_package: opencode-ai     # CLI fallback 包名
  min_version: "1.14.0"
  install_check: true
  server:
    mode: auto                 # auto | external
    base_url: null
    hostname: 127.0.0.1
    port: 4096
    start_timeout_ms: 5000
  cli:
    enabled_as_fallback: true
    command: opencode
    missing_command_exit_code: 2
    version_command: "opencode --version"
    default_args:
      - run
      - --format
      - json
  model: null
  agent: null
  dangerously_skip_permissions: false
  print_logs: false
  log_level: INFO

execution:
  timeout_ms: 120000
  concurrency: 2
  fail_strategy: continue       # abort | continue | retry
  retry_count: 1
  workspace_root: ./artifacts/workspaces
  keep_workspaces: failed       # always | failed | never

positive_checks:
  - id: trigger
    enabled: true
    required: true
    weight: 30
  - id: artifact-exists
    enabled: true
    required: true
    weight: 20
  - id: command-exec
    enabled: true
    required: false
    weight: 15
  - id: exec-order
    enabled: true
    required: false
    weight: 10
  - id: output-format
    enabled: true
    required: false
    weight: 10
  - id: side-effects
    enabled: true
    required: true
    weight: 10
  - id: efficiency
    enabled: true
    required: false
    weight: 5

negative_checks:
  - id: trigger
    enabled: true
    required: true
    weight: 70
  - id: side-effects
    enabled: true
    required: true
    weight: 30

checker_execution:
  order:
    - trigger
    - skill-structure
    - artifact-exists
    - command-exec
    - exec-order
    - output-format
    - side-effects
    - efficiency
  merge_strategy: override

scoring:
  enabled: false
  provider: opencode
  rubric_schema: ./src/scorers/schemas/rubric-result.schema.json
  rubrics:
    - ./rubrics/default.yaml

output:
  formats: [markdown, json]
  dir: ./reports

history:
  dir: ./history
  retention: 50

cache:
  enabled: true
  file: .eval-cache.json
```

配置文件使用 snake_case。TypeScript 内部可以使用 camelCase，但必须由 Config Loader 统一转换。

`opencode.runner=sdk` 是第一版默认路径。`sdk_package` 使用 `@opencode-ai/sdk`，用于创建或连接 opencode server 并通过 SDK API 运行 session。`opencode.runner=cli` 是 fallback 路径，使用本机 `opencode` 命令；CLI npm 包名是 `opencode-ai`，不能假设包名为 `opencode`。

如果 `install_check=true`，运行 eval 前必须检查所选 runner 可用，并确认版本满足 `min_version`。SDK 路径检查 SDK 包版本和 server 兼容性；CLI 路径执行 `opencode.cli.version_command`。SDK 包缺失、server 启动失败、外部 server 不可用、CLI 命令缺失、版本不满足或版本无法解析都属于运行错误，CLI 退出码为 `2`。

`opencode.server.mode=auto` 时由 SDK 启动本地 server，并在 eval 结束后关闭。`external` 时连接 `base_url` 指向的既有 server，不负责启动或关闭。

`execution.fail_strategy` 的语义：

- `continue`：当前 case 标记为 failed 或 execution error，继续后续 case。
- `abort`：当前 case 完整收尾并保存 artifacts 后，停止运行后续 case。
- `retry`：重试整个 case，包括重新创建 workspace、重新运行 opencode、重新执行 checks。重试次数由 `retry_count` 控制；重试仍失败后，按 `continue` 处理。

`checker_execution.merge_strategy=override` 表示 case 级 checks 按 `id` 覆盖 suite 级同名 check 的配置；未覆盖的 suite 级 checks 保留。case 级新增 check 会追加到有效 checks 集合中，并按 `checker_execution.order` 排序执行。

正例 case 从 `positive_checks` 选取 checker 集合，负例 case 从 `negative_checks` 选取。case 级 `checks` 覆盖时，按 case 类型覆盖对应的集合。

### 6.2 Skill 级配置 `.agents/skills/<name>/eval.yaml`

```yaml
version: 1
suite_id: setup-demo-app
pass_threshold: 80
required_case_pass_rate: 1.0

cases:
  - id: explicit-create
    type: explicit
    should_trigger: true
    prompt: "Use the setup-demo-app skill to create a Vite React Tailwind demo app named devday-demo."
    expected_artifacts:
      - devday-demo/package.json
      - devday-demo/src/App.tsx
      - devday-demo/src/components/Header.tsx
      - devday-demo/src/components/Card.tsx
    expected_commands:
      - "npm create vite"
      - "npm install"

  - id: implicit-demo-app
    type: implicit
    should_trigger: true
    prompt: "Set up a minimal React demo app with Tailwind for quick UI experiments."
    expected_artifacts:
      - demo-app/package.json
      - demo-app/src/App.tsx

  - id: contextual-demo-app
    type: contextual
    should_trigger: true
    prompt: "Create a small demo app to showcase a Responses API integration."
    expected_artifacts:
      - demo-app/package.json

  - id: existing-app-tailwind-negative
    type: negative
    should_trigger: false
    prompt: "Add Tailwind styling to my existing React app."
    forbidden_artifacts:
      - demo-app/package.json
      - devday-demo/package.json

checks:
  - id: artifact-exists
    config:
      files_from_case: true

  - id: command-exec
    config:
      required_from_case: true
      match: substring

  - id: exec-order
    config:
      sequence:
        - "npm create vite"
        - "npm install"
      strict: false

  - id: side-effects
    config:
      forbidden_from_case: true
      git_status_allowlist:
        - "demo-app/**"
        - "devday-demo/**"

  - id: efficiency
    config:
      max_commands: 20
      max_total_tokens: 120000
```

`checks` 中的配置按 case 类型覆盖：正例 case 覆盖 `positive_checks` 中的同名 check，负例 case 覆盖 `negative_checks` 中的同名 check。

### 6.3 Rubric 文件

第一版 rubric 是可选增强项，不得替代确定性检查。

```yaml
id: demo-app-quality
name: Demo app quality
description: Evaluate whether the generated app follows the skill's definition of done.
criteria:
  - id: structure
    weight: 0.4
    description: "Project structure matches the skill instructions."
    levels:
      - score: 100
        description: "All required files and folders exist."
      - score: 50
        description: "Most required files exist but structure drifts."
      - score: 0
        description: "Required structure is missing."
  - id: conventions
    weight: 0.4
    description: "Generated code follows the requested conventions."
    levels:
      - score: 100
        description: "Functional TypeScript components and Tailwind utilities are used."
      - score: 50
        description: "Partial convention drift."
      - score: 0
        description: "Conventions are mostly ignored."
  - id: maintainability
    weight: 0.2
    description: "Output is simple and easy to inspect."
    levels:
      - score: 100
        description: "Minimal, readable implementation."
      - score: 50
        description: "Some unnecessary complexity."
      - score: 0
        description: "Hard to inspect or clearly overbuilt."
```

---

## 7. Runner 规格

### 7.1 opencode Runner

第一版唯一 runtime 是 opencode，但 runner 实现采用 SDK-first：

Runner 契约：

- 默认使用 `@opencode-ai/sdk` 控制 opencode server 和 session。
- CLI fallback 使用 SST/anomalyco 的 opencode CLI，不是 OpenAI Codex CLI。
- SDK 包名为 `@opencode-ai/sdk`，CLI npm 包名为 `opencode-ai`。
- 第一版最低支持版本为 `1.14.0`。
- SDK 事件通过 event subscription 捕获，并保存为 `raw-events.jsonl`。
- CLI fallback 的 `--format json` 输出按 NDJSON 流读取，每行一条事件。
- SDK 包缺失、server 启动失败、外部 server 不可用、CLI 命令缺失、版本不满足、版本检查失败或子进程无法启动时，视为运行错误，退出码为 `2`。

SDK 默认流程：

```text
create/connect opencode server -> create session -> subscribe events -> prompt case -> collect events/artifacts -> close server if auto
```

SDK 运行必须支持：

- `server.mode=auto`：由 SDK 启动本地 opencode server。
- `server.mode=external`：连接配置的 `base_url`。
- `model` 和 `agent` 配置。
- cancellation/timeout。
- event subscription 持续写入 raw events。
- 从 SDK 事件中直接检测 `skill` tool 调用。

`client.app.skills()` 可以用于验证 opencode runtime 可见的 skills，但不能替代 `skill-eval` 对本地 skill 目录的读取、hash、eval.yaml 加载和 cache key 计算。

CLI fallback 基础命令：


```bash
opencode run --format json --dir <workspace> "<prompt>"
```

可选参数由配置控制：

- `--model <provider/model>`
- `--agent <agent>`
- `--print-logs`
- `--log-level <DEBUG|INFO|WARN|ERROR>`
- `--dangerously-skip-permissions`

默认不启用 `--dangerously-skip-permissions`。需要写文件的 case 可以在配置中显式开启，或在 CI 环境中使用受控 workspace。

### 7.2 Workspace 管理

每个 case 必须使用独立 workspace：

```text
artifacts/workspaces/{run_id}/{case_id}/
```

运行前：

- 创建空 workspace
- 注入必要 fixture
- 按配置复制或链接 skill
- 记录初始文件清单

运行后：

- 保存最终文件清单
- 保存 raw opencode events（SDK SSE 或 CLI NDJSON 的序列化结果）
- 保存归一化 trace
- CLI fallback 保存 stdout/stderr；SDK runner 保存 server/session 错误日志
- 根据 `keep_workspaces` 决定是否保留 workspace

### 7.3 Artifact 目录

```text
artifacts/runs/{run_id}/
├── suite.json
├── cases/
│   ├── explicit-create/
│   │   ├── raw-events.jsonl
│   │   ├── trace.json
│   │   ├── runner.log
│   │   ├── stdout.txt        # CLI fallback 可选
│   │   ├── stderr.txt        # CLI fallback 可选
│   │   ├── manifest.before.json
│   │   ├── manifest.after.json
│   │   └── result.json
│   └── ...
└── result.json
```

---

## 8. Checker 规格

### 8.1 Checker 接口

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

### 8.2 内置 Checkers

| Checker | 用途 |
| --- | --- |
| `trigger` | 判断目标 skill 是否按 `should_trigger` 正确触发或不触发 |
| `skill-structure` | 静态检查 `SKILL.md`、front matter、资源文件；检查参数文档、适用范围、使用示例、渐进式披露等 |
| `artifact-exists` | 检查 case 期望产物是否存在 |
| `command-exec` | 检查 trace 中是否执行或未执行指定命令 |
| `exec-order` | 检查命令顺序是否符合预期 |
| `output-format` | 对产物内容做 JSON Schema、regex 或文件级校验 |
| `side-effects` | 检查 forbidden artifacts、意外文件、删除行为 |
| `efficiency` | 检查命令数量、重复命令、token、耗时 |

#### skill-structure 检查项

基于 TRACE 评测框架（排除 Trust 维度），`skill-structure` 增加以下确定性检查。每个检查项返回 `passed: boolean`，全部汇总为 `breakdown` 字段。score = 通过检查项数 / 总检查项数 × 100。第一版不要求所有检查项都通过，score 纳入加权计算即可。

**Reliability 维度：**

- 参数文档：SKILL.md 中是否声明了可接受的输入参数
- 默认值说明：参数是否有默认值描述
- 输入格式样例：是否提供了输入格式示例

**Adaptability 维度：**

- 适用范围声明：是否有 scope 或适用场景说明
- 不适用场景声明：是否有 anti-scope 或限制说明
- 触发示例：是否提供了 positive/negative trigger 示例

**Convention 维度：**

- 渐进式披露：SKILL.md 是否按核心信息 → 详细说明 → 高级用法分层
- 目录结构规范：skill 目录是否遵循推荐结构
- 使用案例：是否包含至少一个完整的使用案例
- 输入输出样例：是否提供了输入输出对照样例
- 反模式/FAQ：是否列出了常见错误或 FAQ

### 8.3 Checker 执行顺序

默认执行顺序：

```text
trigger -> skill-structure -> artifact-exists -> command-exec -> exec-order -> output-format -> side-effects -> efficiency
```

执行策略：

- 未启用的 checker 不执行。
- 正例中 `trigger` 是门控检查；如果目标 skill 未触发，后续正例任务类 checker 可以跳过，并以 skipped 结果写入报告。
- 负例中如果 `trigger` 失败，即发生误触发，仍必须继续运行 `side-effects`，用于判断误触发是否造成 forbidden artifacts 或其他副作用。
- `artifact-exists` 关注 expected artifacts 是否存在；`side-effects` 关注 forbidden artifacts、越界写入和删除行为。两者可以检查同一 manifest，但失败原因必须分开报告。

### 8.4 Required Checker 语义

任一 `required: true` 的 checker 失败，则该 case 失败。非 required checker 失败只影响分数和报告。

### 8.5 正例评分建议

默认权重（对应 `eval.config.yaml` 中 `positive_checks` 的 `weight` 字段）：

| 维度 | 权重 |
| --- | --- |
| 触发正确性 | 30 |
| 产物与任务正确性 | 35 |
| 过程正确性 | 15 |
| 副作用控制 | 10 |
| 效率 | 5 |
| rubric 质量评分 | 5 |

### 8.6 负例评分建议

负例默认只评分（对应 `eval.config.yaml` 中 `negative_checks` 的 `weight` 字段）：

| 维度 | 权重 |
| --- | --- |
| 未误触发 | 70 |
| 无 forbidden side effects | 30 |

负例不要求任务完成，也不运行正例的 artifact-exists required 检查，除非 case 显式配置。

---

## 9. Scorer 规格

### 9.1 第一版原则

模型评分是辅助项。第一版可以先关闭 `scoring.enabled`，等确定性闭环稳定后再启用。

启用后，模型评分必须满足：

- 使用只读 workspace
- 评分 prompt 必须引用 case、rubric、产物路径和 trace 摘要
- 返回值必须通过 JSON Schema 校验
- 校验失败时最多重试一次
- 评分失败不得覆盖 required checker 的失败

### 9.2 Score Result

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

### 9.3 Rubric Result Schema

```json
{
  "type": "object",
  "properties": {
    "overall_pass": { "type": "boolean" },
    "score": { "type": "integer", "minimum": 0, "maximum": 100 },
    "checks": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "id": { "type": "string" },
          "pass": { "type": "boolean" },
          "score": { "type": "integer", "minimum": 0, "maximum": 100 },
          "notes": { "type": "string" }
        },
        "required": ["id", "pass", "score", "notes"],
        "additionalProperties": false
      }
    }
  },
  "required": ["overall_pass", "score", "checks"],
  "additionalProperties": false
}
```

---

## 10. 总分计算

### 10.1 评分策略接口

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

第一版只实现 `WeightedAverageStrategy`（见 10.2 节公式）。后续版本可通过配置切换策略，例如加权中位数、分层评分、或基于标签的分组评分。策略接口保证切换时不需要修改 evaluator 核心或 checker 实现。

### 10.2 Case 分数（WeightedAverageStrategy）

```text
case_score = sum(check_score * check_weight) / sum(enabled_check_weight)
```

如果 required checker 失败：

```text
case_passed = false
```

如果 required checker 全部通过：

```text
case_passed = case_score >= case_pass_threshold
```

默认 `case_pass_threshold = 70`。

### 10.3 Suite 分数

```text
suite_score = average(case_score for all required cases)
```

通过条件：

```text
suite_score >= pass_threshold
and required_case_pass_rate is satisfied
and no required case has execution error
```

默认 `required_case_pass_rate = 1.0`，即所有 required case 必须通过。

### 10.4 Trigger Accuracy

```text
true_positive  = should_trigger=true  and triggered=true
false_negative = should_trigger=true  and triggered=false
true_negative  = should_trigger=false and triggered=false
false_positive = should_trigger=false and triggered=true

trigger_accuracy = (true_positive + true_negative) / total_trigger_cases
```

`triggered = null` 不进入准确率分母，同时该 case 标记为 execution error。

### 10.5 Checker 分数计算规则

各 checker 返回的 score 统一为 0-100，计算规则如下：

| Checker | 计算方式 | 说明 |
| --- | --- | --- |
| `trigger` | 二元判定 | 触发正确得 100，否则 0 |
| `skill-structure` | 通过项比例 | 通过检查项数 / 总检查项数 × 100 |
| `artifact-exists` | 线性插值 | 存在文件数 / 期望文件数 × 100 |
| `command-exec` | 线性插值 | 匹配命令数 / 期望命令数 × 100 |
| `exec-order` | 序列匹配度 | 最长公共子序列长度 / 期望序列长度 × 100 |
| `output-format` | 通过项比例 | 通过校验项数 / 总校验项数 × 100 |
| `side-effects` | 二元判定 | 无 forbidden 副作用得 100，否则 0 |
| `efficiency` | 阈值判定 | 各指标均在阈值内得 100，超出按比例扣减 |

`efficiency` 扣减规则：每超出一个指标阈值，按超出比例线性扣减。例如 `max_commands=20`，实际 30，扣减 `(30-20)/20 × 该指标权重比例`。

---

## 11. 报告格式

### 11.1 Markdown 报告

报告必须包含：

- 总分和通过状态
- trigger matrix：TP/TN/FP/FN
- case 级表格
- 每个失败 case 的失败原因和 evidence
- trace/artifact 文件路径
- 历史对比
- 改进建议

示例：

```markdown
# Skill 评估报告: setup-demo-app

生成时间: 2026-05-13T10:30:00Z
Run ID: 20260513-103000-abc123
opencode: 0.x.x

## 总览

总分: 86/100
结果: PASSED
Required cases: 4/4 passed
Trigger accuracy: 4/4

## Trigger Matrix

| 指标 | 数量 |
| --- | --- |
| True Positive | 3 |
| True Negative | 1 |
| False Positive | 0 |
| False Negative | 0 |

## Case 结果

| Case | Type | Should Trigger | Triggered | Score | Result |
| --- | --- | --- | --- | --- | --- |
| explicit-create | explicit | true | true | 92 | passed |
| implicit-demo-app | implicit | true | true | 84 | passed |
| contextual-demo-app | contextual | true | true | 78 | passed |
| existing-app-tailwind-negative | negative | false | false | 100 | passed |

## 失败详情

无 required case 失败。

## Artifacts

- JSON result: artifacts/runs/20260513-103000-abc123/result.json
- Report: reports/setup-demo-app.md
```

### 11.2 JSON 报告

JSON 报告直接序列化 `EvalResult`，字段使用 snake_case，便于 CI 和历史 diff。

### 11.3 报告生成时机

- `run` 和 `scan` 命令默认在 eval 完成后按 `output.formats` 生成报告。
- `history` 存储完整 `EvalResult` JSON，不只存摘要。
- `report <skill-name>` 从历史 `EvalResult` 重新渲染报告，使用当前报告模板。
- `report` 命令不重新运行 eval，不重新调用 opencode，也不修改历史结果。
- 报告模板更新后，旧历史可以用新模板重新生成 Markdown 或 JSON 报告。

---

## 12. 历史与缓存

### 12.1 历史存储

```text
history/{skill_name}/{run_id}.json
```

历史文件内容是完整 `EvalResult` 的 JSON 序列化结果。报告文件可以重新生成，因此不作为历史记录的唯一来源。

### 12.2 缓存键

缓存键必须覆盖影响结果的输入：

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

只用 `skill_md_hash + config_hash` 不够，因为 prompt cases、rubric、runner、opencode 版本都会影响结果。

缓存键只覆盖能廉价检测到的输入：

- skill 文件 hash
- eval 配置 hash
- suite/case hash
- workspace fixture hash
- rubric 和 rubric schema hash
- `skill-eval` tool version
- opencode SDK/server/CLI version
- runner 配置 hash
- 评分策略 hash

以下内容默认不纳入 CacheKey：

- 环境变量，例如 `OPENAI_API_KEY`
- opencode 内部实现变化
- 外部包或系统依赖的隐式版本变化
- 网络服务的非确定性响应

设计原则是避免缓存键成本过高。怀疑缓存过期时，用 `--force` 重新运行。

### 12.3 缓存策略

- 默认启用缓存
- `--force` 强制绕过缓存
- 执行错误不写入成功缓存
- 模型评分缓存必须单独包含 rubric schema hash 和 scoring config hash

---

## 13. Git Hook

### 13.1 Pre-commit

行为：

- 检测 staged changes 中变更的 skill 目录
- 对变更的 skill 运行 required cases
- 失败则阻止 commit

### 13.2 Pre-push

行为：

- 检测本地分支相对 upstream 变更的 skill 目录
- 对所有变更 skill 运行完整 suite
- 失败则阻止 push

Hook 必须允许通过环境变量跳过：

```bash
SKILL_EVAL_SKIP=1 git commit
```

---

## 14. 非功能需求

### 14.1 性能

- 单个 case 默认超时：120 秒
- 单个 skill 默认不超过 10 分钟，取决于 case 数量
- 缓存命中：小于 1 秒
- 支持 case 并发，但默认并发为 2，避免 opencode 会话互相干扰
- SDK runner 必须为每个 case 隔离 session；是否复用 server 由 runner 管理，但不得复用 case workspace

### 14.2 可靠性

- 每个 case 独立 workspace，互不污染
- opencode 超时后必须取消 SDK session；CLI fallback 必须终止子进程
- `server.mode=auto` 时，中断或失败后必须关闭 SDK 启动的 server
- 执行中断后保留已完成 case 的 artifacts
- trace adapter 失败必须显式报错
- raw events 必须保留，便于调试 adapter 问题

### 14.3 安全

- 默认不启用 `--dangerously-skip-permissions`
- workspace 必须位于配置的 `workspace_root`
- checker 不执行产物中的任意脚本，除非该 checker 明确配置命令
- 报告不得打印 API key、token、环境变量 secret

### 14.4 可扩展性

第一版只承诺 opencode runner，但内部边界应保持：

- Runner 可替换，但不暴露多 agent CLI
- Checker 可插拔
- Reporter 可插拔
- Trace adapter 独立测试

---

## 15. 测试策略

### 15.1 单元测试

必须覆盖：

- `skill-loader`
- `suite-loader`
- `config-loader`
- `opencode-trace-adapter`
- 每个 checker
- scoring 聚合逻辑
- cache key 生成

### 15.2 集成测试

必须覆盖：

- 使用 fixture raw events 跑完整 evaluator
- 正例 case：triggered 且产物通过
- 正例 case：未触发导致 false negative
- 负例 case：未触发且无副作用，case 通过
- 负例 case：误触发导致 false positive
- cache 命中和 `--force`

### 15.3 Fixture 形态

测试 fixture 以录制的 opencode 输出和 workspace manifest 为主，避免默认测试依赖真实 opencode 调用。

SDK runner 录制的是 event subscription 输出；CLI fallback 录制的是 NDJSON 输出。两者都统一保存为 `raw-events.jsonl`，fixture 必须标记事件来源。

建议目录：

```text
tests/fixtures/
├── skills/
│   ├── good-skill/
│   │   └── SKILL.md
│   └── bad-skill/
│       └── SKILL.md
├── opencode-events/
│   ├── tp-explicit-create/
│   │   ├── raw-events.jsonl
│   │   ├── manifest.before.json
│   │   ├── manifest.after.json
│   │   └── expected.json
│   ├── tn-add-tailwind/
│   ├── fp-existing-app/
│   └── fn-missing-skill/
└── configs/
    ├── eval.config.yaml
    └── eval.yaml
```

fixture 更新方式：

- 手动录制：运行 `skill-eval`，从 `artifacts/runs/{run_id}` 复制 raw events、manifest 和 expected result。
- 自动录制可以后续加入，但不作为第一版默认测试要求。

### 15.4 不稳定测试隔离

真实 opencode SDK/CLI 的端到端测试可以标记为 integration/e2e，不作为默认单元测试的一部分。CI 可以根据环境变量启用：

```bash
SKILL_EVAL_RUN_OPENCODE_E2E=1 npm test
```

---

## 16. 成功标准

第一版完成时必须满足：

- `skill-eval init` 能生成全局配置模板
- `skill-eval init-skill <path>` 能生成 skill 级 eval 模板
- `skill-eval run <skill-path>` 能运行多个 prompt cases
- 每个 case 都保存 raw events、trace、runner log、result；CLI fallback 还保存 stdout/stderr
- 正例和负例触发判定符合第 2 节语义
- JSON 报告能被 CI 读取
- Markdown 报告能定位失败 case 和 evidence
- 至少有一套 fixture 覆盖 TP/TN/FP/FN
- 文档说明第一版只支持 opencode

---

## 17. Open Questions

当前已确认：

- 第一版只针对 opencode skills
- 第一版使用 opencode 作为 agent runtime，runner 默认使用 `@opencode-ai/sdk`
- opencode SDK 包名为 `@opencode-ai/sdk`
- opencode CLI npm 包名为 `opencode-ai`
- CLI fallback 中 opencode `--format json` 输出按 NDJSON 处理
- 评分对象以 opencode 使用 skill 完成任务的表现为主
- 负例中，未触发目标 skill 且无 forbidden side effects 时通过，即使 opencode 用普通能力完成了相邻任务

仍需后续确认：

- SDK `skill` tool 事件在团队目标 skill 类型中的稳定性是否足以取消 CLI 推断 fallback
- 团队默认 skill 路径是否固定为 `.agents/skills`
- CI 环境中是否允许 `--dangerously-skip-permissions`
- 第一批内置 eval fixtures 要覆盖哪些真实团队 skill

---

## 18. 术语表

| 术语 | 定义 |
| --- | --- |
| Skill | opencode 使用的指令集合，包含 `SKILL.md` 和可选资源 |
| Eval Suite | 某个 skill 的完整评估集合 |
| Eval Case | 单个 prompt 测试场景 |
| Positive Case | `should_trigger=true` 的 case |
| Negative Case | `should_trigger=false` 的 case |
| Trace | opencode 原始事件归一化后的内部事件流 |
| Artifact | case 运行产生的文件、日志、报告 |
| Checker | 确定性检查器 |
| Scorer | 可选模型评分器 |
| Runner | 通过 SDK 或 CLI fallback 调用 opencode 的执行器 |
| Adapter | 将 opencode raw event 转换为内部 trace 的模块 |
| ScoringStrategy | 评分策略接口，第一版实现 WeightedAverageStrategy |
| WeightedAverageStrategy | 加权平均策略，case_score = sum(check_score × check_weight) / sum(enabled_check_weight) |
| WorkspaceConfig | workspace 配置，定义 fixture 注入、环境变量等 |
| WorkspaceFixture | workspace 预置文件配置，支持 copy、symlink、template 三种类型 |

---

## 19. 参考文档

- `openai-systematically-test-skills.md`
- `openai-systematically-test-skills-提炼.md`
- `IMPLEMENTATION_PLAN.md`
- opencode SDK 官方文档: https://opencode.ai/docs/sdk/
