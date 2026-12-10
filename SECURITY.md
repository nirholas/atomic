# Security

Every script in [`src/`](src/) handles raw Solana private keys. Mishandling them will lose funds. Read this before running anything.

## Keypair files are private keys

A Solana keypair JSON (`funder.json`, `mint.json`, etc.) is the **full secret** — anyone with the file controls the wallet. Treat these files exactly like a `.env` containing a base58 secret.

- `*.json` is in [`.gitignore`](.gitignore) by default. The allowlist covers `package.json`, `package-lock.json`, and `tsconfig*.json` only.
- Never paste a base58 secret into a chat, issue, PR, log, or screenshot. GitHub secret scanning catches some patterns, but key-array JSON and base58 secrets are not always detected.
- Keep keypair files outside the repo when possible (e.g. `~/.config/solana/`) and convert to base58 into an environment variable only for the command that needs it (`distribute.js` also takes `CREATOR_KEYPAIR=/abs/path` directly) rather than dropping them in the working tree.

## If a key is leaked

Assume the wallet is compromised from the moment the key hits any external system (chat, GitHub history, a CI log, a paste site). GitHub history is permanent even after force-push or repo delete — caches and forks exist.

1. **Move funds immediately** from the compromised wallet to a fresh one. Sweeper bots watch leaked-key patterns and drain within seconds of the key going public. [`src/rescue-tokens.js`](src/rescue-tokens.js) is built for this case — it pairs the rescue with a Jito bundle so a bot can't insert between draining SPL/Token-2022 balances.
2. **Rotate** any PATs, RPC keys, or other API credentials that were exposed in the same blast radius.
3. **Burn the wallet.** Do not reuse it, even after sweeping — sweepers will re-drain any incoming funds.

## Why the atomic patterns matter

The whole point of bundling collect + drain ([`src/collect-jito.js`](src/collect-jito.js)), buy + transfer ([`src/rescue-tokens.js`](src/rescue-tokens.js)), and consolidate ([`src/consolidate.js`](src/consolidate.js)) in single Jito-bundled transactions is so that **funds never rest in a wallet a sweeper bot is watching**. If you replace any of these flows with multi-tx sequences, you're racing the sweeper — and they're faster.

## Reporting issues

Email security issues privately to the repo owner via the GitHub profile contact — do not open public issues for vulnerabilities in the launch flow itself.

<!-- pq-crypto:start -->
## Cryptography and post-quantum readiness

Reviewed 2026-12-10 against NIST FIPS 203 (ML-KEM), FIPS 204 (ML-DSA) and FIPS 205 (SLH-DSA), NIST IR 8547 and NSA CNSA 2.0.

| Area | What this repository uses | Quantum status |
|---|---|---|
| Transport (Node.js) | TLS comes from the OpenSSL bundled with Node. Run it on Node 24 LTS, or Node 22.20 or later. | Node 22.20+ and 24.5+ bundle OpenSSL 3.5, which offers the hybrid X25519MLKEM768 key exchange (X25519 plus ML-KEM-768, FIPS 203) by default. Node 18 and 20 are end of life and bundle OpenSSL 3.0, which cannot negotiate it. |
| Solana keys | Solana accounts and transactions are signed with Ed25519. | Quantum-vulnerable. NIST IR 8547 deprecates EdDSA after 2030 and disallows it after 2035. Account keys can only move to a post-quantum scheme through a Solana protocol change; this repository will follow one when it ships. |

Dates that apply: NIST IR 8547 (final, October 2026) deprecates quantum-vulnerable signatures and key establishment (RSA, ECDSA, EdDSA, ECDH) after 2030 and disallows them after 2035, and disallows 112-bit symmetric ciphers in 2030. CNSA 2.0 requires quantum-resistant algorithms in new US National Security System acquisitions from 2027-01-01. AES-256 and SHA-256 or stronger keep their security margin against quantum search.

Report a weakness in this section the same way as any other vulnerability. To re-run the scan: `node scripts/pq-scan.mjs <path-to-this-repo>` from [nirholas/three.ws](https://github.com/nirholas/three.ws).
<!-- pq-crypto:end -->
