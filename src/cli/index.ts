#!/usr/bin/env node

import { Command } from 'commander';
import { VERSION } from '../index.js';

const program = new Command();

program
  .name('skill-eval')
  .description('opencode skill 评估工具')
  .version(VERSION);

program
  .command('run <skill-path>')
  .description('运行单个 skill 的 eval suite')
  .option('--case <id>', '只运行指定 case')
  .option('--force', '忽略缓存并重新运行')
  .option('--concurrency <n>', '并发 case 数量')
  .option('--verbose, -v', '输出详细日志')
  .option('--quiet, -q', '仅输出最终结果');

program
  .command('scan <dir>')
  .description('扫描目录下所有 skills 并运行 eval suite')
  .option('--concurrency <n>', '并发 skill 数量')
  .option('--verbose, -v', '输出详细日志')
  .option('--quiet, -q', '仅输出最终结果');

program
  .command('case <skill-path> <case-id>')
  .description('只运行某个 case，用于调试')
  .option('--verbose, -v', '输出详细日志');

program
  .command('report <skill-name>')
  .description('根据历史记录重新生成报告')
  .option('--output <dir>', '报告输出目录')
  .option('--format <formats>', '输出格式，逗号分隔');

program
  .command('history <skill-name>')
  .description('查看历史结果和趋势');

program
  .command('lint [path]')
  .description('校验全局配置或 skill 级 eval 配置');

program
  .command('init')
  .description('初始化全局配置模板');

program
  .command('init-skill <skill-path>')
  .description('为某个 skill 生成 eval.yaml 模板');

program
  .command('hook install')
  .description('安装 git hooks');

// 通用选项
program.option('-c, --config <path>', '全局配置路径', './eval.config.yaml');
program.option('-o, --output <dir>', '报告输出目录', './reports');
program.option('-f, --format <formats>', '输出格式，逗号分隔', 'markdown,json');

export { program };

// 只在直接执行时 parse
if (process.argv[1] && process.argv[1].includes('cli/index')) {
  program.parse();
}
