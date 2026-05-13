# Skill Evaluator 规格说明

## 1. 产品概述

### 1.1 产品名称
Skill Evaluator (`skill-eval`)

### 1.2 产品定位
团队内部使用的 agent skill 质量评估工具，通过确定性检查和模型辅助评分，量化评估 skill 的功能正确性和触发准确性。

### 1.3 目标用户
- Skill 开发者：验证自己开发的 skill 质量
- 团队负责人：监控团队 skill 整体质量
- CI/CD 系统：自动化质量门禁

### 1.4 核心价值
- 将 "感觉还行" 转化为可量化的分数
- 快速发现 skill 的回归问题
- 提供可操作的改进建议

---

## 2. 功能规格

### 2.1 命令行接口

#### 2.1.1 主命令

```
skill-eval <command> [options]
```

#### 2.1.2 子命令

| 命令 | 说明 | 参数 |
|------|------|------|
| `run <path>` | 评估单个 skill | skill 目录路径 |
| `scan <dir>` | 批量扫描评估 | 目录路径 |
| `report <name>` | 生成报告 | skill 名称 |
| `history <name>` | 查看历史 | skill 名称 |
| `lint [path]` | 配置校验 | 配置文件路径（可选） |
| `init` | 初始化配置模板 | 无 |
| `hook install` | 安装 git hooks | 无 |

#### 2.1.3 通用选项

| 选项 | 缩写 | 说明 | 默认值 |
|------|------|------|--------|
| `--config <path>` | `-c` | 指定配置文件 | `./eval.config.yaml` |
| `--output <dir>` | `-o` | 输出目录 | `./reports` |
| `--format <formats>` | `-f` | 输出格式（逗号分隔） | `markdown,json` |
| `--force` | | 强制重新评估（忽略缓存） | `false` |
| `--verbose` | `-v` | 详细日志 | `false` |
| `--quiet` | `-q` | 静默模式 | `false` |

#### 2.1.4 `run` 命令详细

```bash
skill-eval run ./my-skill
skill-eval run ./my-skill --format markdown,html,json
skill-eval run ./my-skill --force
```

**输出**:
- 终端：实时显示进度和最终分数
- 文件：根据 `--format` 生成报告

**退出码**:
- `0`: 评估通过（分数 >= 阈值）
- `1`: 评估失败
- `2`: 执行错误

#### 2.1.5 `scan` 命令详细

```bash
skill-eval scan ./skills
skill-eval scan ./skills --concurrency 5
```

**输出**:
- 每个 skill 的评估结果汇总表
- 总体统计（通过率、平均分）

---

### 2.2 评估维度

#### 2.2.1 确定性检查（权重 60%）

| 检查项 | ID | 说明 | 检查方式 |
|--------|-----|------|----------|
| 文件存在性 | `file-exists` | 必需文件是否存在 | 文件系统访问 |
| 命令执行 | `command-exec` | 是否执行了预期命令 | Trace 事件分析 |
| 输出格式 | `output-format` | 产出文件格式是否正确 | 正则/Schema 校验 |
| 执行顺序 | `exec-order` | 命令执行顺序是否正确 | Trace 事件序列匹配 |

#### 2.2.2 模型评分（权重 40%）

| 评分项 | ID | 说明 | 评分方式 |
|--------|-----|------|----------|
| 触发准确性 | `trigger-accuracy` | Skill 触发条件是否清晰 | LLM 评分 |
| 功能完整性 | `function-completeness` | Skill 功能是否完整 | LLM 评分 |
| 代码质量 | `code-quality` | 生成代码质量 | LLM 评分 |

#### 2.2.3 权重配置

```yaml
weights:
  file-exists: 15
  command-exec: 15
  output-format: 15
  exec-order: 15
  trigger-accuracy: 20
  function-completeness: 15
  code-quality: 5
```

---

### 2.3 评分规则

#### 2.3.1 分数计算

```
总分 = Σ(检查项分数 × 检查项权重) / Σ(权重)
```

#### 2.3.2 通过标准

- 默认阈值：70 分
- 可配置：`pass_threshold` 字段
- 任一必选检查项失败则整体不通过

#### 2.3.3 分数标准化

所有分数标准化到 0-100 范围：
- 确定性检查：通过=100，失败=0
- 模型评分：根据 rubric 分级映射

---

### 2.4 执行环境

#### 2.4.1 Docker 容器

**基础镜像**: `node:18-slim`

