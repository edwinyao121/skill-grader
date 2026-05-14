/**
 * Checker 接口定义
 * 基于 docs/spec/types.md 第 9 节
 */

import type {
  SkillMeta,
  EvalSuite,
  EvalCase,
  ExecutionResult,
  ArtifactManifest,
  CheckConfig,
  CheckResult,
  Evidence,
} from '../core/types.js';
import type { TraceEvent } from '../runner/types.js';

export interface Checker {
  id: string;
  name: string;
  evaluate(context: CheckerContext): Promise<CheckResult>;
}

export interface CheckerContext {
  skill: SkillMeta;
  suite: EvalSuite;
  testCase: EvalCase;
  execution: ExecutionResult;
  trace: TraceEvent[];
  artifacts: ArtifactManifest;
  config: CheckConfig;
}

export type { CheckResult, Evidence };
