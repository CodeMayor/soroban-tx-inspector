# Security Policy

## Privacy and limits

- The app never requests keys, signs transactions, or submits them.
- The browser decodes XDR locally. The app validates it, then forwards it to
  the selected public Soroban RPC endpoint.
- The RPC provider sees the XDR and server request metadata, not the browser IP.
- Do not submit XDR you do not want the selected provider to see.
- Request bodies are capped at 16 KiB; transaction XDR is capped at 15,000 characters.
- Recent history stores only hashes and short snippets in browser local storage, never full envelopes.
- Custom RPC URLs are disabled. Unexpected server errors are logged, but raw exception details are not returned to clients.

## Reporting a vulnerability

Do not open a public issue. Use GitHub's private vulnerability reporting under the repository's Security tab, or contact the maintainer directly.

Include the impact, reproduction steps, and relevant logs or screenshots. We aim to acknowledge reports within a few days.

## Dependencies

CI runs `npm audit --audit-level=moderate` on pushes and pull requests. Dependency updates are reviewed and pinned in `package.json`.
