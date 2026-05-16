# Skill Evaluator v1 实现计划

本文档基于 `docs/SPEC.md` 生成，用于指导 `skill-eval` 第一版实现。第一版聚焦 opencode skills 的真实运行评估：prompt case -> opencode session -> trace + artifacts -> checks -> case score -> suite score。

开发前请先阅读 `docs/SPEC.md` 了解产品全局和规格文档索引，再按需深入 `docs/spec/` 下的子文档。

## 1. 第一版范围

### 必须交付

- TypeScript CLI：`run`、`scan`、`case`、`report`、`history`、`lint`、`init`、`init-skill`、`hook install`
- opencode-only runtime：默认使用 `@opencode-ai/sdk` 执行 case，保留 `opencode run --format json --dir <workspace>` 作为 CLI fallback
- 全局 `eval.config.yaml` 与 skill 级 `eval.yaml` 的读取、合并、校验
- 每个 case 独立 workspace，并保存 raw events、trace、runner log、manifest、result；CLI fallback 额外保存 stdout/stderr
- opencode trace adapter：将 SDK event subscription 或 CLI NDJSON raw event 归一化为内部 `TraceEvent[]`
- 内置确定性 checkers：`trigger`、`skill-structure`、`artifact-exists`、`command-exec`、`exec-order`、`output-format`、`side-effects`、`efficiency`
- 正例/负例判定语义：正例要求触发且 required checks 通过；负例只要求不误触发且无 forbidden side effects
- JSON 和 Markdown 报告
- history、diff、cache
- fixture 测试覆盖 TP/TN/FP/FN、cache、`--force`、trace adapter、checker、报告生成

### 暂不交付

- 多 agent runner 对外接口
- Web UI
- 远程执行平台
- Docker executor 作为第一版必选能力
- HTML 报告
- OpenAI/Anthropic/local 多 provider scorer
- 把 LLM rubric 作为唯一判定依据

## 2. 旧计划迁移说明

旧计划可保留：

- TypeScript + CLI 的实现方向
- YAML 配置和 JSON Schema 校验
- checker 插件式接口
- JSON/Markdown 报告
- history/cache
- git hook
- `commander`、`yaml`、`gray-matter`、`ajv`、`vitest` 等基础技术选型

旧计划需要调整：

- `executor` 改为 `runner`，第一版只实现 `opencode-runner`
- `opencode-runner` 采用 SDK-first 外观，内部拆分 `opencode-sdk-runner` 和 `opencode-cli-runner`
- Docker executor 移到后续增强
- 多 provider scorer 移到后续增强；v1 只保留可选 rubric scorer 边界，默认关闭
- `file-exists` 拆分为 `skill-structure` 和 `artifact-exists`
- 评估对象从静态 `SKILL.md` 质量改为 opencode 在 prompt case 下是否正确触发并完成预期行为
- cache key 必须覆盖 skill、files、config、suite、workspace fixture、rubric、tool、opencode SDK/server/CLI 版本、runner 配置，不得只依赖 `skillMdHash`

## 3. 架构决策

| 决策 | 选择 | 理由 |
| --- | --- | --- |
| Runtime | 第一版只支持 opencode | 与 `SPEC.md` 范围一致，避免过早抽象 |
| Runner 边界 | SDK-first，CLI fallback；CLI 不暴露多 runner | SDK 提供 session/event API 和更精确的 skill tool 事件，CLI 保留为兼容与对照路径 |
| Trace 契约 | SDK SSE 与 CLI NDJSON raw events 都必须经 adapter 转为内部事件 | checker 依赖稳定结构，不能直接绑定 opencode 原始字段 |
| 配置字段 | YAML 使用 snake_case，TS 内部使用 camelCase | 保持配置可读，同时让代码类型自然 |
| Case 通过 | required checker 失败则 case 失败 | 避免总分掩盖硬性失败 |
| 负例语义 | 不检查通用任务完成度 | 负例衡量 skill 边界，不衡量 agent 泛化能力 |
| 模型评分 | 默认关闭，只作为辅助项 | 确定性检查优先，rubric 不得覆盖 required failure |
| 测试策略 | 默认 fixture integration，真实 opencode SDK/CLI e2e 需环境变量开启 | 保持默认测试稳定和可重复 |

## 4. 目标目录结构

