# Harness 项目通用经验

本文沉淀 `skill-eval` 开发与审查中可迁移到其他 harness / eval harness 项目的经验。这里的 harness 指用于驱动被测系统、捕获证据、执行判定并输出报告的测试工具。

## 1. 先定义被评估对象

不要默认评估静态文件质量。先写清楚 harness 评价的是哪一种真实行为：

- 某个 prompt / case 下的运行结果
- runtime 是否正确触发工具、skill 或能力
- trace、event、artifact 是否证明行为发生
- case 是否满足预期语义

如果被评估对象没有定义清楚，项目容易滑向普通 lint、静态规则检查或主观打分工具。

## 2. 正例和负例使用不同通过语义

正例通常验证能力是否被正确触发并完成任务：

```text
should_trigger = true
通过条件 = triggered = true 且 required checks 通过
```

负例通常验证边界是否准确：

```text
should_trigger = false
通过条件 = triggered = false 且 forbidden side effects 不存在
```

负例不必默认检查通用任务完成度。负例的核心价值是防止误触发、误写入和越界行为。

## 3. 保留 raw evidence，再归一化内部事件

checker 不应直接依赖外部工具的原始事件字段。推荐证据链：

```text
raw events -> adapter -> normalized trace -> deterministic checks -> report
```

raw events 必须保留，normalized trace 用于稳定 checker 契约。这样外部 runtime 事件漂移时，可以回放和修 adapter，而不是重跑全部真实任务。

## 4. Required checks 不被分数掩盖

分数只能表达质量梯度，不能覆盖硬性失败：

- required checker 失败时 case 失败
- 非 required checker 可以参与加权评分
- LLM / rubric scorer 只能作为辅助信号
- rubric 结果不能覆盖 required failure

CI gate 应优先看 required case pass rate 和 required checker 状态，再看总分。

## 5. Fixture-first，真实 e2e 分层隔离

默认测试应稳定、可复现：

| 层级 | 目的 | 默认运行 |
| --- | --- | --- |
| Unit | loader、adapter、checker、scoring、report formatter | 是 |
| Fixture integration | 回放录制 trace、manifest、artifact | 是 |
| Real e2e | 调真实 agent / runtime / 外部工具 | 否，环境变量开启 |

文档状态必须区分“e2e 测试文件已创建”和“真实环境 e2e 已验证”。不要用一个 checkbox 同时表示两件事。

## 6. 每个 case 都要有隔离 workspace

每个 case 的执行应有独立 workspace，并保存完整运行证据：

```text
workspace before
raw events
normalized trace
runner log
manifest before/after
case result
workspace after 或清理记录
```

workspace 路径必须防逃逸。case 间不得共享可变状态，除非规格明确允许。

## 7. Cache key 覆盖所有影响结果的输入

cache key 不应只包含被测主文件。至少覆盖：

- 被测对象文件 hash
- suite / case hash
- config hash
- fixture hash
- runner config hash
- harness tool version
- runtime / SDK / CLI version
- scorer、rubric、schema hash

任何会改变结果的输入都必须进入 cache key。执行错误不应写入成功缓存。

## 8. 文档要有单一事实源

harness 项目文档多，最容易发生状态漂移。推荐职责划分：

- `SPEC.md`：产品语义和规格入口
- `docs/spec/`：稳定接口和行为契约
- `docs/plan/`：阶段计划、任务 checkbox、下一步
- `docs/verification/`：验收证据和剩余风险
- `docs/problem/`：阻塞问题和生命周期
- `docs/guides/`：可复用经验和操作指南

同一份目录结构、状态或验收条件不要在多个文件重复维护。能链接到 canonical source 时不要复制。

## 9. Checkbox 必须绑定证据

`[x]` 不应只表示“写了代码”。建议拆分状态：

- implemented：代码或文档已写
- unit verified：定向测试通过
- fixture verified：fixture integration 通过
- e2e verified：真实环境验证通过
- accepted：验收人或验证 agent 已核对
- deferred：明确延期原因和风险

如果一个任务包含真实 e2e，测试文件创建和真实环境跑通应拆成两个任务。

