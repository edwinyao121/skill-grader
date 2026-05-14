# Skill 打分器实现计划

## 项目概述

基于 OpenAI 的 "Testing Agent Skills Systematically with Evals" 文章，构建一个用于团队内部的 skill 评估工具。

### 核心目标
- 团队内部使用的 skill 评估工具
- 评估维度：功能正确性 + 触发准确性（优先），可维护性、代码风格、执行效率（后续）
- 混合评估：确定性检查 + 模型辅助评分

---

## 项目目录结构

```
skill-eva/
├── package.json
├── tsconfig.json
├── Dockerfile                          # 执行环境镜像
├── docker-compose.yml                  # 本地开发用
├── eval.config.yaml                    # 全局配置
├── eval.config.schema.json             # 全局配置 JSON Schema
├── CLAUDE.md
├── src/
│   ├── index.ts                        # CLI 入口
│   ├── cli/
│   │   ├── commands/
│   │   │   ├── run.ts                  # `eval run` 命令
│   │   │   ├── scan.ts                 # `eval scan` 批量扫描
│   │   │   ├── report.ts              # `eval report` 生成报告
│   │   │   ├── history.ts             # `eval history` 查看历史
│   │   │   └── lint.ts                # `eval lint` 配置校验
│   │   └── index.ts                    # commander 注册
│   ├── core/
│   │   ├── evaluator.ts               # 评估编排器（核心）
│   │   ├── skill-loader.ts            # 加载/解析 skill 目录
│   │   ├── config-loader.ts           # 加载/合并/验证配置
│   │   └── types.ts                   # 全局类型定义
│   ├── checkers/
│   │   ├── types.ts                   # Checker 接口定义
│   │   ├── file-exists.ts             # 文件存在性检查
│   │   ├── command-exec.ts            # 命令执行检查
│   │   ├── output-format.ts           # 输出格式检查
│   │   ├── exec-order.ts              # 执行顺序检查
│   │   └── index.ts                   # 注册表
│   ├── scorers/
│   │   ├── types.ts                   # Scorer 接口定义
│   │   ├── model-scorer.ts            # 模型辅助评分（通用）
│   │   ├── providers/
│   │   │   ├── openai.ts              # OpenAI provider
│   │   │   ├── anthropic.ts           # Anthropic provider
│   │   │   └── local.ts               # 本地模型 provider
│   │   ├── rubrics/
│   │   │   ├── default.yaml           # 默认 rubric 模板
│   │   │   └── trigger-accuracy.yaml  # 触发准确性 rubric
│   │   └── index.ts
│   ├── executor/
│   │   ├── docker.ts                  # Docker 容器执行器
│   │   ├── local.ts                   # 本地执行器（开发用）
│   │   └── types.ts
│   ├── report/
│   │   ├── markdown.ts                # Markdown 报告生成
│   │   ├── html.ts                    # HTML 报告生成
│   │   ├── json.ts                    # JSON 结构化输出
│   │   └── index.ts
│   ├── history/
│   │   ├── store.ts                   # 历史记录存储/读取
│   │   ├── diff.ts                    # 历史对比
│   │   └── cache.ts                   # 基于文件 hash 的缓存
│   └── hooks/
│       ├── pre-commit.ts              # git pre-commit hook 脚本
│       └── pre-push.ts                # git pre-push hook 脚本
├── templates/
│   ├── eval.config.yaml               # 配置模板
│   └── eval.yaml                      # skill 级配置模板
├── rubrics/
│   ├── default.yaml                   # 默认 rubric
│   └── trigger-accuracy.yaml          # 触发准确性 rubric
├── tests/
│   ├── fixtures/
│   │   └── skills/
│   │       ├── good-skill/SKILL.md
│   │       └── bad-skill/SKILL.md
│   ├── core/
│   ├── checkers/
│   ├── scorers/
│   └── report/
├── history/                            # 运行时生成，gitignore
└── reports/                            # 运行时生成，gitignore
```

---

## 核心模块设计

### 1. 类型系统 (`src/core/types.ts`)

