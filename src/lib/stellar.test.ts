import { beforeEach, describe, expect, it, vi } from 'vitest';

const { fromXDRMock, isSimulationErrorMock, serverMock, simulateRpcMock } = vi.hoisted(() => ({
  fromXDRMock: vi.fn(),
  isSimulationErrorMock: vi.fn(),
  serverMock: vi.fn(function ServerMock() {
    return { simulateTransaction: simulateRpcMock };
  }),
  simulateRpcMock: vi.fn(),
}));

vi.mock('@stellar/stellar-sdk', () => ({
  Networks: {
    FUTURENET: 'futurenet-passphrase',
    TESTNET: 'testnet-passphrase',
  },
  TransactionBuilder: { fromXDR: fromXDRMock },
  rpc: {
    Api: { isSimulationError: isSimulationErrorMock },
    Server: serverMock,
  },
}));

import { SimulationError, simulateTransaction } from './stellar';

describe('simulateTransaction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fromXDRMock.mockReturnValue({ envelope: true });
    isSimulationErrorMock.mockReturnValue(false);
  });

  it('parses with the selected network and returns simulation details', async () => {
    simulateRpcMock.mockResolvedValue({
      minResourceFee: '6151',
      latestLedger: 6508112,
      cost: { cpuInsns: '42' },
      result: { retval: { type: 'scvString' } },
    });

    await expect(simulateTransaction({ xdr: 'AAAA', network: 'testnet' })).resolves.toEqual({
      minResourceFee: '6151',
      latestLedger: 6508112,
      cost: { cpuInsns: '42' },
      result: { hasReturnValue: true },
    });
    expect(fromXDRMock).toHaveBeenCalledWith('AAAA', 'testnet-passphrase');
    expect(serverMock).toHaveBeenCalledWith('https://soroban-testnet.stellar.org', { allowHttp: false });
  });

  it('maps XDR parsing failures to a safe simulation error', async () => {
    fromXDRMock.mockImplementation(() => {
      throw new Error('parser internals');
    });

    await expect(simulateTransaction({ xdr: 'AAAA', network: 'testnet' })).rejects.toThrow(
      new SimulationError('Could not parse that as a valid transaction envelope for this network.'),
    );
    expect(simulateRpcMock).not.toHaveBeenCalled();
  });

  it('maps RPC simulation errors to SimulationError', async () => {
    const response = { error: 'contract failed' };
    simulateRpcMock.mockResolvedValue(response);
    isSimulationErrorMock.mockReturnValue(true);

    await expect(simulateTransaction({ xdr: 'AAAA', network: 'futurenet' })).rejects.toThrow(
      new SimulationError('contract failed'),
    );
    expect(serverMock).toHaveBeenCalledWith('https://rpc-futurenet.stellar.org', { allowHttp: false });
  });

  it('clears the timeout timer after a successful RPC response', async () => {
    vi.useFakeTimers();
    try {
      simulateRpcMock.mockResolvedValue({
        minResourceFee: '100',
        latestLedger: 123,
      });

      await simulateTransaction({ xdr: 'AAAA', network: 'testnet' });

      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('times out stalled RPC calls', async () => {
    vi.useFakeTimers();
    try {
      simulateRpcMock.mockReturnValue(new Promise(() => {}));

      const simulation = simulateTransaction({ xdr: 'AAAA', network: 'testnet' });
      const timeoutAssertion = expect(simulation).rejects.toThrow('The network took too long to respond.');
      await vi.advanceTimersByTimeAsync(10_000);

      await timeoutAssertion;
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
