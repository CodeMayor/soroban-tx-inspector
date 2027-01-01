import {
  Address,
  FeeBumpTransaction,
  Networks,
  scValToNative,
  TransactionBuilder,
} from '@stellar/stellar-sdk';
import type { Network } from './validation';

const NETWORK_PASSPHRASES: Record<Network, string> = {
  testnet: Networks.TESTNET,
  futurenet: Networks.FUTURENET,
  mainnet: Networks.PUBLIC,
};

export type DecodedArgument = {
  name: string;
  value: string;
};

export type DecodedOperation = {
  operationType: string;
  contractId?: string;
  functionName?: string;
  args?: DecodedArgument[];
};

export type DecodedEnvelope = {
  envelopeType: 'Standard Tx' | 'Fee-Bump';
  sourceAccount: string;
  sequenceNumber: string;
  signatureCount: number;
  operations: DecodedOperation[];
};

function formatArgument(value: unknown): string {
  if (typeof value === 'bigint' || typeof value === 'string' || typeof value === 'number') {
    return String(value);
  }
  if (typeof value === 'boolean' || value === null) {
    return String(value);
  }
  if (value instanceof Uint8Array) {
    return `0x${Array.from(value, (byte) => byte.toString(16).padStart(2, '0')).join('')}`;
  }
  if (Array.isArray(value)) {
    return JSON.stringify(value, (_, nestedValue: unknown) =>
      typeof nestedValue === 'bigint' ? nestedValue.toString() : nestedValue,
    );
  }
  if (value instanceof Map) {
    return JSON.stringify(Object.fromEntries(value), (_, nestedValue: unknown) =>
      typeof nestedValue === 'bigint' ? nestedValue.toString() : nestedValue,
    );
  }
  if (typeof value === 'object' && value !== null) {
    const printable = value.toString();
    if (printable !== '[object Object]') {
      return printable;
    }
  }

  return JSON.stringify(value, (_, nestedValue: unknown) =>
    typeof nestedValue === 'bigint' ? nestedValue.toString() : nestedValue,
  );
}

export function decodeEnvelope(xdr: string, network: Network): DecodedEnvelope {
  const parsed = TransactionBuilder.fromXDR(xdr, NETWORK_PASSPHRASES[network]);
  const isFeeBump = parsed instanceof FeeBumpTransaction;
  // Operations and sequence are on the inner transaction; fee-bump signatures are on the wrapper.
  const transaction = isFeeBump ? parsed.innerTransaction : parsed;
  const signatureCount =
    parsed.signatures.length + (isFeeBump ? parsed.innerTransaction.signatures.length : 0);

  return {
    envelopeType: isFeeBump ? 'Fee-Bump' : 'Standard Tx',
    sourceAccount: transaction.source,
    sequenceNumber: transaction.sequence,
    signatureCount,
    operations: transaction.operations.map((operation) => {
      if (operation.type !== 'invokeHostFunction' || operation.func.type !== 'hostFunctionTypeInvokeContract') {
        return { operationType: operation.type };
      }

      const invoke = operation.func.invokeContract;
      const functionName = invoke.functionName.toString();
      const argumentNames =
        functionName === 'transfer' && invoke.args.length === 3
          ? ['from', 'to', 'amount']
          : invoke.args.map((_, index) => `Argument ${index + 1}`);

      return {
        operationType: operation.type,
        contractId: Address.fromScAddress(invoke.contractAddress).toString(),
        functionName,
        args: invoke.args.map((argument, index) => ({
          name: argumentNames[index] ?? `Argument ${index + 1}`,
          value: formatArgument(scValToNative(argument)),
        })),
      };
    }),
  };
}
