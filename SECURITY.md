# Security Policy

## Scope and trust model

This tool is read-only by design:

- It never asks for, stores, or transmits a secret key.
- It never signs or submits a transaction - it only calls the network's
  `simulateTransaction`, `getFeeStats`, and `getLedgerEntries` RPC methods.
- All input from the browser (transaction XDR, network selection) is
  validated server-side with a strict schema before it reaches the Stellar
  SDK or any network call. See `src/lib/validation.ts`.
- API responses never forward raw exception messages or stack traces to the
  client. See `src/app/api/simulate/route.ts`.
- Transaction XDR is sent to this app and forwarded to the selected Soroban
  RPC provider. The provider can see the XDR and the app server's request
  metadata; it does not receive the browser's IP address from this server-side
  request. Do not paste transaction data you are not comfortable sharing with
  the selected provider.
- User-provided custom RPC URLs are not enabled. The app uses configured
  public network endpoints.
- The browser's recent-history feature stores only a SHA-256 hash and a short
  XDR snippet for the last five successful simulations in local storage; it
  does not persist full transaction envelopes.
- API request bodies are capped at 16 KiB before JSON parsing, and transaction
  XDR is separately capped at 15,000 characters before SDK parsing.

If a future contribution adds signing, submission, or any handling of secret
keys, that is a new trust boundary and should get its own security review
before merging - not be added incrementally to this read-only tool.

## Reporting a vulnerability

Please do not open a public GitHub issue for security vulnerabilities.
Instead, use GitHub's private vulnerability reporting
(Security tab > "Report a vulnerability") on this repository, or email the
maintainer directly (see the repository's contact info). Include:

- A description of the issue and its potential impact
- Steps to reproduce
- Any relevant logs or screenshots

We'll acknowledge reports within a few days and keep you updated as we work
on a fix.

## Dependency hygiene

- CI runs `npm audit --audit-level=moderate` on every push and pull request;
  a moderate-or-higher vulnerability fails the build.
- Dependency versions are pinned in `package.json` rather than left on
  open ranges, so upgrades are a deliberate choice, not a silent surprise.
