# skill-eval 产品操作手册

本文面向 `skill-eval` 的使用者，说明如何用本产品评估 opencode skill。开发验证和真实 e2e 维护流程见 [opencode-e2e-manual.md](opencode-e2e-manual.md)。

## 1. 产品用途

`skill-eval` 用于回答一个问题：

```text
opencode 在给定 prompt 下，是否正确触发目标 skill，并产出符合预期的结果。
```

它会按 `eval.yaml` 中的 case 运行 opencode，保存 raw events、归一化 trace、workspace artifacts，并用确定性 checker 生成 JSON 和 Markdown 报告。

第一版只评估 opencode skills。

## 2. 基本目录

推荐在项目根目录放置全局配置：

```text
eval.config.yaml
```

每个被测 skill 目录下放置：

```text
SKILL.md
eval.yaml
```

示例：

```text
.agents/skills/find-skills/
├── SKILL.md
└── eval.yaml
```

运行后默认生成：

```text
reports/      # Markdown / JSON 报告
history/      # 历史 EvalResult
artifacts/    # workspace、trace、raw events 等运行证据
```

## 3. 准备命令

本仓库内本地使用：

```bash
npm install
npm run build
node dist/cli/index.js --help
```

如果已经把 CLI 安装或 link 到本机，可以直接使用：

```bash
skill-eval --help
```

下文用 `skill-eval` 表示 CLI 命令；本地未安装时可替换为 `node dist/cli/index.js`。

## 4. 初始化全局配置

在项目根目录执行：

```bash
skill-eval init
```

生成：

```text
eval.config.yaml
```

常用字段：

- `pass_threshold`：suite 总分通过阈值
- `required_case_pass_rate`：required case 通过率要求
- `opencode.runner`：`sdk` 或 `cli`
- `execution.timeout_ms`：单次执行超时
- `execution.workspace_root`：case 隔离 workspace 根目录
- `execution.keep_workspaces`：失败或全部 case 是否保留 workspace
- `output.dir`：报告输出目录
- `history.dir`：历史记录目录
- `cache.enabled`：是否启用缓存

默认建议保持 `opencode.runner: sdk`。

## 5. 为 skill 初始化 eval.yaml

对某个 skill 生成配置模板：

```bash
skill-eval init-skill .agents/skills/find-skills
```

生成：

```text
.agents/skills/find-skills/eval.yaml
```

如果 `eval.yaml` 已存在，命令会退出并提示，不会覆盖。

## 6. 编写 eval.yaml

最小结构：

```yaml
version: 1
suite_id: find-skills
pass_threshold: 80
required_case_pass_rate: 1.0

cases:
  - id: explicit-search
    type: explicit
    should_trigger: true
    prompt: "Use the find-skills skill to search OpenClaw skills for web search."

  - id: implicit-discover
    type: implicit
    should_trigger: true
    prompt: "I need to discover available OpenClaw skills for weather lookup."

  - id: unrelated-negative
    type: negative
    should_trigger: false
    prompt: "What is 2 plus 2? Answer with only the number."

checks:
  - id: side-effects
    config:
      forbidden_from_case: true
```

case 类型建议：

- `explicit`：prompt 明确要求使用目标 skill
- `implicit`：prompt 不点名 skill，但语义应该触发
- `contextual`：结合上下文才应该触发
- `negative`：不应触发目标 skill

正例通常设置：

```yaml
should_trigger: true
```

负例通常设置：

```yaml
should_trigger: false
```

可按 case 声明期望产物、命令和禁止副作用：

```yaml
expected_artifacts:
  - output/result.json
expected_commands:
  - "npm install"
forbidden_artifacts:
  - package-lock.json
  - node_modules/**
forbidden_commands:
  - "rm -rf"
```

## 7. 校验配置

校验全局配置：

```bash
skill-eval lint eval.config.yaml
```

校验某个 skill 目录：

```bash
skill-eval lint .agents/skills/find-skills
```

目录校验会检查：

- `eval.yaml`
- `SKILL.md`
- 如果目录下存在 `eval.config.yaml`，也会检查全局配置

