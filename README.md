# PullCord

**A freeze card and undo button for stolen Stellar wallets.**

**Live demo:** [https://pullcord-bay.vercel.app](https://pullcord-bay.vercel.app)

PullCord is a Protocol 30 (Soroban) smart-wallet pattern for people and small businesses. It splits everyday spending from large outflows: a bounded Ed25519 **hot key** pays for small daily purchases instantly, large transfers are forced into a **cancellable holding lane**, and an offline **post-quantum ML-DSA-65 rescue key** can pull the emergency cord to atomically cancel a queued theft, freeze the compromised hot key, and sweep 100% of the token balance to a clean Safe Haven contract — with fees paid by a third-party sponsor so a drained XLM balance cannot block the rescue.

> This repository ships the full **single-deploy Next.js 15 web app** at the root (`app/`, `components/`, `lib/`) alongside the Soroban contracts (`contracts/`), standalone TypeScript SDK (`packages/client/`), standalone Fastify relayer (`apps/api/`), deployment/E2E scripts (`scripts/`), cross-language golden vectors (`test-vectors/`), and verified Testnet proofs (`deployments/testnet.json`).

---

## The problem

When a Stellar wallet's signing key is stolen, the attacker gets everything and the victim gets nothing:

- There is no built-in way to put a spending cap on the hot key that is actually used day to day.
- A classic account has no holding period or undo button for a large suspicious transfer.
- Emergency recovery tools usually require the same XLM balance the attacker just emptied (gas starvation), or trust a central server with the keys.
- Even if a wallet can freeze itself, stolen funds may already have left; without an atomic cancel/freeze/sweep, the race is lost.

PullCord fixes that with three composable guarantees enforced on-chain:

1. **Fast lane** — day-to-day purchases up to `fast_cap` (and a rolling `daily_cap`) settle instantly with an Ed25519 hot key.
2. **Holding lane** — anything larger must go through `queue_transfer`, which waits `delay_secs` before it can be settled. The hot key can *request* an outflow, but it cannot make it exit immediately.
3. **Emergency cord** — `pull_cord` verifies an ML-DSA-65 signature against the offline rescue key natively with Protocol 30 host crypto, then in one atomic transaction cancels the queued transfer, permanently freezes the hot key (also stopping late arrivals), and sweeps the token balance to a clean Safe Haven contract. Anyone can pay the outer transaction fee through the API sponsor, so draining XLM does not block rescue.

### Authority ceiling and anti-bypass

The hot key is deliberately powerless beyond bounded spending:

- It has **zero code path** to change `hot_key`, `rescue_pubkey`, `fast_cap`, `daily_cap`, `delay_secs`, the allowlist, or `frozen`.
- Every direct `test_usdc.transfer(vault, thief, amount)` is rejected by `PullCordVault.__check_auth`, which unconditionally refuses external authorizations (`DirectAuthForbidden = 11`). A thief holding the hot key cannot bypass `queue_transfer` by calling the token directly.
- `pull_cord` still works after `frozen == true` as long as the rescue nonce and ML-DSA-65 signature are valid, so late-arriving funds can be rescued too.

---

## Architecture

```text
app/
  api/                # Next.js Node route handlers (health, challenge, provision, vault create, faucet, relay, state)
  layout.tsx          # Root metadata & Google Fonts (viewport-fit=cover for mobile safe areas)
  page.tsx            # Single-deploy CSS-3D app with 3 tabs (Home, Protect, Demo) plus a Proofs drawer
components/           # PullCordApp shell, Home/Protect/Demo tabs, Proofs drawer, printable Rescue Card, CSS-3D + SVG primitives
lib/
  pullcord/           # Browser-safe SDK wired to same-origin /api/* routes
  server/             # Stateless HMAC-SHA256 tokens, PoW verification, rate limits, sponsor guard & Soroban relay
contracts/
  pullcord_vault/     # Core Soroban contract: fast lane, holding lane, pull_cord, ML-DSA-65
  test_usdc/          # Tiny SEP-41-style mintable tUSDC token (7 decimals, admin-auth mint)
packages/
  client/             # Standalone TS SDK reference + Vitest suites (used by scripts/)
apps/
  api/                # Standalone Fastify relayer reference + Vitest tests (used by scripts/)
scripts/
  build.sh            # stellar contract build for both contracts (wasm32v1-none)
  gen-vectors.ts      # Generates test-vectors/pullcord-vectors.json from the TS digest code
  deploy-testnet.ts   # Installs WASMs + deploys tUSDC; writes deployments/testnet.json
  e2e-testnet.ts      # Runs the full live 3-click Testnet scenario; writes verified tx hashes
test-vectors/
  pullcord-vectors.json # Cross-language canonical digest vectors (6 actions)
deployments/
  testnet.json        # Committed public Testnet IDs, WASM hashes, verified E2E tx hashes
```

### On-chain flow

```text
             small purchase (<= fast_cap, daily_cap)        ┌────────────────────┐
hot key ───────────────────────────────────────────────────▶│  spend_fast        │──▶ merchant
(Ed25519)                                                     └────────────────────┘
                                                              ┌────────────────────┐
             large / suspicious transfer ───────────────────▶│  queue_transfer    │
                                                              └─────────┬──────────┘
                                                                        │ delay_secs
                                                                        ▼
                                                              ┌────────────────────┐
                                                              │  settle_queued     │──▶ recipient
                                                              └────────────────────┘
                                                                        ▲
rescue key (offline ML-DSA-65) ── pull_cord(cancel_id, token, safe, nonce, sig)
       │
       ├─ cancels queued theft
       ├─ permanently freezes hot key
       └─ sweeps 100% of vault token balance ──▶ clean Safe Haven contract
```

### Contracts

- **`test_usdc`** — self-contained mintable SEP-41-style token with `__constructor(admin)`, `mint`, `burn`, `transfer`, `transfer_from`, `approve`, `allowance`, `balance`, `decimals`, `name`, `symbol`, `admin`. Both the classic `G...` old account and the `C...` contracts hold this same token, avoiding trustline friction on either address type.
- **`pullcord_vault`** — implements `init`, `spend_fast`, `queue_transfer`, `settle_queued`, `pull_cord`, `rotate_hot_key`, `set_allowlist`, read-only getters (`get_status`, `get_pending`, `get_rescue_pubkey_hash`, `is_allowed`), and custom-account `__check_auth`. Uses `soroban-sdk = "=30.0.0"`, `#[contracterror]`, `#[contractevent]` + `.publish(&env)`, persistent storage with TTL bumps, and `env.crypto().ml_dsa_65_verify(..., b"pullcord:v1")`.

### Canonical digest (Rust ↔ TypeScript)

Every signed action is bound to a SHA-256 digest with an unambiguous, domain-separated layout:

```text
SHA-256(
  "PULLCORD_V1:"                       // 12 ASCII bytes
  || network_id                        // 32 bytes (SHA-256 of network passphrase)
  || contract_id.to_xdr()              // Address ScVal XDR
  || 1-byte action_tag length || action_tag   // SPEND_FAST | QUEUE_TX | PULL_CORD | ROTATE_KEY | SET_ALLOW
  || nonce_u64_be                      // 8 bytes
  || action-specific fields            // token/to/amount, cancel Option<u64>, new_hot/unfreeze, target/allowed
)
```

`test-vectors/pullcord-vectors.json` is generated by `scripts/gen-vectors.ts` and asserted byte-for-byte by both the Rust unit test `test_golden_digest_vectors_match_ts` and the Vitest suite.

---

## Protect (real use on Testnet)

The **Protect** tab lets you create, fund, and operate a real `PullCordVault` on Stellar Testnet with your own wallet — without changing the contract or sending any private key to the server:

1. **Connect wallet** — connect **Albedo** or **Freighter** (Testnet required). If the connected Testnet address does not exist on-chain yet, the app shows a friendly Friendbot activation card (`POST /api/faucet/friendbot`) so you can fund it with test XLM and confirm visibility before continuing.
2. **Create vault** — configure `fast_cap`, `daily_cap` (`>= fast_cap`), `delay_secs` (`>= 10`), and optional allowlist addresses. In the browser:
   - An **Ed25519 device key** (hot key) is generated and stored locally in browser **IndexedDB** (a connected wallet cannot produce the raw Ed25519 `PULLCORD_V1:` digest signature required by the contract).
   - A post-quantum **ML-DSA-65 rescue key** is generated locally in the browser and **must be downloaded as a file by the user**. The rescue private key is **never** sent to or stored on the server — only the public key is passed to `init`.
   - The server deploys a fresh `PullCordVault` from `pullCordVaultWasmHash` and initializes it via `POST /api/vault/create`.
3. **Deposit `tUSDC`** — mint test tokens with the built-in Testnet faucet (`POST /api/faucet/mint`) or transfer `tUSDC` from your connected wallet to the vault contract address.
4. **Use & rescue** — from the live vault dashboard you can:
   - Send **fast-lane** transfers (`spend_fast`) signed by the local device key.
   - Queue larger transfers in the **holding lane** (`queue_transfer`).
   - **Pull the emergency cord** (`pull_cord`) by loading your saved ML-DSA-65 rescue key file (or dragging the 3D cord) to sign locally, cancel a pending transfer, freeze the hot key, and sweep the balance to a Safe Haven address.
5. **Proofs & printable Rescue Card** — every confirmed transaction (deploy, init, deposit, fast send, queued transfer, pull cord) is recorded in the **Proofs drawer** with its real Stellar Expert link and persisted in `localStorage` under a versioned key (public data only; no keys, tokens, or secrets). The printable Rescue Card displays the vault contract ID and rescue public key fingerprint read from the vault.

**What has been verified live on Testnet:** the full Protect contract flow (Friendbot funding, Testnet faucet mint, vault deploy + init, deposit, fast-lane send, queued transfer, and ML-DSA-65 emergency pull cord sweeping remaining funds to Safe Haven) has been exercised end-to-end against Stellar Testnet. Interactive browser-extension wallet popups (Albedo/Freighter) and physical browser print preview across A4/US Letter were not automated end-to-end in this environment.

---

## Next.js API routes & sponsor guardrails

The root Next.js app serves all API routes from the same origin (`app/api/*`, Node.js runtime, `maxDuration = 60` except `/api/challenge` at `30`):

| Route | Purpose | Limits & guards |
|---|---|---|
| `GET /api/health` | Network, protocol version, RPC URL, `test_usdc` ID, `pullcord_vault` WASM hash, `sponsorConfigured`, `sponsorLow` | General limit: `240/min` per IP |
| `GET /api/challenge` | Issues HMAC-signed Proof-of-Work challenge (`{ challenge, difficulty, expiresAt, signature }`, 2-min TTL) | General limit: `240/min` per IP; returns `503` if sponsor unconfigured |
| `POST /api/demo/provision` | Provisions a fresh throwaway demo session (`oldAccount` with 5,000 tUSDC, `thiefAddress`, hot/rescue keys, `PullCordVault`, Safe Haven, 5,000 tUSDC in vault, and live `$15` `spend_fast`). Returns stateless HMAC-signed session token + tx hashes (`demoOnly: true`) | `10/hr` per IP, PoW required, sponsor balance circuit breaker, daily tx cap, strict zod, fee cap |
| `POST /api/vault/create` | Deploys and initializes a real user `PullCordVault` from `pullCordVaultWasmHash` using only browser-generated public keys | `10/hr` per IP + `5/hr` per wallet (`VAULT_CREATE_RATE_LIMIT_PER_HOUR`), PoW required, sponsor balance circuit breaker, daily tx cap, strict zod, fee cap |
| `POST /api/faucet/mint` | Mints Testnet `tUSDC` (capped by `FAUCET_MINT_CAP`, default `100`) to a wallet or vault address | `6/hr` per IP + `3/hr` per address (`FAUCET_RATE_LIMIT_PER_HOUR`), PoW required, sponsor balance circuit breaker, daily tx cap, strict zod, fee cap |
| `POST /api/faucet/friendbot` | Proxies Stellar Testnet Friendbot to activate an unfunded `G...` address and polls Soroban RPC until visible (does **not** spend sponsor XLM) | `10/hr` per IP + `5/hr` per address, strict zod |
| `POST /api/relay/submit` | Relays whitelisted contract calls (using a valid HMAC session token or vault relay token) or a signed classic `test_usdc.transfer` XDR from a provisioned old account; simulates before submitting and returns `{ ok, txHash, ledger, explorerUrl, status, result, errorCode? }` | `40/min` per IP, sponsor balance circuit breaker, daily tx cap, strict zod, contract/method allowlist, fee cap |
| `GET /api/vault/[contractId]/state` | Returns live `VaultStatus`, `tUSDC` balances for requested addresses, pending transfers, and ledger timestamp | General limit: `240/min` per IP |

*(The standalone Fastify server in `apps/api/` remains available for headless/CLI scripts and only exposes the core demo endpoints: `health`, `demo/provision`, `relay/submit`, and `vault/:contractId/state`.)*

### Optional environment variables

Copy `.env.example` to `.env` (gitignored). Without `SPONSOR_SECRET`, the app automatically falls back to **Verified Replay** mode using `deployments/testnet.json`.

| Variable | Default | Purpose |
|---|---|---|
| `SPONSOR_SECRET` | empty | Server-only Ed25519 Testnet sponsor secret (`S...`); never logged, committed, or returned |
| `SPONSOR_MIN_BALANCE_XLM` | `200` | Balance circuit breaker threshold; pauses sponsored writes when sponsor XLM drops below this value (`sponsorLow: true` on `/api/health`) |
| `POW_DIFFICULTY_BITS` | `18` | Leading-zero bit difficulty for `/api/challenge` PoW verification (clamped `8..26`) |
| `SPONSOR_MAX_TX_PER_DAY` | `2000` | Daily cap on sponsored transactions |
| `MAX_SPONSORED_FEE_STROOPS` | `5000000` | Maximum outer fee (in stroops) allowed on any sponsored transaction |
| `FAUCET_MINT_CAP` | `100` | Per-request `tUSDC` cap on `/api/faucet/mint` (max `500`) |
| `FAUCET_RATE_LIMIT_PER_HOUR` | `3` | Hourly per-address faucet mint limit (IP limit is `2x`) |
| `VAULT_CREATE_RATE_LIMIT_PER_HOUR` | `5` | Hourly per-wallet vault creation limit (IP limit is `2x`) |
| `UPSTASH_REDIS_REST_URL` | empty | Optional HTTPS Upstash Redis REST URL for shared serverless rate limiting and PoW replay protection |
| `UPSTASH_REDIS_REST_TOKEN` | empty | Optional Upstash Redis REST token |

---

## Live Testnet proofs (verified)

All values below come from `deployments/testnet.json` and were produced by real Testnet transactions, never mocked. Network: **Stellar Testnet**, Protocol **30** (`https://soroban-testnet.stellar.org`).

### Deployed artifacts

| Artifact | Value |
|---|---|
| `test_usdc` contract | `CA7YSOFAIKFQPQZ4NZBCWJCXPP5JTXFFHBMPTMG2SQJL6XHMTF6AERUD` ([explorer](https://stellar.expert/explorer/testnet/contract/CA7YSOFAIKFQPQZ4NZBCWJCXPP5JTXFFHBMPTMG2SQJL6XHMTF6AERUD)) |
| `test_usdc` WASM hash | `ddd37e48be63b60df56243fed70f836df6336fa7431ea8c693fed0cdb5b4a38c` |
| `pullcord_vault` WASM hash | `d4e95e43b88f8eccf8595e12bbeda1c455fd720f7335136f08730b6f5969ed4e` |
| Sponsor public key (throwaway) | `GCUKONSJPCFMAGIITMUIGOML2GP5OJO22Y3D5AQSJKZYX5F3AJ65YXPO` |
| Demo `PullCordVault` | `CD5JDU37BGU65HOCHBWYKZ2B4OTIEEOQMZVNZCKBSIYHRCEZYITUQ4IS` ([explorer](https://stellar.expert/explorer/testnet/contract/CD5JDU37BGU65HOCHBWYKZ2B4OTIEEOQMZVNZCKBSIYHRCEZYITUQ4IS)) |
| Demo Safe Haven | `CD6BYZG7M2XBMG4KYEDBUSHFBI7QTCUU76CBY7XBGDGCLUVA2TEVMJOZ` ([explorer](https://stellar.expert/explorer/testnet/contract/CD6BYZG7M2XBMG4KYEDBUSHFBI7QTCUU76CBY7XBGDGCLUVA2TEVMJOZ)) |
| Demo old classic account | `GA6X6CWCWJGQ45DISLZ47RMXI2ZJZE2V7XBMWLSLB2EKGAAHHS7QIQT4` |
| Demo thief address | `GAKHMIIWBNJT5AMFSKMOOTEBYBUYO3HTCV7CADZA46MZVLJ4YBJTIJF2` |

### Verified E2E Testnet transactions

| Step | Result | Tx hash / explorer |
|---|---|---|
| Upload `test_usdc` WASM | SUCCESS | `4bb759e194c3f2c3154a4ec7ebdf903252b43432d3e3a8e85ccbd240b055a296` · [explorer](https://stellar.expert/explorer/testnet/tx/4bb759e194c3f2c3154a4ec7ebdf903252b43432d3e3a8e85ccbd240b055a296) |
| Upload `pullcord_vault` WASM | SUCCESS | `a173b5a07eee9b59a831c926907ec614c8fe5823ad02980fc18012ce92b95bb8` · [explorer](https://stellar.expert/explorer/testnet/tx/a173b5a07eee9b59a831c926907ec614c8fe5823ad02980fc18012ce92b95bb8) |
| Deploy `test_usdc` | SUCCESS | `5a7f6d0fcfa5b8dd26ecc89a4e7eb18685fe005dd6c70c1e1b1e212511c8d471` · [explorer](https://stellar.expert/explorer/testnet/tx/5a7f6d0fcfa5b8dd26ecc89a4e7eb18685fe005dd6c70c1e1b1e212511c8d471) |
| Create demo accounts | SUCCESS | `d3199d5727b1f544730fb2aaa5ef9814bbefe07fccaa90484a380969d9b0b0c9` · [explorer](https://stellar.expert/explorer/testnet/tx/d3199d5727b1f544730fb2aaa5ef9814bbefe07fccaa90484a380969d9b0b0c9) |
| Deploy `PullCordVault` | SUCCESS | `593b42709477387735aa460e7393f5507f36e0f88d8502d4f1fbd5b30773cd55` · [explorer](https://stellar.expert/explorer/testnet/tx/593b42709477387735aa460e7393f5507f36e0f88d8502d4f1fbd5b30773cd55) |
| Deploy Safe Haven vault | SUCCESS | `c51fa14a08da2dc048bfa8336f84b8d38e35d2baa7ae504e8346a2fb0ee04e61` · [explorer](https://stellar.expert/explorer/testnet/tx/c51fa14a08da2dc048bfa8336f84b8d38e35d2baa7ae504e8346a2fb0ee04e61) |
| `init` PullCordVault | SUCCESS | `92e9c8e6b2f3f2a832a7a469eeb16a34028c8dc221b0b8ddb262d65c55856719` · [explorer](https://stellar.expert/explorer/testnet/tx/92e9c8e6b2f3f2a832a7a469eeb16a34028c8dc221b0b8ddb262d65c55856719) |
| `init` Safe Haven | SUCCESS | `112cba520493d419d3004c29fe7611ca856ebca62e72ce97b00d3c13b1c3aa49` · [explorer](https://stellar.expert/explorer/testnet/tx/112cba520493d419d3004c29fe7611ca856ebca62e72ce97b00d3c13b1c3aa49) |
| Mint 5,000 tUSDC to old account | SUCCESS | `c17761f8ecff211ca46ad0fc22af9732323dc0e80ca6a2d01d745602a7104d50` · [explorer](https://stellar.expert/explorer/testnet/tx/c17761f8ecff211ca46ad0fc22af9732323dc0e80ca6a2d01d745602a7104d50) |
| Mint 5,000 tUSDC to vault | SUCCESS | `37fca071c8f096ea500d0c6ed37e06a2a1c4d26a1d3789656352b79e962fb200` · [explorer](https://stellar.expert/explorer/testnet/tx/37fca071c8f096ea500d0c6ed37e06a2a1c4d26a1d3789656352b79e962fb200) |
| **$15 fast-lane coffee spend** (`spend_fast` from vault) | SUCCESS | `02bf56ce2b85a42f0857d2fc11851cc15a8ba47e7464eaf99cbc0c0520b3bf86` · [explorer](https://stellar.expert/explorer/testnet/tx/02bf56ce2b85a42f0857d2fc11851cc15a8ba47e7464eaf99cbc0c0520b3bf86) |
| **$4,500 old-account drain** (broken baseline, signed classic XDR) | SUCCESS | `ccf8c875e6dc7ac213d82828d49523e2a8bf5a6309455f452ff4578b01de7336` · [explorer](https://stellar.expert/explorer/testnet/tx/ccf8c875e6dc7ac213d82828d49523e2a8bf5a6309455f452ff4578b01de7336) |
| **$4,500 direct bypass rejected** (`test_usdc.transfer` from vault) | Rejected in simulation: `DirectAuthForbidden` (`PullCordVault.__check_auth`) | No tx hash by design (simulation fails before submission) |
| **$4,500 queued in holding lane** (`queue_transfer`, pending id 1) | SUCCESS | `ed3bd98a86332ef38258307485318c8c34e172abdfacab2d9261d4b2a7111db7` · [explorer](https://stellar.expert/explorer/testnet/tx/ed3bd98a86332ef38258307485318c8c34e172abdfacab2d9261d4b2a7111db7) |
| **Pull emergency cord** (client-side ML-DSA-65 signature; cancels pending #1, freezes vault, sweeps 4,985 tUSDC to Safe Haven) | SUCCESS | `3b13633cdb0e8e66dc8c1a9d379a84c83dcf0d6d44a0ae6b7b97060365765646` · [explorer](https://stellar.expert/explorer/testnet/tx/3b13633cdb0e8e66dc8c1a9d379a84c83dcf0d6d44a0ae6b7b97060365765646) |
| **$5 stolen-hot-key retry after freeze** (`spend_fast`) | Rejected in simulation: `HotKeyRevoked` (error #2) | No tx hash by design (simulation fails before submission) |

Final live on-chain state after E2E: `frozen=true`, `hotNonce=2`, `rescueNonce=1`, `PullCordVault` balance `0`, Safe Haven balance `49,850,000,000` raw (`4,985 tUSDC`, after the `$15` coffee spend paid from the vault: `5,000 - 15`), pending #1 `cancelled=true`, thief holds `45,000,000,000` raw (`4,500 tUSDC`) from the broken classic-account baseline, and the old account holds `5,000,000,000` raw (`500 tUSDC`, remaining after the `$4,500` drain: `5,000 - 4,500`). Explore the contracts and every transaction via the links above or in `deployments/testnet.json`.

---

## How to run

### Prerequisites

- Rust `>=1.93.0` with the `wasm32v1-none` target (`rustup target add wasm32v1-none`)
- `stellar-cli` `>=30.0.1` (`stellar contract build`)
- Node.js `>=20` (built and verified on Node 24) with npm

### Web app (root Next.js 15 app)

```bash
npm install
cp .env.example .env   # optional: set SPONSOR_SECRET for Live Testnet mode
npm run dev            # starts the app + same-origin /api/* routes on http://localhost:3000
```

Without `SPONSOR_SECRET`, the app automatically switches to **Verified Replay** mode using the confirmed Testnet data in `deployments/testnet.json`. For production:

```bash
npm run build && npm start
npm run lint
```

### Soroban contracts

```bash
./scripts/build.sh                 # builds both contracts to target/wasm32v1-none/release/*.wasm
cargo test --workspace             # 11 Rust tests (including golden digest vectors)
```

### Standalone SDK, Fastify relayer, and scripts

`packages/client/`, `apps/api/`, and `scripts/` are preserved from the original headless submission for reproducibility and verification (`scripts/gen-vectors.ts`, `scripts/deploy-testnet.ts`, and `scripts/e2e-testnet.ts` import from them). Root `package.json` intentionally targets the single-deploy Next.js app; to run the standalone Vitest suites or Fastify server, install `vitest`, `tsx`, `dotenv`, and `fastify` in a separate workspace checkout or inside `packages/client` and `apps/api`.

---

## Honesty disclosures

- **Testnet only, test tokens, unaudited.** This is an unaudited Stellar Testnet reference implementation using `test_usdc` (`tUSDC`), a tiny self-contained SEP-41-style mintable token with 7 decimals created for this app. It is not real USDC, has no monetary value, and is not affiliated with Circle or Stellar's official stablecoin.
- **Protects only funds moved into the vault.** PullCord does not retrofit spending caps or freeze controls onto an existing classic `G...` wallet. Protection applies only to tokens deposited into the deployed `PullCordVault` contract.
- **Browser-local device key & mandatory rescue key backup.** Protect-tab vaults store the Ed25519 hot (device) key in the browser's IndexedDB. The ML-DSA-65 rescue key is generated in the browser and downloaded as a file — **it is never uploaded to any server, so losing that file means the vault cannot be rescued** (there is no recovery backdoor).
- **Throwaway demo keys.** Demo-tab provisioned sessions generate ephemeral old-account, hot-key, rescue-key, thief and merchant keys flagged `demoOnly: true` so the full flow can be exercised. Never fund or reuse them on mainnet. The sponsor secret lives only in server-side env config; this repository never contains a private key.
- **Ed25519 outer fee sponsor under Protocol 30.** The rescue authorization is post-quantum ML-DSA-65 verified natively inside `PullCordVault`. The outer Stellar transaction envelope is still signed/fee-paid by an Ed25519 sponsor account (Protocol 30 / CAP-0087 account abstraction). This lets a victim with zero XLM pull the cord, but the outer envelope itself is not ML-DSA-65-signed. The sponsor only pays the fee and submits already-signed payloads; it cannot forge the rescue signature.
- **Simulation-only negative proofs.** Direct token bypass (`DirectAuthForbidden`) and post-freeze hot-key retry (`HotKeyRevoked`) are expected to be rejected during simulation, so they intentionally have no on-chain tx hash. The host wraps the custom-account rejection from `__check_auth` as `Error(Auth, InvalidAction)`; the API translates that known path to `DirectAuthForbidden` for the client while preserving the raw host error in `errorMessage`.
- **Single deployed test token.** `deployments/testnet.json` records the real Testnet IDs, WASM hashes and transaction hashes produced by `scripts/deploy-testnet.ts` and `scripts/e2e-testnet.ts`; nothing is mocked. Anyone can re-run those scripts to produce a new deployment and overwrite the file.

---

## Known limitations

- **In-memory rate limits are soft on serverless.** Per-IP/address rate limits, daily transaction counters, and PoW replay caches fall back to process memory unless `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` are configured. Across cold starts or multiple serverless instances, those limits are best-effort only.
- **Albedo wallet capabilities.** Albedo supports address connection and signing full transactions via `albedo.tx`, but does not support `signAuthEntry` or SEP-43 `signMessage`.
- **Testnet-funded sponsor.** The fee sponsor uses Testnet XLM only. If its balance drops below `SPONSOR_MIN_BALANCE_XLM` (default `200`), sponsored write routes trip the circuit breaker and report `sponsorLow: true` on `/api/health`.
- **Demo parameters.** Default caps (`100`/`250` tUSDC in Demo, `50`/`200` tUSDC in Protect) and `60s` delay are tuned for quick testing rather than real-world savings.

---

## Differentiation

PullCord is deliberately narrow: it is a **human/SMB stolen-wallet freeze card and undo button**.

- **What PullCord is:** a per-wallet smart account where an everyday Ed25519 hot key can only spend within `fast_cap` and `daily_cap`, larger transfers wait in a cancellable `delay_secs` holding lane, and an offline post-quantum ML-DSA-65 rescue key can atomically cancel a queued theft, freeze the hot key, and sweep the balance to a Safe Haven — with outer fees paid by a sponsor so an empty XLM balance cannot block rescue.
- **What PullCord is not:** it is not a general policy engine, not an AI-agent guardrail or prompt-inspection firewall, not an autonomous-agent session manager, and not an institutional token-issuance or mint-governance protocol. Its tiny `test_usdc` (`tUSDC`) token exists solely to remove trustline friction on Testnet.

In short: **PullCord is the wallet's freeze card and undo button for the moment a person or small business realizes their everyday key was stolen.**

---

## Repository guide

- `app/`, `components/`, `lib/` — single-deploy Next.js 15 CSS-3D app with **3 tabs (Home, Protect, Demo) plus a Proofs drawer**, and same-origin Node route handlers (`/api/health`, `/api/challenge`, `/api/demo/provision`, `/api/vault/create`, `/api/faucet/mint`, `/api/faucet/friendbot`, `/api/relay/submit`, `/api/vault/[contractId]/state`) using stateless HMAC-SHA256 tokens, PoW checks, and Verified Replay fallback.
- `contracts/pullcord_vault/` — core contract and 11 required Rust tests.
- `contracts/test_usdc/` — demo token contract.
- `packages/client/` — standalone TypeScript SDK reference and 14 Vitest tests (imported by `scripts/`).
- `apps/api/` — standalone Fastify relayer reference and 12 Vitest tests (imported by `scripts/`).
- `test-vectors/pullcord-vectors.json` — shared canonical digest vectors.
- `deployments/testnet.json` — verified Testnet deployment + E2E proof record.
- `AGENTS.md` — setup, env vars, contract notes, and SDK/API contract.

## License

MIT
