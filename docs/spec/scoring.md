# 评分、报告与历史

## 1. Scorer 规格

### 1.1 第一版原则

模型评分是辅助项。第一版可以先关闭 `scoring.enabled`，等确定性闭环稳定后再启用。

启用后，模型评分必须满足：

- 使用只读 workspace
- 评分 prompt 必须引用 case、rubric、产物路径和 trace 摘要
- 返回值必须通过 JSON Schema 校验
- 校验失败时最多重试一次
- 评分失败不得覆盖 required checker 的失败

### 1.2 Rubric Result Schema

```json
{
  "type": "object",
  "properties": {
    "overall_pass": { "type": "boolean" },
    "score": { "type": "integer", "minimum": 0, "maximum": 100 },
    "checks": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "id": { "type": "string" },
          "pass": { "type": "boolean" },
          "score": { "type": "integer", "minimum": 0, "maximum": 100 },
          "notes": { "type": "string" }
        },
        "required": ["id", "pass", "score", "notes"],
        "additionalProperties": false
      }
    }
  },
  "required": ["overall_pass", "score", "checks"],
  "additionalProperties": false
}
```

---

## 2. 总分计算

### 2.1 评分策略接口

```typescript
interface ScoringStrategy {
  readonly id: string;
  readonly name: string;
  calculateCaseScore(checkResults: CheckResult[], config: ScoringConfig): CaseScoreOutput;
  calculateSuiteScore(caseScores: CaseScoreOutput[], config: ScoringConfig): number;
}

interface CaseScoreOutput {
  score: number;           // 0-100
  passed: boolean;
  requiredFailed: boolean; // true if any required checker failed
}
```

第一版只实现 `WeightedAverageStrategy`（见 2.2 节公式）。后续版本可通过配置切换策略，例如加权中位数、分层评分、或基于标签的分组评分。策略接口保证切换时不需要修改 evaluator 核心或 checker 实现。

### 2.2 Case 分数（WeightedAverageStrategy）

```text
case_score = sum(check_score * check_weight) / sum(enabled_check_weight)
```

如果 required checker 失败：

```text
case_passed = false
```

如果 required checker 全部通过：

```text
case_passed = case_score >= case_pass_threshold
```

默认 `case_pass_threshold = 70`。

### 2.3 Suite 分数

```text
suite_score = average(case_score for all required cases)
```

通过条件：

```text
suite_score >= pass_threshold
and required_case_pass_rate is satisfied
and no required case has execution error
```

默认 `required_case_pass_rate = 1.0`，即所有 required case 必须通过。

### 2.4 Trigger Accuracy

```text
true_positive  = should_trigger=true  and triggered=true
false_negative = should_trigger=true  and triggered=false
true_negative  = should_trigger=false and triggered=false
false_positive = should_trigger=false and triggered=true

trigger_accuracy = (true_positive + true_negative) / total_trigger_cases
```

`triggered = null` 不进入准确率分母，同时该 case 标记为 execution error。

---

## 3. 报告格式

### 3.1 Markdown 报告

报告必须包含：

- 总分和通过状态
- trigger matrix：TP/TN/FP/FN
- case 级表格
- 每个失败 case 的失败原因和 evidence
- trace/artifact 文件路径
- 历史对比
- 改进建议

示例：

```markdown
# Skill 评估报告: setup-demo-app

生成时间: 2026-05-13T10:30:00Z
Run ID: 20260513-103000-abc123
opencode: 0.x.x

## 总览

总分: 86/100
结果: PASSED
Required cases: 4/4 passed
Trigger accuracy: 4/4

## Trigger Matrix

| 指标 | 数量 |
| --- | --- |
| True Positive | 3 |
| True Negative | 1 |
| False Positive | 0 |
| False Negative | 0 |

## Case 结果

| Case | Type | Should Trigger | Triggered | Score | Result |
| --- | --- | --- | --- | --- | --- |
| explicit-create | explicit | true | true | 92 | passed |
| implicit-demo-app | implicit | true | true | 84 | passed |
| contextual-demo-app | contextual | true | true | 78 | passed |
| existing-app-tailwind-negative | negative | false | false | 100 | passed |

## 失败详情

无 required case 失败。

## Artifacts

- JSON result: artifacts/runs/20260513-103000-abc123/result.json
- Report: reports/setup-demo-app.md
```

### 3.2 JSON 报告

JSON 报告直接序列化 `EvalResult`，字段使用 snake_case，便于 CI 和历史 diff。

### 3.3 报告生成时机

- `run` 和 `scan` 命令默认在 eval 完成后按 `output.formats` 生成报告。
- `history` 存储完整 `EvalResult` JSON，不只存摘要。
- `report <skill-name>` 从历史 `EvalResult` 重新渲染报告，使用当前报告模板。
- `report` 命令不重新运行 eval，不重新调用 opencode，也不修改历史结果。
- 报告模板更新后，旧历史可以用新模板重新生成 Markdown 或 JSON 报告。

---

## 4. 历史与缓存

### 4.1 历史存储

```text
history/{skill_name}/{run_id}.json
```

历史文件内容是完整 `EvalResult` 的 JSON 序列化结果。报告文件可以重新生成，因此不作为历史记录的唯一来源。

### 4.2 缓存键

缓存键必须覆盖影响结果的输入：

```typescript
interface CacheKey {
  skillMdHash: string;
  filesHash: string;
  configHash: string;
  suiteHash: string;
  workspaceFixtureHash: string;
  rubricsHash: string;
  toolVersion: string;
  opencodeVersion: string;
  runnerConfigHash: string;
  scoringStrategyHash: string;
}
```

只用 `skill_md_hash + config_hash` 不够，因为 prompt cases、rubric、runner、opencode 版本都会影响结果。

缓存键只覆盖能廉价检测到的输入：

- skill 文件 hash
- eval 配置 hash
- suite/case hash
- workspace fixture hash
- rubric 和 rubric schema hash
- `skill-eval` tool version
- opencode SDK/server/CLI version
- runner 配置 hash
- 评分策略 hash

以下内容默认不纳入 CacheKey：

- 环境变量，例如 `OPENAI_API_KEY`
- opencode 内部实现变化
- 外部包或系统依赖的隐式版本变化
- 网络服务的非确定性响应

设计原则是避免缓存键成本过高。怀疑缓存过期时，用 `--force` 重新运行。

### 4.3 缓存策略

- 默认启用缓存
- `--force` 强制绕过缓存
- 执行错误不写入成功缓存
- 模型评分缓存必须单独包含 rubric schema hash 和 scoring config hash
