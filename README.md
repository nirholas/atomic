# atomic

**atomic is a set of Node.js scripts that launch pump.fun coins, collect creator fees, buy tokens and move balances on Solana by sending each multi-step flow as a single Jito bundle, so it lands all-or-nothing.** It is for coin creators and operators who need funds to never rest in a wallet that a sweeper bot is watching. The npm package name is `pump-launch-toolkit`.

```bash
git clone https://github.com/nirholas/atomic.git && cd atomic
npm install
cp .env.example .env           # fill in RPC_URL, FUNDER_SECRET, CREATOR_SECRET, DESTINATION
set -a; source .env; set +a    # the scripts read process.env and do not load .env themselves
npm run sanity                 # read-only pre-flight check, sends no transaction
```

Supported on Node.js 22.20+ and 24.5+ (CI runs Node 22 and 24, `.nvmrc` pins 24; those releases bundle OpenSSL 3.5, which negotiates post-quantum hybrid TLS). Every launch, collect and buy script sends real transactions on Solana mainnet. See [Typical launch flow](#typical-launch-flow) and the [FAQ](#faq).

<p align="center">
  <a href="#license"><img alt="License" src="https://img.shields.io/badge/license-all%20rights%20reserved-14F195?style=flat-square"></a>
  <a href="#setup"><img alt="Node" src="https://img.shields.io/badge/node-22.20%2B%20%7C%2024.5%2B-9945FF?style=flat-square&logo=node.js&logoColor=white"></a>
</p>

<p align="center"><i>Atomic create. Atomic collect. No window for a sweeper bot.</i></p>

---

## Table of contents

- [What this is](#what-this-is)
- [At a glance](#at-a-glance)
- [Layout](#layout)
- [System architecture](#system-architecture)
- [Docs](#docs)
- [Setup](#setup)
- [Scripts](#scripts)
- [Typical launch flow](#typical-launch-flow)
- [Collecting + auto-collecting](#collecting--auto-collecting)
- [Consolidating creator vault, creator wallet, and funder](#consolidating-creator-vault-creator-wallet-and-funder)
- [Sweeper-bot threat model](#sweeper-bot-threat-model)
- [Rewards distribution](#rewards-distribution)
- [Funding-source detection](#funding-source-detection)
- [Environment variables](#environment-variables)
- [Security notes](#security-notes)
- [Architecture: why Jito bundles](#architecture-why-jito-bundles)
- [Shared helpers (`src/lib/`)](#shared-helpers-srclib)
- [Tests](#tests)
- [Glossary](#glossary)
- [Reference docs](#reference-docs)
- [Visual index](#visual-index)
- [Command cheat-sheet](#command-cheat-sheet)
- [FAQ](#faq)
- [License](#license)

## At a glance

|     |     |
| --- | --- |
| **Atomic launch** | funder pays rent + Jito tip in Tx1, creator signs `createV2` in Tx2, so both land or neither does |
| **Atomic collect** | `collectCoinCreatorFee` + drain to safe wallet in one tx, so a leaked creator key can't be swept |
| **MEV-aware** | every multi-step money flow runs inside a Jito bundle, so no searcher can interleave |
| **Tiny surface** | plain CommonJS scripts under [`src/`](src/), TS helpers under [`src/lib/`](src/lib/), read-only CLI tools under [`tools/`](tools/) |
| **Pure env-driven** | every script is configured with environment variables: copy [`.env.example`](.env.example) and go |

<p align="center">
  <img src="docs/assets/jito-bundle-flow.svg" alt="Jito bundle flow: funder + creator combine into one atomic bundle" width="820" />
</p>

## What this is

Atomic scripts for launching, collecting fees from, and trading pump.fun coins. Built around **Jito bundles** for atomicity across multiple txs. Useful when:

- You need the create tx's fee payer to differ from the wallet supplying the SOL (separate funder vs creator)
- The creator wallet has a public/shared private key (e.g. multi-sig setup, or you accept other signers exist) and you want every fee collection to atomically move the SOL to a safe wallet on the same tx
- You want to win the race against MEV/sweeper bots watching specific addresses

> ⚠️ **Secrets handling.** All scripts read keypairs from environment variables (base58) or local JSON files. **Never commit either form.** `.gitignore` excludes `*.json` by default (with allowlist exceptions for `package.json`, `tsconfig.json`, and lockfiles).

## Layout

```
.
├── src/                       Runnable scripts (CommonJS, run via `node src/<name>.js`)
│   ├── fire-jito.js, collect-jito.js, …
│   └── lib/                   Shared helpers (JS and TS) and their vitest tests
│       ├── jito.js            Block Engine bundle submit, tip accounts, confirmation polling
│       ├── transaction.js     version 0 / version 1 transaction builder
│       ├── launch-options.js  HOLDER_REWARD / CASHBACK handling for the launchers
│       ├── creator-fee-sweep.js  sweep_creator_fee instructions for the collect scripts
│       ├── funding-source.ts  detectSeededByPump implementation
│       └── programs.ts        Pump.fun program IDs + fee recipients
├── tools/                     Read-only CLI tools (run via tsx)
│   ├── check-pump-funding.ts  CLI wrapper around detectSeededByPump
│   ├── sanity-check.ts        Pre-flight env / keypair / balance check
│   ├── check-balances.ts      SOL + SPL / Token-2022 balances for a wallet
│   ├── check-bundle-status.ts Query a Jito bundle by UUID
│   ├── check-tip-accounts.ts  Diff live Jito tip accounts against the hardcoded list
│   └── analyze-holders.ts     Holder distribution, concentration, Gini
├── .env.example               Copy to `.env` and fill in
├── package.json               npm scripts cover every runnable file
└── tsconfig.json              Type-checks src/lib/ + tools/
```

## System architecture

How the toolkit hangs together: operator, CLI and env, scripts, shared libs, external services.

<p align="center">
  <img src="docs/assets/architecture.svg" alt="Atomic toolkit architecture: scripts, libs, tools, and external dependencies" width="1040" />
</p>

Every script is a single-shot process: it reads env vars, talks to RPC and Jito, and exits. There is no daemon, no database and no shared lock file. The only persistent state is on-chain (your wallets, your coin, your destination).

## Docs

The pages under [`docs/`](docs/) go deeper than this README:

- [**docs/setup.md**](docs/setup.md) — wallets, funding, RPC choice, Jito tip refresh, troubleshooting.
- [**docs/architecture.md**](docs/architecture.md) — funder vs creator, the 1232-byte tx-size constraint, bundle layouts, sweeper-bot threat model.
- [**docs/recipes.md**](docs/recipes.md) — end-to-end flows: launch + auto-collect, rescue from leaked wallet, USDC distribution, etc.
- [**docs/scripts/**](docs/scripts/) — one reference page per runnable file: env vars, tx layout, signing flow, failure modes.

The [`docs/README.md`](docs/README.md) is the index.

## Setup

```bash
npm install
cp .env.example .env
# fill in .env with your keys and target addresses
set -a; source .env; set +a   # export it into your shell, the scripts do not read .env themselves
npm run sanity                # read-only pre-flight check
```

## Scripts

| Script | npm | Purpose |
|---|---|---|
| `src/metadata.js` | `npm run metadata` | Upload token metadata to pump.fun's IPFS endpoint. Returns a URI to pass to launchers. |
| `src/fire-jito.js` | `npm run launch` | **Launch via Jito bundle.** Two-tx bundle: funder pays rent + tip in Tx1; creator pays own fee in Tx2 (createV2). Solscan "from" on the create = creator. |
| `src/fire-atomic-create.js` | `npm run launch-single` | Single-tx create-only launch. No Jito needed. Fee payer = funder; on-chain creator = creator wallet (signed but not fee payer). |
| `src/collect-jito.js` | `npm run collect` | Atomic creator-fee collection. Single tx: `sweep_creator_fee` for each coin in `MINTS`, pump's `collectCoinCreatorFee`, then drain to `DESTINATION`. No window for a competing collector with the same key. |
| `src/watch-collect.js` | `npm run watch` | Long-running poller that runs `collect-jito.js` whenever the vault accumulates ≥ threshold. |
| `src/consolidate.js` | `npm run consolidate` | One-shot: collect creator vault + drain creator wallet + drain funder, all to `DESTINATION`, in one Jito bundle tx. |
| `src/buy-jito.js` | `npm run buy` | Buy a token via Jupiter aggregator using a Jito bundle. Useful when pump-sdk's buy ix is out of sync with the live program. |
| `src/rescue-tokens.js` | `npm run transfer-tokens` | Atomic SPL/Token-2022 transfer via Jito bundle. Bot can't insert. |
| `src/distribute.js` | `npm run distribute` | Sqrt-weighted USDC rewards distribution to holders. Includes `EMERGENCY` mode for sweeping to a single address. |
| `src/grind.js` | `npm run grind` | JS-based vanity address grinder (slow). `solana-keygen grind` is far faster. |
| `tools/check-pump-funding.ts` | `npm run check-funding -- <wallet>` | Check whether a wallet was seeded by pump.fun (first inbound SOL from a fee recipient or migration authority). |
| `tools/sanity-check.ts` | `npm run sanity` | Read-only pre-flight check. Validates env vars, decodes `FUNDER_SECRET` / `CREATOR_SECRET`, confirms `DESTINATION` parses, pings the RPC, and prints balances. Sends no transaction. |

The remaining files in `tools/` are read-only diagnostics with no npm alias. Run them with `tsx` directly:

```bash
npx tsx tools/check-balances.ts <wallet> [rpcUrl]        # SOL + SPL / Token-2022 balances
npx tsx tools/check-bundle-status.ts <bundleUuid>        # why a Jito bundle did or did not land
npx tsx tools/check-tip-accounts.ts                      # drift between live and hardcoded tip accounts
npx tsx tools/analyze-holders.ts <mint> [rpcUrl]         # holder count, top-N concentration, Gini
```

## Typical launch flow

```bash
# 1. Upload metadata (gets a URI)
NAME="MyCoin" SYMBOL="MEME" IMAGE_PATH=./logo.png \
  npm run metadata
# -> https://ipfs.io/ipfs/<CID>

# 2. Launch via Jito bundle (creator = fee payer of create tx)
URI="https://ipfs.io/ipfs/<CID>" \
NAME=MyCoin SYMBOL=MEME \
FUNDER_SECRET=<base58> \
CREATOR_SECRET=<base58> \
JITO_TIP=0.005 \
  npm run launch
```

## Collecting + auto-collecting

<p align="center">
  <img src="docs/assets/atomic-collect.svg" alt="Atomic collect: vault drains to destination in one tx; sweeper bot is locked out" width="820" />
</p>

```bash
# Manual one-shot
DESTINATION=<your-safe-wallet> \
FUNDER_SECRET=<base58> \
CREATOR_SECRET=<base58> \
MINTS=<mint1>,<mint2> \
  npm run collect

# Long-running watcher (polls every 30s)
DESTINATION=<your-safe-wallet> \
FUNDER_SECRET=<base58> \
CREATOR_SECRET=<base58> \
CREATOR_PUBKEY=<base58-pubkey> \
MINTS=<mint1>,<mint2> \
MIN_COLLECT_SOL=0.05 \
  npm run watch
```

## Consolidating creator vault, creator wallet, and funder

`consolidate.js` builds one transaction, sent to Jito as a single-transaction bundle, that sweeps the creator fees waiting on each coin in `MINTS` into the vault, collects the vault into the creator wallet, then drains the creator wallet and the funder into `DESTINATION` (each keeps a small rent buffer). If any instruction fails, the whole transaction reverts and nothing settles. Use it to close out a coin, or as soon as a creator key may be compromised.

<p align="center">
  <img src="docs/assets/consolidate-flow.svg" alt="Consolidate flow: vault, creator wallet and funder wallet all drain to the destination atomically" width="940" />
</p>

```bash
DESTINATION=<your-safe-wallet> \
FUNDER_SECRET=<base58> \
CREATOR_SECRET=<base58> \
MINTS=<mint1>,<mint2> \
JITO_TIP=0.005 \
  npm run consolidate
```

## Sweeper-bot threat model

Sweeper bots watch leaked or shared keys and pull funds within about a slot of any inbound transfer. A collect, wait, transfer flow loses that race every time. The atomic flow makes the race irrelevant: collect and drain are instructions of one transaction, so the SOL never rests at the leaked key.

<p align="center">
  <img src="docs/assets/threat-model.svg" alt="Side-by-side timeline: a naive two-step collect loses to a sweeper; an atomic single-tx collect leaves the bot empty-handed" width="940" />
</p>

| Threat | Naive flow | Atomic flow |
|---|---|---|
| Leaked creator key | sweeper drains the creator wallet between collect and transfer | SOL never rests in the creator wallet |
| Token-2022 sweep | sweeper moves tokens out of the buyer ATA | `rescue-tokens.js` bundles the SPL transfer atomically |
| Front-run on launch | bot inserts between funding and create | shared-blockhash bundle leaves no slot to insert into |

## Rewards distribution

`distribute.js` sweeps and collects the coin's creator fees, swaps `REWARD_PERCENT` (default 80) of the collected SOL to USDC on Jupiter, and airdrops it to holders weighted by `sqrt(balance)`, which dampens whale dominance without shutting out small holders. The curve, dev and treasury wallets are excluded, and so are holders below `MIN_BPS` of supply (default 10, i.e. 0.1%) and holders without a USDC token account. `DRY_RUN=1` prints the plan without sending anything; `EMERGENCY=1 EMERGENCY_TO=<addr>` skips the holder logic and sweeps all USDC to one address.

<p align="center">
  <img src="docs/assets/distribute-rewards.svg" alt="Sqrt-weighted USDC rewards distribution to holders, with MIN_BPS filter and emergency mode" width="940" />
</p>

```bash
CREATOR_SECRET=<base58> \
MINT=<your-mint> \
REWARD_PERCENT=50 \
MIN_BPS=10 \
DRY_RUN=1 \
  npm run distribute
```

## Funding-source detection

`detectSeededByPump` (in [`src/lib/funding-source.ts`](src/lib/funding-source.ts)) pages a wallet's signatures back to its oldest, finds the first inbound SOL transfer, and checks the sender against the pump.fun fee recipient set and migration authority. Useful for forensics, leak attribution, and sanity-checking a fresh creator wallet.

<p align="center">
  <img src="docs/assets/funding-source-walk.svg" alt="detectSeededByPump signature walk: classify the first inbound funder against the pump.fun fee recipient set" width="940" />
</p>

```bash
npm run check-funding -- <wallet-pubkey> [rpc-url]
# -> Verdict: SEEDED BY PUMP.FUN  /  NOT seeded by pump.fun
# -> First funder, First funding tx, Slot, Signatures seen
```

## Environment variables

Every variable is read from `process.env`; the scripts do not load `.env` themselves. Export them in your shell (`set -a; source .env; set +a`) or pass the file to Node (`node --env-file=.env src/<script>.js`). See [`.env.example`](.env.example) for a copy-paste template and [`docs/setup.md`](docs/setup.md#loading-env) for details.

| Var | Used by | Purpose |
|---|---|---|
| `RPC_URL` | all | Solana RPC endpoint. Public mainnet works; Helius/Triton recommended for production. |
| `FUNDER_SECRET` | most | Base58 secret key of the wallet supplying SOL for rent + tips. |
| `CREATOR_SECRET` | launch / collect | Base58 secret key of the on-chain creator wallet (the address that appears as creator on pump.fun). |
| `CREATOR_KEYPAIR` | `distribute.js` | Alternative to `CREATOR_SECRET` for `distribute.js` only: filesystem path to a Solana CLI keypair JSON. Every other script reads the base58 `*_SECRET` variables only. |
| `DESTINATION` | collect / consolidate / distribute | Safe wallet that drained SOL/tokens settle into. |
| `CREATOR_PUBKEY` | `watch-collect.js` | Public key to poll for accumulated creator-fee vault balance. |
| `MINTS` | collect / consolidate / watch-collect | Comma-separated mints the creator launched. Creator fees the new pump.fun trade instructions left on each coin's curve or pool are swept into the vault in the same tx before the collect. `MINT` works for one coin. |
| `NAME`, `SYMBOL`, `URI` | metadata / launch | Token name, ticker, and metadata URI. |
| `IMAGE_PATH` | `metadata.js` | Local image to upload to pump.fun IPFS. |
| `DEV_BUY_SOL` | `examples/02-launch-with-dev-buy.js` | Dev-buy size in SOL for that example only. `npm run launch` does not read it and does not buy. |
| `JITO_TIP` | Jito-bundle scripts | Tip in SOL paid to the Jito block engine. 0.005 is a sane start; raise to 0.01–0.02 in busy markets. |
| `PRIORITY` | most | Per-CU price in micro-lamports, converted to a total lamport fee at the tx's CU limit. |
| `PRIORITY_FEE_LAMPORTS` | most | Total priority fee in lamports. Overrides `PRIORITY`. This is the unit transaction v1 charges natively. |
| `LOADED_ACCOUNTS_DATA_LIMIT` | most | Byte budget for loaded account data. Measured from chain with headroom when unset. |
| `TRANSACTION_VERSION` | most | `1` (default) for transaction v1, or `0` to fall back to version 0. |
| `TARGET_MINT` | `buy-jito.js` | Mint address of the token to buy. |
| `BUY_SOL` | `buy-jito.js` | SOL amount to spend per buy. |
| `SLIPPAGE_BPS` | `buy-jito.js` | Slippage tolerance in basis points (500 = 5%). |
| `MIN_COLLECT_SOL` | `watch-collect.js` | Vault threshold (SOL) before the poller fires a collect bundle. |
| `MINT`, `REWARD_PERCENT`, `MIN_BPS` | `distribute.js` | Token to distribute USDC rewards for, percentage of collected fees to share, minimum holder share in bps. |

## Security notes

- **Sweeper bots watch public/leaked keys.** SOL or tokens that *rest* in such a wallet for more than a few seconds will be drained. The atomic patterns in this toolkit work around this by ensuring funds never settle there.
- **Token-2022 sweepers exist.** If you buy a token *to* a public/shared wallet, expect the tokens to be moved out by other key-holders within ~3 seconds. Use `rescue-tokens.js` patterns to atomically buy-and-transfer if you need plausible deniability about the buyer wallet.
- **Jito tip auctions.** 0.001 SOL is the floor but rarely lands in busy times. Start at 0.005, bump to 0.01–0.02 if bundles return `Invalid` from Jito.
- **Jito tip account rotation.** The hardcoded list may drift. Fetch `getTipAccounts` from the Jito Block Engine RPC if you hit `"Bundles must write lock at least one tip account"` errors.
- **pump-sdk version drift.** The buy instruction may add required accounts that older SDK versions don't include (e.g. `BuybackFeeRecipient`). When this happens, route buys through Jupiter (`buy-jito.js`) instead.

## Architecture: why Jito bundles

A pump.fun create instruction has many accounts. Under version 0 it sits near the 1232-byte tx size limit; transaction v1 raises that to 4096 bytes, so the squeeze described below is a version 0 constraint. To make the create tx come **from** the creator wallet (so on-chain attribution matches), you'd need to also fund the creator with rent SOL atomically — but that pushes the tx over size.

Jito bundles solve this: two separate txs that share a blockhash and execute atomically (all-or-nothing) on the block engine. No bot can insert between them. This is the basis of `fire-jito.js`, `collect-jito.js`, `consolidate.js`, `buy-jito.js`, and `rescue-tokens.js`.

## Shared helpers ([`src/lib/`](src/lib/))

`src/lib/` holds the code shared by the scripts and [`tools/`](tools/):

| Module | Exports | Purpose |
|---|---|---|
| [`jito.js`](src/lib/jito.js) | `JITO_BUNDLE_URL`, `JITO_TIP_ACCOUNTS`, `randomTipAccount`, `sendBundle`, `waitForSignatures` | Submit base64 bundles to the Jito Block Engine and wait for the signatures to land. |
| [`transaction.js`](src/lib/transaction.js) | `buildSignedTransaction`, `resolveTransactionVersion`, `resolvePriorityFeeLamports`, `parseComputeUnitLimit`, and others | Build and sign version 0 or version 1 transactions (`TRANSACTION_VERSION`), with priority fee and loaded-accounts limits resolved from env. |
| [`launch-options.js`](src/lib/launch-options.js) | `resolveLaunchOptions`, `assertLaunchOptionsAllowed`, `describeFeeRecipient`, `parseBooleanFlag` | Parse `HOLDER_REWARD` and refuse `CASHBACK` before a launch bundle is built. |
| [`creator-fee-sweep.js`](src/lib/creator-fee-sweep.js) | `creatorFeeSweepInstructions`, `readPendingCreatorFees`, `parseMintList`, and others | Build the `sweep_creator_fee` instructions that `MINTS` drives in collect, consolidate and distribute. |
| [`programs.ts`](src/lib/programs.ts) | `PUMPFUN_FEE_ACCOUNT`, `PUMP_FEE_RECIPIENTS`, `PUMP_FEE_RECIPIENT_SET`, `PUMPFUN_MIGRATION_AUTHORITY` | Canonical pump.fun fee and migration account IDs. |
| [`funding-source.ts`](src/lib/funding-source.ts) | `detectSeededByPump`, `FundingSourceResult`, `DetectSeededByPumpOptions` | Walks a wallet's signatures to its oldest tx, finds the first inbound SOL transfer, and returns whether the sender was a known pump.fun address. Used by [`tools/check-pump-funding.ts`](tools/check-pump-funding.ts). |

## Tests

Vitest covers `src/lib/`, including a regression test that the scripts use the global `fetch`:

```bash
npm test               # one-shot
npm run test:watch     # watch mode
npm run typecheck      # tsc --noEmit
```

[`tools/check-pump-funding.ts`](tools/check-pump-funding.ts) can be smoke-tested against a known pump-seeded wallet on mainnet — the verdict should be `SEEDED BY PUMP.FUN` with the first funder being one of the pump fee recipients.

## Glossary

- **Funder** — the wallet that pays rent + Jito tips. Holds the bulk of SOL; signs Tx1 of a launch bundle. Generally a fresh, private key.
- **Creator** — the wallet that appears as the on-chain creator on pump.fun. Signs the `createV2` instruction. May have a public or shared private key (which is the whole reason for the atomic collect pattern).
- **Creator vault** — the PDA where pump.fun accumulates creator fees for a coin. Drained via `collectCoinCreatorFee`.
- **Destination** — the safe wallet that collected SOL/tokens are atomically routed to in the same tx, so no sweeper bot has a window to grab them.
- **Jito bundle** — an ordered group of txs submitted to the Jito Block Engine that execute atomically (all-or-nothing) and that no MEV searcher can interleave between. The basis of every `*-jito.js` script.
- **Jito tip** — SOL paid to a Jito tip account in one of the bundle txs. Acts as an auction bid for inclusion. Floor is 0.001 SOL; in busy windows you need 0.005–0.02 SOL to land.
- **Seeded by pump.fun** — a wallet whose first inbound SOL transfer originated from a pump.fun fee recipient or the migration authority. Detected by `detectSeededByPump` / [`tools/check-pump-funding.ts`](tools/check-pump-funding.ts).

## Reference docs

- [**pump.fun V2 USDC Rollout reference**](./docs/v2-usdc-rollout/README.md) — full engineering reference for the 2026-05-21 V2 USDC quote-mint upgrade: instruction & event discriminators, byte layouts, parsing patterns, migration recipes, per-repo audit, and standalone executor prompts under [`prompts/v2-usdc-rollout/`](./prompts/v2-usdc-rollout/).

## Visual index

| Visual | What it shows |
|---|---|
| ![ATOMIC logo](docs/assets/atomic-logo.svg) | Animated ATOMIC mark — three orbiting electron rings over a Solana-themed nucleus. |
| ![Jito bundle flow](docs/assets/jito-bundle-flow.svg) | Funder + Creator → Jito bundle → on-chain atomic create. Same blockhash, one block engine decision. |
| ![Atomic collect](docs/assets/atomic-collect.svg) | `collectCoinCreatorFee` + drain to destination in a single tx. Sweeper bot is locked out — no slot to insert. |
| ![Consolidate flow](docs/assets/consolidate-flow.svg) | Vault, creator wallet and funder drain to one destination in a single atomic transaction. |
| ![Funding-source walk](docs/assets/funding-source-walk.svg) | `detectSeededByPump` walking signatures back to the first inbound SOL and classifying the sender. |
| ![Rewards distribution](docs/assets/distribute-rewards.svg) | Sqrt-weighted USDC distribution with the `MIN_BPS` filter and `EMERGENCY` mode. |
| ![Threat model](docs/assets/threat-model.svg) | Naive vs atomic timeline of a leaked-key sweep race. |
| ![Architecture](docs/assets/architecture.svg) | Operator, CLI and env, scripts, libs, and external services (RPC, Jito, pump.fun, Jupiter). |

All of them live under [`docs/assets/`](docs/assets/) as standalone animated SVGs, so they render inline on GitHub and can be embedded into other docs or talks.

## Command cheat-sheet

| Goal | Command |
|---|---|
| Upload token metadata | `npm run metadata` |
| Atomic launch (Jito) | `npm run launch` |
| Single-tx launch (no Jito) | `npm run launch-single` |
| One-shot creator-fee collect | `npm run collect` |
| Long-running collect watcher | `npm run watch` |
| Buy via Jupiter inside a bundle | `npm run buy` |
| Atomic SPL/Token-2022 rescue | `npm run transfer-tokens` |
| Drain creator + funder to destination | `npm run consolidate` |
| Sqrt-weighted USDC distribution | `npm run distribute` |
| Check whether a wallet was seeded by pump.fun | `npm run check-funding -- <wallet>` |
| Vanity grinder (slow JS) | `npm run grind` |

See [`Scripts`](#scripts) above for the full description of each command, and [`docs/scripts/`](docs/scripts/) for per-script reference pages (env vars, tx layout, signing flow, failure modes).

## FAQ

### What does atomic do that the regular pump.fun SDK does not?

The SDK builds single transactions. atomic sends multi-step flows (fund then create, sweep then collect then drain, buy then transfer) as one Jito bundle or one transaction, so the steps land together or not at all and a bot cannot insert itself between them. See [`FAQ.md`](FAQ.md) for more.

### Why use Jito bundles instead of just a higher priority fee?

A priority fee only helps one transaction win a place in a block. It does not bind several transactions together, so another transaction can land between them. A Jito bundle runs in order and reverts as a whole. The bundle scripts here (`fire-jito.js`, `consolidate.js`, `buy-jito.js`, `rescue-tokens.js`) submit to the Jito Block Engine. `collect-jito.js` and `consolidate.js` each put the whole flow in one transaction and send it as a single-transaction bundle.

### How do I collect pump.fun creator fees to a safe wallet?

Set `DESTINATION`, `FUNDER_SECRET`, `CREATOR_SECRET` and `MINTS`, then run `npm run collect`. One transaction sweeps the creator fee waiting on each coin in `MINTS` into the creator vault, runs `collectCoinCreatorFee`, and transfers the creator wallet's balance to `DESTINATION`, so the SOL never rests at the creator key. `npm run watch` repeats this whenever the vault passes `MIN_COLLECT_SOL` (default 0.05, polled every `POLL_MS`, default 30000).

### What is the difference between the funder and the creator wallet?

The funder pays rent, priority fees and the Jito tip. The creator is the wallet pump.fun shows as the coin's creator and the one that receives creator fees. They can be the same key or different ones. With different keys, `fire-jito.js` sends the funder's rent transfer and the creator's `createV2` in one bundle (the funder sends `RENT_SOL` to the creator, default 0.035 SOL).

### What Jito tip should I use?

`JITO_TIP` defaults to 0.005 SOL in the launch, collect and consolidate scripts. The Block Engine floor is 0.001 SOL, which rarely lands when blocks are contested. If the bundle comes back `Invalid` or never lands, raise it to 0.01 to 0.02 SOL. See [`docs/operations/jito-tips.md`](docs/operations/jito-tips.md).

### Does `npm run launch` also buy the coin (dev buy)?

No. `fire-jito.js` and `fire-atomic-create.js` only create the coin. The launch-plus-dev-buy bundle is the standalone example [`examples/02-launch-with-dev-buy.js`](examples/02-launch-with-dev-buy.js), which is the only file that reads `DEV_BUY_SOL`.

### What do I do if my creator key leaks?

Run `npm run consolidate` with a fresh `DESTINATION`. It collects the vault and drains the creator wallet and the funder into that address in one transaction, so a sweeper watching the leaked key gets no window. Then follow [`docs/runbooks/leaked-key-response.md`](docs/runbooks/leaked-key-response.md).

### How do I load my `.env` file?

The scripts read `process.env` and do not parse `.env` themselves. Run `set -a; source .env; set +a` in your shell first, or use `node --env-file=.env src/<script>.js` for a direct run.

### Can I use, copy or fork this code?

The [LICENSE](LICENSE) is proprietary and all rights are reserved: use, copying, modification and distribution need the owner's written permission. GitHub does not detect it as an open-source license.

## License

All rights reserved. See [LICENSE](LICENSE).

## Documentation

Full documentation site: **https://nirholas.github.io/atomic/**

- [Getting started](docs/getting-started.md) covers install and first run.
- [Examples](docs/examples.md) has copy-paste snippets.

## Star History

[![Star History Chart](https://api.star-history.com/svg?repos=nirholas/atomic&type=Date)](https://www.star-history.com/#nirholas/atomic&Date)

<!-- three.ws:growth -->
## Support the project

If atomic saves you time, **[star it on GitHub](https://github.com/nirholas/atomic)**. Stars are how other developers and AI agents find the repositories worth trusting, and they cost you one click.

Know someone who would use it? [Post on X](https://twitter.com/intent/tweet?text=atomic%3A%20Atomic%20scripts%20for%20launching%2C%20collecting%20fees%20from%2C%20and%20trading%20pump.fun%20coins&url=https%3A%2F%2Fgithub.com%2Fnirholas%2Fatomic) · [Share on Bluesky](https://bsky.app/intent/compose?text=atomic%3A%20Atomic%20scripts%20for%20launching%2C%20collecting%20fees%20from%2C%20and%20trading%20pump.fun%20coins%20https%3A%2F%2Fgithub.com%2Fnirholas%2Fatomic) · [Share on LinkedIn](https://www.linkedin.com/sharing/share-offsite/?url=https%3A%2F%2Fgithub.com%2Fnirholas%2Fatomic) · [Submit to Hacker News](https://news.ycombinator.com/submitlink?u=https%3A%2F%2Fgithub.com%2Fnirholas%2Fatomic&t=atomic%3A%20Atomic%20scripts%20for%20launching%2C%20collecting%20fees%20from%2C%20and%20trading%20pump.fun%20coins) · [Share on Reddit](https://www.reddit.com/submit?url=https%3A%2F%2Fgithub.com%2Fnirholas%2Fatomic&title=atomic%3A%20Atomic%20scripts%20for%20launching%2C%20collecting%20fees%20from%2C%20and%20trading%20pump.fun%20coins)

## Built for AI agents too

Coding agents and LLM tooling can read this repo directly: [AGENTS.md](./AGENTS.md), [llms.txt](./llms.txt), [llms-full.txt](./llms-full.txt). Point an agent at `https://github.com/nirholas/atomic` and it has the context it needs.

## More from the same author

- [All repositories by nirholas](https://github.com/nirholas/nirholas#readme): the full catalog, grouped by topic
- [three.ws](https://three.ws): the platform for 3D AI agents with Solana wallets, a skill marketplace and x402 payments
- Questions or ideas: [open an issue](https://github.com/nirholas/atomic/issues) or [start a discussion](https://github.com/nirholas/atomic/discussions)

## Contributors

[![Contributors](https://contrib.rocks/image?repo=nirholas/atomic)](https://github.com/nirholas/atomic/graphs/contributors)

<!-- /three.ws:growth -->

<!-- nirholas:watermark -->

---

<p align="center">
  Built by <a href="https://github.com/nirholas"><b>nirholas</b></a> · <a href="https://x.com/nichxbt">@nichxbt</a> · <a href="https://github.com/nirholas">github.com/nirholas</a>
</p>

<!-- /nirholas:watermark -->
