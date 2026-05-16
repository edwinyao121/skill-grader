#!/usr/bin/env node

import { Command } from 'commander';
import { VERSION } from '../index.js';
import { runCommand } from './commands/run.js';
import { scanCommand } from './commands/scan.js';
import { caseCommand } from './commands/case.js';
import { reportCommand } from './commands/report.js';
import { historyCommand } from './commands/history.js';
import { lintCommand } from './commands/lint.js';
import { initCommand } from './commands/init.js';
import { initSkillCommand } from './commands/init-skill.js';
import { hookCommand } from './commands/hook.js';

const program = new Command();

function cliGlobalOptions(): Record<string, string> {
  const options = program.opts();
  const cliOptions: Record<string, string> = {};

  for (const name of ['config', 'output', 'format']) {
    if (program.getOptionValueSource(name) === 'cli' && options[name]) {
      cliOptions[name] = options[name];
    }
  }

  return cliOptions;
}

function withGlobalOptions<T extends Record<string, unknown>>(options: T): T {
  return {
    ...cliGlobalOptions(),
    ...options,
  };
}

program
  .name('skill-eval')
  .description('opencode skill 评估工具')
  .version(VERSION);

program
  .command('run <skill-path>')
  .description('运行单个 skill 的 eval suite')
  .option('--case <id>', '只运行指定 case')
  .option('--required', '只运行 required cases')
  .option('--force', '忽略缓存并重新运行')
  .option('--concurrency <n>', '并发 case 数量')
  .option('--verbose, -v', '输出详细日志')
  .option('--quiet, -q', '仅输出最终结果')
  .action(async (skillPath: string, options) => {
    const exitCode = await runCommand(skillPath, withGlobalOptions(options));
    process.exit(exitCode);
  });

program
  .command('scan <dir>')
  .description('扫描目录下所有 skills 并运行 eval suite')
  .option('--concurrency <n>', '并发 skill 数量')
  .option('--verbose, -v', '输出详细日志')
  .option('--quiet, -q', '仅输出最终结果')
  .action(async (dir: string, options) => {
    const exitCode = await scanCommand(dir, withGlobalOptions(options));
    process.exit(exitCode);
  });

program
  .command('case <skill-path> <case-id>')
  .description('只运行某个 case，用于调试')
  .option('--verbose, -v', '输出详细日志')
  .action(async (skillPath: string, caseId: string, options) => {
    const exitCode = await caseCommand(skillPath, caseId, withGlobalOptions(options));
    process.exit(exitCode);
  });

program
  .command('report <skill-name>')
  .description('根据历史记录重新生成报告')
  .option('--output <dir>', '报告输出目录')
  .option('--format <formats>', '输出格式，逗号分隔')
  .action(async (skillName: string, options) => {
    const exitCode = await reportCommand(skillName, withGlobalOptions(options));
    process.exit(exitCode);
  });

program
  .command('history <skill-name>')
  .description('查看历史结果和趋势')
  .action(async (skillName: string) => {
    const exitCode = await historyCommand(skillName, cliGlobalOptions());
    process.exit(exitCode);
  });

program
  .command('lint [path]')
  .description('校验全局配置或 skill 级 eval 配置')
  .action(async (path?: string) => {
    const exitCode = await lintCommand(path);
    process.exit(exitCode);
  });

program
  .command('init')
  .description('初始化全局配置模板')
  .action(async () => {
    const exitCode = await initCommand();
    process.exit(exitCode);
  });

program
  .command('init-skill <skill-path>')
  .description('为某个 skill 生成 eval.yaml 模板')
  .action(async (skillPath: string) => {
    const exitCode = await initSkillCommand(skillPath);
    process.exit(exitCode);
  });

program
  .command('hook install')
  .description('安装 git hooks')
  .action(async () => {
    const exitCode = await hookCommand('install');
    process.exit(exitCode);
  });

// 通用选项
program.option('-c, --config <path>', '全局配置路径', './eval.config.yaml');
program.option('-o, --output <dir>', '报告输出目录', './reports');
program.option('-f, --format <formats>', '输出格式，逗号分隔', 'markdown,json');

export { program };

// 只在直接执行时 parse
if (process.argv[1] && process.argv[1].includes('cli/index')) {
  program.parse();
}
