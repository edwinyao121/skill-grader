/**
 * lint 命令
 * 校验全局配置或 skill 级 eval 配置
 */

import { resolve, join } from 'path';
import { existsSync, statSync } from 'fs';
import { loadGlobalConfig, loadSkillConfig, ConfigError } from '../../core/config-loader.js';
import { loadSkillMeta, SkillLoaderError } from '../../core/skill-loader.js';

export async function lintCommand(path?: string): Promise<number> {
  try {
    const targetPath = path ? resolve(path) : process.cwd();

    // 检查路径是否存在
    if (!existsSync(targetPath)) {
      console.error(`错误: 路径不存在: ${targetPath}`);
      return 1;
    }

    // 判断是目录还是文件
    const isDir = statSync(targetPath).isDirectory();

    let hasErrors = false;

    // 校验全局配置
    const configPath = isDir ? join(targetPath, 'eval.config.yaml') : targetPath;
    if (existsSync(configPath)) {
      try {
        loadGlobalConfig(configPath);
        console.log(`全局配置校验通过: ${configPath}`);
      } catch (error) {
        if (error instanceof ConfigError) {
          console.error(`全局配置错误: ${configPath}`);
          console.error(`  ${error.message}`);
          if (error.reason) {
            console.error(`  原因: ${error.reason}`);
          }
          hasErrors = true;
        } else {
          throw error;
        }
      }
    }

    // 如果是目录，校验 skill 级配置
    if (isDir) {
      const evalYamlPath = join(targetPath, 'eval.yaml');
      if (existsSync(evalYamlPath)) {
        try {
          loadSkillConfig(targetPath);
          console.log(`Skill 配置校验通过: ${evalYamlPath}`);
        } catch (error) {
          if (error instanceof ConfigError) {
            console.error(`Skill 配置错误: ${evalYamlPath}`);
            console.error(`  ${error.message}`);
            if (error.reason) {
              console.error(`  原因: ${error.reason}`);
            }
            hasErrors = true;
          } else {
            throw error;
          }
        }
      }

      // 校验 SKILL.md
      const skillMdPath = join(targetPath, 'SKILL.md');
      if (existsSync(skillMdPath)) {
        try {
          loadSkillMeta(targetPath);
          console.log(`SKILL.md 校验通过: ${skillMdPath}`);
        } catch (error) {
          if (error instanceof SkillLoaderError) {
            console.error(`SKILL.md 错误: ${skillMdPath}`);
            console.error(`  ${error.message}`);
            if (error.reason) {
              console.error(`  原因: ${error.reason}`);
            }
            hasErrors = true;
          } else {
            throw error;
          }
        }
      }
    }

    return hasErrors ? 1 : 0;
  } catch (error) {
    console.error(`错误: ${error instanceof Error ? error.message : String(error)}`);
    return 2;
  }
}
