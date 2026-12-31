import { describe, expect, it } from 'vitest';
import {
  networkSchema,
  simulateRequestSchema,
  strKeySchema,
  transactionXdrSchema,
} from './validation';

describe('transactionXdrSchema', () => {
  it('trims valid base64 XDR', () => {
    expect(transactionXdrSchema.parse('  AAAA  ')).toBe('AAAA');
  });

  it('rejects empty, invalid-character, and oversized XDR', () => {
    expect(transactionXdrSchema.safeParse('   ').success).toBe(false);
    expect(transactionXdrSchema.safeParse('ABCD?').success).toBe(false);
    expect(transactionXdrSchema.safeParse('A'.repeat(15_001)).success).toBe(false);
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

describe('strKeySchema', () => {
  it('accepts public keys and contract IDs but rejects other StrKey prefixes', () => {
    expect(strKeySchema.safeParse(`G${'A'.repeat(55)}`).success).toBe(true);
    expect(strKeySchema.safeParse(`C${'A'.repeat(55)}`).success).toBe(true);
    expect(strKeySchema.safeParse(`A${'A'.repeat(55)}`).success).toBe(false);
  });
});
