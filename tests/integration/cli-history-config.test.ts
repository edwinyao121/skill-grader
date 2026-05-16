/**
 * CLI 历史目录配置回归测试
 */

import { describe, it, expect, afterEach, vi } from 'vitest';
import { join, resolve } from 'path';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'fs';
import { reportCommand } from '../../src/cli/commands/report.js';
import { historyCommand } from '../../src/cli/commands/history.js';
import type { EvalResult } from '../../src/core/types.js';

const tmpDir = resolve(__dirname, '../tmp-cli-history-config-test');

function writeConfig(configPath: string, historyDir: string, reportsDir: string): void {
  writeFileSync(
    configPath,
    `version: 1
pass_threshold: 70
required_case_pass_rate: 1.0
opencode:
  runner: sdk
execution: {}
positive_checks: []
negative_checks: []
output:
  formats: [markdown, json]
  dir: ${reportsDir}
history:
  dir: ${historyDir}
`
  );
}

function makeResult(skillName: string): EvalResult {
  return {
    runId: '20260516-000001',
    skillName,
    skillPath: '/tmp/custom-skill',
    timestamp: '2026-05-16T00:00:00.000Z',
    toolVersion: '0.1.0',
    opencodeVersion: '1.14.0',
    gitCommitHash: null,
    skillMdHash: 'skill',
    filesHash: 'files',
    configHash: 'config',
    suiteHash: 'suite',
    totalScore: 90,
    passed: true,
    caseResults: [],
    summary: {
      totalCases: 0,
      passedCases: 0,
      requiredCases: 0,
      passedRequiredCases: 0,
      truePositive: 0,
      trueNegative: 0,
      falsePositive: 0,
      falseNegative: 0,
      triggerAccuracy: 1,
    },
    durationMs: 0,
    tokenUsage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
    reportFiles: [],
  };
}

describe('CLI history/report 配置', () => {
  afterEach(() => {
    if (existsSync(tmpDir)) {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('report 应从 --config 指定的 history.dir 读取历史记录', async () => {
    const historyDir = join(tmpDir, 'custom-history');
    const reportsDir = join(tmpDir, 'reports');
    const configPath = join(tmpDir, 'eval.config.yaml');
    const skillHistoryDir = join(historyDir, 'custom-skill');
    mkdirSync(skillHistoryDir, { recursive: true });
    writeConfig(configPath, historyDir, reportsDir);
    writeFileSync(
      join(skillHistoryDir, '20260516-000001.json'),
      JSON.stringify(makeResult('custom-skill'), null, 2)
    );

    const exitCode = await reportCommand('custom-skill', { config: configPath } as any);

    expect(exitCode).toBe(0);
    expect(existsSync(join(reportsDir, 'custom-skill.md'))).toBe(true);
    expect(existsSync(join(reportsDir, 'custom-skill.json'))).toBe(true);
  });

  it('history 应从 --config 指定的 history.dir 读取历史记录', async () => {
    const historyDir = join(tmpDir, 'custom-history');
    const reportsDir = join(tmpDir, 'reports');
    const configPath = join(tmpDir, 'eval.config.yaml');
    const skillHistoryDir = join(historyDir, 'custom-skill');
    mkdirSync(skillHistoryDir, { recursive: true });
    writeConfig(configPath, historyDir, reportsDir);
    writeFileSync(
      join(skillHistoryDir, '20260516-000001.json'),
      JSON.stringify(makeResult('custom-skill'), null, 2)
    );

    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);

    const exitCode = await (historyCommand as any)('custom-skill', { config: configPath });

    expect(exitCode).toBe(0);
    expect(logSpy).toHaveBeenCalledWith('Skill: custom-skill');
    expect(logSpy).toHaveBeenCalledWith('  Run ID: 20260516-000001');

    logSpy.mockRestore();
  });
});
