# SPEC_new.md 评审记录

日期: 2026-05-14

---

## 1. Fixture 的含义与作用

**问题**: Fixture 是什么，它在这里起到了什么作用？

**结论**:

Fixture 是预先录制好的测试数据，用来在不调用真实 opencode 的情况下验证 evaluator 的各个模块是否正确工作。

录制过程：
1. 用 `skill-eval` 正常运行一次，产出 `raw-events.jsonl`、`manifest.before.json`、`manifest.after.json`
2. 把产物复制到 `tests/fixtures/opencode-events/` 目录
3. 手动审核 `result.json` 的合理性，作为 `expected.json`

测试时回放 fixture，不依赖 opencode、网络、模型。

---

## 2. expected.json 的客观性

**问题**: 如何保证 expected.json 是合适的，人的主观可能会影响到分数。

**结论**:

`expected.json` 的生成流程是：运行 evaluator → 产生 result.json → 人工审核合理性 → 作为 fixture。

人参与的是审核，不是定义。大部分 checker 结果来自确定性逻辑（文件存在、命令执行、触发判定），不需要人打分。分数来自公式，不来自人。第一版关闭了 rubric scorer，避免了主观性。

---

## 3. SPEC 的核心部分

**问题**: 这份 SPEC_new.md 中最核心的部分是什么？

**结论**:

第 2 节"关键判定语义"是最核心的部分。它回答了"一个 skill 好不好，到底怎么定义"这个根本问题，直接决定了：
- checker 怎么写
- 分数怎么算
- 报告怎么呈现

它解决了"负例通过但任务完成"这个反直觉问题，把 evaluator 从"lint 工具"提升为"行为测试工具"。

---

## 4. TP/TN/FP/FN 矩阵

**问题**: 具体解释 TP/TN/FP/FN 矩阵。

**结论**:

| | should_trigger=true | should_trigger=false |
|---|---|---|
| triggered=true | TP 正确触发 | FP 误触发 |
| triggered=false | FN 漏触发 | TN 正确未触发 |

对 Skill 开发者的意义：
- FP 多 → 描述太宽泛，收窄触发条件
- FN 多 → 描述太模糊，优化 SKILL.md

Trigger Accuracy = (TP + TN) / (TP + TN + FP + FN)

---

## 5. 其他指标的量化方式

**问题**: 矩阵定义了触发判定，其他指标用什么方式量化？

**结论**:

每个 checker 独立打分，通过加权公式汇总：

```
case_score = sum(check_score * check_weight) / sum(enabled_check_weight)
```

| 维度 | 权重 | 量化方式 |
|---|---|---|
| 触发正确性 | 30 | 二元判定 |
| 产物与任务正确性 | 35 | 文件存在比例 |
| 过程正确性 | 15 | 命令顺序匹配度 |
| 副作用控制 | 10 | forbidden 文件存在与否 |
| 效率 | 5 | 命令数/token 数/耗时阈值 |
| rubric 质量 | 5 | 模型评分（第一版关闭） |

负例只评两部分：未误触发(70) + 无 forbidden 副作用(30)。

---

## 6. 产物质量评判

**问题**: 产物的质量该怎么评判呢？

**结论**:

三个层次：
1. `artifact-exists` — 文件存不存在（确定性）
2. `output-format` — 内容格式对不对（确定性，schema/regex 校验）
3. `rubric scorer` — 质量好不好（模型评分，第一版关闭）

第一版策略：确定性检查能覆盖的先做，需要理解语义的交给 rubric（默认关闭），完全主观的不覆盖。

---

## 7. 量化体系的耦合度

**问题**: 量化体系在当前 SPEC_new.md 中是否是松耦合，是否利于后续迭代优化？

**结论**:

- Checker 层：松耦合（插件化接口，可独立实现）
- 评分聚合层：紧耦合（公式写死，策略不可替换）

问题：
1. 评分策略写死了（加权平均），后续想换策略需改 evaluator 核心
2. 正例/负例权重分配硬编码在文档里
3. Trigger Accuracy 和 Case Score 是两套独立体系
4. CheckResult 的 score 输出语义不统一（二元、比例、阈值）

---

## 8. 第一版是否需要修改

**问题**: 如果后续一定会改动，是否推荐在第一版修改？

**结论**:

