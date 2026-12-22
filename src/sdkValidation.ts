export type ValidationRule<T> = (value: T) => string | undefined;

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

/**
 * A reusable set of named validation rules, run against a value to produce
 * a single pass/fail result with human-readable error messages.
 */
export class Validator<T> {
  private readonly rules: Array<{ name: string; rule: ValidationRule<T> }> = [];

  /** Registers a named rule. `rule` should return `undefined` when the
   * value passes, or an error message string when it fails. */
  addRule(name: string, rule: ValidationRule<T>): this {
    this.rules.push({ name, rule });
    return this;
  }

  /** Runs every registered rule against `value`, short-circuiting none of
   * them — all failures are collected so every error message is reported
   * at once rather than one rule at a time. */
  validate(value: T): ValidationResult {
    const errors: string[] = [];
    for (const { name, rule } of this.rules) {
      const message = rule(value);
      if (message !== undefined) {
        errors.push(`${name}: ${message}`);
      }
    }
    return { valid: errors.length === 0, errors };
  }

  /** Removes every registered rule. */
  clear(): void {
    this.rules.length = 0;
  }
}

/** A required-presence rule: fails for `undefined`, `null`, or an empty
 * string. */
export const required: ValidationRule<unknown> = (value) => {
  if (value === undefined || value === null || value === '') {
    return 'value is required';
  }
  return undefined;
};

/** Builds a numeric-range rule. */
export function inRange(min: number, max: number): ValidationRule<number> {
  return (value) => {
    if (typeof value !== 'number' || Number.isNaN(value)) {
      return 'value must be a number';
    }
    if (value < min || value > max) {
      return `value must be between ${min} and ${max}`;
    }
    return undefined;
  };
}

/** Builds a regex-pattern rule for strings. */
export function matchesPattern(pattern: RegExp, description = 'does not match the expected pattern'): ValidationRule<string> {
  return (value) => (pattern.test(value) ? undefined : description);
}
