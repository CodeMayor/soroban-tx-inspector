import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  fromXDRMock,
  getFeeStatsMock,
  getLedgerEntriesMock,
  isSimulationErrorMock,
  serverMock,
  simulateRpcMock,
} = vi.hoisted(() => {
  const simulateRpcMock = vi.fn();
  const getFeeStatsMock = vi.fn();
  const getLedgerEntriesMock = vi.fn();

  return {
    fromXDRMock: vi.fn(),
    getFeeStatsMock,
    getLedgerEntriesMock,
    isSimulationErrorMock: vi.fn(),
    serverMock: vi.fn(function ServerMock() {
      return {
        getFeeStats: getFeeStatsMock,
        getLedgerEntries: getLedgerEntriesMock,
        simulateTransaction: simulateRpcMock,
      };
    }),
    simulateRpcMock,
  };
});

vi.mock('@stellar/stellar-sdk', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@stellar/stellar-sdk')>();

  return {
    ...actual,
    Networks: {
      FUTURENET: 'futurenet-passphrase',
      PUBLIC: 'mainnet-passphrase',
      TESTNET: 'testnet-passphrase',
    },
    TransactionBuilder: { fromXDR: fromXDRMock },
    rpc: {
      ...actual.rpc,
      Api: { ...actual.rpc.Api, isSimulationError: isSimulationErrorMock },
      Server: serverMock,
    },
  };
});

import { RpcUnavailableError, SimulationError, simulateTransaction } from './stellar';

describe('simulateTransaction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fromXDRMock.mockReturnValue({ signatures: [] });
    isSimulationErrorMock.mockReturnValue(false);
    getFeeStatsMock.mockResolvedValue({
      sorobanInclusionFee: { p50: '100', transactionCount: '10' },
    });
    getLedgerEntriesMock.mockResolvedValue({
      entries: [
        {
          val: {
            type: 'configSetting',
            configSetting: {
              type: 'configSettingContractComputeV0',
              contractCompute: { txMaxInstructions: 400_000_000n },
            },
          },
        },
        {
          val: {
            type: 'configSetting',
            configSetting: {
              type: 'configSettingContractLedgerCostV0',
              contractLedgerCost: { txMaxDiskReadBytes: 200_000, txMaxWriteBytes: 132_096 },
            },
          },
        },
      ],
    });
  });

  it('parses with the selected network and returns simulation details', async () => {
    simulateRpcMock.mockResolvedValue({
      minResourceFee: '6151',
      latestLedger: 6508112,
      transactionData: {
        build: () => ({
          resources: {
            instructions: 42,
            diskReadBytes: 512,
            writeBytes: 64,
            footprint: { readOnly: [], readWrite: [] },
          },
        }),
      },
      result: { auth: [], retval: { type: 'scvString' } },
    });

    await expect(simulateTransaction({ xdr: 'AAAA', network: 'testnet' })).resolves.toMatchObject({
      minResourceFee: '6151',
      latestLedger: 6508112,
      inclusionFeeEstimate: '100',
      totalFeeEstimate: '6251',
      resourceUsage: { cpuInstructions: 42, diskReadBytes: 512, writeBytes: 64 },
      resourceLimits: {
        cpuInstructions: '400000000',
        diskReadBytes: 200_000,
        writeBytes: 132_096,
      },
      footprint: { readOnly: [], readWrite: [] },
      authEntries: [],
      authSigners: [],
      signatureCount: 0,
      result: { hasReturnValue: true },
    });
    expect(fromXDRMock).toHaveBeenCalledWith('AAAA', 'testnet-passphrase');
    expect(serverMock).toHaveBeenCalledWith('https://soroban-testnet.stellar.org', { allowHttp: false });
  });

  it('uses the public mainnet endpoint and passphrase', async () => {
    simulateRpcMock.mockResolvedValue({
      minResourceFee: '6151',
      latestLedger: 6508112,
      transactionData: {
        build: () => ({
          resources: {
            instructions: 42,
            diskReadBytes: 512,
            writeBytes: 64,
            footprint: { readOnly: [], readWrite: [] },
          },
        }),
      },
    });

    await simulateTransaction({ xdr: 'AAAA', network: 'mainnet' });

    expect(fromXDRMock).toHaveBeenCalledWith('AAAA', 'mainnet-passphrase');
    expect(serverMock).toHaveBeenCalledWith('https://soroban-rpc.mainnet.stellar.gateway.fm', {
      allowHttp: false,
    });
  });

  it('counts signatures on both layers of a fee-bump envelope', async () => {
    fromXDRMock.mockReturnValue({
      signatures: [{}],
      innerTransaction: { signatures: [{}] },
    });
    simulateRpcMock.mockResolvedValue({
      minResourceFee: '6151',
      latestLedger: 6508112,
      transactionData: {
        build: () => ({
          resources: {
            instructions: 42,
            diskReadBytes: 512,
            writeBytes: 64,
            footprint: { readOnly: [], readWrite: [] },
          },
        }),
      },
    });

    const result = await simulateTransaction({ xdr: 'AAAA', network: 'testnet' });

    expect(result.signatureCount).toBe(2);
  });

  it('keeps simulation results when fee statistics are unavailable', async () => {
    simulateRpcMock.mockResolvedValue({
      minResourceFee: '6151',
      latestLedger: 6508112,
      transactionData: {
        build: () => ({
          resources: {
            instructions: 42,
            diskReadBytes: 512,
            writeBytes: 64,
            footprint: { readOnly: [], readWrite: [] },
          },
        }),
      },
    });
    getFeeStatsMock.mockRejectedValue(new Error('fee stats unavailable'));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});

    const result = await simulateTransaction({ xdr: 'AAAA', network: 'testnet' });

    expect(result.minResourceFee).toBe('6151');
    expect(result.totalFeeEstimate).toBeUndefined();
    expect(result.feeEstimateError).toContain('total fee estimate is omitted');
    expect(log).toHaveBeenCalled();
    log.mockRestore();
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

  it('maps upstream rate limits to an unavailable error with retry guidance', async () => {
    simulateRpcMock.mockRejectedValue(
      Object.assign(new Error('Upstream response'), {
        response: { status: 429, headers: new Headers({ 'retry-after': '17' }) },
      }),
    );

    await expect(simulateTransaction({ xdr: 'AAAA', network: 'mainnet' })).rejects.toMatchObject({
      message: 'The RPC endpoint is temporarily rate-limited. Please try again shortly.',
      status: 503,
      retryAfterSeconds: 17,
    } satisfies Partial<RpcUnavailableError>);
  });

  it('clears the timeout timer after a successful RPC response', async () => {
    vi.useFakeTimers();
    try {
      simulateRpcMock.mockResolvedValue({
        minResourceFee: '100',
        latestLedger: 123,
        transactionData: {
          build: () => ({
            resources: {
              instructions: 1,
              diskReadBytes: 2,
              writeBytes: 3,
              footprint: { readOnly: [], readWrite: [] },
            },
          }),
        },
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
      const timeoutAssertion = expect(simulation).rejects.toMatchObject({
        message: 'The RPC endpoint did not respond in time. Please try again shortly.',
        status: 504,
      });
      await vi.advanceTimersByTimeAsync(10_000);

      await timeoutAssertion;
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
