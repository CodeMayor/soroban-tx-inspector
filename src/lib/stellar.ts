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
} as const;

const RPC_TIMEOUT_MS = 10_000;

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

  const response = await withTimeout(server.simulateTransaction(transaction), RPC_TIMEOUT_MS);

  if (rpc.Api.isSimulationError(response)) {
    throw new SimulationError(response.error ?? 'Simulation failed for this transaction.');
  }

  return {
    minResourceFee: response.minResourceFee,
    latestLedger: response.latestLedger,
    cost: 'cost' in response ? response.cost : undefined,
    result:
      'result' in response && response.result
        ? { hasReturnValue: response.result.retval !== undefined }
        : null,
  };
}
