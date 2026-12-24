# AGENTS.md — PullCord Engineering & UI Integration Guide

PullCord is a Soroban + TypeScript protocol for a human/SMB stolen-wallet **freeze card & undo button** on Stellar Testnet (Protocol 30). The single-deploy Next.js 15 web app lives at the repository root (`app/`, `components/`, `lib/`); `apps/api/` and `packages/client/` remain intact for standalone headless/CLI usage.

## Repository map

- `app/`, `components/`, `lib/` — single-deploy Next.js 15 App Router UI + same-origin Node route handlers (`/api/health`, `/api/demo/provision`, `/api/relay/submit`, `/api/vault/[contractId]/state`) using stateless HMAC-SHA256 session tokens.
- `contracts/pullcord_vault/` — core `PullCordVault` contract (`#![no_std]`, `soroban-sdk = "=30.0.0"`) and 11 required Rust tests in `src/test.rs`.
- `contracts/test_usdc/` — tiny self-contained mintable SEP-41-style `tUSDC` token (7 decimals, admin-auth `mint`).
- `packages/client/` — standalone browser-safe TypeScript SDK (`@pullcord/client`) and 14 Vitest tests (imported by `scripts/`).
- `apps/api/` — standalone Fastify sponsor-relayer reference and 12 Vitest tests (imported by `scripts/`).
- `scripts/` — `build.sh`, `gen-vectors.ts`, `deploy-testnet.ts`, `e2e-testnet.ts`.
- `test-vectors/pullcord-vectors.json` — cross-language canonical digest golden vectors (6 actions), asserted by Rust and Vitest.
- `deployments/testnet.json` — committed public deployment metadata and verified E2E tx hashes (no secrets).

## Exact setup

Requirements:
- Rust `>=1.93.0`; add target: `rustup target add wasm32v1-none`
- `stellar-cli >=30.0.1` (provides `stellar contract build`)
- Node.js `>=20` and npm (verified on Node 24 / npm 11)

Install dependencies:
```bash
npm install
```

Build WASMs:
```bash
./scripts/build.sh
# produces target/wasm32v1-none/release/test_usdc.wasm and pullcord_vault.wasm
```

## Environment variables

Copy `.env.example` to `.env` (gitignored; never commit `.env`, never print or log `SPONSOR_SECRET`):

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `8787` | API listen port |
| `HOST` | `0.0.0.0` | API bind host |
| `SOROBAN_RPC_URL` | `https://soroban-testnet.stellar.org` | Soroban RPC endpoint |
| `NETWORK_PASSPHRASE` | `Test SDF Network ; September 2015` | Stellar Testnet passphrase |
| `FRIENDBOT_URL` | `https://friendbot.stellar.org` | Friendbot endpoint |
| `EXPLORER_BASE_URL` | `https://stellar.expert/explorer/testnet` | Stellar Expert explorer base |
| `SPONSOR_SECRET` | empty | Throwaway Ed25519 sponsor/relayer secret (`S...`), funded via Friendbot with max 3 retries/backoff on 429 |
| `TEST_USDC_CONTRACT_ID` | from `deployments/testnet.json` | Optional token contract override |
| `PULLCORD_WASM_HASH` | from `deployments/testnet.json` | Optional PullCord WASM hash override |

The API loads the repo-root `.env` at startup, lazily resolves the sponsor, and returns `503 SponsorNotConfigured` if missing.

## Commands (root Next.js app)

| Command | What it does |
|---|---|
| `npm run dev` | Starts Next.js 15 app + same-origin `/api/*` routes on `http://localhost:3000` |
| `npm run build` | Builds the production Next.js app (`next build`) |
| `npm start` | Runs the production Next.js server (`next start`) |
| `npm run lint` | Runs ESLint across the Next.js app (`eslint .`) |
| `cargo test --workspace` | 11 Rust tests including golden digest vectors |
| `./scripts/build.sh` | `stellar contract build` for both contracts |

Note: `packages/client/` and `apps/api/` are standalone reference packages imported by `scripts/`; they are excluded from root `tsconfig.json` and `eslint.config.mjs` and are not installed by the root Next.js `package.json`.

Note: `cargo` and `stellar` may not be on the default shell `PATH` in fresh environments; `scripts/build.sh` prepends `$HOME/.cargo/bin` and `$HOME/.local/bin`. For direct cargo commands run `source "$HOME/.cargo/env"`.

## Contract notes (`pullcord_vault`)

