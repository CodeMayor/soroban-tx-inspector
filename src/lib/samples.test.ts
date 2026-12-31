import { describe, expect, it } from 'vitest';
import { transactionXdrSchema } from './validation';
import { SAMPLE_TESTNET_XDR } from './samples';

describe('SAMPLE_TESTNET_XDR', () => {
  it('is a valid base64 XDR input for the simulator', () => {
    expect(transactionXdrSchema.parse(SAMPLE_TESTNET_XDR)).toBe(SAMPLE_TESTNET_XDR);
  });
});
