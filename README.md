# Soroban Tx Inspector

Paste a Soroban transaction envelope to decode its operations locally and
inspect simulated fees, current resource budgets, ledger footprint, required
authorization, and return-value status before you sign or submit anything.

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
The environment file is optional; the app has public testnet, futurenet, and
mainnet RPC defaults.

Visit http://localhost:3000, choose a network, paste a transaction envelope
(base64 XDR), and hit Simulate. Use **Try a sample Testnet XDR** to load a
working example.

## How it works

```
Browser (React form)
   |  POST /api/simulate { xdr, network }
   v
API route (Next.js server)
   |  1. rate-limit by client IP
   |  2. validate shape/charset with zod
   |  3. decode XDR locally; call simulateTransaction, getFeeStats,
   |     and getLedgerEntries for current protocol resource limits
   v
Soroban RPC (public testnet/futurenet/mainnet endpoint)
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
  `getFeeStats`, and `getLedgerEntries` RPC calls are used.
- **Local transaction preview.** The envelope is decoded in the browser before
  simulation; this does not sign or submit it.
- **RPC privacy.** The XDR is sent to this app and forwarded to the selected
  network's Soroban RPC provider. That provider sees the XDR and the app
  server's request metadata, not your browser IP.
- **Custom RPC URLs.** User-entered RPC endpoints are not enabled; the app
  uses its configured public endpoints.
- **Local history.** The last five successful simulations store only a
  SHA-256 hash and short XDR snippet in browser local storage, not the full
  envelope.
- **Fee estimate.** The estimated total combines the simulated minimum
  resource fee with the recent median Soroban inclusion fee; actual fees can
  vary with network conditions.
- **Resource reporting.** CPU instruction and ledger disk-read/write budgets
  are compared with the selected network's current per-transaction protocol
  limits. Stellar RPC does not report VM memory usage.
- **Diagnostics.** Read-only and read-write footprint keys, authorization
  signers, and the parsed raw simulation response are available in separate
  inspector tabs.
- **Input validation.** All input is checked against a strict schema
  (`src/lib/validation.ts`) before touching the SDK or network.
- **Rate limiting.** The API route limits requests per client
  (`src/lib/rateLimit.ts`).
- **Clear simulation errors.** Unexpected errors return a generic message;
  simulation errors from the network are shown as-is.
- **Security headers.** A nonce-based CSP is set in `src/proxy.ts`;
  X-Frame-Options and related headers are set in `next.config.js`.
- **CI-enforced dependency audit.** `npm audit` runs on every push and PR;
  see `.github/workflows/ci.yml`.

See [SECURITY.md](./SECURITY.md) for the full trust model and how to report
a vulnerability.

## Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md) for setup, checks to run before a
PR, and a list of good first issues.

## License

MIT - see [LICENSE](./LICENSE).