```typescript
// Skill 元数据
interface SkillMeta {
  name: string;
  description: string;
  path: string;               // SKILL.md 所在目录
  skillMdHash: string;        // 内容 hash，用于缓存
}

// 评估配置（合并全局 + skill 级）
interface EvalConfig {
  version: number;
  execution: {
    engine: 'docker' | 'local';
    image: string;             // Docker 镜像
    timeout: number;           // 毫秒
    concurrency: number;
    failStrategy: 'abort' | 'continue';
  };
  scoring: {
    providers: ScorerProvider[];
    rubrics: string[];         // rubric 文件路径
  };
  checks: CheckConfig[];
  output: {
    formats: ('markdown' | 'html' | 'json')[];
    dir: string;
  };
  history: {
    dir: string;
    retention: number;         // 保留条数
  };
}

// 单项检查结果
interface CheckResult {
  id: string;
  name: string;
  passed: boolean;
  score: number;               // 0-100
  weight: number;
  details: string;
  duration: number;            // 毫秒
}

// 评分结果
interface ScoreResult {
  provider: string;
  rubricId: string;
  overallScore: number;        // 0-100
  overallPass: boolean;
  checks: {
    id: string;
    pass: boolean;
    score: number;
    notes: string;
  }[];
}

// 完整评估结果
interface EvalResult {
  skillName: string;
  skillPath: string;
  timestamp: string;
  commitHash: string | null;
  skillMdHash: string;
  totalScore: number;          // 加权总分
  passed: boolean;
  checkResults: CheckResult[];
  scoreResults: ScoreResult[];
  duration: number;
  logs: string[];
}
```

### 2. Skill Loader (`src/core/skill-loader.ts`)

**职责**: 扫描目录、解析 SKILL.md 的 YAML front matter、计算内容 hash。

**接口**:
```typescript
function loadSkill(skillPath: string): SkillMeta;
function scanSkills(baseDir: string): SkillMeta[];
function parseSkillMd(content: string): { name: string; description: string; body: string };
```

**关键逻辑**:
- 使用 `gray-matter` 解析 YAML front matter
- 使用 `crypto.createHash('sha256')` 计算 SKILL.md 内容 hash
- 扫描时查找包含 `SKILL.md` 的目录，兼容 `.agents/skills/` 和 `.claude/skills/` 两种路径模式

### 3. Config Loader (`src/core/config-loader.ts`)

**职责**: 加载全局配置、skill 级配置，合并，Schema 验证。

**接口**:
```typescript
function loadConfig(skillPath: string): EvalConfig;
function validateConfig(config: unknown): { valid: boolean; errors: string[] };
function lintConfig(configPath: string): LintResult;
```

**合并策略**: skill 级配置 (`eval.yaml`) 覆盖全局配置 (`eval.config.yaml`)。使用 `lodash.merge` 做深合并。

### 4. Checker 框架 (`src/checkers/`)

**通用接口** (`src/checkers/types.ts`):
```typescript
interface Checker {
  id: string;
  name: string;
  weight: number;
  evaluate(context: CheckerContext): Promise<CheckResult>;
}

interface CheckerContext {
  skill: SkillMeta;
  config: CheckConfig;
  workDir: string;             // 执行产出目录
  trace?: TraceEvent[];        // JSONL 解析后的事件流
}
```

**四个 Checker 实现**:

| Checker | 检查内容 | 实现方式 |
|---------|----------|----------|
| `file-exists` | skill 目录中必需文件是否存在 | `fs.access` 检查配置的文件列表 |
| `command-exec` | 是否执行了指定命令 | 遍历 trace 中 `command_execution` 事件 |
| `output-format` | 产出文件内容是否符合格式 | 正则 / JSON Schema 校验 |
| `exec-order` | 命令是否按预期顺序执行 | trace 事件序列匹配 |

### 5. Scorer 框架 (`src/scorers/`)

