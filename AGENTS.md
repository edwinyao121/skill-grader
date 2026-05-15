# Repository Guidelines

## 项目概述

本仓库是团队内部的 opencode skill 评估工具 `skill-eval`，基于 OpenAI 的 agent skills 测试方法论，通过 prompt case 运行 opencode，捕获 trace 和产物，用确定性检查判断 skill 是否被正确触发和执行。

当前进度和下一步任务见 `docs/plan/IMPLEMENTATION_PLAN_new.md` 中的 checkbox 状态。

## 文档结构

- `CLAUDE.md`：面向 Claude Code 的项目背景与协作提示
- `docs/SPEC.md`：规格入口，包含产品概述和文档索引路由表
- `docs/spec/`：拆分后的规格子文档，按需读取
  - `semantics.md`：判定语义、非功能需求、成功标准、术语表
  - `cli.md`：命令行接口、退出码、项目结构
  - `types.md`：所有 TypeScript 接口定义
  - `config.md`：配置格式、YAML 示例
  - `checker.md`：checker 规格、执行顺序、分数规则
  - `runner.md`：SDK/CLI runner 规格
  - `workspace.md`：workspace 管理、artifact 目录、测试策略
  - `scoring.md`：评分策略、报告格式、历史与缓存
  - `hooks.md`：git hook
- `docs/plan/IMPLEMENTATION_PLAN_new.md`：实现计划与任务分阶段
- `docs/reference/`：外部参考资料
- `docs/guides/`：通用 harness 经验和操作指南
- `docs/interact/`：与 AI 交互的讨论记录
- `docs/archive/`：归档的历史文档

开发前请先阅读 `docs/SPEC.md` 了解产品全局和规格文档索引，再按需深入 `docs/spec/` 下的子文档。

## 构建、测试与开发命令

`package.json` 已存在，包含以下常用命令：

- `npm run build`：编译 TypeScript（`tsc`）
- `npm test`：运行全部测试（`vitest run`）
- `npm run dev`：编译监听模式（`tsc --watch`）

其他常用命令：

- `git diff --check`：检查尾随空格和补丁格式问题
- `git log --oneline -5`：查看近期提交风格

## 编码风格与命名约定

文档使用 Markdown，标题层级保持清晰，中文说明保持短句、可执行。代码实现按计划采用 TypeScript：文件名使用 kebab-case，例如 `skill-loader.ts`、`command-exec.ts`；类型、接口和类使用 PascalCase；函数和变量使用 camelCase。配置文件优先使用 YAML 或 JSON Schema，字段命名保持 snake_case 或 camelCase 一致，不要混用。

## 测试指南

测试应围绕 eval 流程的可重复性：skill 加载、配置合并、trace 解析、checker 判定、报告生成。测试目录与源码目录对应，位于 `tests/unit/` 下，例如 `tests/unit/core/skill-loader.test.ts`、`tests/unit/checkers/types.test.ts`。集成测试放在 `tests/integration/`。fixture 放在 `tests/fixtures/`，用最小 `SKILL.md` 覆盖正例、负例和错误配置。

## 提交规范

提交信息使用中文，格式为 `范围: 动作描述`。

范围可选值：

- `docs`：文档变更
- `spec`：规格文档变更
- `plan`：实现计划变更
- `core`：核心模块实现
- `cli`：CLI 命令实现
- `runner`：runner 模块实现
- `checker`：checker 模块实现
- `workspace`：workspace 模块实现
- `report`：报告模块实现
- `test`：测试相关
- `config`：配置文件变更
- `chore`：杂项（依赖、gitignore 等）

示例：

```
docs: 更新 SPEC 路由文档
spec: 新增 checker 分数计算规则
plan: 增加 Phase 读取指引
core: 实现 skill-loader
test: 新增 trace adapter 单元测试
chore: 新增 .gitignore
```

## 开发工作流

### 任务执行循环

从 `docs/plan/IMPLEMENTATION_PLAN_new.md` 中找到下一个未完成的任务，按以下循环执行。

**任务级循环（实现 agent 自行验证）：**

```
读取任务 → 实现代码 → 实现测试 → 运行定向 npm test 验证 → 通过后更新 checkbox → 下一个任务
```

每个任务完成后，实现 agent 自己运行 `npm test -- <该任务的测试文件>` 确认通过。任务级验证只证明当前任务的定向验收，不替代 Phase 级验收。

**Phase 级验收（subagent 独立验证）：**

一个 Phase 的所有任务完成后，必须启动验证 subagent：

1. 运行 `npm run build` — 全量编译检查
2. 运行 `npm test` — 全量测试检查
3. 逐条读取 Phase 中每个任务的验收条件，对照输出逐项核对
4. 返回结构化结果：

```
Phase X 验证结果：pass / fail
验收条件核对：
- [x] 任务 1 条件 A：通过（证据：...）
- [ ] 任务 2 条件 B：失败（原因：...）
失败原因：（仅 fail 时填写）
```

**决策：**
- pass → Phase 完成，按提交流程提交，然后继续下一个 Phase
- fail → 修复后重新启动验证 subagent，不提交、不进入下一 Phase

### 提交流程

Phase 级验证通过后，按以下步骤提交：

1. `git status` — 确认无多余文件、无未完成的修改
2. `git diff --stat` — 查看变更范围
3. `git log --oneline -5` — 确认提交风格
4. `git add <具体文件>` — 只添加本次任务相关的文件，不要 `git add -A`
5. `git commit -m "范围: 动作描述"` — 使用中文提交信息

提交信息的范围参照上方「提交规范」中的范围列表。默认按 Phase 合并提交；如需任务级提交，必须保证该任务已通过定向验证，且 Phase 验证失败时用后续修复提交处理，不得改写已提交历史。

### 验证 subagent 的职责

验证 subagent 在 Phase 级验收时启动，不参与实现，只做验证：

- 运行 `npm run build` 和 `npm test` 进行全量检查
- 检查测试输出是否全部通过
- 逐条核对 Phase 中每个任务的验收条件
- 返回结构化的 pass/fail 结果和证据

### 失败熔断

同一个任务如果出现 **3 次以上验证失败**（同一任务的实现-验证循环反复 fail），触发熔断：

1. 停止该任务的实现
2. 在 `docs/problem/problems.md` 中记录问题，格式参照 `docs/problem/TEMPLATE.md`
3. 输出以下内容供人决策：
   - 任务描述和验收条件
   - 每次失败的原因
   - 已尝试的修复方式
4. 等待人的指示，不再继续

**注意：** 熔断粒度是"单个任务"而非"整个 Phase"。

### 禁止事项

- 不要在没有测试的情况下跳到下一个任务
- 不要跳过 Phase 级验证 subagent（所有任务完成后必须启动）
- 不要在验证失败时继续下一个任务
- 不要修改验收条件来适配实现（应该修改实现来满足验收条件）
- 不要使用 `git add -A`，只添加本次任务相关的具体文件

## Agent 协作说明

修改前先阅读 `CLAUDE.md` 和 `docs/SPEC.md`。保持变更聚焦，不重写无关规格；新增实现时优先遵循 `docs/SPEC.md` 中的第一版范围。
