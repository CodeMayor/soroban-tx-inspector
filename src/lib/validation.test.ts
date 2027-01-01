import { describe, expect, it } from 'vitest';
import {
  networkSchema,
  simulateRequestSchema,
  transactionXdrSchema,
} from './validation';
import { MAX_TRANSACTION_XDR_LENGTH } from './limits';

describe('transactionXdrSchema', () => {
  it('trims valid base64 XDR', () => {
    expect(transactionXdrSchema.parse('  AAAA  ')).toBe('AAAA');
  });

  it('rejects empty, invalid-character, and oversized XDR', () => {
    expect(transactionXdrSchema.safeParse('   ').success).toBe(false);
    expect(transactionXdrSchema.safeParse('ABCD?').success).toBe(false);
    expect(transactionXdrSchema.safeParse('A'.repeat(MAX_TRANSACTION_XDR_LENGTH + 1)).success).toBe(false);
  });
});

describe('simulateRequestSchema', () => {
  it('defaults to testnet, accepts mainnet, and rejects unknown networks', () => {
    expect(simulateRequestSchema.parse({ xdr: 'AAAA' })).toEqual({
      xdr: 'AAAA',
      network: 'testnet',
    });
    expect(networkSchema.safeParse('mainnet').success).toBe(true);
    expect(networkSchema.safeParse('unknown').success).toBe(false);
  });
});