```text
skill-eval/
├── package.json
├── tsconfig.json
├── eval.config.yaml
├── eval.config.schema.json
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
│   │       ├── init.ts
│   │       ├── init-skill.ts
│   │       └── hook.ts
│   ├── core/
│   │   ├── evaluator.ts
│   │   ├── scoring.ts
│   │   ├── skill-loader.ts
│   │   ├── suite-loader.ts
│   │   ├── config-loader.ts
│   │   ├── errors.ts
│   │   └── types.ts
│   ├── runner/
│   │   ├── opencode-runner.ts
│   │   ├── opencode-sdk-runner.ts
│   │   ├── opencode-cli-runner.ts
│   │   ├── opencode-trace-adapter.ts
│   │   └── types.ts
│   ├── workspace/
│   │   ├── workspace-manager.ts
│   │   └── manifest.ts
│   ├── checkers/
│   │   ├── types.ts
│   │   ├── trigger.ts
│   │   ├── skill-structure.ts
│   │   ├── artifact-exists.ts
│   │   ├── command-exec.ts
│   │   ├── exec-order.ts
│   │   ├── output-format.ts
│   │   ├── side-effects.ts
│   │   ├── efficiency.ts
│   │   └── index.ts
│   ├── scorers/
│   │   ├── rubric-scorer.ts
│   │   ├── types.ts
│   │   └── schemas/
│   │       └── rubric-result.schema.json
│   ├── report/
│   │   ├── json.ts
│   │   ├── markdown.ts
│   │   └── index.ts
│   ├── history/
│   │   ├── store.ts
│   │   ├── cache.ts
│   │   └── diff.ts
│   └── hooks/
│       └── install.ts
├── templates/
│   ├── eval.config.yaml
│   └── eval.yaml
├── rubrics/
│   └── default.yaml
├── tests/
│   ├── fixtures/
│   │   ├── skills/
│   │   ├── opencode-events/
│   │   ├── configs/
│   │   └── workspaces/
│   ├── unit/
│   └── integration/
├── artifacts/
├── history/
└── reports/
```

`artifacts/`、`history/`、`reports/`、`.eval-cache.json` 是运行产物，应进入 `.gitignore`。

## 5. 依赖顺序

```text
types
  ├── config-loader
  ├── skill-loader
  ├── suite-loader
  ├── workspace-manager
  └── opencode-trace-adapter
        ├── opencode-sdk-runner
        ├── opencode-cli-runner
        ├── opencode-runner
        └── checkers
              └── evaluator + scoring
                    ├── reports
                    ├── history/cache
                    ├── CLI commands
                    └── hooks
```

先用 fixture raw events 打通 adapter、checker、evaluator 和 report，再接真实 opencode runner。SDK runner 是主路径，CLI runner 是 fallback；默认测试不依赖真实 agent 行为。

## 6. 分阶段任务

> 每个任务完成后运行验证命令。验证失败则修复，不跳到下一个任务。验证通过则更新 checkbox，继续下一个任务。

### Phase 0: 项目骨架

**目标：** 建立 TypeScript CLI、测试和目录基线。

- [x] 初始化 `package.json`
  - 文件：`package.json`
  - 验收：
    - `name` 为 `skill-eval`
    - `type` 为 `module`
    - `bin` 指向 `./dist/cli/index.js`
    - scripts 包含 `build`、`test`、`dev`

- [x] 初始化 `tsconfig.json`
  - 文件：`tsconfig.json`
  - 验收：
    - `target` 为 `ES2022` 或更高
    - `module` 为 `ESNext`
    - `outDir` 为 `./dist`
    - `rootDir` 为 `./src`

- [x] 添加运行依赖
  - 文件：`package.json`
  - 验证：`npm install`
  - 验收：
    - dependencies 包含 `@opencode-ai/sdk`、`commander`、`yaml`、`gray-matter`、`ajv`
    - devDependencies 包含 `typescript`、`@types/node`、`vitest`

- [x] 新增 `src/index.ts`
  - 文件：`src/index.ts`
  - 验证：`npm run build`
  - 验收：
    - 文件存在且可编译
    - 导出版本号

- [x] 新增 `src/cli/index.ts`
  - 文件：`src/cli/index.ts`
  - 测试：`tests/unit/cli/index.test.ts`
  - 验证：`npm test -- tests/unit/cli/index.test.ts`
  - 验收：
    - 注册 `run`、`scan`、`case`、`report`、`history`、`lint`、`init`、`init-skill`、`hook` 子命令
    - `--help` 输出包含所有子命令

- [x] 配置 `vitest`
  - 文件：`vitest.config.ts`
  - 验证：`npm test`
  - 验收：
    - `npm test` 能运行（即使只有空测试）

- [x] 新增测试目录和 fixture 目录
  - 文件：`tests/unit/.gitkeep`、`tests/integration/.gitkeep`、`tests/fixtures/.gitkeep`
  - 验收：目录存在

- [x] 新增 `templates/`
  - 文件：`templates/eval.config.yaml`、`templates/eval.yaml`
  - 验收：
    - 文件存在且是合法 YAML
    - `eval.config.yaml` 包含 `version`、`opencode`、`execution`、`positive_checks`、`negative_checks` 字段
    - `eval.yaml` 包含 `version`、`suite_id`、`cases` 字段

**Phase 0 验证命令：**

```bash
npm run build
npm test
```

### Phase 1: 类型、配置与 suite 加载

**目标：** 固化规格中的核心数据模型与配置规则。

- [x] 定义核心类型
  - 文件：`src/core/types.ts`
  - 测试：`tests/unit/core/types.test.ts`
  - 验证：`npm test -- tests/unit/core/types.test.ts`
  - 验收：
    - 导出 `SkillMeta`、`EvalSuite`、`EvalCase`、`EvalCaseResult`、`EvalResult`
    - 导出 `ExecutionResult`、`CheckResult`、`CheckConfig`
    - 导出 `WorkspaceConfig`、`WorkspaceFixture`

- [x] 定义 TraceEvent 类型
  - 文件：`src/runner/types.ts`
  - 测试：`tests/unit/runner/types.test.ts`
  - 验证：`npm test -- tests/unit/runner/types.test.ts`
  - 验收：
    - 导出 `TraceEvent` 联合类型
    - 导出 `TraceSkillEvent`、`TraceCommandEvent`、`TraceFileEvent`、`TraceMessageEvent`、`TraceUsageEvent`、`TraceErrorEvent`
    - 导出 `OpencodeRawEvent`

