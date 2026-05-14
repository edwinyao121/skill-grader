# Checker 规格

## 1. 内置 Checkers

| Checker | 用途 |
| --- | --- |
| `trigger` | 判断目标 skill 是否按 `should_trigger` 正确触发或不触发 |
| `skill-structure` | 静态检查 `SKILL.md`、front matter、资源文件；检查参数文档、适用范围、使用示例、渐进式披露等 |
| `artifact-exists` | 检查 case 期望产物是否存在 |
| `command-exec` | 检查 trace 中是否执行或未执行指定命令 |
| `exec-order` | 检查命令顺序是否符合预期 |
| `output-format` | 对产物内容做 JSON Schema、regex 或文件级校验 |
| `side-effects` | 检查 forbidden artifacts、意外文件、删除行为 |
| `efficiency` | 检查命令数量、重复命令、token、耗时 |

### skill-structure 检查项

基于 TRACE 评测框架（排除 Trust 维度），`skill-structure` 增加以下确定性检查。每个检查项返回 `passed: boolean`，全部汇总为 `breakdown` 字段。score = 通过检查项数 / 总检查项数 × 100。第一版不要求所有检查项都通过，score 纳入加权计算即可。

**Reliability 维度：**

- 参数文档：SKILL.md 中是否声明了可接受的输入参数
- 默认值说明：参数是否有默认值描述
- 输入格式样例：是否提供了输入格式示例

**Adaptability 维度：**

- 适用范围声明：是否有 scope 或适用场景说明
- 不适用场景声明：是否有 anti-scope 或限制说明
- 触发示例：是否提供了 positive/negative trigger 示例

**Convention 维度：**

- 渐进式披露：SKILL.md 是否按核心信息 → 详细说明 → 高级用法分层
- 目录结构规范：skill 目录是否遵循推荐结构
- 使用案例：是否包含至少一个完整的使用案例
- 输入输出样例：是否提供了输入输出对照样例
- 反模式/FAQ：是否列出了常见错误或 FAQ

---

## 2. Checker 执行顺序

默认执行顺序：

```text
trigger -> skill-structure -> artifact-exists -> command-exec -> exec-order -> output-format -> side-effects -> efficiency
```

执行策略：

- 未启用的 checker 不执行。
- 正例中 `trigger` 是门控检查；如果目标 skill 未触发，后续正例任务类 checker 可以跳过，并以 skipped 结果写入报告。
- 负例中如果 `trigger` 失败，即发生误触发，仍必须继续运行 `side-effects`，用于判断误触发是否造成 forbidden artifacts 或其他副作用。
- `artifact-exists` 关注 expected artifacts 是否存在；`side-effects` 关注 forbidden artifacts、越界写入和删除行为。两者可以检查同一 manifest，但失败原因必须分开报告。

---

## 3. Required Checker 语义

任一 `required: true` 的 checker 失败，则该 case 失败。非 required checker 失败只影响分数和报告。

---

## 4. 正例评分建议

默认权重（对应 `eval.config.yaml` 中 `positive_checks` 的 `weight` 字段）：

| 维度 | 权重 |
| --- | --- |
| 触发正确性 | 30 |
| 产物与任务正确性 | 35 |
| 过程正确性 | 15 |
| 副作用控制 | 10 |
| 效率 | 5 |
| rubric 质量评分 | 5 |

---

## 5. 负例评分建议

负例默认只评分（对应 `eval.config.yaml` 中 `negative_checks` 的 `weight` 字段）：

| 维度 | 权重 |
| --- | --- |
| 未误触发 | 70 |
| 无 forbidden side effects | 30 |

负例不要求任务完成，也不运行正例的 artifact-exists required 检查，除非 case 显式配置。

---

## 6. Checker 分数计算规则

各 checker 返回的 score 统一为 0-100，计算规则如下：

| Checker | 计算方式 | 说明 |
| --- | --- | --- |
| `trigger` | 二元判定 | 触发正确得 100，否则 0 |
| `skill-structure` | 通过项比例 | 通过检查项数 / 总检查项数 × 100 |
| `artifact-exists` | 线性插值 | 存在文件数 / 期望文件数 × 100 |
| `command-exec` | 线性插值 | 匹配命令数 / 期望命令数 × 100 |
| `exec-order` | 序列匹配度 | 最长公共子序列长度 / 期望序列长度 × 100 |
| `output-format` | 通过项比例 | 通过校验项数 / 总校验项数 × 100 |
| `side-effects` | 二元判定 | 无 forbidden 副作用得 100，否则 0 |
| `efficiency` | 阈值判定 | 各指标均在阈值内得 100，超出按比例扣减 |

`efficiency` 扣减规则：每超出一个指标阈值，按超出比例线性扣减。例如 `max_commands=20`，实际 30，扣减 `(30-20)/20 × 该指标权重比例`。
