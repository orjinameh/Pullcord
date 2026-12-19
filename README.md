# PullCord

**A freeze card and undo button for stolen Stellar wallets.**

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
  api/                # Next.js Node route handlers (health, provision, relay, state)
  layout.tsx          # Root metadata & Google Fonts
  page.tsx            # Single-deploy 5-tab CSS-3D app entry
components/           # PullCordApp shell, 5 tabs, pure CSS-3D + SVG primitives
lib/
  pullcord/           # Browser-safe SDK wired to same-origin /api/* routes
  server/             # Stateless HMAC-SHA256 session tokens + Soroban sponsor relay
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

### Sponsor API (`apps/api`)

- `GET /api/health` — network, protocol version, RPC URL, deployed tUSDC ID and PullCord WASM hash.
- `POST /api/demo/provision` — creates a fresh throwaway `oldAccount` (XLM + 5,000 tUSDC), `thiefAddress`, Ed25519 `hotKeypair`, ML-DSA-65 `rescueKeypair`, fresh `PullCordVault` (`fastCap=100 tUSDC`, `dailyCap=250 tUSDC`, `delaySecs=60`), fresh clean Safe Haven vault, 5,000 tUSDC funded into the vault, and executes a live $15 fast-lane purchase. Returns session state, public keys, tx hashes and explorer URLs; all throwaway keys are flagged `demoOnly: true`.
- `POST /api/relay/submit` — accepts `{ contractId, fn, args }` for whitelisted methods on provisioned vaults/token or a signed classic XDR from the provisioned old account; simulates, fee-sponsors and submits via `SPONSOR_SECRET`, waits for confirmation, and returns `{ ok, txHash, ledger, explorerUrl, status, result, errorCode? }`.
- `GET /api/vault/:contractId/state` — returns live `VaultStatus`, tUSDC balances for requested addresses, pending transfers, and ledger timestamp.