**通用接口** (`src/scorers/types.ts`):
```typescript
interface Scorer {
  provider: string;
  evaluate(prompt: string, rubric: Rubric, context: ScorerContext): Promise<ScoreResult>;
}

interface ScorerProvider {
  type: 'openai' | 'anthropic' | 'local';
  apiKey?: string;
  baseUrl?: string;
  model: string;
}

interface Rubric {
  id: string;
  name: string;
  criteria: {
    id: string;
    description: string;
    weight: number;
    levels: { score: number; description: string }[];
  }[];
}
```

### 6. Evaluator 编排器 (`src/core/evaluator.ts`)

**职责**: 编排整个评估流程，是系统的核心控制流。

**流程**:
```
1. loadConfig(skillPath)           → 合并配置
2. loadSkill(skillPath)            → 解析 skill
3. checkCache(skillMdHash)         → 命中则返回缓存结果
4. executor.setup()                → 启动 Docker 容器 / 准备本地环境
5. executor.run(skill)             → 执行 skill，收集 trace
6. checkers.evaluate(context)      → 并行运行所有 checker
7. scorers.evaluate(context)       → 串行运行 scorer（避免 API 并发）
8. computeWeightedScore()          → 加权计算总分
9. historyStore.save(result)       → 持久化
10. reportGenerator.generate()     → 输出报告
11. executor.teardown()            → 清理容器
```

### 7. Docker Executor (`src/executor/docker.ts`)

**职责**: 在 Docker 容器中隔离执行 skill。

**实现要点**:
- 使用 `dockerode` 库操作 Docker API
- 基础镜像 `node:18-slim`，预装 git、curl 等常用工具
- 将 skill 目录 bind mount 到容器内
- 通过环境变量传递配置（超时等）
- 容器内执行后将 JSONL trace 写入挂载卷
- 超时后强制 kill 容器

### 8. Report Generator (`src/report/`)

**职责**: 将 `EvalResult` 转换为多种格式的报告。

**报告内容结构**:
- 总分 + 是否通过
- 分项得分表格（Checker 各项 + Scorer 各项）
- 详细日志（命令执行序列、模型评分理由）
- 历史对比（与上次运行的分数差异、趋势）
- 改进建议（基于 checker 失败项生成）

### 9. History Store (`src/history/store.ts`)

**职责**: 持久化评估结果，支持查询和对比。

**存储结构**:
```
history/{skill-name}/{ISO-timestamp}.json
```

**缓存逻辑**: 如果 `skillMdHash` 与上次相同且配置未变，跳过评估直接返回上次结果。

### 10. CLI 入口 (`src/cli/`)

基于 `commander` 构建，命令设计:

```
skill-eval run <skill-path>          # 评估单个 skill
skill-eval scan <directory>          # 批量扫描并评估
skill-eval report <skill-name>       # 生成报告
skill-eval history <skill-name>      # 查看历史
skill-eval lint [config-path]        # 配置校验
skill-eval init                      # 初始化配置模板
skill-eval hook install              # 安装 git hooks
```

---

## 实现步骤（分阶段）

### 阶段 1: 骨架与确定性检查（可独立交付）

**目标**: 能加载 skill、运行确定性检查、输出 JSON 结果。

**步骤**:
1. 初始化项目（package.json、tsconfig、eslint）
2. 实现类型定义 (`src/core/types.ts`)
3. 实现 Skill Loader（解析 SKILL.md、扫描目录）
4. 实现 Config Loader（YAML 加载 + JSON Schema 验证）
5. 实现 4 个 Checker（file-exists、command-exec、output-format、exec-order）
6. 实现本地 Executor（不用 Docker，直接 `child_process` 执行）
7. 实现 Evaluator 编排器（仅 checker 部分）
8. 实现 CLI `run` 和 `scan` 命令
9. 实现 JSON 报告输出
10. 编写测试

**交付物**: `skill-eval run ./some-skill` 可以运行并输出 JSON 评估结果。

### 阶段 2: 模型辅助评分

**目标**: 支持模型打分，生成完整评估报告。

