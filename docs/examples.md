# atomic examples

The [`examples/`](https://github.com/nirholas/atomic/tree/main/examples) folder holds eight short, self-contained scripts. Each reads its settings from environment variables and sends real transactions on Solana mainnet, so run them against a throwaway wallet.

| File | Demonstrates |
|---|---|
| `01-basic-launch.js` | Minimal `fire-jito` launch with a single wallet (funder is the creator). |
| `02-launch-with-dev-buy.js` | Launch plus an atomic dev buy in one bundle. The only file that reads `DEV_BUY_SOL`. |
| `03-collect-and-drain.js` | One-shot atomic creator-fee collect and drain to a safe wallet. |
| `04-consolidate-three-wallets.js` | Drain the creator vault, the creator wallet and the funder to one destination. |
| `05-buy-via-jupiter.js` | Buy a token through Jupiter inside a Jito bundle. |
| `06-rescue-token2022.js` | Move a Token-2022 balance out of a leaked-key wallet atomically. |
| `07-distribute-sqrt-weighted.js` | Distribute USDC to holders with sqrt-weighted shares. |
| `08-watch-collect-alerts.js` | Long-running collect watcher that posts a Telegram alert on each run. |

Run one from the repository root:

```bash
cp .env.example .env
# edit .env, then:
node --env-file=.env examples/01-basic-launch.js
```

## Read-only tools

These make no transaction. Run them with `tsx`:

```bash
npm run sanity                                           # env, keys, RPC and balance pre-flight
npm run check-funding -- <wallet> [rpcUrl]               # was this wallet seeded by pump.fun?
npx tsx tools/check-balances.ts <wallet> [rpcUrl]        # SOL + SPL / Token-2022 balances
npx tsx tools/check-bundle-status.ts <bundleUuid>        # why a Jito bundle did or did not land
npx tsx tools/check-tip-accounts.ts                      # drift between live and hardcoded tip accounts
npx tsx tools/analyze-holders.ts <mint> [rpcUrl]         # holder count, top-N concentration, Gini
```
