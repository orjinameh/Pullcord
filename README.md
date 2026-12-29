# PullCord

**A freeze card and undo button for a stolen Stellar wallet.**

[![CI](https://github.com/orjinameh/Pullcord/actions/workflows/ci.yml/badge.svg)](https://github.com/orjinameh/Pullcord/actions/workflows/ci.yml)
[![Live app](https://img.shields.io/badge/live-Stellar%20Testnet-2ea44f)](https://pullcord-bay.vercel.app)
[![ML-DSA-65](https://img.shields.io/badge/ML--DSA--65-verified%20on--chain-3b4b7a)](#what-it-does)
[![On-chain proof](https://img.shields.io/badge/on--chain-proof-ffcc66)](#on-chain-proof)

Live app: **https://pullcord-bay.vercel.app** · Stellar Testnet · not audited

**What happens when the key on your phone is stolen?** With an ordinary wallet, the thief can send everything before you even notice.

With money kept in a PullCord vault, small payments stay instant, but a large one has to wait. You get a Telegram alert, and an offline **rescue key** lets you **pull the cord**: the queued transfer is cancelled, the stolen key is frozen and the vault is emptied into a safe address, all in one transaction.

**Pay freely. Hold large transfers. Pull the cord when it matters.**

![A thief queues a transfer, you get a Telegram alert, pull the cord, and the funds are swept to safety](docs/theft-story.svg)

## Why PullCord

- **Everyday use stays easy.** Payments inside your limits leave at once.
- **You get time to react.** Larger transfers wait for a delay you choose.
- **You find out.** A Telegram message reports money moving and keys changing.
- **One action protects the rest.** Cancel, freeze and sweep happen together, not one at a time.
- **You can act from another device.** The rescue key file reopens your vault anywhere.

It protects the money **inside the vault**, not the rest of your wallet, and it does not undo a payment that has already left.

**What it uses on Stellar**

- **Native ML-DSA-65 verification** (`ml_dsa_65_verify`, Protocol 30) for the rescue key, inside the contract.
- **A contract account** whose `__check_auth` refuses all outside authorisation, so the holding lane cannot be bypassed.
- **Contract events**, streamed by Goldsky into the Telegram alerts.
- **Stellar Wallets Kit** (Albedo, Freighter) and **sponsored fees**, so a drained XLM balance cannot block a rescue.

Built for **Stellar Hacks: Full Orbit**. Development began on 2026-12-19; the first Testnet deployment is timestamped `2026-12-19T09:30:12Z` in [`deployments/testnet.json`](deployments/testnet.json).

## For judges: four ways in

| You want to… | Do this |
|---|---|
| See it work in 2 minutes, no wallet | Open the live app, **Demo** tab, three clicks: *hand the thief the key → pull the cord → try the stolen key again*. Successful transactions are real Testnet transactions with explorer links; the last attempt is rejected by the contract. |
| Protect your own Testnet funds | **Protect** tab (set *Hold time* to 60 to avoid waiting an hour): connect Albedo or Freighter (Varial), get Testnet XLM and test tUSDC, create your vault, download the rescue key, deposit, connect Telegram alerts, then try the cord yourself. |
| Check the on-chain evidence | Contract IDs and transaction hashes are listed [below](#on-chain-proof). `npm run verify:testnet` re-checks every hash cited in this README against Testnet. |
| Read or run the code | [Repository guide](#repository-guide), [Run it locally](#run-it-locally), `cargo test --workspace`. |

## What it does

Three lanes, enforced by the contract rather than by the app:

![The device key uses the fast lane and holding lane; the offline rescue key pulls the emergency cord](docs/three-lanes.svg)

1. **Fast lane.** The day-to-day *hot key* (Ed25519) can pay up to `fast_cap` per payment, or pay any amount to an allowlisted recipient, as long as the UTC-day total stays within `daily_cap`.
2. **Holding lane.** Anything bigger must go through `queue_transfer`, which can only be settled after `delay_secs`. The hot key can *ask* for a large outflow but cannot make it leave immediately.
3. **Emergency cord.** `pull_cord` checks an ML-DSA-65 signature from the rescue key using the native host function that Protocol 30 added (CAP-0087). In one atomic transaction it cancels a queued transfer, freezes the hot key, and sweeps the vault's token balance to the Safe Haven address given in the signed request.

| Role | Held by | Can do | Cannot do |
|---|---|---|---|
| Hot key (Ed25519) | The device you use day to day | Fast-lane payments, queue large transfers | Change limits, the allowlist or the rescue key, unfreeze, or skip the delay |
| Rescue key (ML-DSA-65) | You, offline (a file) | Pull the cord, rotate the hot key, edit the allowlist | Make ordinary payments. It is the most powerful key, so keep it offline |
| Safe Haven | A clean address you choose when pulling the cord | Receives the swept funds | n/a |
| Fee sponsor | The app's relay | Pays transaction fees so a drained XLM balance cannot block a rescue | It cannot forge a rescue signature; it only submits payloads that are already signed |

## Who it is for, and what it is not

PullCord is for a person or a small team that keeps funds in one self-custody wallet and wants the thing every bank card has: a way to say *stop, that was not me* after the key is already stolen.

### Why not just use multisig?

Stellar accounts support multisig natively, and it stops a single stolen key from moving funds. If you are happy to sign every payment with a second key, it is a good choice.

What it does not do by itself is treat payments by size. Account thresholds are set by type of operation, not by amount, so a small purchase and a transfer of everything need the same signatures. PullCord uses one key for small payments, makes large ones wait where you can see them, and keeps a second key offline for the day something goes wrong.

What it is not, today:

- **Testnet only.** The token is a test token (`tUSDC`). Nothing here holds real value.
- **A vault, not a drop-in for an existing account.** Funds must be deposited into the vault contract.
- **Not audited.** It has unit tests and a live Testnet run, not a third-party review.
- **Rescue key custody is yours.** If the rescue key file is lost, nobody can pull the cord. If someone else gets it, they can empty the vault with it alone. The file is not password protected, so keep it off your everyday device, on a USB drive or in an encrypted password manager, with a second copy elsewhere, and never send it by email or chat.

## Try it live

### Demo tab (no wallet)

The server creates throwaway keys, a fresh vault and a clean Safe Haven, funds the vault and runs a $15 fast-lane purchase. Then you drive the scenario: the thief (holding the hot key) tries to move $4,500, the cord cancels it and sweeps the remainder, and the stolen key is refused when it tries to spend again. All keys in this tab are flagged demo-only and exist only for the run.

### Protect tab (your own wallet, Testnet)

1. **Connect** with Albedo (no install needed, works on phones) or the Freighter extension, now called Varial (set it to Testnet), through Stellar Wallets Kit. The app was built on an iPad and hand-tested there and in desktop Chrome with Varial.
2. **Activate** the Testnet account with Friendbot and **mint** test tUSDC from the faucet.
3. **Create your vault.** The server deploys and initialises it and pays the fee. Your browser generates the Ed25519 device key (kept in IndexedDB) and the ML-DSA-65 rescue key. Neither secret is sent to the server.
4. **Download the rescue key file** and keep it offline.
5. **Deposit** tUSDC from your wallet. You sign this transaction and pay its fee.
6. **Connect alerts** with *Get Telegram alerts*.
7. **Send** from the vault with the device key (a large transfer waits, then completes with *Send now*), and **pull the cord** by uploading the rescue key file and naming a Safe Haven address (and, optionally, a pending transfer to cancel).
8. **Trust an address** under *Trusted addresses* so it can be paid instantly above the fast-lane limit (the daily cap still applies). This needs the rescue key file.
9. **Unfreeze** when you are safe again: load the rescue key file, and the app cancels any open queued transfers and rotates to a new device key.

The **Proofs** drawer lists your transactions with explorer links and keeps them in this browser (local storage), so a refresh does not lose them. From the drawer you can print a **Rescue Card** with your vault ID and the rescue key's fingerprint. It never contains the key itself.

If the server has no sponsor key, the app falls back to **Verified Replay**: a clearly labelled, read-only replay of the recorded run in `deployments/testnet.json`. The hosted app runs in live mode.

## On-chain proof

Network: Stellar Testnet, Protocol 30, `https://soroban-testnet.stellar.org`. The contract IDs and the scripted run come from [`deployments/testnet.json`](deployments/testnet.json), recorded by [`scripts/deploy-testnet.ts`](scripts/deploy-testnet.ts) and [`scripts/e2e-testnet.ts`](scripts/e2e-testnet.ts). The live-app transactions were made by hand in the hosted app.

### Live app, vault by vault

Run by hand from the hosted app, with the sponsor paying the fees.

#### 1. The whole cycle in one vault

[`CAOBTNGU7GL4RIPGRYTZGEMS466DGASWTLFF47HVNENQKD3XZIPECF6Y`](https://stellar.expert/explorer/testnet/contract/CAOBTNGU7GL4RIPGRYTZGEMS466DGASWTLFF47HVNENQKD3XZIPECF6Y)

Created, spent from, queued, settled, frozen and reopened (2026-12-24). The cord was pulled from a second browser, after restoring the vault there with the rescue key file, so losing the original device does not stop the rescue.

| When (UTC) | Step | Transaction |
|---|---|---|
| 12-24 06:19 | Deploy the vault contract | [`59050668…a749`](https://stellar.expert/explorer/testnet/tx/590506685511f33661fa21d9efb747a4ecdc2031429dc2f840424cfd63bea749) |
| 12-24 06:19 | `init`: 30 tUSDC fast cap, 2,000 daily, 60 s hold (a test setting) | [`145675e0…f2b2`](https://stellar.expert/explorer/testnet/tx/145675e02b801e85a4b5906b271b9744898ab70c8dc519403d43a6a29b55f2b2) |
| 12-24 06:21 | `spend_fast`: 10 tUSDC leaves at once | [`dc7be4a8…6846`](https://stellar.expert/explorer/testnet/tx/dc7be4a82ac088ee056535fb267a1158f83e64957e0e149a7030a9e01e476846) |
| 12-24 06:21 | `queue_transfer`: 31 tUSDC, over the fast cap, pending #1 | [`565abd43…1e84`](https://stellar.expert/explorer/testnet/tx/565abd43a65764e63e772d615fe92f74f214d380a91bd89d2729e23baa121e84) |
| 12-24 06:22 | `settle_queued`: #1 completes after the hold | [`f3ecf554…05e3`](https://stellar.expert/explorer/testnet/tx/f3ecf554745ba23faea85e3e7f8f239b98b9c7e0fa46945d828f33c0ca4505e3) |
| 12-24 11:54 | `pull_cord`: vault frozen and swept | [`120b9a87…1661`](https://stellar.expert/explorer/testnet/tx/120b9a8781a1360b1da064c87f73d1ae336e30973f36ef51f13e40024f8f1661) |
| 12-24 11:54 | `rotate_hot_key` with `unfreeze = true`: reopened with a new device key | [`422c13cc…07e1`](https://stellar.expert/explorer/testnet/tx/422c13cc8bfb1a87c9d3cffb567565ddb0853bd35bad04530c1f311d29c807e1) |

<details>
<summary><b>2. Alerts and Send now</b></summary>

[`CDEJBTBDLMQSD6OHV26YGF3LLECWSTQDH3OET2BVZGNWC7YVFQKXZWRR`](https://stellar.expert/explorer/testnet/contract/CDEJBTBDLMQSD6OHV26YGF3LLECWSTQDH3OET2BVZGNWC7YVFQKXZWRR)

An earlier freeze and unfreeze, then payments that produced the [Telegram alerts](#telegram-alerts), and later a device key replacement.

| When (UTC) | Step | Transaction |
|---|---|---|
| 12-20 09:22 | `pull_cord`: vault frozen | [`46af2306…80de`](https://stellar.expert/explorer/testnet/tx/46af2306a1989226bb0353bf83db7b8ea804e46b43417de3eca12c13b8e880de) |
| 12-23 21:37 | `rotate_hot_key` with `unfreeze = true` | [`7ea484f7…a0b8`](https://stellar.expert/explorer/testnet/tx/7ea484f74a9115327e798a7724cd792db571e024b1f49f69f67cd4bd7929a0b8) |
| 12-24 | `spend_fast`: 19 tUSDC (in the alert screenshot) | [`d84c6052…6be6`](https://stellar.expert/explorer/testnet/tx/d84c60529a9bd21ce1262c853046e312798be2a04384ea73e08bf44cf1d96be6) |
| 12-24 | `queue_transfer`: 60 tUSDC, pending #2 (in the alert screenshot) | [`b709f1a2…dc2f`](https://stellar.expert/explorer/testnet/tx/b709f1a2f206ab73e8c5e9cb8b05a07a039acc9e749ff717eaa099b64eb8dc2f) |
| 12-24 | `settle_queued`: #1, with *Send now* | [`792572c5…915c`](https://stellar.expert/explorer/testnet/tx/792572c527360d0c46e83e406fc6b03222297896d7c106ca748248083b6d915c) |
| 12-24 | `settle_queued`: #2, with *Send now* | [`7ab67813…74cb`](https://stellar.expert/explorer/testnet/tx/7ab67813ddca619506bd771f9bc7aea05e67d2be6c07f369c2df67e5b6ba74cb) |
| 12-24 19:39 | `rotate_hot_key` on the active vault: *Replace device key*, no freeze | [`8522abec…cfe0`](https://stellar.expert/explorer/testnet/tx/8522abec950653b4c965f2cb5d40b08a3f99dfd855c86a1c177f0b1f3b81cfe0) |
| 12-24 19:41 | `spend_fast`: 10 tUSDC signed by the new device key | [`510890f2…1c60`](https://stellar.expert/explorer/testnet/tx/510890f2e3ce015d7f82b7709499d5273263bcf2c8a2db477cbec0ff6e311c60) |

</details>

<details>
<summary><b>3. Cancelling queued transfers</b></summary>

[`CAS5MVM2WAUSJUZ7I2KRNGROHB5PVEUPVF4OIGSV77DACCHGC3WAMHRQ`](https://stellar.expert/explorer/testnet/contract/CAS5MVM2WAUSJUZ7I2KRNGROHB5PVEUPVF4OIGSV77DACCHGC3WAMHRQ)

The cord cancels one queued transfer at a time; the second is cancelled before unfreezing.

| When (UTC) | Step | Transaction |
|---|---|---|
| 12-23 | `queue_transfer`: 60 tUSDC, pending #1 | [`f4fe674f…8e38`](https://stellar.expert/explorer/testnet/tx/f4fe674fff5560adcf76fec401272e68ccb33ba732b892c04e70b12a64fb8e38) |
| 12-23 | `queue_transfer`: second transfer, pending #2 | [`b1c31f0b…4ff5`](https://stellar.expert/explorer/testnet/tx/b1c31f0b7914ca20b1f2d8a45cb06aee395183791adc55881f575fd272ea4ff5) |
| 12-23 | `pull_cord`: cancels #1 and freezes | [`518cd91f…f833`](https://stellar.expert/explorer/testnet/tx/518cd91f37ddb0458d7fa4c17d964b7dae9265311a469ac4bfbb0725d203f833) |
| 12-23 21:36 | `pull_cord`: cancels #2 | [`5b13ebc9…a00d`](https://stellar.expert/explorer/testnet/tx/5b13ebc93a7d924b2abacfe2e39494362e2e9b955ea5456840cad82a399ea00d) |

</details>

<details>
<summary><b>4. A trusted address</b></summary>

[`CCVHY7UBOMTOQIKFX6Q4B2T2VOORORHISFDCBDROQSZIRCDPGVKERWH5`](https://stellar.expert/explorer/testnet/contract/CCVHY7UBOMTOQIKFX6Q4B2T2VOORORHISFDCBDROQSZIRCDPGVKERWH5)

A payment above the fast cap leaves at once when the recipient is on the allowlist.

| When (UTC) | Step | Transaction |
|---|---|---|
| 12-24 14:29 | `init`: 50 tUSDC fast cap, 200 daily, one allowlisted address | [`c734be63…452a`](https://stellar.expert/explorer/testnet/tx/c734be63e5c0016a50c87734bc52ff306b7cf7b55cb3c7ae66dce7d5f480452a) |
| 12-24 14:37 | `spend_fast`: 60 tUSDC to the allowlisted address, sent instantly | [`6eaf19e2…d9f9`](https://stellar.expert/explorer/testnet/tx/6eaf19e200ded5e4e9e5c7e67cb1c203f54eaddf7aefa2d0560bf9b1645ed9f9) |

</details>

<details>
<summary><b>5. Adding and removing a trusted address in the app</b></summary>

[`CD2QQDS6RLUDX66OOUJPV7HJI6XF4EMEKMIJPNZUZPOMRUGGYYI22WBX`](https://stellar.expert/explorer/testnet/contract/CD2QQDS6RLUDX66OOUJPV7HJI6XF4EMEKMIJPNZUZPOMRUGGYYI22WBX)

The same payment to the same address, before and after it is removed from the list. The fast cap on this vault is 5 tUSDC.

| When (UTC) | Step | Transaction |
|---|---|---|
| 12-27 08:03 | `set_allowlist`: the address is added with the rescue key | [`95a99ca6…601b`](https://stellar.expert/explorer/testnet/tx/95a99ca624066d90aaaa62f2c73ad309e32bf866d83d06a1d3e33f40710b601b) |
| 12-27 08:04 | `spend_fast`: 10 tUSDC to it, over the 5 tUSDC fast cap, sent instantly | [`382dc70d…44a7`](https://stellar.expert/explorer/testnet/tx/382dc70d63164ceae6d2298711a344c3dee96526e363a018a0bd0d6c0f4544a7) |
| 12-27 08:04 | `set_allowlist`: the address is removed | [`cbf605f6…4e1c`](https://stellar.expert/explorer/testnet/tx/cbf605f614b19485d3290f7827fba7ab8431f28246f2c0c0c791358363e04e1c) |
| 12-27 08:04 | `queue_transfer`: the same 10 tUSDC to it now has to wait | [`eee3a633…48fe`](https://stellar.expert/explorer/testnet/tx/eee3a633fbd21d4c4241c56f0fdb7359e50fc34de43bd5b255208a925ba248fe) |

</details>

### Contracts and hashes

| Artifact | Value |
|---|---|
| `test_usdc` contract | `CA7YSOFAIKFQPQZ4NZBCWJCXPP5JTXFFHBMPTMG2SQJL6XHMTF6AERUD` ([explorer](https://stellar.expert/explorer/testnet/contract/CA7YSOFAIKFQPQZ4NZBCWJCXPP5JTXFFHBMPTMG2SQJL6XHMTF6AERUD)) |
| `test_usdc` WASM hash | `ddd37e48be63b60df56243fed70f836df6336fa7431ea8c693fed0cdb5b4a38c` |
| `pullcord_vault` WASM hash | `d4e95e43b88f8eccf8595e12bbeda1c455fd720f7335136f08730b6f5969ed4e` |
| Fee sponsor (public key) | `GCUKONSJPCFMAGIITMUIGOML2GP5OJO22Y3D5AQSJKZYX5F3AJ65YXPO` |
| Demo vault | `CD5JDU37BGU65HOCHBWYKZ2B4OTIEEOQMZVNZCKBSIYHRCEZYITUQ4IS` ([explorer](https://stellar.expert/explorer/testnet/contract/CD5JDU37BGU65HOCHBWYKZ2B4OTIEEOQMZVNZCKBSIYHRCEZYITUQ4IS)) |
| Demo Safe Haven | `CD6BYZG7M2XBMG4KYEDBUSHFBI7QTCUU76CBY7XBGDGCLUVA2TEVMJOZ` ([explorer](https://stellar.expert/explorer/testnet/contract/CD6BYZG7M2XBMG4KYEDBUSHFBI7QTCUU76CBY7XBGDGCLUVA2TEVMJOZ)) |
| Demo old account | `GA6X6CWCWJGQ45DISLZ47RMXI2ZJZE2V7XBMWLSLB2EKGAAHHS7QIQT4` |
| Demo thief address | `GAKHMIIWBNJT5AMFSKMOOTEBYBUYO3HTCV7CADZA46MZVLJ4YBJTIJF2` |

### Scripted end-to-end run (2026-12-19)

<details>
<summary>Deployment, fast lane, queued drain, cord and the two rejections, with every transaction</summary>

| Step | Result | Transaction |
|---|---|---|
| Upload `test_usdc` WASM | SUCCESS | [`4bb759e1…a296`](https://stellar.expert/explorer/testnet/tx/4bb759e194c3f2c3154a4ec7ebdf903252b43432d3e3a8e85ccbd240b055a296) |
| Upload `pullcord_vault` WASM | SUCCESS | [`a173b5a0…5bb8`](https://stellar.expert/explorer/testnet/tx/a173b5a07eee9b59a831c926907ec614c8fe5823ad02980fc18012ce92b95bb8) |
| Deploy `test_usdc` | SUCCESS | [`5a7f6d0f…d471`](https://stellar.expert/explorer/testnet/tx/5a7f6d0fcfa5b8dd26ecc89a4e7eb18685fe005dd6c70c1e1b1e212511c8d471) |
| Create demo accounts | SUCCESS | [`d3199d57…b0c9`](https://stellar.expert/explorer/testnet/tx/d3199d5727b1f544730fb2aaa5ef9814bbefe07fccaa90484a380969d9b0b0c9) |
| Deploy `PullCordVault` | SUCCESS | [`593b4270…cd55`](https://stellar.expert/explorer/testnet/tx/593b42709477387735aa460e7393f5507f36e0f88d8502d4f1fbd5b30773cd55) |
| Deploy Safe Haven vault | SUCCESS | [`c51fa14a…4e61`](https://stellar.expert/explorer/testnet/tx/c51fa14a08da2dc048bfa8336f84b8d38e35d2baa7ae504e8346a2fb0ee04e61) |
| `init` vault | SUCCESS | [`92e9c8e6…6719`](https://stellar.expert/explorer/testnet/tx/92e9c8e6b2f3f2a832a7a469eeb16a34028c8dc221b0b8ddb262d65c55856719) |
| `init` Safe Haven | SUCCESS | [`112cba52…aa49`](https://stellar.expert/explorer/testnet/tx/112cba520493d419d3004c29fe7611ca856ebca62e72ce97b00d3c13b1c3aa49) |
| Mint 5,000 tUSDC to old account | SUCCESS | [`c17761f8…4d50`](https://stellar.expert/explorer/testnet/tx/c17761f8ecff211ca46ad0fc22af9732323dc0e80ca6a2d01d745602a7104d50) |
| Mint 5,000 tUSDC to vault | SUCCESS | [`37fca071…b200`](https://stellar.expert/explorer/testnet/tx/37fca071c8f096ea500d0c6ed37e06a2a1c4d26a1d3789656352b79e962fb200) |
| **$15 fast-lane purchase** (`spend_fast`) | SUCCESS, ledger 6329857 | [`02bf56ce…bf86`](https://stellar.expert/explorer/testnet/tx/02bf56ce2b85a42f0857d2fc11851cc15a8ba47e7464eaf99cbc0c0520b3bf86) |
| **$4,500 drain of an unprotected account** (baseline: what a stolen plain account looks like) | SUCCESS, ledger 6329858 | [`ccf8c875…7336`](https://stellar.expert/explorer/testnet/tx/ccf8c875e6dc7ac213d82828d49523e2a8bf5a6309455f452ff4578b01de7336) |
| **$4,500 direct token transfer out of the vault** | Rejected in simulation: `DirectAuthForbidden` | none (it never reaches the network) |
| **$4,500 queued in the holding lane** (`queue_transfer`, pending #1) | SUCCESS, ledger 6329859 | [`ed3bd98a…1db7`](https://stellar.expert/explorer/testnet/tx/ed3bd98a86332ef38258307485318c8c34e172abdfacab2d9261d4b2a7111db7) |
| **Pull the cord** (ML-DSA-65: cancels #1, freezes, sweeps 4,985 tUSDC) | SUCCESS, ledger 6329860 | [`3b13633c…5646`](https://stellar.expert/explorer/testnet/tx/3b13633cdb0e8e66dc8c1a9d379a84c83dcf0d6d44a0ae6b7b97060365765646) |
| **$5 spend with the stolen hot key after the freeze** | Rejected in simulation: `HotKeyRevoked` | none |

The two rejections have no transaction hash on purpose: the contract refuses them during simulation, so they are never submitted. They are asserted by the contract tests (`test_direct_token_transfer_bypass_blocked_by_check_auth`, `test_hot_key_revoked_after_cord_pulled`).

Final recorded state: vault frozen, vault balance `0`, Safe Haven `4,985` tUSDC, the thief holds the `4,500` tUSDC from the unprotected-account baseline, the old account holds `500` tUSDC, pending #1 cancelled and not settled.

</details>

### Check the sponsor's refusals

```bash
node scripts/verify-sponsor.mjs
```

This sends requests to the hosted app that it must refuse: no proof of work, no or forged session token, no rescue key, no webhook secret. It shows those checks are on; it is not a security audit.

### Verify it yourself

```bash
node scripts/verify-testnet.mjs      # or: npm run verify:testnet
```

The script has no dependencies. It reads every transaction hash cited in this README and in `deployments/testnet.json`, checks each one on Testnet (Horizon first, then Soroban RPC), confirms it succeeded, and compares the ledger number with the recorded one. It exits with an error if anything does not match. Testnet is occasionally reset by the Stellar network; if a hash cannot be found, the hosted app creates fresh, verifiable transactions each time it runs.

## Lost or stolen device

The vault lives on Stellar; the browser only remembers which vaults are yours. On any other device, open **Protect**, connect a wallet, and choose **Recover with rescue key file**. The browser signs a short proof with the rescue key (the key is not sent), the server checks it against the rescue key hash stored in the vault contract, and the vault opens so you can pull the cord. Without the rescue key file there is no recovery.

## Telegram alerts

A cord only helps if you know to pull it. In the Protect tab, **Get Telegram alerts** opens the bot with a one-time link (valid 10 minutes) that connects your chat to your vault. You then get a message when a transfer is queued or completed, money leaves through the fast lane, the cord is pulled, the device key is replaced or the allowlist changes, each with a link to the transaction. Send `/stop` to the bot to turn them off.

<img src="docs/telegram-alert.jpg" alt="Telegram messages from the PullCord bot: a fast-lane payment and a queued transfer, each with a proof link" width="450">

Real alerts from the hosted app on Testnet.

```text
Stellar Testnet → Goldsky Turbo pipeline → POST /api/alerts/chain → Stellar RPC (re-read the event) → Telegram
```

- [`goldsky/pullcord-alerts.yaml`](goldsky/pullcord-alerts.yaml) streams testnet contract events whose name matches one of the vault's six events. Every user has their own vault contract, so the app decides which rows belong to a subscribed vault.
- The webhook is a hint, not a source of truth. The app reads the event again from Stellar RPC before writing any message, so a forged request cannot invent an alert.
- Each event is sent to each chat once, even though Goldsky delivers at least once.
- Alerts need `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, `GOLDSKY_WEBHOOK_SECRET` and the two Upstash variables. Without them the card is hidden.

## How it works

Every action the keys authorise is bound to a domain-separated SHA-256 digest, identical in Rust and TypeScript:

```text
SHA-256("PULLCORD_V1:" || network_id || contract_id (XDR) || action_tag || nonce_u64_be || action fields)
```

- The hot key signs this digest with Ed25519 (`spend_fast`, `queue_transfer`). A wallet cannot be the hot key because the contract verifies a raw Ed25519 signature over the digest, so the app generates a dedicated device key. The wallet is only used to fund the vault.
- The rescue key signs it with ML-DSA-65 under the context `pullcord:v1`. The contract verifies it with the native host function (`env.crypto().ml_dsa_65_verify`). Each rescue action consumes a nonce, so a signature cannot be replayed.
- The Safe Haven address is part of the signed digest, so a relay cannot swap the destination.
- `__check_auth` rejects every external authorisation of the vault, so a thief cannot bypass `queue_transfer` by calling the token contract directly (`DirectAuthForbidden`).
- `test-vectors/pullcord-vectors.json` holds golden digests generated by TypeScript and asserted byte for byte by the Rust tests.

**Tests.** CI runs on every push (badge above): Clippy with warnings treated as errors, `cargo test --workspace`, the app-logic tests (`node --test scripts/*.test.mjs`: relay policy, unfreeze planning, alerts, recovery, and the app's signing digests against the golden vectors), the SDK and relay builds and Vitest tests, and the web app's lint and production build. `cargo test --workspace` runs 18 contract tests: fast lane limits and allowlist, daily-cap rollover, queue and settle after the delay, cord cancel/freeze/sweep, wrong key / wrong context / replayed nonce, swapped Safe Haven, hot key cannot unfreeze or edit settings, direct-transfer bypass, hot key revoked after the cord, golden digest vectors, rescue-signed key rotation with unfreeze, a frozen vault refusing to settle a queued transfer, cancelled transfers staying cancelled, the exact end of the delay, removal from the trusted list, replayed unfreeze signatures, re-initialisation and invalid settings, and a conservation test that runs mixed deposits, sends, queues, settles, cord pulls and unfreezes from four fixed seeds and checks after every step that no tUSDC appears or disappears.

**The relay.** The server only relays whitelisted methods on whitelisted contracts, simulates each transaction before submitting it, and refuses any whose fee exceeds `MAX_SPONSORED_FEE_STROOPS`. Requests are schema-validated and the session token is verified before any shared budget is spent. The sponsor secret is read only on the server and never returned or logged.

**Protecting the Testnet sponsor.** The relay pays fees, so the endpoints that cost the sponsor money are guarded:

- A small **proof-of-work** challenge (`GET /api/challenge`, `POW_DIFFICULTY_BITS`, default 18) is required to provision a demo, create a vault or use the faucet.
- Per-network and per-address rate limits, a faucet cap per request, and a **daily sponsored-transaction budget** (`SPONSOR_MAX_TX_PER_DAY`).
- A **sponsor balance floor** (`SPONSOR_MIN_BALANCE_XLM`): below it, new provisioning pauses and the app falls back to Verified Replay instead of failing half-way.
- **Rescue calls are exempt** from the shared budget and the balance floor. `pull_cord` and `rotate_hot_key` have their own, separate limits, so spending up the day's allowance cannot lock an owner out of the cord. They are still token-checked, allow-listed and simulated before submission, so a request without a valid rescue signature costs nothing.
- Counters are shared through Upstash Redis when `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` are set; otherwise they live in each server instance's memory.

## Known limits

- **A new browser cannot send at first.** The device key stays in the browser that made it. After recovery you can pull the cord from the new one. To start sending there without freezing, open **Device key** and choose *Replace device key* with your rescue key file (or *Export* the key on the old browser and *Import* it, then delete the file). Replace is off while transfers are queued, because a key change does not cancel them.
- **The holding delay is set when the vault is created.** The form defaults to 1 hour (minimum 10 seconds); choose 60 seconds for a quick test. Once the delay has passed, anyone can send the settle transaction, so the delay is the owner's window to react. Nothing sends itself: after the delay, press *Send now*.
- **Queued transfers do not reserve funds.** If you queue more than the vault holds, the transfer that no longer fits fails when you send it.
- **The daily cap counts instant payments only, and resets at 00:00 UTC** (not a rolling 24 hours). A thief who spends just before and just after the reset could move up to twice the cap in a few minutes. Queued transfers are controlled by the delay and the cord.
- **One cancel per cord.** `pull_cord` cancels one queued transfer per call. Other queued transfers cannot settle while the vault is frozen (`settle_queued` rejects frozen vaults), and the unfreeze flow cancels them before reopening it.
- **One token per cord.** `pull_cord` sweeps the one token it is given. A vault holding several tokens needs one pull for each.
- **Idle vaults are not kept alive.** The contract does not extend the lifetime of its own instance storage, so a vault left untouched for long enough can be archived by the network and would need restoring before use.
- **Unfreezing needs the rescue key.** A frozen vault stays frozen until the owner runs a rescue-signed `rotate_hot_key`. The app first cancels every open queued transfer (one signature each), then installs a new device key. It refuses to unfreeze if it cannot read every queued transfer, and it reads at most 200.
- **Trusted addresses can be checked, not listed.** Under *Trusted addresses* you can check any address and add or remove it with the rescue key file. The contract stores one flag per address, so the app cannot show the whole list.
- **Alerts are best-effort.** They depend on Goldsky, the app and Telegram being up, and they warn you without stopping anything: the holding-lane delay and the cord do that. A fast-lane spend has already happened when its alert arrives. The app stores the Telegram chat ID and the vault it is connected to.
- **The app limits sponsored requests.** The faucet gives up to 100 tUSDC per request, 3 requests per hour per wallet; vault creation is capped at 5 per hour per wallet. There are also per-network limits.
- **The fee sponsor is a trusted relay for liveness, not for safety.** If it is down, you cannot submit through the app; it can never forge a rescue signature or redirect funds.
- **Without Redis, rate limits and proof-of-work replay tracking are per server instance.** On serverless hosting they reset when an instance restarts, so they are best-effort protection for the Testnet sponsor, not a guarantee.
- **The outer transaction is an ordinary Ed25519 transaction** paid by the sponsor. The ML-DSA-65 signature authorises the vault action, not the transaction envelope.
- **Demo sessions use stateless signed tokens** derived from the sponsor secret; they are not audited.

## Run it locally

```bash
npm install
cp .env.example .env
npm run dev          # http://localhost:3000
```

Without `SPONSOR_SECRET` the app runs in **Verified Replay** mode (read-only, labelled, built from `deployments/testnet.json`). For live mode on your own clone, set `SPONSOR_SECRET` to a Testnet secret key that you funded with Friendbot, and point `TEST_USDC_CONTRACT_ID` at a tUSDC token that this key administers (the token above is administered by the hosted app's sponsor, so minting on it requires that key). `scripts/deploy-testnet.ts` deploys both contracts and rewrites `deployments/testnet.json`; it also needs the Rust toolchain, `stellar-cli` and the `apps/api` dependencies.

Environment variables are documented in `.env.example`.

Contracts:

```bash
./scripts/build.sh            # builds both contracts to wasm32v1-none
cargo test --workspace
```

SDK and relay tests (each folder installs on its own):

```bash
(cd packages/client && npm install && npm run build && npm test)
(cd apps/api && npm install && npm test)   # needs the SDK built first
```

Requirements: Node 22.12+, Rust 1.93+ with the `wasm32v1-none` target, `stellar-cli` 30+ for building the contracts.

## Repository guide

```text
app/, components/, lib/    Next.js 15 app (3 tabs + Proofs drawer, SVG illustrations) and same-origin /api routes
contracts/pullcord_vault/  The vault: fast lane, holding lane, pull_cord, rotate_hot_key, ML-DSA-65
contracts/test_usdc/       Mintable test token (7 decimals) so the demo needs no trustlines
packages/client/           Standalone TypeScript SDK (digests, signing helpers) + Vitest tests
apps/api/                  Standalone Fastify relay reference + Vitest tests
lib/pullcord/              The app's own copy of the SDK signing code, checked against the same golden vectors
scripts/                   build, deploy, end-to-end run, golden vectors, verify-testnet, app-logic tests
test-vectors/              Cross-language golden digest vectors
goldsky/                   Goldsky pipeline that feeds the alerts
deployments/testnet.json   Public Testnet IDs, WASM hashes and the recorded run (no secrets)
```

## License

MIT. See [LICENSE](LICENSE).
