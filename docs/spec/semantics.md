# 关键判定语义

## 1. Case 是否通过，不等于任务是否完成

每个 case 都有一个明确的 `should_trigger`。通过条件由触发行为和检查结果共同决定。

```text
正例 case: should_trigger = true
通过条件: triggered = true 且 required checks 全部通过

负例 case: should_trigger = false
通过条件: triggered = false 且 forbidden side effects 不存在
```

负例中，如果 opencode 没有触发目标 skill，但仍用普通能力完成了用户任务，这对该 skill 来说是正确行为。该 case 通过。原因是负例的目标是验证"不误触发"，不是验证 agent 的通用任务能力。

## 2. 示例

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

## 3. Trigger Accuracy

```text
true_positive  = should_trigger=true  and triggered=true
false_negative = should_trigger=true  and triggered=false
true_negative  = should_trigger=false and triggered=false
false_positive = should_trigger=false and triggered=true

trigger_accuracy = (true_positive + true_negative) / total_trigger_cases
```

`triggered = null` 不进入准确率分母，同时该 case 标记为 execution error。

---

## 4. 非功能需求

### 4.1 性能

- 单个 case 默认超时：120 秒
- 单个 skill 默认不超过 10 分钟，取决于 case 数量
- 缓存命中：小于 1 秒
- 支持 case 并发，但默认并发为 2，避免 opencode 会话互相干扰
- SDK runner 必须为每个 case 隔离 session；是否复用 server 由 runner 管理，但不得复用 case workspace

### 4.2 可靠性

- 每个 case 独立 workspace，互不污染
- opencode 超时后必须取消 SDK session；CLI fallback 必须终止子进程
- `server.mode=auto` 时，中断或失败后必须关闭 SDK 启动的 server
- 执行中断后保留已完成 case 的 artifacts
- trace adapter 失败必须显式报错
- raw events 必须保留，便于调试 adapter 问题

### 4.3 安全

- 默认不启用 `--dangerously-skip-permissions`
- workspace 必须位于配置的 `workspace_root`
- checker 不执行产物中的任意脚本，除非该 checker 明确配置命令
- 报告不得打印 API key、token、环境变量 secret

### 4.4 可扩展性

第一版只承诺 opencode runner，但内部边界应保持：

- Runner 可替换，但不暴露多 agent CLI
- Checker 可插拔
- Reporter 可插拔
- Trace adapter 独立测试

---

## 5. 成功标准

第一版完成时必须满足：

- `skill-eval init` 能生成全局配置模板
- `skill-eval init-skill <path>` 能生成 skill 级 eval 模板
- `skill-eval run <skill-path>` 能运行多个 prompt cases
- 每个 case 都保存 raw events、trace、runner log、result；CLI fallback 还保存 stdout/stderr
- 正例和负例触发判定符合第 1 节语义
- JSON 报告能被 CI 读取
- Markdown 报告能定位失败 case 和 evidence
- 至少有一套 fixture 覆盖 TP/TN/FP/FN
- 文档说明第一版只支持 opencode

---

## 6. Open Questions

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

## 7. 术语表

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

## 8. 参考文档

- `openai-systematically-test-skills.md`
- `docs/guides/harness-lessons.md`
- `docs/plan/IMPLEMENTATION_PLAN_new.md`
- opencode SDK 官方文档: https://opencode.ai/docs/sdk/