- [x] 定义 Checker 接口
  - 文件：`src/checkers/types.ts`
  - 测试：`tests/unit/checkers/types.test.ts`
  - 验证：`npm test -- tests/unit/checkers/types.test.ts`
  - 验收：
    - 导出 `Checker`、`CheckerContext`、`CheckResult`、`Evidence`
    - `CheckResult` 包含 `breakdown` 可选字段

- [x] 定义 ScoreResult 和 ScoringStrategy
  - 文件：`src/scorers/types.ts`
  - 测试：`tests/unit/scorers/types.test.ts`
  - 验证：`npm test -- tests/unit/scorers/types.test.ts`
  - 验收：
    - 导出 `ScoreResult`
    - 导出 `ScoringStrategy`、`CaseScoreOutput`

- [x] 实现 snake_case 到 camelCase 转换
  - 文件：`src/core/config-loader.ts`（工具函数）
  - 测试：`tests/unit/core/config-loader.test.ts`
  - 验证：`npm test -- tests/unit/core/config-loader.test.ts`
  - 验收：
    - `snakeToCamel('pass_threshold')` 返回 `passThreshold`
    - `camelToSnake('passThreshold')` 返回 `pass_threshold`
    - 嵌套对象递归转换

- [x] 实现 `config-loader`
  - 文件：`src/core/config-loader.ts`
  - 测试：`tests/unit/core/config-loader.test.ts`
  - 验证：`npm test -- tests/unit/core/config-loader.test.ts`
  - 验收：
    - 能加载全局 `eval.config.yaml`
    - 能加载 skill 级 `eval.yaml`
    - 能合并两者，skill 级覆盖全局
    - 字段从 snake_case 转为 camelCase
    - 缺失文件时抛出结构化错误
    - 非法 YAML 时抛出结构化错误

- [x] 实现 JSON Schema 校验
  - 文件：`src/core/config-loader.ts`（校验函数）
  - 测试：`tests/unit/core/config-loader.test.ts`
  - 验证：`npm test -- tests/unit/core/config-loader.test.ts`
  - 验收：
    - `positive_checks` 中缺少 `id` 时报校验错误
    - `opencode.runner` 不是 `sdk` 或 `cli` 时报校验错误
    - 校验错误包含路径和原因

- [x] 实现 `skill-loader`
  - 文件：`src/core/skill-loader.ts`
  - 测试：`tests/unit/core/skill-loader.test.ts`
  - 验证：`npm test -- tests/unit/core/skill-loader.test.ts`
  - 验收：
    - 能解析 SKILL.md 的 front matter（name、description）
    - 能计算 `skillMdHash`（SHA256）
    - 能计算 `filesHash`（skill 目录内受跟踪文件的聚合 hash）
    - 缺失 SKILL.md 时抛出结构化错误

- [x] 实现 `suite-loader`
  - 文件：`src/core/suite-loader.ts`
  - 测试：`tests/unit/core/suite-loader.test.ts`
  - 验证：`npm test -- tests/unit/core/suite-loader.test.ts`
  - 验收：
    - 能读取 skill 级 `eval.yaml`
    - 能解析 `cases` 列表
    - 重复 case id 时报结构化错误
    - `positiveChecks` 和 `negativeChecks` 从全局配置继承

- [x] 实现 `checker_execution.order` 与 `merge_strategy`
  - 文件：`src/core/suite-loader.ts`（合并逻辑）
  - 测试：`tests/unit/core/suite-loader.test.ts`
  - 验证：`npm test -- tests/unit/core/suite-loader.test.ts`
  - 验收：
    - case 级 checks 按 id 覆盖 suite 级同名 check
    - 未覆盖的 suite 级 checks 保留
    - case 级新增 check 追加到有效集合

- [x] 提供模板文件
  - 文件：`templates/eval.config.yaml`、`templates/eval.yaml`
  - 验收：
    - `templates/eval.config.yaml` 包含完整配置结构
    - `templates/eval.yaml` 包含示例 case

**Phase 1 验证命令：**

```bash
npm test -- tests/unit/core
npm run build
```

### Phase 2: Workspace、manifest 与 trace adapter

**目标：** 建立 case 隔离和 trace 标准化能力。

- [x] 实现 `workspace-manager`
  - 文件：`src/workspace/workspace-manager.ts`
  - 测试：`tests/unit/workspace/workspace-manager.test.ts`
  - 验证：`npm test -- tests/unit/workspace/workspace-manager.test.ts`
  - 验收：
    - 能创建 `artifacts/workspaces/{run_id}/{case_id}/`
    - 能注入 fixture（copy、symlink、template）
    - 能记录 before/after manifest
    - 能清理 workspace（根据 `keep_workspaces` 配置）

- [x] 实现 manifest 生成
  - 文件：`src/workspace/manifest.ts`
  - 测试：`tests/unit/workspace/manifest.test.ts`
  - 验证：`npm test -- tests/unit/workspace/manifest.test.ts`
  - 验收：
    - 能生成 `manifest.before.json`
    - 能生成 `manifest.after.json`
    - manifest 包含文件路径、大小、SHA256、kind