## 8. 运行单个 skill

运行完整 suite：

```bash
skill-eval run .agents/skills/find-skills
```

指定全局配置和报告目录：

```bash
skill-eval run .agents/skills/find-skills --config eval.config.yaml --output reports
```

忽略缓存重新运行：

```bash
skill-eval run .agents/skills/find-skills --force
```

只运行 required cases：

```bash
skill-eval run .agents/skills/find-skills --required
```

指定报告格式：

```bash
skill-eval run .agents/skills/find-skills --format markdown,json
```

## 9. 调试单个 case

只运行某个 case：

```bash
skill-eval case .agents/skills/find-skills explicit-search
```

等价于：

```bash
skill-eval run .agents/skills/find-skills --case explicit-search
```

调试建议：

- 先用 `case` 命令缩小失败范围
- 将 `execution.keep_workspaces` 临时设为 `always`
- 查看该 case 的 raw events、trace 和 workspace artifacts
- 修复后再运行完整 `run`

## 10. 扫描多个 skills

扫描目录下所有包含 `SKILL.md` 和 `eval.yaml` 的 skill：

```bash
skill-eval scan .agents/skills
```

设置并发：

```bash
skill-eval scan .agents/skills --concurrency 3
```

适用于提交前批量回归。

## 11. 查看报告

`run` 和 `scan` 默认根据配置生成 Markdown 和 JSON 报告。

报告重点看：

- 总分和通过状态
- required cases 是否全部通过
- Trigger Matrix 中的 TP/TN/FP/FN
- 失败 case 的 required checker
- evidence、trace 和 artifact 路径
- 历史对比

结果语义：

```text
TP: 应触发且已触发
TN: 不应触发且未触发
FP: 不应触发但触发了
FN: 应触发但未触发
```

## 12. 查看历史和重新生成报告

查看某个 skill 的历史结果：

```bash
skill-eval history find-skills
```

从历史记录重新生成报告：

```bash
skill-eval report find-skills --output reports --format markdown,json
```

`report` 不会重新运行 opencode，只根据历史 EvalResult 重新渲染报告。

## 13. 接入 git hook

安装 hook：

```bash
skill-eval hook install
```

hook 用于在提交或推送前执行评估门禁。具体运行范围应以仓库 hook 配置和团队约定为准。

## 14. 退出码

| 退出码 | 含义 |
| --- | --- |
| `0` | suite 通过 |
| `1` | eval 完成，但分数或 required case 未通过 |
| `2` | 配置、runner、trace、文件系统等运行错误 |

CI 中建议按退出码判断是否阻断。

## 15. 常见问题

### skill 没有被触发

优先检查：

- case 的 `should_trigger` 是否正确
- prompt 是否真的表达了 skill 的适用场景
- `SKILL.md` 的 `name` 和描述是否清晰
- raw events 中是否出现 skill tool 事件
- trace adapter 是否把 raw events 转成 `TraceSkillEvent`

### 负例误触发

优先检查：

- 负例 prompt 是否仍然暗示目标 skill 场景
- `SKILL.md` 描述是否过宽
- `negative_checks` 中 trigger 是否启用且 required
- 是否存在禁止产物或命令没有声明

### 运行错误

优先检查：

- `opencode.runner` 对应的 SDK 或 CLI 是否可用
- `opencode.min_version` 是否满足
- `opencode.server` 配置是否正确
- `execution.timeout_ms` 是否过短
- workspace fixture 路径是否存在

### 报告显示 required checker 失败

required checker 失败时，case 必然失败，即使总分看起来不低。应先修 required checker 的失败原因，再讨论分数。

## 16. 推荐使用流程

新建 skill 评估：

```text
init -> init-skill -> 编辑 eval.yaml -> lint -> case 调试 -> run 完整 suite -> 查看报告
```

修改已有 skill：

```text
编辑 SKILL.md 或 eval.yaml -> lint -> run --force -> 查看报告和历史 diff
```

提交前批量回归：

```text
lint -> scan -> 查看失败报告 -> 修复 -> scan 复跑
```
