import { inspectAuthEntry, Networks, rpc, TransactionBuilder, xdr } from '@stellar/stellar-sdk';
import type { SimulateRequest } from './validation';

/**
 * SECURITY NOTE: this module never handles secret keys and never signs or
 * submits transactions. It only *simulates* an already-built envelope
 * against a public RPC endpoint (a read-only, side-effect-free call). If you
 * extend this tool to support submission later, that is a materially
 * different trust boundary — treat it as a new review, not an add-on.
 */

const NETWORK_CONFIG = {
  testnet: {
    rpcUrl: process.env.SOROBAN_TESTNET_RPC_URL ?? 'https://soroban-testnet.stellar.org',
    passphrase: Networks.TESTNET,
  },
  futurenet: {
    rpcUrl: process.env.SOROBAN_FUTURENET_RPC_URL ?? 'https://rpc-futurenet.stellar.org',
    passphrase: Networks.FUTURENET,
  },
  mainnet: {
    rpcUrl: process.env.SOROBAN_MAINNET_RPC_URL ?? 'https://soroban-rpc.mainnet.stellar.gateway.fm',
    passphrase: Networks.PUBLIC,
  },
} as const;

const RPC_TIMEOUT_MS = 10_000;
const FEE_ESTIMATE_UNAVAILABLE =
  'Recent Soroban inclusion-fee statistics are unavailable; the total fee estimate is omitted.';

export class SimulationError extends Error {}

export class RpcUnavailableError extends Error {
  constructor(
    message: string,
    readonly status: 502 | 503 | 504,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
  }
}

function makeConfigSettingKey(configSettingId: xdr.ConfigSettingId) {
  return xdr.LedgerKey.configSetting(new xdr.LedgerKeyConfigSetting({ configSettingId }));
}

async function fetchResourceLimits(server: rpc.Server) {
  const keys = [
    makeConfigSettingKey(xdr.ConfigSettingId.configSettingContractComputeV0),
    makeConfigSettingKey(xdr.ConfigSettingId.configSettingContractLedgerCostV0),
  ];
  const { entries } = await server.getLedgerEntries(...keys);
  const compute = entries.find(
    (entry) =>
      entry.val.type === 'configSetting' &&
      entry.val.configSetting.type === 'configSettingContractComputeV0',
  );
  const ledgerCost = entries.find(
    (entry) =>
      entry.val.type === 'configSetting' &&
      entry.val.configSetting.type === 'configSettingContractLedgerCostV0',
  );

  if (
    !compute ||
    compute.val.type !== 'configSetting' ||
    compute.val.configSetting.type !== 'configSettingContractComputeV0' ||
    !ledgerCost ||
    ledgerCost.val.type !== 'configSetting' ||
    ledgerCost.val.configSetting.type !== 'configSettingContractLedgerCostV0'
  ) {
    throw new Error('The network did not return Soroban transaction resource limits.');
  }

  return {
    cpuInstructions: compute.val.configSetting.contractCompute.txMaxInstructions.toString(),
    diskReadBytes: ledgerCost.val.configSetting.contractLedgerCost.txMaxDiskReadBytes,
    writeBytes: ledgerCost.val.configSetting.contractLedgerCost.txMaxWriteBytes,
  };
}

function getRpcHttpStatus(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null || !('response' in error)) {
    return undefined;
  }
  const response = error.response;
  return typeof response === 'object' && response !== null && 'status' in response &&
    typeof response.status === 'number'
    ? response.status
    : undefined;
}

function getRetryAfterSeconds(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null || !('response' in error)) {
    return undefined;
  }
  const response = error.response;
  if (typeof response !== 'object' || response === null || !('headers' in response)) {
    return undefined;
  }
  const headers = response.headers;
  const retryAfter =
    headers instanceof Headers
      ? headers.get('retry-after')
      : typeof headers === 'object' && headers !== null && 'get' in headers &&
          typeof headers.get === 'function'
        ? headers.get('retry-after')
        : undefined;

  if (typeof retryAfter !== 'string' || !/^\d+$/.test(retryAfter)) {
    return undefined;
  }

  return Math.max(1, Math.min(Number(retryAfter), 60));
}

function mapRpcFailure(error: unknown): RpcUnavailableError {
  const status = getRpcHttpStatus(error);
  if (status === 429) {
    return new RpcUnavailableError(
      'The RPC endpoint is temporarily rate-limited. Please try again shortly.',
      503,
      getRetryAfterSeconds(error) ?? 5,
    );
  }
  if (status !== undefined && status >= 400 && status < 500) {
    return new RpcUnavailableError('The RPC endpoint rejected the request.', 502);
  }
  return new RpcUnavailableError(
    'The RPC endpoint is temporarily unavailable. Please try again shortly.',
    503,
    5,
  );
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timeout: ReturnType<typeof setTimeout>;

  return Promise.race([
    promise,
    new Promise<T>((_, reject) => {
      timeout = setTimeout(() => reject(new SimulationError('The network took too long to respond.')), ms);
    }),
  ]).finally(() => clearTimeout(timeout));
}