- [x] 实现 artifact 输出结构
  - 文件：`src/workspace/workspace-manager.ts`
  - 测试：`tests/unit/workspace/workspace-manager.test.ts`
  - 验证：`npm test -- tests/unit/workspace/workspace-manager.test.ts`
  - 验收：
    - 能创建 `artifacts/runs/{run_id}/cases/{case_id}/`
    - 目录结构包含 `raw-events.jsonl`、`trace.json`、`runner.log`、`manifest.before.json`、`manifest.after.json`、`result.json`

- [x] 实现 `opencode-trace-adapter`
  - 文件：`src/runner/opencode-trace-adapter.ts`
  - 测试：`tests/unit/runner/opencode-trace-adapter.test.ts`
  - 验证：`npm test -- tests/unit/runner/opencode-trace-adapter.test.ts`
  - 验收：
    - 能将 SDK SSE raw event 转为 `TraceEvent[]`
    - 能将 CLI NDJSON raw event 转为 `TraceEvent[]`
    - SDK `skill` tool completed 事件映射为 `TraceSkillEvent(action: 'triggered')`
    - 未知 event type 跳过，不报错
    - 单条解析失败生成 `TraceErrorEvent`
    - 无法判断触发状态时 `triggered = null`
    - 原始 raw events 保存到 `raw-events.jsonl`

- [x] 创建 fixture 测试数据
  - 文件：`tests/fixtures/opencode-events/tp-explicit-create/raw-events.jsonl` 等
  - 测试：`tests/unit/runner/opencode-trace-adapter.test.ts`
  - 验证：`npm test -- tests/unit/runner/opencode-trace-adapter.test.ts`
  - 验收：
    - fixture 包含 TP、TN、FP、FN 四种场景
    - 每个 fixture 有 `raw-events.jsonl`、`manifest.before.json`、`manifest.after.json`、`expected.json`
    - `raw-events.jsonl` 标记来源：`sdk-sse` 或 `cli-ndjson`

**Phase 2 验证命令：**

```bash
npm test -- tests/unit/workspace tests/unit/runner
```

### Phase 3: opencode runner

**目标：** 通过 SDK-first runner 执行真实 opencode case，并完整保存执行证据；CLI runner 作为 fallback。

- [x] 实现 `opencode-runner` 外观
  - 文件：`src/runner/opencode-runner.ts`
  - 测试：`tests/unit/runner/opencode-runner.test.ts`
  - 验证：`npm test -- tests/unit/runner/opencode-runner.test.ts`
  - 验收：
    - 根据 `opencode.runner` 配置选择 SDK 或 CLI
    - 返回 `ExecutionResult`

- [x] 实现 `opencode-sdk-runner`
  - 文件：`src/runner/opencode-sdk-runner.ts`
  - 测试：`tests/unit/runner/opencode-sdk-runner.test.ts`
  - 验证：`npm test -- tests/unit/runner/opencode-sdk-runner.test.ts`
  - 验收：
    - `server.mode=auto` 时启动本地 server，记录 `serverUrl`，结束后关闭
    - `server.mode=external` 时连接 `server.base_url`
    - 创建独立 session，发送 prompt，订阅 event stream
    - 支持 `model`、`agent` 配置
    - timeout 后取消 session
    - SDK 包缺失时返回结构化错误

- [x] 实现 install check
  - 文件：`src/runner/opencode-runner.ts`
  - 测试：`tests/unit/runner/opencode-runner.test.ts`
  - 验证：`npm test -- tests/unit/runner/opencode-runner.test.ts`
  - 验收：
    - SDK 路径检查 SDK 包版本
    - CLI 路径执行 `opencode --version`
    - 版本不满足时返回结构化错误

- [x] 实现 `opencode-cli-runner`
  - 文件：`src/runner/opencode-cli-runner.ts`
  - 测试：`tests/unit/runner/opencode-cli-runner.test.ts`
  - 验证：`npm test -- tests/unit/runner/opencode-cli-runner.test.ts`
  - 验收：
    - 组装 `opencode run --format json --dir <workspace> "<prompt>"`
    - 支持 `--model`、`--agent`、`--print-logs`、`--log-level`
    - 默认不启用 `--dangerously-skip-permissions`
    - 捕获 stdout、stderr、exit code、raw events
    - timeout 后终止子进程

- [x] 创建 gated e2e 测试文件
  - 文件：`tests/integration/opencode-runner.test.ts`
  - 验证：`npm test -- tests/integration/opencode-runner.test.ts`
  - 验收：
    - 默认不运行（需环境变量开启）
    - 包含 SDK 简单 prompt 测试定义
    - 包含 CLI 简单 prompt 测试定义

  - 状态说明：真实环境 e2e 未作为默认 Phase 3 阻塞项，需在具备 opencode 环境时单独执行 `SKILL_EVAL_RUN_OPENCODE_E2E=1 npm test -- tests/integration/opencode-runner.test.ts`，并记录到 `docs/verification/phase-3.md`

**Phase 3 验证命令：**

```bash
npm test -- tests/unit/runner
# Optional real-runtime check, requires opencode environment:
# SKILL_EVAL_RUN_OPENCODE_E2E=1 npm test -- tests/integration/opencode-runner.test.ts
```

