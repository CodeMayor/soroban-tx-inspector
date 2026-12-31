import { NextRequest, NextResponse } from 'next/server';
import { simulateRequestSchema } from '@/lib/validation';
import { simulateTransaction, RpcUnavailableError, SimulationError } from '@/lib/stellar';
import { checkRateLimit, getClientKey } from '@/lib/rateLimit';

export const runtime = 'nodejs';
const MAX_REQUEST_BODY_BYTES = 16 * 1024;

async function readJsonBody(
  req: NextRequest,
): Promise<{ body?: unknown; invalidJson: boolean; tooLarge: boolean }> {
  if (!req.body) {
    return { invalidJson: true, tooLarge: false };
  }

  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    totalBytes += value.byteLength;
    if (totalBytes > MAX_REQUEST_BODY_BYTES) {
      await reader.cancel();
      return { invalidJson: false, tooLarge: true };
    }
    chunks.push(value);
  }

  const body = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    return { body: JSON.parse(new TextDecoder().decode(body)), invalidJson: false, tooLarge: false };
  } catch {
    return { invalidJson: true, tooLarge: false };
  }
}

export async function POST(req: NextRequest) {
  const clientKey = getClientKey(req.headers);
  const rateLimit = checkRateLimit(clientKey);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: 'Too many requests. Please wait a moment and try again.' },
      { status: 429, headers: { 'Retry-After': String(Math.ceil((rateLimit.retryAfterMs ?? 1000) / 1000)) } },
    );
  }

  let requestBody: { body?: unknown; invalidJson: boolean; tooLarge: boolean };
  try {
    requestBody = await readJsonBody(req);
  } catch {
    return NextResponse.json({ error: 'Could not read the request body.' }, { status: 400 });
  }
  if (requestBody.tooLarge) {
    return NextResponse.json({ error: 'Request body is too large.' }, { status: 413 });
  }
  if (requestBody.invalidJson) {
    return NextResponse.json({ error: 'Request body must be valid JSON.' }, { status: 400 });
  }

  const parsed = simulateRequestSchema.safeParse(requestBody.body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid request.' },
      { status: 400 },
    );
  }

  try {
    const result = await simulateTransaction(parsed.data);
    return NextResponse.json({ result });
  } catch (err) {
    if (err instanceof RpcUnavailableError) {
      const headers =
        err.retryAfterSeconds === undefined ? undefined : { 'Retry-After': String(err.retryAfterSeconds) };
      return NextResponse.json({ error: err.message }, { status: err.status, headers });
    }
    if (err instanceof SimulationError) {
      return NextResponse.json({ error: err.message }, { status: 422 });
    }
    // Deliberately generic: never forward raw exception messages/stack
    // traces to the client, since they can leak internal paths or
    // dependency versions useful to an attacker.
    console.error('Unexpected simulation error:', err);
    return NextResponse.json({ error: 'Something went wrong while simulating this transaction.' }, { status: 500 });
  }
}

// Only POST is supported. Explicitly reject other methods rather than
// letting Next.js fall through to a default handler.
export async function GET() {
  return NextResponse.json({ error: 'Method not allowed.' }, { status: 405 });
}