现在就做（成本极低、以后改成本高）：
1. 正例/负例 checks 分流显式化（配置结构 + suite-loader，~100 行）
2. CheckResult 加 breakdown 字段（类型定义 + 返回值调整，~50 行）
3. 评分策略接口先定义，实现先写死（interface + WeightedAverageStrategy，~60 行）

等第二版再做：
- 自定义 scoring strategy 的配置化
- Trigger accuracy 和 case score 的合并机制
- Checker 的动态注册/发现
- 按标签分组计算 suite score

---

## 9. TRACE 评测框架的启发

**问题**: 阅读 SkillHub 的 TRACE 评测体系，是否获得评分上的启发？

**结论**:

TRACE 五维度：Trust → Reliability → Adaptability → Convention → Effectiveness

排除 Trust（安全检测、国内适配性，内网不需要）后，以下确定性指标 SPEC 未覆盖：

| 维度 | 指标 | 检查方式 |
|---|---|---|
| Reliability | 参数文档、默认值说明、输入格式样例 | SKILL.md 内容分析 |
| Adaptability | 适用范围声明、不适用场景声明、触发示例 | SKILL.md 内容分析 |
| Convention | 渐进式披露、目录结构规范、使用案例、输入输出样例、反模式/FAQ | SKILL.md 内容分析 |

建议扩展 `skill-structure` checker，新增检查项。

---

## 10. SPEC 是否足够开发第一版

**问题**: 当前 SPEC_new.md 是否能开发出可用的第一版？

**结论**:

可以，但有几个地方需要补充：

| 类别 | 状态 |
|---|---|
| CLI、配置、数据模型、报告 | 可直接开发 |
| SDK runner | 需要调研 SDK API 并补充 |
| CLI fallback | 需要录一次真实输出 |
| Trace adapter | 需要补充映射示例 |
| Workspace fixture | 需要补充配置字段 |
| Checker score 计算 | 需要补充规则 |
| skill-structure | 需要补充检查项 |

建议开发前先做 spike：跑一次 opencode SDK，录一次事件，验证 adapter 映射规则。

---

## 11. 文档拆分策略

**问题**: SPEC_new.md 是否需要拆分来让 coding agent 更好地完成开发计划？

**结论**:

建议拆分：

```
docs/
├── SPEC_new.md              → 精简为产品概述 + 核心语义（~300行）
├── api/
│   ├── types.md             → 所有 TypeScript 接口定义
│   ├── config-schema.md     → 配置格式 + YAML 示例
│   └── checker-contract.md  → Checker 接口 + 输入输出示例
├── architecture/
│   ├── runner.md            → SDK/CLI runner 调用流程 + 伪代码
│   ├── trace-adapter.md     → 原始事件映射规则 + 示例
│   └── workspace.md         → workspace 生命周期 + fixture 注入
├── examples/
│   ├── opencode-sdk-events.json
│   ├── cli-ndjson-output.json
│   ├── checker-io/
│   └── eval-result.json
└── IMPLEMENTATION_PLAN_new.md
```

每个 task 关联需要读取的文档路径，agent 只加载必要上下文。

---

## 12. 文档版本管理

**问题**: 增加文档后，后续版本该怎么管理这些文档？

**结论**:

只有 plan 每个版本新建文件，其他文档原地更新。

| 文档 | 版本策略 | 历史管理 |
|---|---|---|
| SPEC_new.md | 原地更新 | git history |
| api/*.md | 原地更新 | git history |
| architecture/*.md | 原地更新 | git history |
| examples/*.json | 接口变则重录 | git history |
| IMPLEMENTATION_PLAN | 每版本新文件 | 文件并存 |

不搞多版本文档并存，用 git tag 管理版本快照。

---

## 13. 反馈循环机制

**问题**: Harness 在代码仓库中，如何留下反馈进入反馈循环？

**结论**:

三层反馈：
1. Skill 质量反馈（已由 SPEC 覆盖）
2. Harness 自身改进反馈：
   - Checker 误判记录 → `docs/feedback/checker-issues/`
   - Adapter 解析失败记录 → `adapter-report.json`（自动输出）
   - 缓存失效原因 → `docs/feedback/cache-issues/`
3. 开发流程反馈：
   - eval.yaml 迭代日志
   - fixture 更新原因（commit message）
   - 报告中的改进追踪（结构化输出）
