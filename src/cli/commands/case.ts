/**
 * case 命令
 * 只运行某个 case，用于调试
 */

import { resolve } from 'path';
import { runCommand, type RunOptions } from './run.js';

export interface CaseOptions {
  verbose?: boolean;
  config?: string;
  output?: string;
  format?: string;
}

export async function caseCommand(
  skillPath: string,
  caseId: string,
  options: CaseOptions
): Promise<number> {
  const runOptions: RunOptions = {
    case: caseId,
    verbose: options.verbose ?? true,
    config: options.config,
    output: options.output,
    format: options.format,
  };

  return runCommand(skillPath, runOptions);
}
