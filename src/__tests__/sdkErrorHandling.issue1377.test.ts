import { describe, expect, it } from 'vitest';
import {
  SdkError,
  SdkErrorCode,
  describeSdkErrorCode,
  isRetryableErrorCode,
  isSdkError,
} from '../errors.js';
import { getRecoveryPlan } from '../errorRecovery.js';

describe('SDK error handling (#1377)', () => {
  it('classifies SDK errors and preserves structured details', () => {
    const details = { endpoint: 'rpc-testnet', attempt: 2 };
    const error = new SdkError('RPC request timed out', SdkErrorCode.NETWORK_TIMEOUT, details);

    expect(isSdkError(error)).toBe(true);
    expect(error.code).toBe(SdkErrorCode.NETWORK_TIMEOUT);
    expect(error.details).toBe(details);
  });

  it('provides a useful description and recovery plan for a known code', () => {
    const error = new SdkError('Timed out', SdkErrorCode.NETWORK_TIMEOUT);
    const plan = getRecoveryPlan(error);

    expect(describeSdkErrorCode(error.code)).toMatch(/timed out|request timed out/i);
    expect(plan.code).toBe(SdkErrorCode.NETWORK_TIMEOUT);
    expect(plan.strategy.retryable).toBe(true);
    expect(plan.suggestion.length).toBeGreaterThan(0);
  });

  it('distinguishes retryable transport errors from invalid input', () => {
    expect(isRetryableErrorCode(SdkErrorCode.NETWORK_TIMEOUT)).toBe(true);
    expect(isRetryableErrorCode(SdkErrorCode.INVALID_INPUT)).toBe(false);
    expect(getRecoveryPlan(new SdkError('Bad input', SdkErrorCode.INVALID_INPUT)).strategy.action)
      .toBe('correct_input');
  });
});
