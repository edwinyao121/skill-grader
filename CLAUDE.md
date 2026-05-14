# CLAUDE.md

本文件为 Claude Code 提供项目背景与协作提示。完整的开发规范、文档结构和提交约定请参见 [AGENTS.md](AGENTS.md)。

## 项目概述

团队内部使用的 opencode skill 评估工具，基于 OpenAI 的系统化测试方法论。通过 prompt case 运行 opencode，捕获 trace 和产物，用确定性检查判断 skill 是否被正确触发和执行。

当前处于设计阶段，尚未有源代码。

## 关键文件

- `docs/SPEC.md`：规格入口，包含产品概述和文档索引路由表
- `docs/spec/`：拆分后的规格子文档（按需读取）
- `docs/plan/IMPLEMENTATION_PLAN_new.md`：实现计划
- `docs/reference/openai-systematically-test-skills.md`：OpenAI 官方参考文档

## 开发流程

1. 先读 `docs/SPEC.md` 了解全局
2. 按路由表按需深入 `docs/spec/` 子文档
3. 按 `docs/plan/IMPLEMENTATION_PLAN_new.md` 的阶段顺序开发
4. 遵循 `AGENTS.md` 中的编码风格和提交规范