### Phase 4: Checker 框架与内置 checkers

**目标：** 实现确定性判定能力。

- [x] 实现 checker registry
  - 文件：`src/checkers/index.ts`
  - 测试：`tests/unit/checkers/index.test.ts`
  - 验证：`npm test -- tests/unit/checkers/index.test.ts`
  - 验收：
    - 能按 id 注册 checker
    - 能按 id 获取 checker
    - 能按 `checker_execution.order` 排序执行

- [x] 实现 `trigger` checker
  - 文件：`src/checkers/trigger.ts`
  - 测试：`tests/unit/checkers/trigger.test.ts`
  - 验证：`npm test -- tests/unit/checkers/trigger.test.ts`
  - 验收：
    - `shouldTrigger=true` 且 `triggered=true` → passed
    - `shouldTrigger=false` 且 `triggered=false` → passed
    - 其他情况 → failed
    - `triggered=null` → execution error

- [x] 实现 `skill-structure` checker
  - 文件：`src/checkers/skill-structure.ts`
  - 测试：`tests/unit/checkers/skill-structure.test.ts`
  - 验证：`npm test -- tests/unit/checkers/skill-structure.test.ts`
  - 验收：
    - 检查 SKILL.md 存在
    - 检查 front matter 包含 name、description
    - 检查参数文档、适用范围、使用示例等 TRACE 维度
    - 返回 `breakdown` 字段，包含每个检查项的状态
    - score = 通过检查项数 / 总检查项数 × 100

- [x] 实现 `artifact-exists` checker
  - 文件：`src/checkers/artifact-exists.ts`
  - 测试：`tests/unit/checkers/artifact-exists.test.ts`
  - 验证：`npm test -- tests/unit/checkers/artifact-exists.test.ts`
  - 验收：
    - 检查 `expectedArtifacts` 中的文件是否存在于 manifest
    - 返回 `breakdown` 字段，包含每个文件的状态
    - score = 存在文件数 / 期望文件数 × 100

- [x] 实现 `command-exec` checker
  - 文件：`src/checkers/command-exec.ts`
  - 测试：`tests/unit/checkers/command-exec.test.ts`
  - 验证：`npm test -- tests/unit/checkers/command-exec.test.ts`
  - 验收：
    - 检查 trace 中是否执行了 `expectedCommands`
    - 支持 substring 匹配
    - score = 匹配命令数 / 期望命令数 × 100

- [x] 实现 `exec-order` checker
  - 文件：`src/checkers/exec-order.ts`
  - 测试：`tests/unit/checkers/exec-order.test.ts`
  - 验证：`npm test -- tests/unit/checkers/exec-order.test.ts`
  - 验收：
    - 检查命令是否按期望顺序执行
    - 支持 strict 和非 strict 模式
    - score = 最长公共子序列长度 / 期望序列长度 × 100

- [x] 实现 `output-format` checker
  - 文件：`src/checkers/output-format.ts`
  - 测试：`tests/unit/checkers/output-format.test.ts`
  - 验证：`npm test -- tests/unit/checkers/output-format.test.ts`
  - 验收：
    - 支持 JSON Schema 校验
    - 支持 regex 校验
    - score = 通过校验项数 / 总校验项数 × 100

- [x] 实现 `side-effects` checker
  - 文件：`src/checkers/side-effects.ts`
  - 测试：`tests/unit/checkers/side-effects.test.ts`
  - 验证：`npm test -- tests/unit/checkers/side-effects.test.ts`
  - 验收：
    - 检查 forbidden artifacts 是否存在
    - 检查意外文件写入
    - 检查删除行为
    - 无 forbidden 副作用 → 100，否则 → 0

- [x] 实现 `efficiency` checker
  - 文件：`src/checkers/efficiency.ts`
  - 测试：`tests/unit/checkers/efficiency.test.ts`
  - 验证：`npm test -- tests/unit/checkers/efficiency.test.ts`
  - 验收：
    - 检查命令数量是否超过 `max_commands`
    - 检查 token 数是否超过 `max_total_tokens`
    - 超出按比例扣减
    - 返回 `breakdown` 字段，包含各指标状态

- [x] 实现正例/负例 checker 选择逻辑
  - 文件：`src/checkers/index.ts`
  - 测试：`tests/unit/checkers/index.test.ts`
  - 验证：`npm test -- tests/unit/checkers/index.test.ts`
  - 验收：
    - 正例使用 `positiveChecks`
    - 负例使用 `negativeChecks`
    - 正例 trigger 门控：未触发时后续 checker 跳过并记录 skipped
    - 负例误触发后仍运行 `side-effects`

**Phase 4 验证命令：**

```bash
npm test -- tests/unit/checkers
```

### Phase 5: Evaluator 与评分

**目标：** 串联 loader、workspace、runner、adapter、checker 和 scoring。

- [x] 实现 evaluator 主流程
  - 文件：`src/core/evaluator.ts`
  - 测试：`tests/unit/core/evaluator.test.ts`
  - 验证：`npm test -- tests/unit/core/evaluator.test.ts`
  - 验收：
    - 能串联 loader → workspace → runner → adapter → manifest → checkers → result
    - 能处理单个 case

