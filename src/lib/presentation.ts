const STROOPS_PER_XLM = 10_000_000n;

export function formatStroopsAsXlm(stroops: string): string {
  if (!/^\d+$/.test(stroops)) {
    throw new RangeError('Stroop amount must be a non-negative integer.');
  }

  const amount = BigInt(stroops);
  const whole = amount / STROOPS_PER_XLM;
  const fraction = (amount % STROOPS_PER_XLM).toString().padStart(7, '0').replace(/0+$/, '');

  return fraction ? `${whole}.${fraction}` : whole.toString();
}

export function formatFee(stroops: string): string {
  return `${stroops} stroops (${formatStroopsAsXlm(stroops)} XLM)`;
}

export function getSimulationErrorHint(error: string): string | null {
  if (error.includes('Error(Storage, MissingValue)')) {
    return 'A contract or ledger entry may be missing on this network. Check the selected network and whether the contract state exists there.';
  }

  if (error.includes('Error(Contract, #10)')) {
    return 'If this is a Stellar Asset Contract, error #10 is a balance error; check that the account has enough of the token.';
  }

  return null;
}
