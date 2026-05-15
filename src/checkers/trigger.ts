/**
 * Trigger Checker
 * 检查 skill 是否被正确触发或未触发
 */

import type { Checker, CheckerContext, CheckResult, Evidence } from './types.js';

export class TriggerChecker implements Checker {
  id = 'trigger';
  name = 'Trigger Checker';

  async evaluate(context: CheckerContext): Promise<CheckResult> {
    const { testCase, trace, config } = context;
    const startTime = Date.now();

    // 从 trace 中检测 skill 触发状态
    const skillEvents = trace.filter(e => e.type === 'skill');
    const triggeredEvent = skillEvents.find(e => e.action === 'triggered');
    const triggered = triggeredEvent ? true : (skillEvents.length > 0 ? null : false);

    const evidence: Evidence[] = [];

    // 收集证据
    if (triggeredEvent) {
      evidence.push({
        kind: 'trace',
        ref: `skill-triggered:${triggeredEvent.skillName}`,
        excerpt: `Skill "${triggeredEvent.skillName}" was triggered`,
      });
    } else if (skillEvents.length > 0) {
      evidence.push({
        kind: 'trace',
        ref: `skill-events:${skillEvents.length}`,
        excerpt: `Found ${skillEvents.length} skill events but no explicit trigger`,
      });
    } else {
      evidence.push({
        kind: 'trace',
        ref: 'no-skill-events',
        excerpt: 'No skill events found in trace',
      });
    }

    // 判断是否通过
    const shouldTrigger = testCase.shouldTrigger;
    let passed: boolean;
    let details: string;

    if (triggered === null) {
      // 无法判断触发状态
      passed = false;
      details = 'Unable to determine trigger state from trace';
    } else if (shouldTrigger && triggered) {
      // 正例且触发了
      passed = true;
      details = 'Positive case: skill correctly triggered';
    } else if (!shouldTrigger && !triggered) {
      // 负例且未触发
      passed = true;
      details = 'Negative case: skill correctly not triggered';
    } else if (shouldTrigger && !triggered) {
      // 正例但未触发
      passed = false;
      details = 'Positive case: skill should have been triggered but was not';
    } else {
      // 负例但触发了
      passed = false;
      details = 'Negative case: skill should not have been triggered but was';
    }

    return {
      id: this.id,
      name: this.name,
      passed,
      required: config.required ?? true,
      score: passed ? 100 : 0,
      weight: config.weight ?? 1,
      details,
      breakdown: {
        'trigger-detected': {
          passed: triggered === true,
          score: triggered === true ? 100 : 0,
          detail: triggered === true
            ? 'Skill trigger detected'
            : triggered === null
              ? 'Unable to determine trigger state'
              : 'No skill trigger detected',
        },
        'should-trigger': {
          passed: shouldTrigger === (triggered === true),
          score: shouldTrigger === (triggered === true) ? 100 : 0,
          detail: `Expected shouldTrigger=${shouldTrigger}, actual triggered=${triggered}`,
        },
      },
      evidence,
      durationMs: Date.now() - startTime,
    };
  }
}