**预装工具**:
- git
- curl
- npm/yarn/pnpm

**资源限制**:
- 内存：512MB（可配置）
- CPU：1 核（可配置）
- 超时：120 秒（可配置）

**挂载**:
- Skill 目录：`/workspace/skill`（只读）
- 输出目录：`/workspace/output`（读写）

#### 2.4.2 本地执行（开发模式）

直接使用 `child_process` 执行，不隔离。仅用于开发调试。

---

### 2.5 数据结构

#### 2.5.1 Skill 元数据

```typescript
interface SkillMeta {
  name: string;           // Skill 名称
  description: string;    // Skill 描述
  path: string;           // SKILL.md 所在目录
  skillMdHash: string;    // SKILL.md 内容的 SHA256
  gitCommitHash?: string; // Git commit hash（如果在 git 仓库中）
}
```

#### 2.5.2 评估配置

```typescript
interface EvalConfig {
  version: number;
  pass_threshold: number;        // 通过阈值，默认 70

  execution: {
    engine: 'docker' | 'local';
    image: string;
    timeout: number;             // 毫秒
    concurrency: number;
    fail_strategy: 'abort' | 'continue' | 'retry';
    retry_count: number;
  };

  checks: CheckConfig[];         // 启用的检查项及配置
  scoring: ScoringConfig;        // 评分配置
  output: OutputConfig;          // 输出配置
  history: HistoryConfig;        // 历史配置
}
```

#### 2.5.3 检查配置

```typescript
interface CheckConfig {
  id: string;                    // 检查项 ID
  enabled: boolean;              // 是否启用
  weight: number;                // 权重
  config: Record<string, any>;   // 检查项特定配置
}

// file-exists 配置示例
interface FileExistsConfig {
  files: string[];               // 必需文件列表，支持 glob
}

// command-exec 配置示例
interface CommandExecConfig {
  required: string[];            // 必须执行的命令
  forbidden?: string[];          // 禁止执行的命令
}

// exec-order 配置示例
interface ExecOrderConfig {
  sequence: string[];            // 期望的命令执行顺序
  strict: boolean;               // 是否严格顺序
}
```

#### 2.5.4 评分配置

```typescript
interface ScoringConfig {
  providers: ScorerProvider[];   // 评分 agent 列表
  rubrics: string[];             // Rubric 文件路径
}

interface ScorerProvider {
  type: 'openai' | 'anthropic' | 'local';
  model: string;
  api_key?: string;              // 或从环境变量读取
  base_url?: string;
  max_tokens?: number;
  temperature?: number;
}
```

#### 2.5.5 检查结果

```typescript
interface CheckResult {
  id: string;                    // 检查项 ID
  name: string;                  // 检查项名称
  passed: boolean;               // 是否通过
  score: number;                 // 0-100
  weight: number;                // 权重
  details: string;               // 详细说明
  duration: number;              // 执行耗时（毫秒）
  artifacts?: string[];          // 相关文件路径
}
```

#### 2.5.6 评分结果

```typescript
interface ScoreResult {
  provider: string;              // 使用的 agent
  rubric_id: string;             // 使用的 rubric
  overall_score: number;         // 0-100
  overall_pass: boolean;         // 是否通过
  criteria: {
    id: string;
    pass: boolean;
    score: number;
    notes: string;
  }[];
}
```

#### 2.5.7 完整评估结果

```typescript
interface EvalResult {
  // 元信息
  skill_name: string;
  skill_path: string;
  timestamp: string;             // ISO 8601
  commit_hash: string | null;
  skill_md_hash: string;
  config_hash: string;

  // 结果
  total_score: number;           // 加权总分
  passed: boolean;               // 是否通过
  check_results: CheckResult[];  // 确定性检查结果
  score_results: ScoreResult[];  // 模型评分结果

  // 统计
  duration: number;              // 总耗时（毫秒）
  token_usage: {
    input: number;
    output: number;
  };

  // 日志
  logs: string[];
  trace_file?: string;           // JSONL trace 文件路径
}
```

#### 2.5.8 Trace 事件

```typescript
type TraceEvent =
  | TraceItemStarted
  | TraceItemCompleted
  | TraceTurnCompleted;

interface TraceItemStarted {
  type: 'item.started';
  timestamp: string;
  item: TraceItem;
}

interface TraceItemCompleted {
  type: 'item.completed';
  timestamp: string;
  item: TraceItem;
  status: 'success' | 'error';
}

interface TraceTurnCompleted {
  type: 'turn.completed';
  timestamp: string;
  usage: {
    input_tokens: number;
    output_tokens: number;
  };
}

type TraceItem =
  | { type: 'command_execution'; command: string; cwd?: string }
  | { type: 'file_read'; path: string }
  | { type: 'file_write'; path: string }
  | { type: 'message'; role: string; content: string };
```

