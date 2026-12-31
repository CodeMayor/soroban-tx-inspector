import { z } from 'zod';

/**
 * All input from the browser is untrusted. We validate shape and rough
 * character-set *before* handing anything to the Stellar SDK, so malformed
 * or oversized input fails fast with a clear error instead of reaching
 * network calls or SDK parsing code.
 */

// Base64-encoded XDR envelopes only contain these characters. This is not a
// full correctness check (the SDK still does real parsing/verification) —
// it's a cheap first filter against garbage/oversized payloads.
const XDR_CHARSET = /^[A-Za-z0-9+/=]+$/;

// A raw signed/unsigned transaction envelope, base64 XDR.
// 15,000 chars is generous headroom over any realistic Soroban tx size and
// caps the payload we'll ever pass into XDR parsing.
export const transactionXdrSchema = z
  .string()
  .trim()
  .min(4, 'Transaction XDR is required.')
  .max(15_000, 'That XDR is too long to be a single transaction envelope.')
  .regex(XDR_CHARSET, 'That doesn\u2019t look like base64-encoded XDR.');

// Stellar public keys (G...) and contract IDs (C...) are 56-character
// base32 strings (StrKey encoding).
const STRKEY_PATTERN = /^[GC][A-Z2-7]{55}$/;

export const strKeySchema = z
  .string()
  .trim()
  .toUpperCase()
  .refine((val) => STRKEY_PATTERN.test(val), {
    message: 'Expected a 56-character Stellar address (starts with G or C).',
  });

export const networkSchema = z.enum(['testnet', 'futurenet', 'mainnet']);
export type Network = z.infer<typeof networkSchema>;

export const simulateRequestSchema = z.object({
  xdr: transactionXdrSchema,
  network: networkSchema.default('testnet'),
});

export type SimulateRequest = z.infer<typeof simulateRequestSchema>;
