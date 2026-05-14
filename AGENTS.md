# Repository Guidelines

## 项目概述

本仓库是团队内部的 opencode skill 评估工具 `skill-eval`，基于 OpenAI 的 agent skills 测试方法论，通过 prompt case 运行 opencode，捕获 trace 和产物，用确定性检查判断 skill 是否被正确触发和执行。

当前处于设计阶段，尚未有源代码。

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
- `docs/interact/`：与 AI 交互的讨论记录
- `docs/archive/`：归档的历史文档

开发前请先阅读 `docs/SPEC.md` 了解产品全局和规格文档索引，再按需深入 `docs/spec/` 下的子文档。

## 构建、测试与开发命令

当前尚未提交 `package.json`，因此不要假设 npm 脚本已存在。文档阶段常用命令：

- `rg --files`：快速查看仓库文件
- `git diff --check`：检查尾随空格和补丁格式问题
- `git log --oneline -5`：查看近期提交风格

实现 TypeScript CLI 后，优先在 `package.json` 中提供并使用：

- `npm run build`：编译 TypeScript
- `npm test`：运行单元测试和集成测试
- `npm run lint`：执行格式与静态检查

## 编码风格与命名约定

文档使用 Markdown，标题层级保持清晰，中文说明保持短句、可执行。代码实现按计划采用 TypeScript：文件名使用 kebab-case，例如 `skill-loader.ts`、`command-exec.ts`；类型、接口和类使用 PascalCase；函数和变量使用 camelCase。配置文件优先使用 YAML 或 JSON Schema，字段命名保持 snake_case 或 camelCase 一致，不要混用。

## 测试指南

测试应围绕 eval 流程的可重复性：skill 加载、配置合并、trace 解析、checker 判定、报告生成。测试目录建议与源码目录对应，例如 `tests/core/skill-loader.test.ts`、`tests/checkers/command-exec.test.ts`。fixture 放在 `tests/fixtures/skills/`，用最小 `SKILL.md` 覆盖正例、负例和错误配置。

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

从 `docs/plan/IMPLEMENTATION_PLAN_new.md` 中找到下一个未完成的任务，按以下循环执行：

```
主 agent：读取任务 → 实现代码 → 实现测试
    ↓ 完成后
验证 subagent：
    1. 运行 npm run build — 检查编译
    2. 运行 npm test -- <该任务的测试文件> — 检查测试
    3. 检查输出是否符合验收条件（任务中"验收"字段）
    4. 返回 pass/fail + 原因
    ↓
主 agent：
    pass → 更新 checkbox → 提交代码 → 继续下一个任务
    fail → 修复后重新启动验证 subagent
```

### 提交流程

验证通过后，按以下步骤提交：

1. `git status` — 确认无多余文件、无未完成的修改
2. `git diff --stat` — 查看变更范围
3. `git log --oneline -5` — 确认提交风格
4. `git add <具体文件>` — 只添加本次任务相关的文件，不要 `git add -A`
5. `git commit -m "范围: 动作描述"` — 使用中文提交信息

提交信息的范围参照上方「提交规范」中的范围列表。一个 Phase 的多个任务可以合并为一次提交，但必须在所有任务都通过验证后才能合并。

### 验证 subagent 的职责

验证 subagent 是独立的 agent，不参与实现，只做验证：

- 运行编译和测试命令
- 检查测试输出是否全部通过
- 检查验收条件是否满足（读取任务中的"验收"字段逐条对照）
- 返回结构化结果：`{ passed: boolean, failures: string[] }`

### 失败熔断

同一个 Phase 中如果出现 **3 次以上验证失败**，立即停止开发：

1. 将问题记录到 `docs/problem/problems.md`，格式参照 `docs/problem/TEMPLATE.md`：
   - Phase 编号和任务名
   - 每次失败的原因
   - 已尝试的修复方式
2. 停下等待人的指示，不再继续下一个任务

### 禁止事项

- 不要在没有测试的情况下跳到下一个任务
- 不要跳过验证 subagent
- 不要在验证失败时继续下一个任务
- 不要修改验收条件来适配实现（应该修改实现来满足验收条件）

## Agent 协作说明

修改前先阅读 `CLAUDE.md` 和 `docs/SPEC.md`。保持变更聚焦，不重写无关规格；新增实现时优先遵循 `docs/SPEC.md` 中的第一版范围。
