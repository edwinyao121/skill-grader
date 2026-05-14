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

## Agent 协作说明

修改前先阅读 `CLAUDE.md` 和 `docs/SPEC.md`。保持变更聚焦，不重写无关规格；新增实现时优先遵循 `docs/SPEC.md` 中的第一版范围。
