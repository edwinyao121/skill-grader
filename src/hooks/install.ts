/**
 * Git hooks 安装模块
 * 支持 pre-commit 和 pre-push hooks
 */

import { writeFileSync, existsSync, mkdirSync, chmodSync } from 'fs';
import { resolve, join } from 'path';
import { execSync } from 'child_process';

export interface InstallResult {
  success: boolean;
  installed: string[];
  error?: string;
}

/**
 * 获取 .git/hooks 目录路径
 */
function getHooksDir(): string | null {
  try {
    const gitDir = execSync('git rev-parse --git-dir', {
      encoding: 'utf-8',
    }).trim();
    return resolve(gitDir, 'hooks');
  } catch {
    return null;
  }
}

/**
 * 生成 pre-commit hook 脚本
 */
function generatePreCommitHook(): string {
  return `#!/bin/sh
# skill-eval pre-commit hook
# 检测 staged changes 中变更的 skill 目录并运行 eval

if [ "$SKILL_EVAL_SKIP" = "1" ]; then
  echo "skill-eval: SKILL_EVAL_SKIP=1, 跳过 hook"
  exit 0
fi

find_skill_dir() {
  path="$1"
  if [ -d "$path" ]; then
    dir="$path"
  else
    dir=$(dirname "$path")
  fi

  while [ -n "$dir" ]; do
    if [ -f "$dir/SKILL.md" ]; then
      echo "$dir"
      return 0
    fi
    if [ "$dir" = "." ] || [ "$dir" = "/" ]; then
      break
    fi
    dir=$(dirname "$dir")
  done

  return 1
}

changed_skills_file=$(git rev-parse --git-path skill-eval-changed-skills)

# 获取 staged 文件所属的 skill 目录
git diff --cached --name-only --diff-filter=ACMR | while IFS= read -r changed_file; do
  skill_dir=$(find_skill_dir "$changed_file")
  if [ -n "$skill_dir" ]; then
    printf "%s\n" "$skill_dir"
  fi
done | sed '/^$/d' | sort -u > "$changed_skills_file"

if [ ! -s "$changed_skills_file" ]; then
  rm -f "$changed_skills_file"
  exit 0
fi

echo "skill-eval: 检测到变更的 skills:"
sed 's/^/  /' "$changed_skills_file"

exit_code=0
while IFS= read -r skill_dir; do
  if [ -f "$skill_dir/eval.yaml" ]; then
    echo ""
    echo "skill-eval: 正在评估 $skill_dir ..."
    npx skill-eval run "$skill_dir" --required --quiet
    result=$?
    if [ $result -ne 0 ]; then
      echo "skill-eval: $skill_dir 评估失败 (exit code: $result)"
      exit_code=1
    fi
  fi
done < "$changed_skills_file"

rm -f "$changed_skills_file"
exit $exit_code
`;
}

/**
 * 生成 pre-push hook 脚本
 */
function generatePrePushHook(): string {
  return `#!/bin/sh
# skill-eval pre-push hook
# 检测本地分支相对 upstream 变更的 skill 目录并运行完整 suite

if [ "$SKILL_EVAL_SKIP" = "1" ]; then
  echo "skill-eval: SKILL_EVAL_SKIP=1, 跳过 hook"
  exit 0
fi

find_skill_dir() {
  path="$1"
  if [ -d "$path" ]; then
    dir="$path"
  else
    dir=$(dirname "$path")
  fi

  while [ -n "$dir" ]; do
    if [ -f "$dir/SKILL.md" ]; then
      echo "$dir"
      return 0
    fi
    if [ "$dir" = "." ] || [ "$dir" = "/" ]; then
      break
    fi
    dir=$(dirname "$dir")
  done

  return 1
}

changed_skills_file=$(git rev-parse --git-path skill-eval-changed-skills)

# 获取变更文件所属的 skill 目录
git diff --name-only @{upstream}...HEAD 2>/dev/null | while IFS= read -r changed_file; do
  skill_dir=$(find_skill_dir "$changed_file")
  if [ -n "$skill_dir" ]; then
    printf "%s\n" "$skill_dir"
  fi
done | sed '/^$/d' | sort -u > "$changed_skills_file"

if [ ! -s "$changed_skills_file" ]; then
  rm -f "$changed_skills_file"
  exit 0
fi

echo "skill-eval: 检测到变更的 skills:"
sed 's/^/  /' "$changed_skills_file"

exit_code=0
while IFS= read -r skill_dir; do
  if [ -f "$skill_dir/eval.yaml" ]; then
    echo ""
    echo "skill-eval: 正在评估 $skill_dir ..."
    npx skill-eval run "$skill_dir"
    result=$?
    if [ $result -ne 0 ]; then
      echo "skill-eval: $skill_dir 评估失败 (exit code: $result)"
      exit_code=1
    fi
  fi
done < "$changed_skills_file"

rm -f "$changed_skills_file"
exit $exit_code
`;
}

/**
 * 安装 git hooks
 */
export function installHooks(): InstallResult {
  const hooksDir = getHooksDir();

  if (!hooksDir) {
    return {
      success: false,
      installed: [],
      error: '当前目录不是 git 仓库',
    };
  }

  // 确保 hooks 目录存在
  if (!existsSync(hooksDir)) {
    mkdirSync(hooksDir, { recursive: true });
  }

  const installed: string[] = [];

  // 安装 pre-commit hook
  const preCommitPath = join(hooksDir, 'pre-commit');
  writeFileSync(preCommitPath, generatePreCommitHook(), 'utf-8');
  chmodSync(preCommitPath, 0o755);
  installed.push('pre-commit');

  // 安装 pre-push hook
  const prePushPath = join(hooksDir, 'pre-push');
  writeFileSync(prePushPath, generatePrePushHook(), 'utf-8');
  chmodSync(prePushPath, 0o755);
  installed.push('pre-push');

  return {
    success: true,
    installed,
  };
}
