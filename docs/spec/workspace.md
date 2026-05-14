# Workspace 管理

## 1. Workspace 生命周期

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

## 2. Artifact 目录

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

## 3. 测试策略

### 3.1 单元测试

必须覆盖：

- `skill-loader`
- `suite-loader`
- `config-loader`
- `opencode-trace-adapter`
- 每个 checker
- scoring 聚合逻辑
- cache key 生成

### 3.2 集成测试

必须覆盖：

- 使用 fixture raw events 跑完整 evaluator
- 正例 case：triggered 且产物通过
- 正例 case：未触发导致 false negative
- 负例 case：未触发且无副作用，case 通过
- 负例 case：误触发导致 false positive
- cache 命中和 `--force`

### 3.3 Fixture 形态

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

### 3.4 不稳定测试隔离

真实 opencode SDK/CLI 的端到端测试可以标记为 integration/e2e，不作为默认单元测试的一部分。CI 可以根据环境变量启用：

```bash
SKILL_EVAL_RUN_OPENCODE_E2E=1 npm test
```
