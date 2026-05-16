/**
 * 报告脱敏工具
 */

const SENSITIVE_KEY_PATTERN =
  /(^|[_-])(api[_-]?key|access[_-]?token|refresh[_-]?token|auth[_-]?token|secret|password|auth[_-]?key)($|[_-])/i;
const TOKEN_KEY_PATTERN = /(^|[_-])token$/i;
const SENSITIVE_ASSIGNMENT_PATTERN =
  /\b([A-Za-z0-9_-]*(?:api[_-]?key|token|secret|password|auth[_-]?key)[A-Za-z0-9_-]*)\b(\s*[:=]\s*)("[^"]*"|'[^']*'|[^\s,;]+)/gi;
const COMMON_SECRET_PATTERNS = [
  /\bsk-[A-Za-z0-9_-]{8,}\b/g,
  /\bghp_[A-Za-z0-9_]{8,}\b/g,
];

export function redactText(value: string): string {
  let redacted = value.replace(
    SENSITIVE_ASSIGNMENT_PATTERN,
    (_match, key: string, separator: string) => `${key}${separator}[REDACTED]`
  );

  for (const pattern of COMMON_SECRET_PATTERNS) {
    redacted = redacted.replace(pattern, '[REDACTED]');
  }

  return redacted;
}

export function redactForReport<T>(value: T): T {
  return redactUnknown(value) as T;
}

function isSensitiveKey(key: string): boolean {
  return SENSITIVE_KEY_PATTERN.test(key) || TOKEN_KEY_PATTERN.test(key);
}

function redactUnknown(value: unknown): unknown {
  if (typeof value === 'string') {
    return redactText(value);
  }

  if (Array.isArray(value)) {
    return value.map(item => redactUnknown(item));
  }

  if (value !== null && typeof value === 'object') {
    const redacted: Record<string, unknown> = {};
    for (const [key, nestedValue] of Object.entries(value)) {
      redacted[key] = isSensitiveKey(key)
        ? '[REDACTED]'
        : redactUnknown(nestedValue);
    }
    return redacted;
  }

  return value;
}
