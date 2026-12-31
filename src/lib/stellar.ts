import { rpc, TransactionBuilder, Networks } from '@stellar/stellar-sdk';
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

  const [simulationResult, feeStatsResult] = await Promise.allSettled([
    withTimeout(server.simulateTransaction(transaction), RPC_TIMEOUT_MS),
    withTimeout(server.getFeeStats(), RPC_TIMEOUT_MS),
  ]);
  if (simulationResult.status === 'rejected') {
    throw simulationResult.reason;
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
  const signatureCount =
    transaction.signatures.length +
    ('innerTransaction' in transaction ? transaction.innerTransaction.signatures.length : 0);

  return {
    minResourceFee: response.minResourceFee,
    latestLedger: response.latestLedger,
    ...feeEstimateFields,
    resourceUsage: {
      cpuInstructions: resources.instructions,
      diskReadBytes: resources.diskReadBytes,
      writeBytes: resources.writeBytes,
    },
    signatureCount,
    result:
      'result' in response && response.result
        ? { hasReturnValue: response.result.retval !== undefined }
        : null,
  };
}