---

### 2.6 配置文件格式

#### 2.6.1 全局配置 (`eval.config.yaml`)

```yaml
version: 1

# 通过阈值
pass_threshold: 70

# 执行设置
execution:
  engine: docker                    # docker | local
  image: skill-eval:node18
  timeout: 120000                   # 毫秒
  concurrency: 3
  fail_strategy: continue           # abort | continue | retry
  retry_count: 2
  resources:
    memory: 512m
    cpu: 1

# 检查项配置
checks:
  - id: file-exists
    enabled: true
    weight: 15
  - id: command-exec
    enabled: true
    weight: 15
  - id: output-format
    enabled: true
    weight: 15
  - id: exec-order
    enabled: true
    weight: 15

# 评分配置
scoring:
  providers:
    - type: openai
      model: gpt-4o
      # api_key 从 OPENAI_API_KEY 环境变量读取
  rubrics:
    - ./rubrics/trigger-accuracy.yaml
    - ./rubrics/code-quality.yaml

# 输出配置
output:
  formats: [markdown, json]
  dir: ./reports

# 历史配置
history:
  dir: ./history
  retention: 50                     # 保留最近 50 次

# 通知配置
notification:
  terminal: true
  file_log: true
  log_file: ./evals.log
```

#### 2.6.2 Skill 级配置 (`skills/{name}/eval.yaml`)

```yaml
# 覆盖全局 checks 配置
checks:
  - id: file-exists
    config:
      files:
        - SKILL.md
        - scripts/*.sh
        - templates/*.yaml

  - id: command-exec
    config:
      required:
        - "npm install"
        - "npm run build"

  - id: exec-order
    config:
      sequence:
        - "npm install"
        - "npm run build"
        - "npm run dev"
      strict: false

# 覆盖全局 scoring 配置
scoring:
  rubrics:
    - ./rubrics/trigger-accuracy.yaml

# 覆盖全局 execution 配置
execution:
  timeout: 60000

# 触发测试用例
trigger_tests:
  should_trigger:
    - "Create a demo app using the $setup-demo-app skill"
    - "Set up a minimal React demo app with Tailwind"
  should_not_trigger:
    - "Add Tailwind to my existing React app"
    - "Fix the React component styling"
```

#### 2.6.3 Rubric 文件 (`rubrics/*.yaml`)

```yaml
id: trigger-accuracy
name: 触发准确性
description: 评估 skill 的触发条件是否清晰准确

criteria:
  - id: name-clarity
    description: "skill name 是否能准确描述功能"
    weight: 0.3
    levels:
      - score: 100
        description: "name 精确描述功能，无歧义"
      - score: 70
        description: "name 基本准确但可能有轻微歧义"
      - score: 40
        description: "name 模糊，难以区分"
      - score: 0
        description: "name 与功能无关"

  - id: description-triggers
    description: "description 是否包含明确的触发条件"
    weight: 0.4
    levels:
      - score: 100
        description: "包含 'Use when' + 具体关键词/场景"
      - score: 60
        description: "有触发描述但不够具体"
      - score: 0
        description: "无触发条件描述"

  - id: false-positive-resistance
    description: "对相邻但不同的请求是否能避免误触发"
    weight: 0.3
    levels:
      - score: 100
        description: "description 足够精确，不会误触发"
      - score: 50
        description: "边界情况可能误触发"
      - score: 0
        description: "容易误触发"
```

---

### 2.7 报告格式

#### 2.7.1 Markdown 报告

