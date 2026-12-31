import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { checkRateLimit } from '@/lib/rateLimit';
import { RpcUnavailableError, SimulationError, simulateTransaction } from '@/lib/stellar';

vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit: vi.fn(() => ({ allowed: true })),
  getClientKey: vi.fn(() => 'test-client'),
}));

vi.mock('@/lib/stellar', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/stellar')>();
  return { ...actual, simulateTransaction: vi.fn() };
});

import { GET, POST } from './route';

function makeRequest(body: string, contentType = 'application/json') {
  return new NextRequest('http://localhost/api/simulate', {
    method: 'POST',
    headers: { 'content-type': contentType },
    body,
  });
}

describe('/api/simulate', () => {
  beforeEach(() => {
    vi.mocked(checkRateLimit).mockReturnValue({ allowed: true });
    vi.mocked(simulateTransaction).mockReset();
  });

  it('returns successful simulation data and applies the request defaults', async () => {
    const result = {
      minResourceFee: '6151',
      inclusionFeeEstimate: '100',
      totalFeeEstimate: '6251',
      latestLedger: 123,
      resourceUsage: { cpuInstructions: 42, diskReadBytes: 512, writeBytes: 64 },
      resourceLimits: { cpuInstructions: '400000000', diskReadBytes: 200_000, writeBytes: 132_096 },
      footprint: { readOnly: [], readWrite: [] },
      authEntries: [],
      authSigners: [],
      rawResponse: {},
      signatureCount: 0,
      result: { hasReturnValue: true },
    };
    vi.mocked(simulateTransaction).mockResolvedValue(result);

    const response = await POST(makeRequest(JSON.stringify({ xdr: ' AAAA ' })));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ result });
    expect(simulateTransaction).toHaveBeenCalledWith({ xdr: 'AAAA', network: 'testnet' });
  });

  it('rejects malformed JSON and invalid request bodies before simulation', async () => {
    const malformedResponse = await POST(makeRequest('{'));
    const invalidResponse = await POST(makeRequest(JSON.stringify({ xdr: 'bad!' })));

    expect(malformedResponse.status).toBe(400);
    expect(await malformedResponse.json()).toEqual({ error: 'Request body must be valid JSON.' });
    expect(invalidResponse.status).toBe(400);
    expect(simulateTransaction).not.toHaveBeenCalled();
  });

  it('rejects request bodies larger than the parsing limit', async () => {
    const response = await POST(makeRequest(JSON.stringify({ xdr: 'A'.repeat(17_000) })));

    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ error: 'Request body is too large.' });
    expect(simulateTransaction).not.toHaveBeenCalled();
  });

  it('returns 429 with a retry delay when rate limited', async () => {
    vi.mocked(checkRateLimit).mockReturnValue({ allowed: false, retryAfterMs: 2500 });

    const response = await POST(makeRequest(JSON.stringify({ xdr: 'AAAA' })));

    expect(response.status).toBe(429);
    expect(response.headers.get('Retry-After')).toBe('3');
    expect(simulateTransaction).not.toHaveBeenCalled();
  });

  it('maps known simulation errors to 422 and unexpected errors to a generic 500', async () => {
    vi.mocked(simulateTransaction).mockRejectedValueOnce(new SimulationError('Simulation failed.'));
    const expectedFailure = await POST(makeRequest(JSON.stringify({ xdr: 'AAAA' })));
    vi.mocked(simulateTransaction).mockRejectedValueOnce(new Error('private internal details'));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const unexpectedFailure = await POST(makeRequest(JSON.stringify({ xdr: 'AAAA' })));

    expect(expectedFailure.status).toBe(422);
    expect(await expectedFailure.json()).toEqual({ error: 'Simulation failed.' });
    expect(unexpectedFailure.status).toBe(500);
    expect(await unexpectedFailure.json()).toEqual({
      error: 'Something went wrong while simulating this transaction.',
    });
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });

  it('returns retry guidance when the upstream RPC is unavailable', async () => {
    vi.mocked(simulateTransaction).mockRejectedValue(
      new RpcUnavailableError(
        'The RPC endpoint is temporarily rate-limited. Please try again shortly.',
        503,
        12,
      ),
    );

    const response = await POST(makeRequest(JSON.stringify({ xdr: 'AAAA' })));

    expect(response.status).toBe(503);
    expect(response.headers.get('Retry-After')).toBe('12');
    expect(await response.json()).toEqual({
      error: 'The RPC endpoint is temporarily rate-limited. Please try again shortly.',
    });
  });

  it('rejects unsupported methods', async () => {
    const response = await GET();

    expect(response.status).toBe(405);
    expect(await response.json()).toEqual({ error: 'Method not allowed.' });
  });
});
