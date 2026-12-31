import { describe, expect, it } from 'vitest';
import { decodeEnvelope } from './envelope';
import { SAMPLE_TESTNET_XDR } from './samples';

describe('decodeEnvelope', () => {
  it('decodes the source, operation, and arguments locally', () => {
    const summary = decodeEnvelope(SAMPLE_TESTNET_XDR, 'testnet');

    expect(summary.envelopeType).toBe('Standard Tx');
    expect(summary.sourceAccount).toMatch(/^G[A-Z2-7]{55}$/);
    expect(summary.sequenceNumber).toBeTruthy();
    expect(summary.signatureCount).toBe(0);
    expect(summary.operations[0]).toMatchObject({
      operationType: 'invokeHostFunction',
      functionName: 'symbol',
      args: [],
    });
  });

  it('rejects malformed envelope XDR', () => {
    expect(() => decodeEnvelope('not-xdr', 'testnet')).toThrow();
  });
});