Guardrails: strict zod validation (all args/limits), per-IP rate limits (general 240/min, strict relay/provision 40/min), contract and method whitelists, CORS enabled, sponsor secret loaded only from a gitignored `.env` and never logged or returned. Friendbot funding retries up to 3 times with exponential backoff (1s/2s/4s) on HTTP 429/5xx.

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
| **$15 fast-lane coffee spend** (`spend_fast`) | SUCCESS | `02bf56ce2b85a42f0857d2fc11851cc15a8ba47e7464eaf99cbc0c0520b3bf86` · [explorer](https://stellar.expert/explorer/testnet/tx/02bf56ce2b85a42f0857d2fc11851cc15a8ba47e7464eaf99cbc0c0520b3bf86) |
| **$4,500 old-account drain** (broken baseline, signed classic XDR) | SUCCESS | `ccf8c875e6dc7ac213d82828d49523e2a8bf5a6309455f452ff4578b01de7336` · [explorer](https://stellar.expert/explorer/testnet/tx/ccf8c875e6dc7ac213d82828d49523e2a8bf5a6309455f452ff4578b01de7336) |
| **$4,500 direct bypass rejected** (`test_usdc.transfer` from vault) | Rejected in simulation: `DirectAuthForbidden` (`PullCordVault.__check_auth`) | No tx hash by design (simulation fails before submission) |
| **$4,500 queued in holding lane** (`queue_transfer`, pending id 1) | SUCCESS | `ed3bd98a86332ef38258307485318c8c34e172abdfacab2d9261d4b2a7111db7` · [explorer](https://stellar.expert/explorer/testnet/tx/ed3bd98a86332ef38258307485318c8c34e172abdfacab2d9261d4b2a7111db7) |
| **Pull emergency cord** (client-side ML-DSA-65 signature; cancels pending #1, freezes vault, sweeps 4,985 tUSDC to Safe Haven) | SUCCESS | `3b13633cdb0e8e66dc8c1a9d379a84c83dcf0d6d44a0ae6b7b97060365765646` · [explorer](https://stellar.expert/explorer/testnet/tx/3b13633cdb0e8e66dc8c1a9d379a84c83dcf0d6d44a0ae6b7b97060365765646) |
| **$5 stolen-hot-key retry after freeze** (`spend_fast`) | Rejected in simulation: `HotKeyRevoked` (error #2) | No tx hash by design (simulation fails before submission) |

Final live on-chain state after E2E: `frozen=true`, `hotNonce=2`, `rescueNonce=1`, `PullCordVault` balance `0`, Safe Haven balance `49,850,000,000` raw (`4,985 tUSDC`), pending #1 `cancelled=true`, thief holds the 4,500 tUSDC from the broken classic-account baseline, old account holds 5 tUSDC remaining after the $15 coffee spend. Explore the contracts and every transaction via the links above or in `deployments/testnet.json`.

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

- **`tUSDC` is a test token.** The `test_usdc` contract is a tiny self-contained SEP-41-style mintable token with 7 decimals created for this demo. It is not real USDC, has no monetary value, and is not affiliated with Circle or Stellar's official stablecoin.
- **Throwaway demo keys.** Provisioned sessions generate ephemeral old-account, hot-key, rescue-key, thief and merchant keys and return throwaway secrets flagged `demoOnly: true` so the full flow can be exercised. Never fund or reuse them on mainnet. The sponsor secret lives only in a server-side `.env` / secret manager; this repository never contains a private key.
- **Ed25519 outer fee sponsor under Protocol 30.** The rescue authorization is post-quantum ML-DSA-65 verified natively inside `PullCordVault`. The outer Stellar transaction envelope is still signed/fee-paid by an Ed25519 sponsor account (Protocol 30 / CAP-0087 account abstraction). This lets a victim with zero XLM pull the cord, but the outer envelope itself is not ML-DSA-65-signed. The sponsor only pays the fee and submits already-signed payloads; it cannot forge the rescue signature.
- **Simulation-only negative proofs.** Direct token bypass (`DirectAuthForbidden`) and post-freeze hot-key retry (`HotKeyRevoked`) are expected to be rejected during simulation, so they intentionally have no on-chain tx hash. The host wraps the custom-account rejection from `__check_auth` as `Error(Auth, InvalidAction)`; the API translates that known path to `DirectAuthForbidden` for the client while preserving the raw host error in `errorMessage`.
- **This is a testnet reference implementation.** The demo caps (`100`/`250` tUSDC) and `60s` delay are chosen for a live demo; production deployments should use larger limits, longer delays, independent review/audit, and a production-grade session/key management service. The Next.js API routes use stateless HMAC-SHA256 session tokens signed with `SPONSOR_SECRET`; the standalone `apps/api` Fastify server keeps ephemeral sessions in memory. Neither has been audited.
- **Single deployed test token.** `deployments/testnet.json` records the real Testnet IDs, WASM hashes and transaction hashes produced by `scripts/deploy-testnet.ts` and `scripts/e2e-testnet.ts`; nothing is mocked. Anyone can re-run those scripts to produce a new deployment and overwrite the file.

---

## Differentiation

PullCord is deliberately narrow: it is a **human/SMB stolen-wallet freeze card and undo button**. It is not trying to be a general policy/agent platform or an issuance protocol.

- **OrbitGuard** (Dec 2026 — AI agent prompt-injection firewall + SLA micro-escrow) focuses on inspecting AI-agent prompts/actions and enforcing service-level escrow between agents. PullCord is not a prompt-injection filter or agent-to-agent SLA escrow; it protects a person/SMB's on-chain checking account with a bounded hot key, a cancellable outgoing-transfer holding lane, and an offline ML-DSA-65 emergency cord that atomically cancels, freezes, and sweeps funds.
- **Ballast** (institutional mint governance) targets institutional governance over minting/issuance authority. PullCord is not a mint-governance or issuance-control system; it governs *spending out of an existing wallet* and ships its own tiny `tUSDC` test token only to remove trustline friction from the demo. Its core is a user-held rescue key and a per-wallet holding lane, not institutional mint approval.
- **AI-agent session vaults** typically scope keys/tokens to short-lived autonomous agent sessions, budget/rotate credentials, and isolate agent tooling. PullCord is not an agent session manager and does not try to govern autonomous agents. It assumes the everyday hot key may already be compromised: large outflows are queued with a delay the attacker cannot skip, and the victim's offline rescue key cancels the theft, freezes the hot key, and sweeps 100% of funds to a clean Safe Haven — with gas-starvation immunity via an outer fee sponsor.

In short: OrbitGuard guards agent behavior, Ballast governs institutional issuance, and agent session vaults scope autonomous sessions. **PullCord is the wallet's physical freeze card and undo button for the moment a human realizes their everyday key was stolen.**

---

## Repository guide

- `app/`, `components/`, `lib/` — single-deploy Next.js 15 CSS-3D 5-tab UI and same-origin Node route handlers (`/api/health`, `/api/demo/provision`, `/api/relay/submit`, `/api/vault/[contractId]/state`) using stateless HMAC-SHA256 session tokens and Verified Replay fallback.
- `contracts/pullcord_vault/` — core contract and 11 required Rust tests.
- `contracts/test_usdc/` — demo token contract.
- `packages/client/` — standalone TypeScript SDK reference and 14 Vitest tests (imported by `scripts/`).
- `apps/api/` — standalone Fastify relayer reference and 12 Vitest tests (imported by `scripts/`).
- `test-vectors/pullcord-vectors.json` — shared canonical digest vectors.
- `deployments/testnet.json` — verified Testnet deployment + E2E proof record.
- `AGENTS.md` — setup, env vars, contract notes, and SDK/API contract.

## License

MIT
