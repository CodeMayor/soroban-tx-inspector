# Soroban Tx Inspector

Paste a Soroban transaction envelope to see its simulated minimum resource
fee, checked ledger, and return-value status before you sign or submit anything.

## Why

Fees and resource costs on Soroban aren't always obvious from the raw XDR.
This tool calls the network's simulation endpoint and shows the result in
plain terms: minimum resource fee, the ledger it was checked against, and
whether the call returns a value. It's read-only end to end - no keys, no
signing, no submission.

## Quick start

Requires Node.js 20.19 or later.

```bash
npm ci
cp .env.example .env.local
npm run dev
```

In PowerShell, use `Copy-Item .env.example .env.local` instead of `cp`.
The environment file is optional; the app has public testnet and futurenet
RPC defaults.

Visit http://localhost:3000, paste a testnet transaction envelope (base64
XDR), and hit Simulate.

## How it works

```
Browser (React form)
   |  POST /api/simulate { xdr, network }
   v
API route (Next.js server)
   |  1. rate-limit by client IP
   |  2. validate shape/charset with zod
   |  3. parse XDR + call Soroban RPC simulateTransaction
   v
Soroban RPC (public testnet/futurenet endpoint)
```

## Successful simulation

![Successful Testnet simulation showing a 6151-stroop resource fee, latest ledger, and a return value.](./screenshots/simulation-success.png)

## Checks

Run the same checks as CI before opening a PR:

```bash
npm run lint
npm run typecheck
npm run test
npm run audit
npm run build
```

## Security

- **No secret keys, ever.** This tool only reads an existing transaction
  envelope; it never asks for or handles a signing key.
- **No signing or submission.** Only the read-only `simulateTransaction` RPC
  call is used.
- **Input validation.** All input is checked against a strict schema
  (`src/lib/validation.ts`) before touching the SDK or network.
- **Rate limiting.** The API route limits requests per client
  (`src/lib/rateLimit.ts`).
- **Clear simulation errors.** Unexpected errors return a generic message;
  simulation errors from the network are shown as-is.
- **Security headers.** CSP, X-Frame-Options, and related headers are set
  in `next.config.js`.
- **CI-enforced dependency audit.** `npm audit` runs on every push and PR;
  see `.github/workflows/ci.yml`.

See [SECURITY.md](./SECURITY.md) for the full trust model and how to report
a vulnerability.

## Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md) for setup, checks to run before a
PR, and a list of good first issues.

## License

MIT - see [LICENSE](./LICENSE).