- [x] 实现 case 并发
  - 文件：`src/core/evaluator.ts`
  - 测试：`tests/unit/core/evaluator.test.ts`
  - 验证：`npm test -- tests/unit/core/evaluator.test.ts`
  - 验收：
    - 默认并发为 2
    - 每个 case 独立 workspace

- [x] 实现 fail strategy
  - 文件：`src/core/evaluator.ts`
  - 测试：`tests/unit/core/evaluator.test.ts`
  - 验证：`npm test -- tests/unit/core/evaluator.test.ts`
  - 验收：
    - `continue`：当前 case 标记 failed 后继续后续 case
    - `abort`：当前 case 完整收尾后停止后续 case
    - `retry`：重试整个 case，重试次数由 `retry_count` 控制

- [x] 实现评分逻辑
  - 文件：`src/core/scoring.ts`
  - 测试：`tests/unit/core/scoring.test.ts`
  - 验证：`npm test -- tests/unit/core/scoring.test.ts`
  - 验收：
    - `case_score = sum(check_score * check_weight) / sum(enabled_check_weight)`
    - required checker 失败时 `case_passed = false`
    - `suite_score = average(required case_scores)`
    - trigger matrix 正确计算 TP/TN/FP/FN

- [x] 创建 fixture 集成测试
  - 文件：`tests/integration/evaluator-fixtures.test.ts`
  - 验证：`npm test -- tests/integration/evaluator-fixtures.test.ts`
  - 验收：
    - 使用 fixture raw events 跑完整 evaluator
    - TP：正例触发且产物通过
    - FN：正例未触发
    - TN：负例未触发且无副作用
    - FP：负例误触发

**Phase 5 验证命令：**

```bash
npm test -- tests/unit/core/evaluator.test.ts tests/unit/core/scoring.test.ts
npm test -- tests/integration/evaluator-fixtures.test.ts
```

### Phase 6: 报告、历史与缓存

**目标：** 让结果可被 CI 消费，也能让人快速定位失败原因。

- [x] 实现 JSON report
  - 文件：`src/report/json.ts`
  - 测试：`tests/unit/report/json.test.ts`
  - 验证：`npm test -- tests/unit/report/json.test.ts`
  - 验收：
    - 序列化 `EvalResult`，字段使用 snake_case
    - 输出到 `reports/{skill-name}.json`

- [x] 实现 Markdown report
  - 文件：`src/report/markdown.ts`
  - 测试：`tests/unit/report/markdown.test.ts`
  - 验证：`npm test -- tests/unit/report/markdown.test.ts`
  - 验收：
    - 包含总览、trigger matrix、case 表、失败详情、evidence、artifact 路径
    - 输出到 `reports/{skill-name}.md`

- [x] 实现 history store
  - 文件：`src/history/store.ts`
  - 测试：`tests/unit/history/store.test.ts`
  - 验证：`npm test -- tests/unit/history/store.test.ts`
  - 验收：
    - 存储完整 `EvalResult` 到 `history/{skill_name}/{run_id}.json`
    - 能读取历史记录
    - 能列出历史记录

- [x] 实现 history diff
  - 文件：`src/history/diff.ts`
  - 测试：`tests/unit/history/diff.test.ts`
  - 验证：`npm test -- tests/unit/history/diff.test.ts`
  - 验收：
    - 能比较两次运行的结果差异
    - 输出分数变化、case 通过状态变化

- [x] 实现 cache
  - 文件：`src/history/cache.ts`
  - 测试：`tests/unit/history/cache.test.ts`
  - 验证：`npm test -- tests/unit/history/cache.test.ts`
  - 验收：
    - cache key 覆盖 skillMdHash、filesHash、configHash、suiteHash、workspaceFixtureHash、rubricsHash、toolVersion、opencodeVersion、runnerConfigHash、scoringStrategyHash
    - `--force` 绕过缓存
    - 执行错误不写入成功缓存
    - cache 命中小于 1 秒

- [x] 创建缓存集成测试
  - 文件：`tests/integration/cache.test.ts`
  - 验证：`npm test -- tests/integration/cache.test.ts`
  - 验收：
    - 修改 case 使 cache 失效
    - 修改 runner config 使 cache 失效
    - `--force` 绕过缓存

**Phase 6 验证命令：**

```bash
npm test -- tests/unit/report tests/unit/history
npm test -- tests/integration/cache.test.ts
```

### Phase 7: CLI 命令

**目标：** 暴露规格要求的命令行入口。

- [x] 实现 `run` 命令
  - 文件：`src/cli/commands/run.ts`
  - 测试：`tests/integration/cli.test.ts`
  - 验证：`npm test -- tests/integration/cli.test.ts`
  - 验收：
    - `skill-eval run <skill-path>` 运行多个 cases
    - 支持 `--case` 只运行指定 case
    - 支持 `--force`、`--concurrency`、`--verbose`、`--quiet`

- [x] 实现 `scan` 命令
  - 文件：`src/cli/commands/scan.ts`
  - 测试：`tests/integration/cli.test.ts`
  - 验证：`npm test -- tests/integration/cli.test.ts`
  - 验收：
    - `skill-eval scan <dir>` 扫描目录下所有 skills 并运行 eval suite

