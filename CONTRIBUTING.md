# Contributing

Thanks for considering a contribution. This project is intentionally small
in scope: a read-only tool that simulates Soroban transactions and shows
their cost. Keeping the trust model simple (no keys, no signing, no
submission) is a feature, not a limitation \u2014 please raise a discussion issue
before adding anything that changes that.

## Getting set up

```bash
git clone https://github.com/<your-org>/soroban-tx-inspector.git
cd soroban-tx-inspector
npm install
cp .env.example .env.local
npm run dev
```

Open http://localhost:3000 and paste a testnet transaction XDR to try it.

## Before opening a PR

```bash
npm run lint
npm run typecheck
npm run test
npm run audit
npm run build
```

All five run in CI, so it's worth checking locally first.

## Good first issues

- Add support for mainnet (read-only fee display only, no submission).
- Show a human-readable summary of what operations a transaction contains.
- Add a "copy as curl" button so people can hit the API directly.
- Write tests for `src/lib/validation.ts` and `src/lib/stellar.ts`.
- Improve mobile layout for the receipt breakdown.

## Reporting bugs vs. security issues

Regular bugs: open a GitHub issue.
Security vulnerabilities: see [SECURITY.md](./SECURITY.md) \u2014 please don't
file those as public issues.