## 10. 问题记录要能关闭

`docs/problem/` 不只是事故记录，还要支持后续决策：

- 当前是否仍存在
- 是否已修复
- 如果延期，为什么可接受
- 是否影响 CI 或 release gate
- 对应修复任务在哪里

已解决的问题应标记为已解决。仍存在但可延期的问题应写清楚不阻塞哪一层验收。

## 11. Runner 边界保持保守

第一版应优先稳定一个 runtime：

- 对外接口不要过早暴露多 runtime
- 内部保留 runner / adapter 边界
- fallback 可以存在，但不要抢主路径语义
- runtime 版本检查进入 install check 和 cache key
- timeout、cancel、cleanup 必须有测试

这让后续扩展不会污染第一版契约。

## 12. 报告是核心产物

harness 的报告不是附属输出，而是调试入口。报告至少回答：

- 哪个 case 失败
- 失败类型是什么
- required checker 是否失败
- evidence 在哪里
- artifact 路径在哪里
- trace 中触发状态是什么
- 是否相对历史回归

报告应服务 CI 和人类定位失败，不只输出 pass / fail。

## 13. 安全默认值写进规格

任何会运行 agent、shell、workspace 的 harness 都应默认安全：

- 不默认跳过权限
- workspace root 防逃逸
- 报告隐藏 secret、token、API key
- destructive side effects 可检测
- hook 可跳过，但必须显式环境变量

安全策略应在 spec、config template、checker 和 tests 中同时体现。

## 14. AGENTS.md 约束推进方式，不重复规格

`AGENTS.md` 适合写工作流约束：

- 先读规格入口
- 只做下一个未完成任务
- 每个任务有定向测试
- Phase 级独立验证
- 不修改验收条件适配实现
- 不使用 `git add -A`
- 验证失败不进入下一任务或下一 Phase
- 多次失败后记录问题并等待决策

它不应重复大量规格内容。规格变更应优先改 `docs/spec/` 和 `docs/plan/`，`AGENTS.md` 只保留协作规则和路由。

## 15. Phase 验收要核对语义，不只核对测试通过

全量测试通过只能证明已有断言没有失败，不能证明 Phase 验收语义完整。Phase 级验证必须逐条读验收条件，并对照源码和测试确认：

- 策略字段是否真的控制行为，而不是只进入配置对象
- option 是否真的影响调用路径，而不是只被 CLI 接收
- storage 层测试是否覆盖到实际命令或 evaluator 调用侧
- 命令注册是否有直接行为测试，而不是只靠 help 或间接路径

独立验证 agent 的价值在于寻找“实现打勾但语义未闭环”的缺口。发现缺口后，先补能失败的验收测试，再改实现。

## 16. Cache 和 force 必须在调用侧测试

cache 模块自己的 `get/set/key` 测试不足以证明 harness 使用了缓存。至少还要在 `run` 或等价入口验证：

- cache hit 时跳过真实 evaluator / runner
- cache miss 时运行 evaluator 并写入结果
- `--force` 时跳过 cache read，但仍允许更新 cache
- cache key 包含 case 过滤、required-only、runner config、workspace fixture 和 scoring 相关输入

如果只在 cache storage 层模拟 `--force`，很容易出现“缓存功能存在但产品入口完全没用上”的假通过。

## 17. CLI 子命令要有直接行为测试

CLI help 和命令注册只能证明入口存在，不能证明子命令语义正确。每个规格承诺的子命令都应有直接测试覆盖核心行为：

- `run`：case 过滤、required-only、force/cache、退出码
- `scan`：递归发现 skill 目录，并对每个 skill 调用 run/evaluator
- `case`：转换为单 case 运行
- `report` / `history`：只读历史，不启动 runtime
- `hook`：安装或生成的 hook 脚本能调用正确命令

这类测试可以 mock runtime，但不能只测试 parser 是否接受参数。

## 核心原则

harness 项目的可信度来自证据链，不来自测试数量。规格、trace、artifact、checker、报告、验证记录必须能互相对上。