export async function simulateTransaction({ xdr, network }: SimulateRequest) {
  const config = NETWORK_CONFIG[network];
  const server = new rpc.Server(config.rpcUrl, { allowHttp: false });

  let transaction;
  try {
    transaction = TransactionBuilder.fromXDR(xdr, config.passphrase);
  } catch {
    // Never echo the raw parser error back to the client — it can leak
    // internal library details. Give a plain, actionable message instead.
    throw new SimulationError('Could not parse that as a valid transaction envelope for this network.');
  }

  const [simulationResult, feeStatsResult, limitsResult] = await Promise.allSettled([
    withTimeout(server.simulateTransaction(transaction), RPC_TIMEOUT_MS),
    withTimeout(server.getFeeStats(), RPC_TIMEOUT_MS),
    withTimeout(fetchResourceLimits(server), RPC_TIMEOUT_MS),
  ]);
  if (simulationResult.status === 'rejected') {
    if (simulationResult.reason instanceof SimulationError) {
      if (simulationResult.reason.message === 'The network took too long to respond.') {
        throw new RpcUnavailableError(
          'The RPC endpoint did not respond in time. Please try again shortly.',
          504,
          5,
        );
      }
      throw simulationResult.reason;
    }
    throw mapRpcFailure(simulationResult.reason);
  }
  const response = simulationResult.value;

  if (rpc.Api.isSimulationError(response)) {
    throw new SimulationError(response.error ?? 'Simulation failed for this transaction.');
  }

  if (!/^\d+$/.test(response.minResourceFee)) {
    throw new SimulationError('The network returned an invalid minimum resource fee.');
  }

  const feeEstimateFields: {
    inclusionFeeEstimate?: string;
    totalFeeEstimate?: string;
    feeEstimateError?: string;
  } = {};
  if (feeStatsResult.status === 'rejected') {
    console.error('Could not fetch Soroban inclusion-fee statistics:', feeStatsResult.reason);
    feeEstimateFields.feeEstimateError = FEE_ESTIMATE_UNAVAILABLE;
  } else {
    const feeDistribution = feeStatsResult.value.sorobanInclusionFee;
    const inclusionFeeP50 = feeDistribution?.p50;
    const hasRecentTransactions =
      typeof feeDistribution?.transactionCount === 'string' &&
      /^\d+$/.test(feeDistribution.transactionCount) &&
      BigInt(feeDistribution.transactionCount) > 0n;

    if (hasRecentTransactions && typeof inclusionFeeP50 === 'string' && /^\d+$/.test(inclusionFeeP50)) {
      feeEstimateFields.inclusionFeeEstimate = inclusionFeeP50;
      feeEstimateFields.totalFeeEstimate = (
        BigInt(inclusionFeeP50) + BigInt(response.minResourceFee)
      ).toString();
    } else {
      console.error('Soroban inclusion-fee statistics did not contain a valid recent estimate.');
      feeEstimateFields.feeEstimateError =
        'The network did not provide a usable recent Soroban inclusion-fee estimate; the total fee estimate is omitted.';
    }
  }

  const resources = response.transactionData.build().resources;
  const footprint = resources.footprint;
  const signatureCount =
    transaction.signatures.length +
    ('innerTransaction' in transaction ? transaction.innerTransaction.signatures.length : 0);
  const rawResponse = JSON.parse(
    JSON.stringify({ ...response, transactionData: response.transactionData.build() }),
  ) as unknown;
  const authEntries = response.result?.auth.map((entry) => entry.toJson()) ?? [];
  const authSigners =
    response.result?.auth.map((entry) => {
      const details = inspectAuthEntry(entry);
      return {
        credentialType: details.credentialType,
        authorizingAddress: details.address,
        signers: details.signers.map(({ address, signed }) => ({ address, signed })),
        signatureExpirationLedger: details.signatureExpirationLedger,
      };
    }) ?? [];
  if (limitsResult.status === 'rejected') {
    console.error('Could not load current Soroban resource limits:', limitsResult.reason);
  }

  return {
    minResourceFee: response.minResourceFee,
    latestLedger: response.latestLedger,
    ...feeEstimateFields,
    resourceUsage: {
      cpuInstructions: resources.instructions,
      diskReadBytes: resources.diskReadBytes,
      writeBytes: resources.writeBytes,
    },
    ...(limitsResult.status === 'fulfilled'
      ? { resourceLimits: limitsResult.value }
      : {
          resourceLimitsError:
            'The current network resource limits could not be loaded; budget bars are unavailable.',
        }),
    footprint: {
      readOnly: footprint.readOnly.map((key) => ({ xdr: key.toXdr('base64'), json: key.toJson() })),
      readWrite: footprint.readWrite.map((key) => ({ xdr: key.toXdr('base64'), json: key.toJson() })),
    },
    authEntries,
    authSigners,
    rawResponse,
    signatureCount,
    result:
      'result' in response && response.result
        ? { hasReturnValue: response.result.retval !== undefined }
        : null,
  };
}
