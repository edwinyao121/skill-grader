# 核心内容提炼：使用 Evals 系统化测试 Agent Skills

> 原文：[Testing Agent Skills Systematically with Evals](https://platform.openai.com/codex/skills)

## 核心理念

Skill 本质上是 LLM 的**提示词和指令集合**。改进 skill 的最可靠方式是像评估其他 LLM 应用的提示词一样来评估它。

**Eval = 提示 → 捕获的运行（trace + 产物）→ 一组检查 → 可比较的分数**

---

## 8 个关键步骤

### 1. 先定义成功标准，再写 skill

将检查分为四类：

- **结果目标**：任务是否完成？应用能否运行？
- **流程目标**：是否调用了 skill、遵循了预期步骤？
- **风格目标**：输出是否符合约定？
- **效率目标**：是否避免了无意义操作（如多余的命令、过度 token 消耗）？

### 2. 创建 Skill

Skill 是一个目录，包含 `SKILL.md` 文件（YAML front matter + Markdown 指令）。`name` 和 `description` 是触发 skill 的**核心信号**，必须精准。

### 3. 手动触发，暴露隐含假设

- 触发假设：prompt 是否能正确触发/不触发 skill？
- 环境假设：是否假设空目录、npm 可用？
- 执行假设：是否跳过 `npm install`、顺序错误？

使用 `codex exec --full-auto` 进行自动化运行。

### 4. 小型提示集快速捕获回归

10-20 个 prompt 足够，包含四类：

| 类型 | 示例 | 目的 |
|------|------|------|
| 显式调用 | `使用 $setup-demo-app skill` | 确保直接引用可用 |
| 隐式调用 | `搭建 React demo app` | 测试 name/description 是否足够强 |
| 上下文调用 | `为展示 API 创建 demo app` | 测试真实场景中的触发能力 |
| 负向控制 | `给现有 app 加 Tailwind` | 捕获误触发 |

### 5. 轻量级确定性评分器

使用 `codex exec --json` 获取 JSONL 格式的结构化事件流，编写确定性检查：

- 是否执行了 `npm install`？
- 是否创建了 `package.json`？
- 命令执行顺序是否正确？

**优势**：确定性、可调试，失败时可直接打开 JSONL 查看原因。

### 6. 评分规则（Rubric）+ 模型辅助评分

确定性检查解决"做了没有"，rubric 解决"做得对不对"。

**流程**：运行 skill → 只读检查结果仓库 → 结构化 JSON 响应

使用 `--output-schema` 约束输出为固定 JSON Schema：

```json
{
  "overall_pass": true,
  "score": 85,
  "checks": [
    {"id": "vite", "pass": true, "notes": "Vite 项目结构正确"},
    {"id": "tailwind", "pass": false, "notes": "缺少 @tailwindcss/vite 插件"}
  ]
}
```

### 7. 随 skill 成熟扩展评估

- **命令次数和循环**：检测 agent 是否开始重复执行
- **Token 预算**：追踪 input/output tokens
- **构建检查**：`npm run build`
- **运行时冒烟检查**：`npm run dev` + curl/Playwright
- **仓库清洁度**：`git status --porcelain`
- **权限回归**：验证最小权限原则

### 8. 关键要点

| 原则 | 说明 |
|------|------|
| 衡量重要的事 | 好的 eval 让回归清晰、失败可解释 |
| 从可检查的完成定义开始 | 用 `$skill-creator` 引导，收紧指令直到成功无歧义 |
| 行为驱动评估 | 用 JSONL 捕获 + 确定性检查 |
| 规则不足时用模型 | 结构化 rubric + `--output-schema` |
| 让真实失败驱动覆盖 | 每次手动修复都是信号，转化为测试 |

---

## 一句话总结

**技能评估的核心循环**：定义成功标准 → 运行 agent 并录制 trace → 确定性检查（行为层） + rubric 评分（风格层） → 持续用真实失败扩展测试覆盖。
