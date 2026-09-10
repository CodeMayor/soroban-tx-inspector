import { NextRequest, NextResponse } from 'next/server';
import { simulateRequestSchema } from '@/lib/validation';
import { simulateTransaction, SimulationError } from '@/lib/stellar';
import { checkRateLimit, getClientKey } from '@/lib/rateLimit';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const clientKey = getClientKey(req.headers);
  const rateLimit = checkRateLimit(clientKey);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: 'Too many requests. Please wait a moment and try again.' },
      { status: 429, headers: { 'Retry-After': String(Math.ceil((rateLimit.retryAfterMs ?? 1000) / 1000)) } },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Request body must be valid JSON.' }, { status: 400 });
  }

  const parsed = simulateRequestSchema.safeParse(body);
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
