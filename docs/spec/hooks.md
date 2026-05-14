# Git Hook

## 1. Pre-commit

行为：

- 检测 staged changes 中变更的 skill 目录
- 对变更的 skill 运行 required cases
- 失败则阻止 commit

## 2. Pre-push

行为：

- 检测本地分支相对 upstream 变更的 skill 目录
- 对所有变更 skill 运行完整 suite
- 失败则阻止 push

Hook 必须允许通过环境变量跳过：

```bash
SKILL_EVAL_SKIP=1 git commit
```