- **Pinned toolchain:** `soroban-sdk = "=30.0.0"`, target `wasm32v1-none`, `#[contracterror]` for errors, `#[contractevent]` + `.publish(&env)` for events. The dev-only `ml-dsa` crate is used only in Rust tests, never in the contract WASM.
- **Error codes:** `AlreadyInitialized=1`, `HotKeyRevoked=2`, `NotInitialized=3`, `InvalidAmount=4`, `SelfTransfer=5`, `ExceedsFastLane=6`, `PendingNotFound=7`, `AlreadyCancelled=8`, `TimelockNotElapsed=9`, `BadNonce=10`, `DirectAuthForbidden=11`.
- **Entrypoints:**
  - `init(hot_key: BytesN<32>, rescue_pubkey: BytesN<1952>, fast_cap: i128, daily_cap: i128, delay_secs: u64, initial_allowlist: Vec<Address>)` — one-shot; validates `fast_cap >= 0`, `daily_cap >= fast_cap`, `delay_secs >= 10`.
  - `spend_fast(token, to, amount, nonce, hot_sig: BytesN<64>)` — frozen check, amount/self/nonce checks, Ed25519 verify, increments `hot_nonce`, UTC-day `daily_spent` bucket reset, enforces `amount <= fast_cap && daily_spent + amount <= daily_cap` or allowlist + daily cap, transfers directly, publishes `FastSpend`.
  - `queue_transfer(token, to, amount, nonce, hot_sig) -> id` — same hot-key checks; stores `PendingTx` with `execute_after = ledger.timestamp() + delay_secs`, publishes `OutflowQueued`.
  - `settle_queued(id)` — permissionless; rejects frozen/not found/cancelled/settled or before `execute_after`; marks settled, transfers, publishes `OutflowSettled`.
  - `pull_cord(cancel_id: Option<u64>, token, safe_recipient, nonce, ml_dsa_sig: BytesN<3309>)` — works even when already frozen; rejects self recipient and bad nonce; optionally marks pending cancelled; verifies ML-DSA-65 with context `b"pullcord:v1"` and digest message; increments `rescue_nonce`, sets `frozen = true`, sweeps full contract token balance to `safe_recipient`, publishes `CordPulled`.
  - `rotate_hot_key(new_hot_key: BytesN<32>, unfreeze: bool, nonce, ml_dsa_sig)` — ML-DSA only; resets hot nonce, sets `frozen = !unfreeze`, increments rescue nonce, publishes `HotKeyRotated`.
  - `set_allowlist(target, allowed, nonce, ml_dsa_sig)` — ML-DSA only (hot key can never expand its own allowlist).
  - Getters: `get_status() -> VaultStatus`, `get_pending(id) -> Option<PendingTx>`, `get_rescue_pubkey_hash() -> BytesN<32>`, `is_allowed(addr) -> bool`.
  - `__check_auth(...)` — custom account hook; unconditionally rejects external token authorization with `Error::DirectAuthForbidden`. On Testnet the host surfaces this as `Error(Auth, InvalidAction)`; the API maps that path to `DirectAuthForbidden`.
- **Storage/TTL:** persistent entries for config/pending/status/nonces/allowlist/balances with TTL extension; instance storage for token metadata in `test_usdc`. No re-entrancy: internal transfers inside `spend_fast`/`settle_queued`/`pull_cord` call token transfer directly from the contract address, never through self public functions.
- **Canonical digest:** `SHA-256("PULLCORD_V1:" || network_id(32) || contract_id_scval_xdr || len(action_tag) || action_tag || nonce_u64_be || action_fields)`. Action tags: `SPEND_FAST`, `QUEUE_TX`, `PULL_CORD`, `ROTATE_KEY`, `SET_ALLOW`. ML-DSA-65 context is exact ASCII `pullcord:v1`. Fields are big-endian, `Option<u64>` is `0x00` or `0x01 || u64_be`, bool is `0x00`/`0x01`. See `packages/client/src/crypto.ts` and `test-vectors/pullcord-vectors.json`.
- **Events:** Protocol 30 `#[contractevent]` structs `FastSpend`, `OutflowQueued`, `OutflowSettled`, `CordPulled`, `HotKeyRotated`, `AllowlistUpdated` published via `.publish(&env)`.

## `packages/client` contract for the UI engineer

Browser-safe default entry (`@pullcord/client`, built to `dist/`). No DOM/Node-only imports in the default SDK path.

Types:
- `ActionTag`, `DigestParams` / `DigestBase`, `HotKeypair`, `RescueKeypair`, `TxProof` (`{ ok, txHash?, ledger?, explorerUrl?, status?, result?, errorCode?, errorMessage? }`), `RelayArg`, `ProvisionDemoRequest`, `DemoSession`, `PendingTransfer`, `VaultStatus`, `VaultState`, `PullCordClientConfig`, `QueueTransferResult`.
- `DemoSession` includes `demoOnly: true`, contract IDs (`testUsdc`, `pullCordVault`, `safeHavenVault`), old account `{ publicKey, secretKey, initialTusdc }`, `thiefAddress`, `coffeeMerchant`, `hotKeypair`, `rescueKeypair`, `config`, `initialFastSpend`, `txHashes`, `explorerUrls`.

