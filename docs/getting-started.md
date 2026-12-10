# Getting started with atomic

atomic is a set of Node.js scripts that launch pump.fun coins, collect creator fees, buy tokens and move balances on Solana by sending each multi-step flow as a single Jito bundle. Every launch, collect and buy script sends real transactions on Solana mainnet, so start with a throwaway wallet.

## Install

Node.js 22.20+ or 24.5+ is the supported range (CI runs Node 22 and 24).

```bash
git clone https://github.com/nirholas/atomic.git
cd atomic
npm install
cp .env.example .env
```

## Configure

Fill in `.env` with `RPC_URL`, `FUNDER_SECRET`, `CREATOR_SECRET` (base58 secret keys) and `DESTINATION` (a safe wallet that receives collected SOL). The scripts read `process.env` and do not parse `.env` themselves, so export it into your shell first:

```bash
set -a; source .env; set +a
```

## Check the setup

```bash
npm run sanity
```

`npm run sanity` is read-only. It decodes the keys, parses `DESTINATION`, pings the RPC and prints balances. It sends no transaction.

## First flows

```bash
# Upload token metadata to pump.fun IPFS, prints the metadata URI
NAME="MyCoin" SYMBOL="MEME" IMAGE_PATH=./logo.png npm run metadata

# Launch through a two-transaction Jito bundle
URI="https://ipfs.io/ipfs/<CID>" NAME=MyCoin SYMBOL=MEME JITO_TIP=0.005 npm run launch

# Collect creator fees for the coins in MINTS and drain them to DESTINATION in one transaction
MINTS=<mint1>,<mint2> npm run collect
```

## Run the tests

```bash
npm test
npm run typecheck
```

## Next steps

- [Examples](./examples.md) lists the runnable files under `examples/`.
- The [README](https://github.com/nirholas/atomic#readme) documents every script, environment variable and flow.
- [`setup.md`](./setup.md) covers wallets, funding, RPC choice and Jito tips in depth.
- Found a problem? [Open an issue](https://github.com/nirholas/atomic/issues).