```markdown
# Skill 评估报告: setup-demo-app

> 生成时间: 2026-05-13T10:30:00Z
> Git Commit: abc123def
> 评估耗时: 45.2s

## 总分: 85/100 ✅ 通过

## 确定性检查 (50/60)

| 检查项 | 结果 | 分数 | 说明 |
|--------|------|------|------|
| 文件存在性 | ✅ | 15/15 | 所有必需文件存在 |
| 命令执行 | ✅ | 15/15 | 执行了 npm install |
| 输出格式 | ✅ | 10/15 | package.json 格式正确 |
| 执行顺序 | ✅ | 10/15 | 命令顺序基本正确 |

## 模型评分 (35/40)

| 评分项 | 结果 | 分数 | 说明 |
|--------|------|------|------|
| 触发准确性 | ✅ | 20/20 | 触发条件清晰 |
| 功能完整性 | ✅ | 15/20 | 基本功能完整 |

## 与上次对比

| 指标 | 上次 | 本次 | 变化 |
|------|------|------|------|
| 总分 | 78 | 85 | +7 ⬆️ |
| 通过 | ✅ | ✅ | - |

## 改进建议

1. **输出格式**: 建议在 SKILL.md 中明确定义 package.json 的必需字段
2. **执行顺序**: 建议将 npm install 放在最前面执行

---

*报告由 Skill Evaluator v1.0.0 生成*
```

#### 2.7.2 JSON 输出

```json
{
  "skill_name": "setup-demo-app",
  "skill_path": "./skills/setup-demo-app",
  "timestamp": "2026-05-13T10:30:00Z",
  "commit_hash": "abc123def",
  "skill_md_hash": "sha256:...",
  "config_hash": "sha256:...",
  "total_score": 85,
  "passed": true,
  "check_results": [
    {
      "id": "file-exists",
      "name": "文件存在性",
      "passed": true,
      "score": 100,
      "weight": 15,
      "details": "所有必需文件存在: SKILL.md, package.json, src/App.tsx",
      "duration": 120
    }
  ],
  "score_results": [
    {
      "provider": "openai/gpt-4o",
      "rubric_id": "trigger-accuracy",
      "overall_score": 100,
      "overall_pass": true,
      "criteria": [
        {
          "id": "name-clarity",
          "pass": true,
          "score": 100,
          "notes": "name 精确描述功能，无歧义"
        }
      ]
    }
  ],
  "duration": 45200,
  "token_usage": {
    "input": 1500,
    "output": 500
  },
  "logs": ["[INFO] Loading skill...", "[INFO] Running checks..."],
  "trace_file": "./history/setup-demo-app/2026-05-13T10:30:00Z.jsonl"
}
```

#### 2.7.3 HTML 报告

单文件 HTML，内联 CSS，包含：
- 可视化仪表盘（分数环形图）
- 详细检查结果表格
- 历史趋势折线图
- 可折叠的日志区域

---

### 2.8 历史追踪

#### 2.8.1 存储结构

```
history/
├── setup-demo-app/
│   ├── 2026-05-13T10:30:00Z.json
│   ├── 2026-05-12T15:20:00Z.json
│   └── 2026-05-11T09:10:00Z.json
└── another-skill/
    └── ...
```

#### 2.8.2 缓存机制

- 缓存键：`skill_md_hash` + `config_hash`
- 缓存位置：`.eval-cache.json`
- 缓存内容：上次评估结果的文件路径
- 失效条件：hash 变化或使用 `--force`

#### 2.8.3 历史对比

```typescript
interface DiffResult {
  from: string;              // 历史记录 ID
  to: string;                // 历史记录 ID
  score_diff: number;        // 分数差异
  check_diffs: {
    id: string;
    score_diff: number;
    status_changed: boolean; // 通过/失败状态是否改变
  }[];
}
```

---

### 2.9 Git Hook

#### 2.9.1 Pre-commit Hook

- 触发时机：`git commit` 前
- 检查范围：暂存区中变更的 skill 文件
- 行为：评估失败则阻止提交

#### 2.9.2 Pre-push Hook

- 触发时机：`git push` 前
- 检查范围：所有本地变更的 skills
- 行为：评估失败则阻止推送

---

### 2.10 输出通知

#### 2.10.1 终端输出

```
[skill-eval] Evaluating: setup-demo-app
[skill-eval] ████████████████████ 100% | 4/4 checks
[skill-eval] Scoring with gpt-4o...
[skill-eval]
[skill-eval] ┌─────────────────────────────────────┐
[skill-eval] │  Total Score: 85/100 ✅ PASSED      │
[skill-eval] ├─────────────────────────────────────┤
[skill-eval] │  file-exists:    100/100 ✅          │
[skill-eval] │  command-exec:   100/100 ✅          │
[skill-eval] │  output-format:   67/100 ⚠️          │
[skill-eval] │  exec-order:      67/100 ⚠️          │
[skill-eval] │  trigger-accuracy: 100/100 ✅        │
[skill-eval] └─────────────────────────────────────┘
[skill-eval]
[skill-eval] Report: ./reports/setup-demo-app.md
```

