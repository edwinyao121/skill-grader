/**
 * 历史存储
 * 存储完整 EvalResult 到 history/{skill_name}/{run_id}.json
 * 基于 docs/spec/scoring.md 4.1 节
 */

import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'fs';
import { resolve, join } from 'path';
import type { EvalResult } from '../core/types.js';

/**
 * 历史存储
 */
export class HistoryStore {
  private baseDir: string;

  constructor(baseDir?: string) {
    this.baseDir = baseDir || resolve(process.cwd(), 'history');
  }

  /**
   * 保存 EvalResult 到历史
   */
  save(result: EvalResult): string {
    const skillDir = join(this.baseDir, result.skillName);
    if (!existsSync(skillDir)) {
      mkdirSync(skillDir, { recursive: true });
    }

    const filePath = join(skillDir, `${result.runId}.json`);
    writeFileSync(filePath, JSON.stringify(result, null, 2), 'utf-8');

    return filePath;
  }

  /**
   * 读取历史记录
   */
  load(skillName: string, runId: string): EvalResult | null {
    const filePath = join(this.baseDir, skillName, `${runId}.json`);
    if (!existsSync(filePath)) {
      return null;
    }

    const content = readFileSync(filePath, 'utf-8');
    return JSON.parse(content) as EvalResult;
  }

  /**
   * 列出 skill 的历史记录
   */
  list(skillName: string): string[] {
    const skillDir = join(this.baseDir, skillName);
    if (!existsSync(skillDir)) {
      return [];
    }

    return readdirSync(skillDir)
      .filter(f => f.endsWith('.json'))
      .map(f => f.replace(/\.json$/, ''))
      .sort()
      .reverse(); // 最新的在前
  }

  /**
   * 获取最新历史记录
   */
  getLatest(skillName: string): EvalResult | null {
    const runIds = this.list(skillName);
    if (runIds.length === 0) {
      return null;
    }

    return this.load(skillName, runIds[0]);
  }
}