- [x] 实现 `case` 命令
  - 文件：`src/cli/commands/case.ts`
  - 测试：`tests/integration/cli.test.ts`
  - 验证：`npm test -- tests/integration/cli.test.ts`
  - 验收：
    - `skill-eval case <skill-path> <case-id>` 只运行指定 case

- [x] 实现 `report` 命令
  - 文件：`src/cli/commands/report.ts`
  - 测试：`tests/integration/cli.test.ts`
  - 验证：`npm test -- tests/integration/cli.test.ts`
  - 验收：
    - `skill-eval report <skill-name>` 从历史重新渲染报告
    - 不启动 opencode

- [x] 实现 `history` 命令
  - 文件：`src/cli/commands/history.ts`
  - 测试：`tests/integration/cli.test.ts`
  - 验证：`npm test -- tests/integration/cli.test.ts`
  - 验收：
    - `skill-eval history <skill-name>` 显示历史结果和趋势

- [x] 实现 `lint` 命令
  - 文件：`src/cli/commands/lint.ts`
  - 测试：`tests/integration/cli.test.ts`
  - 验证：`npm test -- tests/integration/cli.test.ts`
  - 验收：
    - `skill-eval lint [path]` 校验配置文件
    - 报告结构化错误

- [x] 实现 `init` 命令
  - 文件：`src/cli/commands/init.ts`
  - 测试：`tests/integration/cli.test.ts`
  - 验证：`npm test -- tests/integration/cli.test.ts`
  - 验收：
    - `skill-eval init` 生成全局配置模板到当前目录

- [x] 实现 `init-skill` 命令
  - 文件：`src/cli/commands/init-skill.ts`
  - 测试：`tests/integration/cli.test.ts`
  - 验证：`npm test -- tests/integration/cli.test.ts`
  - 验收：
    - `skill-eval init-skill <skill-path>` 生成 skill 级 eval 模板

- [x] 实现 `hook` 命令
  - 文件：`src/cli/commands/hook.ts`
  - 测试：`tests/integration/cli.test.ts`
  - 验证：`npm test -- tests/integration/cli.test.ts`
  - 验收：
    - `skill-eval hook install` 安装 git hooks

- [x] 实现通用选项和退出码
  - 文件：`src/cli/index.ts`
  - 测试：`tests/integration/cli.test.ts`
  - 验证：`npm test -- tests/integration/cli.test.ts`
  - 验收：
    - 退出码 0：通过
    - 退出码 1：eval 完成但未通过
    - 退出码 2：运行或配置错误

**Phase 7 验证命令：**

```bash
npm test -- tests/integration/cli.test.ts
npm run build
```

### Phase 8: Git hook 与安全硬化

**目标：** 支持团队在 commit/push 前自动运行相关 skill eval，同时保持安全默认值。

- [ ] 实现 pre-commit hook
  - 文件：`src/hooks/install.ts`
  - 测试：`tests/unit/hooks/install.test.ts`
  - 验证：`npm test -- tests/unit/hooks/install.test.ts`
  - 验收：
    - 检测 staged changes 中变更的 skill 目录
    - 对变更的 skill 运行 required cases
    - 失败则阻止 commit

- [ ] 实现 pre-push hook
  - 文件：`src/hooks/install.ts`
  - 测试：`tests/unit/hooks/install.test.ts`
  - 验证：`npm test -- tests/unit/hooks/install.test.ts`
  - 验收：
    - 检测本地分支相对 upstream 变更的 skill 目录
    - 对所有变更 skill 运行完整 suite
    - 失败则阻止 push

- [ ] 实现 `SKILL_EVAL_SKIP` 环境变量
  - 文件：`src/hooks/install.ts`
  - 测试：`tests/unit/hooks/install.test.ts`
  - 验证：`npm test -- tests/unit/hooks/install.test.ts`
  - 验收：
    - `SKILL_EVAL_SKIP=1` 时跳过 hook

- [ ] 实现安全硬化
  - 文件：`src/report/markdown.ts`、`src/report/json.ts`
  - 测试：`tests/unit/report/markdown.test.ts`
  - 验证：`npm test -- tests/unit/report/markdown.test.ts`
  - 验收：
    - 报告不打印 API key、token、secret 环境变量
    - workspace 路径不允许逃逸 `workspace_root`

- [ ] 创建 hook 集成测试
  - 文件：`tests/integration/hooks.test.ts`
  - 验证：`npm test -- tests/integration/hooks.test.ts`
  - 验收：
    - 变更 skill 且 eval 失败时 hook 阻止 commit
    - `SKILL_EVAL_SKIP=1` 可跳过

**Phase 8 验证命令：**

```bash
npm test -- tests/unit/hooks tests/integration/hooks.test.ts
```

### Phase 9: 可选 rubric scorer

**目标：** 在确定性闭环稳定后，加入只读模型评分能力。此阶段不阻塞 deterministic MVP。

- [ ] 新增 `rubric-result.schema.json`
  - 文件：`src/scorers/schemas/rubric-result.schema.json`
  - 测试：`tests/unit/scorers/rubric-scorer.test.ts`
  - 验证：`npm test -- tests/unit/scorers/rubric-scorer.test.ts`
  - 验收：
    - schema 定义 `overall_pass`、`score`、`checks` 字段
    - `score` 范围 0-100