**步骤**:
1. 定义 Rubric 数据结构和默认模板
2. 实现 OpenAI Provider
3. 实现 Model Scorer（prompt 构建 + 结构化输出解析）
4. 实现 Anthropic Provider
5. 将 Scorer 集成到 Evaluator
6. 实现 Markdown 报告生成
7. 实现 HTML 报告生成
8. 实现 `report` 命令
9. 编写测试

**交付物**: 完整的混合评估流程，输出包含确定性检查 + 模型评分的报告。

### 阶段 3: Docker 隔离 + 历史追踪

**目标**: 生产级执行环境和历史对比能力。

**步骤**:
1. 编写 Dockerfile（node:18-slim 基础 + 工具）
2. 实现 Docker Executor（dockerode）
3. 实现 History Store（文件存储 + 查询）
4. 实现缓存机制（文件 hash 比对）
5. 实现历史对比功能
6. 实现 `history` 命令
7. 报告中增加历史对比和趋势图（ASCII 图表或 Sparkline）
8. 编写测试

**交付物**: Docker 隔离执行 + 历史趋势追踪。

### 阶段 4: 工程化完善

**目标**: 团队协作就绪。

**步骤**:
1. 实现 `lint` 命令（配置校验）
2. 实现 `init` 命令（生成配置模板）
3. 实现 git hook 安装和脚本（pre-commit / pre-push）
4. 实现本地模型 Provider
5. 实现并发评估（Promise.all + concurrency 控制）
6. 失败策略（abort / continue）
7. 完善错误处理和日志
8. 编写 README 和使用文档

---

## 关键技术决策

| 决策 | 选择 | 理由 |
|------|------|------|
| YAML 解析 | `yaml` (eemeli/yaml) | TS 原生支持好，比 `js-yaml` 类型更安全 |
| Front matter 解析 | `gray-matter` | 事实标准，稳定可靠 |
| Schema 验证 | `ajv` | JSON Schema 验证最成熟的库 |
| CLI 框架 | `commander` | 轻量、生态好、TS 支持完善 |
| Docker 操作 | `dockerode` | Node.js Docker API 的标准库 |
| 结构化输出约束 | `zod` | 用于校验模型返回的 JSON，与 TS 类型系统天然集成 |
| 模板引擎 | 手写模板字符串 | 报告生成不需要重量级模板引擎 |
| 配置深合并 | `lodash.merge` | 成熟、边界情况处理好 |
| 文件 hash | `crypto` (内置) | 无需额外依赖 |
| 测试框架 | `vitest` | 快、TS 原生、与项目技术栈一致 |

**不使用 `codex exec` 的设计决策**: 原文使用 `codex exec` 作为执行器，但本项目定位为通用 skill 评估工具，不绑定特定 agent 运行时。Executor 抽象为接口，可扩展支持不同 agent（codex、claude、自研 agent）。阶段 1 使用本地执行，阶段 3 切换为 Docker。

**Rubric 设计决策**: 采用 YAML 配置而非硬编码。每个 rubric 是一个独立的 YAML 文件，包含评分维度、权重、分级描述。内置默认 rubric，同时支持用户自定义。这与原文的 `--output-schema` 思路一致，但更灵活。

**报告中的改进建议**: 不依赖额外模型调用，而是基于 checker 失败项映射到预定义的建议模板。例如 `file-exists` 失败则建议 "确保 SKILL.md 中定义的文件结构与实际目录一致"。这保持了轻量和确定性。

---

## 依赖清单

### 生产依赖

```json
{
  "commander": "^12.0.0",
  "yaml": "^2.4.0",
  "gray-matter": "^4.0.3",
  "ajv": "^8.12.0",
  "ajv-formats": "^3.0.1",
  "zod": "^3.22.0",
  "dockerode": "^4.0.0",
  "lodash.merge": "^4.6.2",
  "openai": "^4.50.0",
  "@anthropic-ai/sdk": "^0.30.0",
  "chalk": "^5.3.0",
  "ora": "^8.0.0",
  "cli-table3": "^0.6.3",
  "glob": "^10.3.0",
  "cosmiconfig": "^9.0.0"
}
```