Functions:
- `generateHotKeypair()`, `generateRescueKeypair()`, `rescueKeypairFromSeed(seedHex)`, `computeRescueFingerprint(pubkeyBytes)`, `signHotAction(params, hotKeypair)`, `signRescueAction(params, rescueKeypair)`, `buildDigest(params)`, `buildDigestHex(params)`, amount helpers (`parseTokenAmount`, `formatTokenAmount`, `toRawAmount`), explorer helpers.
- `new PullCordClient({ apiBaseUrl, rpcUrl, networkPassphrase, explorerBaseUrl? })` (also `createPullCordClient`).

Client methods:
- `provisionDemoSession(input?)` → `POST /api/demo/provision`.
- `simulateOldAccountDrain(session, amount)` → builds & signs classic old-account `test_usdc.transfer` XDR via Soroban RPC `prepareTransaction`, submits through `POST /api/relay/submit` as `{ sessionId, signedClassicXdr }`. Sends `amount` in human-readable tUSDC units (e.g. `'4500'`).
- `attemptDirectBypass(session, amount)` → relays `test_usdc.transfer(vault, thief, amount)`; API simulates with a vault auth entry and maps the host rejection to `{ ok:false, errorCode:'DirectAuthForbidden' }`.
- `queueLargeTransfer(session, amount, to?)` → signs hot-key `QUEUE_TX` locally, relays `pullcord_vault.queue_transfer`, returns `QueueTransferResult` (`pendingId`, `executeAfter`, `txHash`, `explorerUrl`, `proof`).
- `pullEmergencyCord(session, pendingId, safeHaven?)` → signs `PULL_CORD` ML-DSA-65 locally, relays `pullcord_vault.pull_cord`, returns proof + swept amount/safe haven.
- `retryStolenKeySpend(session, amount)` → signs hot-key `SPEND_FAST` with stale/frozen state, relays; returns `HotKeyRevoked` proof (simulation failure).
- `getLiveState(contractId, addresses?)` → `GET /api/vault/:contractId/state?addresses=...` returning live `VaultStatus`, balances, pending transfers and ledger timestamp.

## `apps/api` contract for the UI engineer

Base URL default `http://127.0.0.1:8787`; CORS `*`; JSON only.

- `GET /api/health` → `{ ok: true, network: 'testnet', protocolVersion, rpcUrl, contractIds: { testUsdc, pullCordWasmHash } }`.
- `POST /api/demo/provision` — optional body `{ hotPublicKey?, rescuePublicKey?, rescueSeed?, fastCap?, dailyCap?, delaySecs?, initialSpend? }`; strict zod validation. Provisions fresh throwaway old account (XLM + 5,000 tUSDC), thief, Ed25519 hot keypair, ML-DSA-65 rescue keypair, fresh vault with caps `100`/`250` tUSDC and `delaySecs=60` (or supplied), fresh Safe Haven, 5,000 tUSDC into vault, and executes a live `$15` `spend_fast`. Returns `DemoSession` (keys flagged `demoOnly: true`) with tx hashes + explorer URLs.
- `POST /api/relay/submit` — body either:
  - contract call: `{ sessionId?, contractId, fn, args: RelayArg[] }` (whitelisted methods on provisioned vault/token; direct `test_usdc.transfer` is handled as guarded bypass simulation), or
  - signed classic XDR: `{ sessionId?, signedClassicXdr }` (must be single `invokeHostFunction` to `test_usdc.transfer`, inner source must be a provisioned old account and carry its signature; sponsor fee-bumps/submits).
  Returns `TxProof` JSON. Sponsor secret never leaves the server.
- `GET /api/vault/:contractId/state?addresses=G...&addresses=...` (comma-separated) → `{ contractId, network, rpcUrl, ledgerTimestamp, status, balances: Record<address, raw string>, tokenId, pending: [...] }`.
- Rate limits: 240 req/min per IP general (health/state), 40 req/min per IP for provision/relay; HTTP 400 validation/403 whitelist/429 rate limit/502 RPC/503 sponsor-not-configured.
- Errors return `{ ok: false, errorCode, message, issues? }`; proof errors from relay include `{ ok:false, errorCode, errorMessage, status:'SIMULATION_FAILED' }`.

## Integration rules for the UI

- Render only Testnet/test-token/throwaway-demo disclosures; show `demoOnly` clearly.
- Keep rescue ML-DSA-65 signing in the browser/client; send only the signed args through the API.
- Display `TxProof.explorerUrl` for successes and `errorCode`/`errorMessage` for rejected simulations (direct bypass/HotKeyRevoked have no tx hash by design).
- Use `getLiveState` after state-changing calls instead of trusting local optimism; use human-readable decimal amounts for client methods and raw i128 strings for low-level `RelayArg` values.
- Never hardcode a sponsor secret or commit `.env`; `.env`, `target/`, `node_modules/`, and `dist/` are gitignored.