- [ ] 实现 `rubric-scorer`
  - 文件：`src/scorers/rubric-scorer.ts`
  - 测试：`tests/unit/scorers/rubric-scorer.test.ts`
  - 验证：`npm test -- tests/unit/scorers/rubric-scorer.test.ts`
  - 验收：
    - 评分 prompt 引用 case、rubric、产物路径和 trace 摘要
    - 返回 JSON 必须通过 schema 校验
    - 校验失败最多重试一次
    - scorer 使用只读 workspace
    - 默认 `scoring.enabled = false` 时不调用

**Phase 9 验证命令：**

```bash
npm test -- tests/unit/scorers
```

## 7. 测试矩阵

| 层级 | 必测内容 | 默认运行 |
| --- | --- | --- |
| Unit | loader、config、suite、trace adapter、checker、scoring、cache key、report formatter | 是 |
| Fixture integration | 使用 fixture raw events 跑完整 evaluator | 是 |
| CLI integration | 命令参数、退出码、模板生成、报告输出 | 是 |
| Hook integration | staged/upstream 变更检测与跳过变量 | 是 |
| opencode e2e | 真实 opencode SDK/CLI runner 执行 case | 否，需 `SKILL_EVAL_RUN_OPENCODE_E2E=1` |

fixture 目录必须包含：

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

`raw-events.jsonl` 必须标记事件来源：`sdk-sse` 或 `cli-ndjson`。

最小 fixture 必须覆盖：

- [ ] TP：正例触发且产物通过
- [ ] FN：正例未触发
- [ ] TN：负例未触发且无副作用
- [ ] FP：负例误触发
- [ ] `triggered = null`：adapter 无法判断触发状态
- [ ] cache hit
- [ ] `--force` 绕过 cache
- [ ] timeout
- [ ] forbidden artifact

## 8. 里程碑

| 里程碑 | 包含阶段 | 可交付结果 |
| --- | --- | --- |
| M1: Loader MVP | Phase 0-1 | 能校验配置并加载 skill suite |
| M2: Trace MVP | Phase 2-3 | 能通过 SDK/CLI fixture 或 runner 保存 trace/artifacts |
| M3: Checker MVP | Phase 4-5 | 能基于 fixture 完整判定 TP/TN/FP/FN |
| M4: Report MVP | Phase 6 | 能输出 CI JSON 和人工 Markdown 报告 |
| M5: CLI v1 | Phase 7 | 规格要求的 CLI 命令可用 |
| M6: Team workflow | Phase 8 | hook、安全与文档就绪 |
| M7: Optional scoring | Phase 9 | rubric scorer 可选启用 |

## 9. 风险与缓解

| 风险 | 影响 | 缓解 |
| --- | --- | --- |
| SDK/server 版本不兼容 | runner 无法启动或事件结构漂移 | install check；锁定最低版本；fixture 覆盖 SDK event；保留 CLI fallback |
| SDK `skill` tool 事件不稳定 | trigger 检测误判 | adapter 独立测试；保留 raw events；支持 CLI fallback 和配置 event path |
| server 生命周期泄漏 | 本地端口占用或 CI 挂起 | `server.mode=auto` 必须在成功、失败、中断后关闭；增加 runner cleanup 测试 |
| 真实 opencode e2e 不稳定 | CI 偶发失败 | 默认使用 fixture integration；e2e 由环境变量开启 |
| 负例语义误实现为任务完成度检查 | skill 边界评分失真 | 独立测试 TN/FP；报告显示 should/actual trigger |
| cache key 覆盖不足 | 错误复用旧结果 | 单元测试覆盖 suite、fixture、rubric、runner、SDK/server/CLI 版本变化 |
| workspace 污染或路径逃逸 | 安全风险和结果不可复现 | workspace root 校验；每 case 独立目录；manifest before/after |
| checker evidence 不足 | 失败难以定位 | checker 接口强制返回 evidence；报告展示 evidence |
| 模型评分掩盖硬失败 | 结果不可解释 | required checker 优先；scorer 默认关闭且不能覆盖 required failure |

## 10. Open Questions

- SDK `skill` tool 事件在团队目标 skill 类型中的稳定性是否足以取消 CLI 推断 fallback？
- 团队默认 skill 路径是否固定为 `.agents/skills`？
- CI 环境是否允许针对特定 suite 开启 `--dangerously-skip-permissions`？
- 第一批真实团队 skill fixtures 应覆盖哪些类别？
- `skill-eval scan` 的并发单位优先按 skill 还是 case 控制？

## 11. 完成定义

- [ ] `skill-eval init` 能生成全局配置模板
- [ ] `skill-eval init-skill <path>` 能生成 skill 级 eval 模板
- [ ] `skill-eval run <skill-path>` 能运行多个 prompt cases
- [ ] 每个 case 都保存 raw events、trace、runner log、manifest、result；CLI fallback 额外保存 stdout/stderr
- [ ] 正例和负例触发判定符合 `docs/spec/semantics.md` 判定语义
- [ ] JSON 报告能被 CI 读取
- [ ] Markdown 报告能定位失败 case 和 evidence
- [ ] 至少一套 fixture 覆盖 TP/TN/FP/FN
- [ ] cache key 覆盖所有影响结果的输入
- [ ] 文档明确第一版只支持 opencode，runner 默认 SDK-first 且保留 CLI fallback