### 开发依赖

```json
{
  "typescript": "^5.4.0",
  "vitest": "^1.6.0",
  "@types/node": "^20.0.0",
  "@types/lodash.merge": "^4.6.9",
  "@types/dockerode": "^3.3.0",
  "eslint": "^9.0.0",
  "tsx": "^4.0.0",
  "tsup": "^8.0.0"
}
```

---

## 配置文件示例

### 全局配置 (`eval.config.yaml`)

```yaml
version: 1

execution:
  engine: docker
  image: skill-eval:node18
  timeout: 120000
  concurrency: 3
  failStrategy: continue

scoring:
  providers:
    - type: openai
      model: gpt-4o
      # apiKey 从环境变量 OPENAI_API_KEY 读取
  rubrics:
    - ./rubrics/trigger-accuracy.yaml

output:
  formats: [markdown, json]
  dir: ./reports

history:
  dir: ./history
  retention: 50
```

### Rubric (`rubrics/trigger-accuracy.yaml`)

```yaml
id: trigger-accuracy
name: 触发准确性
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

### Skill 级配置 (`skills/{name}/eval.yaml`)

```yaml
checks:
  - id: file-exists
    config:
      files:
        - SKILL.md
        - scripts/*.sh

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

scoring:
  rubrics:
    - ./rubrics/trigger-accuracy.yaml
    - ./rubrics/code-quality.yaml

execution:
  timeout: 60000
```

---

## Critical Files for Implementation

以下是实现时最关键的 5 个文件，它们定义了系统的核心架构和数据流:

- `src/core/types.ts` -- 全局类型定义，所有模块的契约基础，必须最先确定
- `src/core/evaluator.ts` -- 评估编排器，串联 loader -> executor -> checker -> scorer -> report 的完整流程
- `src/checkers/types.ts` -- Checker 接口定义，决定了确定性检查的扩展性
- `src/scorers/model-scorer.ts` -- 模型辅助评分核心，涉及 prompt 构建、provider 适配、结构化输出解析
- `eval.config.yaml` -- 全局配置文件，定义了所有可配置项的 schema，是用户的主要交互入口

---

## 决策记录

| 问题 | 选择 | 优先级 |
|------|------|--------|
| 目标用户 | 团队内部 | - |
| 评估维度 | 功能正确性 > 触发准确性 > 可维护性 > 代码风格 > 执行效率 | 先聚焦 1+2 |
| 评估方式 | 混合模式（确定性检查 + 模型评分） | - |
| 输出形式 | CLI 工具 | - |
| 历史追踪 | 完整历史记录 | - |
| 输入方式 | 路径 + 名称 + 批量扫描 | 全都要 |
| 评分标准 | YAML 配置文件 | - |
| 确定性检查 | 文件存在性 + 命令执行 + 输出格式 + 执行顺序 | - |
| Rubric | 预设模板 + 自定义 | - |
| 报告内容 | 总分 + 分项 + 日志 + 历史对比 + 改进建议 | - |
| 技术栈 | Node.js/TypeScript | - |
| 触发测试 | 手动定义测试用例 | - |
| 配置格式 | YAML | - |
| 存储 | 本地文件系统（按 skill 分组） | - |
| Skill 类型 | 类型模板 + 自定义覆盖 | - |
| Agent 支持 | 多 agent + 标准化分数 | - |
| 执行环境 | Docker 容器（基础镜像） | - |
| 失败策略 | 可配置 | - |
| 输出格式 | Markdown + HTML + JSON | - |
| 并发 | 可配置并发数 | - |
| 版本追踪 | Git commit hash | - |
| 配置组织 | 全局 + skill 特定 | - |
| 触发方式 | 手动命令 + Git hook | - |
| 通知 | 终端输出 + 文件日志 | - |
| 配置验证 | Schema 验证 + Lint 工具 | - |
| 缓存 | 文件 hash + --force 参数 | - |
| 分享 | 文件共享 + URL 分享 | - |
| 配置管理 | Git 仓库内 | - |
