import { describe, expect, it } from 'vitest';
import { formatFee, formatStroopsAsXlm, getSimulationErrorHint } from './presentation';

describe('formatStroopsAsXlm', () => {
  it('converts whole and fractional XLM without floating-point rounding', () => {
    expect(formatStroopsAsXlm('6151')).toBe('0.0006151');
    expect(formatStroopsAsXlm('10000000')).toBe('1');
    expect(formatFee('100')).toBe('100 stroops (0.00001 XLM)');
  });

  it('rejects non-integer or negative fee values', () => {
    expect(() => formatStroopsAsXlm('1.5')).toThrow(RangeError);
    expect(() => formatStroopsAsXlm('-1')).toThrow(RangeError);
  });
});

describe('getSimulationErrorHint', () => {
  it('adds a cautious hint for a missing ledger value', () => {
    expect(getSimulationErrorHint('HostError: Error(Storage, MissingValue)')).toContain(
      'selected network',
    );
  });

  it('qualifies the contract error hint and ignores unknown errors', () => {
    expect(getSimulationErrorHint('HostError: Error(Contract, #10)')).toContain(
      'If this is a Stellar Asset Contract',
    );
    expect(getSimulationErrorHint('some other error')).toBeNull();
  });
});
