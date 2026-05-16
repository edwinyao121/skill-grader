/**
 * init-skill 命令
 * 为某个 skill 生成 eval.yaml 模板
 */

import { resolve, join } from 'path';
import { readFileSync, writeFileSync, existsSync } from 'fs';
import { loadSkillMeta, SkillLoaderError } from '../../core/skill-loader.js';

export async function initSkillCommand(skillPath: string): Promise<number> {
  try {
    const absolutePath = resolve(skillPath);

    // 校验 skill 目录
    try {
      loadSkillMeta(absolutePath);
    } catch (error) {
      if (error instanceof SkillLoaderError) {
        console.error(`错误: ${error.message}`);
        return 1;
      }
      throw error;
    }

    const targetPath = join(absolutePath, 'eval.yaml');

    if (existsSync(targetPath)) {
      console.error(`错误: eval.yaml 已存在: ${targetPath}`);
      console.error(`如需重新生成，请先删除现有文件`);
      return 1;
    }

    // 从 templates 复制
    const templatePath = resolve(import.meta.dirname, '../../../templates/eval.yaml');
    let content: string;

    if (existsSync(templatePath)) {
      content = readFileSync(templatePath, 'utf-8');
    } else {
      // 内联模板
      content = `version: 1
suite_id: my-skill-suite
pass_threshold: 80
required_case_pass_rate: 1.0

cases:
  - id: explicit-trigger
    type: explicit
    should_trigger: true
    prompt: "Use the skill to do something specific."
    expected_artifacts:
      - output.txt
    expected_commands:
      - "echo"

  - id: negative-case
    type: negative
    should_trigger: false
    prompt: "Do something unrelated to the skill."

checks:
  - id: artifact-exists
    config:
      files_from_case: true

  - id: command-exec
    config:
      required_from_case: true
      match: substring

  - id: side-effects
    config:
      forbidden_from_case: true
`;
    }

    writeFileSync(targetPath, content, 'utf-8');
    console.log(`已生成 skill 配置: ${targetPath}`);

    return 0;
  } catch (error) {
    console.error(`错误: ${error instanceof Error ? error.message : String(error)}`);
    return 2;
  }
}
