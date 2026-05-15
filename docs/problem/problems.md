# 问题记录

记录开发过程中遇到的阻塞性问题。当同一 Phase 中出现 3 次以上验证失败时，由 agent 自动记录。

---

## Phase 1: 流程违规

**问题类型：** 工作流违规

**发现时间：** 2026-05-14

**问题描述：**
完成 Phase 1 时未遵循 AGENTS.md 定义的开发工作流：

1. 没有逐个任务执行验证循环，而是一次性完成所有任务后才运行测试
2. 没有启动独立的验证 subagent 检查验收条件
3. 提交时使用了 `git add -A` 而非具体文件
4. 提交信息范围用 `feat` 而非规范中的 `core`

**正确流程应为：**
1. 读取任务 → 实现代码 → 实现测试
2. 启动验证 subagent：运行 `npm run build` 和 `npm test -- <测试文件>`，检查验收条件
3. 验证通过后：更新 checkbox → 提交代码 → 继续下一个任务
4. 提交时使用 `git add <具体文件>`，提交信息格式：`范围: 动作描述`

**已采取措施：**
- 已将此错误记录到 memory (`feedback_workflow.md`)
- 后续开发将严格遵循工作流定义

**当前状态：** 已记录，后续开发需遵循

---

## Phase 2: suite-loader 测试并行冲突

**问题类型：** 环境问题

**发现时间：** 2026-05-14

**问题描述：**
`suite-loader.test.ts` 在全量测试（`npm test`）时有 2 个用例失败，单独运行时全部通过。

错误信息：
```
Error: ENOENT: no such file or directory, open '.../test-configs/eval.config.yaml'
```

**失败原因：**
vitest 默认并行运行多个测试文件。`suite-loader.test.ts` 使用 `process.cwd()` 下的固定目录名（`test-configs/`、`test-suite/`），没有隔离。当多个测试文件并行执行时，一个文件的 `afterEach` 中 `rmSync(dir, { force: true })` 会删除另一个文件 `beforeEach` 刚创建的同名目录。

时序：
1. 文件 A 的 `beforeEach` 创建 `test-configs/`
2. 文件 B 的 `afterEach` 删除 `test-configs/`（因为同名目录）
3. 文件 A 的 `writeFileSync` 发现目录不存在 → ENOENT

**已尝试的修复：**
- 已定位为测试隔离问题。单独运行通过只能说明功能路径可能正确，不能替代 `npm test` 全量门禁。

**修复方案（待实施）：**
将 `testDir` 和 `configDir` 改为使用 `mkdtempSync` 或在目录名中加入唯一标识（如随机后缀），避免跨文件目录名冲突。

**当前状态：** 已定位原因，待修复。该问题如果仍可复现，会阻塞 Phase 级 `npm test` 验收；修复后需要更新本记录为“已解决”并记录验证命令。

---

## Phase 2: 未使用验证 subagent

**问题类型：** 流程违规

**发现时间：** 2026-05-14

**问题描述：**
完成 Phase 2 实现后，直接运行 `npm test` 和 `npm run build` 确认通过，未按 AGENTS.md 要求启动独立验证 subagent 逐项核对验收条件。

这是 `feedback_workflow.md` 中已记录的同类问题的再次发生。

**失败原因：**
实现完成后直接跑测试看到通过，即认为任务完成。未切换到验证 subagent 流程，跳过了独立核对验收条件的步骤。

**正确流程应为：**
1. 实现代码和测试
2. 启动验证 subagent，传入任务验收条件清单
3. subagent 独立运行测试并逐项核对
4. 收到 subagent 确认后再标记任务完成

**已采取措施：**
- 记录本次违规
- 后续每个任务完成后严格走验证 subagent 流程

**当前状态：** 已记录

---
