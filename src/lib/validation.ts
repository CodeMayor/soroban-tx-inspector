import { z } from 'zod';
import { MAX_TRANSACTION_XDR_LENGTH } from './limits';

const XDR_CHARSET = /^[A-Za-z0-9+/=]+$/;

// The SDK validates the XDR structure; this rejects non-base64 input early.
export const transactionXdrSchema = z
  .string()
  .trim()
  .min(4, 'Transaction XDR is required.')
  .max(MAX_TRANSACTION_XDR_LENGTH, `XDR exceeds the ${MAX_TRANSACTION_XDR_LENGTH}-character limit.`)
  .regex(XDR_CHARSET, 'Invalid base64 XDR envelope.');

export const networkSchema = z.enum(['testnet', 'futurenet', 'mainnet']);
export type Network = z.infer<typeof networkSchema>;

export const simulateRequestSchema = z.object({
  xdr: transactionXdrSchema,
  network: networkSchema.default('testnet'),
});

export type SimulateRequest = z.infer<typeof simulateRequestSchema>;
