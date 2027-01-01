# Soroban Tx Inspector

## What it does

Soroban Tx Inspector decodes a transaction envelope locally and simulates it
on Testnet, Futurenet, or Mainnet. It reports estimated fees, resource budgets,
ledger footprint, authorization, and return status without handling keys,
signing, or submitting transactions.

## Local setup

Requires Node.js 20.19 or later.

```bash
npm ci
cp .env.example .env.local
npm run dev
```

In PowerShell, use `Copy-Item .env.example .env.local`. The environment file
is optional; public RPC endpoints are configured by default.
Open `http://localhost:3000`, paste an XDR or load the sample, choose a
network, and simulate.

## Privacy & limits

- The browser decodes XDR locally. Simulation requests pass through this app
  to the selected public Soroban RPC provider.
- The provider receives the XDR and server request metadata, not the browser IP.
- XDR is limited to 15,000 characters; request bodies are limited to 16 KiB.
- Local history keeps up to five hashes and short XDR snippets. It does not save full envelopes.
- User-entered RPC URLs are disabled.
- Fee totals use the minimum resource fee and recent P50 inclusion fee.
  Resource bars use current network limits.
- Network simulation errors are shown; unexpected server errors return a
  generic message.
- RPC calls are read-only: `simulateTransaction`, `getFeeStats`, and `getLedgerEntries`.

## Successful simulation

![Successful Testnet simulation showing a 6151-stroop resource fee, latest ledger, and a return value.](./screenshots/simulation-success.png)

## Checks

```bash
npm run lint
npm run typecheck
npm run test
npm run audit
npm run build
```

## Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md) for setup and contribution guidance.

## Security

See [SECURITY.md](./SECURITY.md) for the trust model and vulnerability reporting.

## License

MIT. See [LICENSE](./LICENSE).