#### 2.10.2 文件日志

格式：`[ISO timestamp] [level] message`

```
[2026-05-13T10:30:00Z] [INFO] Starting evaluation: setup-demo-app
[2026-05-13T10:30:01Z] [INFO] Running check: file-exists
[2026-05-13T10:30:01Z] [INFO] Check passed: file-exists (100/100)
[2026-05-13T10:30:02Z] [INFO] Running check: command-exec
[2026-05-13T10:30:15Z] [INFO] Scoring with openai/gpt-4o...
[2026-05-13T10:30:45Z] [INFO] Evaluation complete: 85/100 PASSED
```

---

## 3. 接口规格

### 3.1 核心 API

```typescript
// 评估单个 skill
function evaluateSkill(
  skillPath: string,
  options?: EvalOptions
): Promise<EvalResult>;

// 批量评估
function evaluateBatch(
  skillPaths: string[],
  options?: EvalOptions
): Promise<EvalResult[]>;

// 加载 skill
function loadSkill(skillPath: string): SkillMeta;

// 扫描 skills
function scanSkills(baseDir: string): SkillMeta[];

// 加载配置
function loadConfig(skillPath: string): EvalConfig;

// 验证配置
function validateConfig(config: unknown): ValidationResult;
```

### 3.2 Checker 接口

```typescript
interface Checker {
  id: string;
  name: string;
  evaluate(context: CheckerContext): Promise<CheckResult>;
}

interface CheckerContext {
  skill: SkillMeta;
  config: CheckConfig;
  workDir: string;
  trace?: TraceEvent[];
}
```

### 3.3 Scorer 接口

```typescript
interface Scorer {
  provider: string;
  evaluate(
    skill: SkillMeta,
    rubric: Rubric,
    context: ScorerContext
  ): Promise<ScoreResult>;
}

interface ScorerContext {
  skillContent: string;      // SKILL.md 内容
  workDir: string;           // 产出目录
  trace?: TraceEvent[];      // 执行 trace
}
```

### 3.4 Executor 接口

```typescript
interface Executor {
  setup(): Promise<void>;
  run(skill: SkillMeta): Promise<ExecutionResult>;
  teardown(): Promise<void>;
}

interface ExecutionResult {
  exitCode: number;
  trace: TraceEvent[];
  stdout: string;
  stderr: string;
  duration: number;
}
```

### 3.5 History Store 接口

```typescript
interface HistoryStore {
  save(result: EvalResult): Promise<string>;
  list(skillName: string): Promise<HistoryEntry[]>;
  getLatest(skillName: string): Promise<EvalResult | null>;
  diff(skillName: string, from: string, to: string): Promise<DiffResult>;
  prune(skillName: string, retention: number): Promise<number>;
}
```

---

## 4. 非功能需求

### 4.1 性能

- 单个 skill 评估：< 2 分钟（不含 Docker 启动）
- 批量评估：支持并发，可配置并发数
- 缓存命中：< 1 秒

### 4.2 可靠性

- Docker 容器超时自动清理
- 失败策略可配置（abort/continue/retry）
- 评估中断后可恢复

### 4.3 可扩展性

- Checker 可插拔
- Scorer Provider 可插拔
- 报告格式可插拔

### 4.4 兼容性

- Node.js 18+
- Docker 20+
- 支持 macOS、Linux、Windows（WSL）

---

## 5. 约束和假设

### 5.1 约束

- Skill 必须包含 `SKILL.md` 文件
- 配置文件必须是有效的 YAML
- Docker 必须可用（除非使用 local 模式）

### 5.2 假设

- Skill 目录结构符合约定
- Git 是可选的，但推荐使用
- 网络可用（用于调用 LLM API）

---

## 6. 术语表

| 术语 | 定义 |
|------|------|
| Skill | Agent 的指令集合，包含 SKILL.md 和相关资源 |
| Checker | 确定性检查器，检查文件、命令等 |
| Scorer | 模型评分器，使用 LLM 进行主观评分 |
| Rubric | 评分标准，定义评分维度和分级 |
| Trace | 执行轨迹，记录命令执行序列 |
| Evaluator | 评估编排器，协调整个评估流程 |

---

## 7. 参考文档

- [OpenAI: Testing Agent Skills Systematically with Evals](./openai-systematically-test-skills.md)
- [Implementation Plan](./IMPLEMENTATION_PLAN.md)
