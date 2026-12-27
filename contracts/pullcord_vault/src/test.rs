use super::*;
use ed25519_dalek::{Signer as EdSigner, SigningKey as EdSigningKey};
use ml_dsa::{Keypair as _, MlDsa65, SigningKey as MlSigningKey};
use soroban_sdk::{
    auth::CustomAccountInterface,
    testutils::{Address as _, Ledger as _, MockAuth, MockAuthInvoke},
    token, vec, Address, Bytes, BytesN, Env, IntoVal, Vec,
};
use test_usdc::{TestUsdc, TestUsdcClient};

pub struct Setup {
    pub env: Env,
    pub token_id: Address,
    pub vault_id: Address,
    pub allowed: Address,
    pub hot_sk: EdSigningKey,
    pub hot_pub: BytesN<32>,
    pub rescue_sk: MlSigningKey<MlDsa65>,
}

pub const FAST_CAP: i128 = 100_0000000;
pub const DAILY_CAP: i128 = 250_0000000;
pub const DELAY: u64 = 60;
pub const START_TS: u64 = 1_000_000;

fn assert_contract_error<T: core::fmt::Debug>(res: T, expected: Error) {
    let debug = std::format!("{:?}", res);
    let code = expected as u32;
    let ok = debug.contains(&std::format!("Contract, #{}", code))
        || debug.contains(&std::format!("from_contract_error({})", code))
        || debug.contains(&std::format!("Contract({})", code));
    assert!(
        ok,
        "expected contract error {:?} (#{}), got: {}",
        expected, code, debug
    );
}

fn hot_sign(env: &Env, sk: &EdSigningKey, digest: &BytesN<32>) -> BytesN<64> {
    let sig = sk.sign(&digest.to_array());
    BytesN::from_array(env, &sig.to_bytes())
}

fn rescue_sign(
    env: &Env,
    sk: &MlSigningKey<MlDsa65>,
    digest: &BytesN<32>,
    ctx: &[u8],
) -> BytesN<3309> {
    let sig = sk
        .expanded_key()
        .sign_deterministic(&digest.to_array(), ctx)
        .unwrap();
    let arr: [u8; 3309] = sig.encode().as_slice().try_into().unwrap();
    BytesN::from_array(env, &arr)
}

fn setup_with_env(env: Env) -> Setup {
    env.mock_all_auths();
    env.ledger().set_timestamp(START_TS);
    let admin = Address::generate(&env);
    let token_id = env.register(TestUsdc, (admin.clone(),));
    let vault_id = env.register(PullCordVault, ());

    let hot_sk = EdSigningKey::from_bytes(&[0x11u8; 32]);
    let hot_pub = BytesN::from_array(&env, &hot_sk.verifying_key().to_bytes());

    let rescue_seed = ml_dsa::Seed::from([0x42u8; 32]);
    let rescue_sk = MlSigningKey::<MlDsa65>::from_seed(&rescue_seed);
    let rescue_pub_slice = rescue_sk.verifying_key().encode();
    let rescue_pub_arr: [u8; 1952] = rescue_pub_slice.as_slice().try_into().unwrap();
    let rescue_pub = BytesN::from_array(&env, &rescue_pub_arr);

    let allowed = Address::generate(&env);
    let vault = PullCordVaultClient::new(&env, &vault_id);
    vault.init(
        &hot_pub,
        &rescue_pub,
        &FAST_CAP,
        &DAILY_CAP,
        &DELAY,
        &vec![&env, allowed.clone()],
    );

    let test_token = TestUsdcClient::new(&env, &token_id);
    test_token.mint(&vault_id, &5000_0000000);

    Setup {
        env,
        token_id,
        vault_id,
        allowed,
        hot_sk,
        hot_pub,
        rescue_sk,
    }
}

fn setup() -> Setup {
    setup_with_env(Env::default())
}

fn sign_spend_digest(
    s: &Setup,
    token: &Address,
    to: &Address,
    amount: i128,
    nonce: u64,
) -> BytesN<64> {
    let digest = PullCordVault::digest_spend_fast(
        &s.env,
        &s.env.ledger().network_id(),
        &s.vault_id,
        token,
        to,
        amount,
        nonce,
    );
    hot_sign(&s.env, &s.hot_sk, &digest)
}

fn sign_queue_digest(
    s: &Setup,
    token: &Address,
    to: &Address,
    amount: i128,
    nonce: u64,
) -> BytesN<64> {
    let digest = PullCordVault::digest_queue_transfer(
        &s.env,
        &s.env.ledger().network_id(),
        &s.vault_id,
        token,
        to,
        amount,
        nonce,
    );
    hot_sign(&s.env, &s.hot_sk, &digest)
}

fn sign_pull_digest(
    s: &Setup,
    cancel_id: Option<u64>,
    token: &Address,
    safe_recipient: &Address,
    nonce: u64,
    sk: &MlSigningKey<MlDsa65>,
    ctx: &[u8],
) -> BytesN<3309> {
    let digest = PullCordVault::digest_pull_cord(
        &s.env,
        &s.env.ledger().network_id(),
        &s.vault_id,
        cancel_id,
        token,
        safe_recipient,
        nonce,
    );
    rescue_sign(&s.env, sk, &digest, ctx)
}

fn sign_rotate_digest(
    s: &Setup,
    new_hot_key: &BytesN<32>,
    unfreeze: bool,
    nonce: u64,
    sk: &MlSigningKey<MlDsa65>,
) -> BytesN<3309> {
    let digest = PullCordVault::digest_rotate_hot_key(
        &s.env,
        &s.env.ledger().network_id(),
        &s.vault_id,
        new_hot_key,
        unfreeze,
        nonce,
    );
    rescue_sign(&s.env, sk, &digest, MLDSA_CONTEXT)
}

fn sign_allow_digest(
    s: &Setup,
    target: &Address,
    allowed: bool,
    nonce: u64,
    sk: &MlSigningKey<MlDsa65>,
) -> BytesN<3309> {
    let digest = PullCordVault::digest_set_allowlist(
        &s.env,
        &s.env.ledger().network_id(),
        &s.vault_id,
        target,
        allowed,
        nonce,
    );
    rescue_sign(&s.env, sk, &digest, MLDSA_CONTEXT)
}

#[test]
fn test_fast_lane_within_cap_and_allowlist() {
    let s = setup();
    let vault = PullCordVaultClient::new(&s.env, &s.vault_id);
    let token = token::Client::new(&s.env, &s.token_id);
    let coffee = Address::generate(&s.env);
    let sig0 = sign_spend_digest(&s, &s.token_id, &coffee, 15_0000000, 0);
    vault.spend_fast(&s.token_id, &coffee, &15_0000000, &0, &sig0);
    assert_eq!(token.balance(&coffee), 15_0000000);

    let sig1 = sign_spend_digest(&s, &s.token_id, &s.allowed, 150_0000000, 1);
    vault.spend_fast(&s.token_id, &s.allowed, &150_0000000, &1, &sig1);
    assert_eq!(token.balance(&s.allowed), 150_0000000);
    let status = vault.get_status();
    assert_eq!(status.hot_nonce, 2);
    assert_eq!(status.daily_spent, 165_0000000);
    assert!(vault.is_allowed(&s.allowed));

    let random = Address::generate(&s.env);
    let sig2 = sign_spend_digest(&s, &s.token_id, &random, 150_0000000, 2);
    let res = vault.try_spend_fast(&s.token_id, &random, &150_0000000, &2, &sig2);
    assert_contract_error(res, Error::ExceedsFastLane);
}

#[test]
fn test_fast_lane_rejects_over_cap_and_daily_limit_rollover() {
    let s = setup();
    let vault = PullCordVaultClient::new(&s.env, &s.vault_id);
    let token = token::Client::new(&s.env, &s.token_id);
    let merchant = Address::generate(&s.env);

    let sig0 = sign_spend_digest(&s, &s.token_id, &merchant, 100_0000000, 0);
    vault.spend_fast(&s.token_id, &merchant, &100_0000000, &0, &sig0);

    let sig1 = sign_spend_digest(&s, &s.token_id, &merchant, 101_0000000, 1);
    let over = vault.try_spend_fast(&s.token_id, &merchant, &101_0000000, &1, &sig1);
    assert_contract_error(over, Error::ExceedsFastLane);

    let sig2 = sign_spend_digest(&s, &s.token_id, &s.allowed, 150_0000000, 1);
    vault.spend_fast(&s.token_id, &s.allowed, &150_0000000, &1, &sig2);

    let sig3 = sign_spend_digest(&s, &s.token_id, &s.allowed, 1_0000000, 2);
    let over_daily = vault.try_spend_fast(&s.token_id, &s.allowed, &1_0000000, &2, &sig3);
    assert_contract_error(over_daily, Error::ExceedsFastLane);

    s.env.ledger().set_timestamp(START_TS + 86_400);
    let sig4 = sign_spend_digest(&s, &s.token_id, &merchant, 15_0000000, 2);
    vault.spend_fast(&s.token_id, &merchant, &15_0000000, &2, &sig4);
    let status = vault.get_status();
    assert_eq!(status.daily_spent, 15_0000000);
    assert_eq!(status.hot_nonce, 3);
    assert_eq!(token.balance(&merchant), 115_0000000);
}

#[test]
fn test_queue_and_settle_after_delay() {
    let s = setup();
    let vault = PullCordVaultClient::new(&s.env, &s.vault_id);
    let token = token::Client::new(&s.env, &s.token_id);
    let thief = Address::generate(&s.env);

    let sig = sign_queue_digest(&s, &s.token_id, &thief, 4500_0000000, 0);
    let id = vault.queue_transfer(&s.token_id, &thief, &4500_0000000, &0, &sig);
    assert_eq!(id, 1);
    let pending = vault.get_pending(&1).unwrap();
    assert_eq!(pending.execute_after, START_TS + DELAY);
    assert!(!pending.cancelled);
    assert!(!pending.settled);

    let early = vault.try_settle_queued(&id);
    assert_contract_error(early, Error::TimelockNotElapsed);

    s.env.ledger().set_timestamp(START_TS + DELAY);
    vault.settle_queued(&id);
    assert_eq!(token.balance(&thief), 4500_0000000);
    let settled = vault.get_pending(&id).unwrap();
    assert!(settled.settled);

    let again = vault.try_settle_queued(&id);
    assert_contract_error(again, Error::AlreadyCancelled);
    let missing = vault.try_settle_queued(&99);
    assert_contract_error(missing, Error::PendingNotFound);
}

#[test]
fn test_pull_cord_cancels_freezes_and_sweeps_all() {
    let s = setup();
    let vault = PullCordVaultClient::new(&s.env, &s.vault_id);
    let token = token::Client::new(&s.env, &s.token_id);
    let thief = Address::generate(&s.env);
    let safe_haven = Address::generate(&s.env);

    let coffee = Address::generate(&s.env);
    let spend_sig = sign_spend_digest(&s, &s.token_id, &coffee, 15_0000000, 0);
    vault.spend_fast(&s.token_id, &coffee, &15_0000000, &0, &spend_sig);

    let qsig = sign_queue_digest(&s, &s.token_id, &thief, 4500_0000000, 1);
    let id = vault.queue_transfer(&s.token_id, &thief, &4500_0000000, &1, &qsig);

    let sig = sign_pull_digest(
        &s,
        Some(id),
        &s.token_id,
        &safe_haven,
        0,
        &s.rescue_sk,
        MLDSA_CONTEXT,
    );
    vault.pull_cord(&Some(id), &s.token_id, &safe_haven, &0, &sig);

    let pending = vault.get_pending(&id).unwrap();
    assert!(pending.cancelled);
    let status = vault.get_status();
    assert!(status.frozen);
    assert_eq!(status.rescue_nonce, 1);
    assert_eq!(token.balance(&s.vault_id), 0);
    assert_eq!(token.balance(&safe_haven), 4985_0000000);
    assert_eq!(token.balance(&thief), 0);

    // Even while already frozen, rescue nonce 1 can sweep late incoming funds.
    TestUsdcClient::new(&s.env, &s.token_id).mint(&s.vault_id, &100_0000000);
    let safe2 = Address::generate(&s.env);
    let sig2 = sign_pull_digest(
        &s,
        None,
        &s.token_id,
        &safe2,
        1,
        &s.rescue_sk,
        MLDSA_CONTEXT,
    );
    vault.pull_cord(&None, &s.token_id, &safe2, &1, &sig2);
    assert_eq!(token.balance(&safe2), 100_0000000);
    assert_eq!(vault.get_status().rescue_nonce, 2);
}

#[test]
fn test_pull_cord_rejects_wrong_mldsa_key_and_wrong_context_and_replayed_nonce() {
    let s = setup();
    let vault = PullCordVaultClient::new(&s.env, &s.vault_id);
    let safe_haven = Address::generate(&s.env);

    let other_seed = ml_dsa::Seed::from([0x99u8; 32]);
    let wrong_sk = MlSigningKey::<MlDsa65>::from_seed(&other_seed);
    let wrong_sig = sign_pull_digest(
        &s,
        None,
        &s.token_id,
        &safe_haven,
        0,
        &wrong_sk,
        MLDSA_CONTEXT,
    );
    let r1 = vault.try_pull_cord(&None, &s.token_id, &safe_haven, &0, &wrong_sig);
    assert!(r1.is_err());

    let wrong_ctx_sig = sign_pull_digest(
        &s,
        None,
        &s.token_id,
        &safe_haven,
        0,
        &s.rescue_sk,
        b"wrong-context",
    );
    let r2 = vault.try_pull_cord(&None, &s.token_id, &safe_haven, &0, &wrong_ctx_sig);
    assert!(r2.is_err());
    assert!(!vault.get_status().frozen);

    let good_sig = sign_pull_digest(
        &s,
        None,
        &s.token_id,
        &safe_haven,
        0,
        &s.rescue_sk,
        MLDSA_CONTEXT,
    );
    vault.pull_cord(&None, &s.token_id, &safe_haven, &0, &good_sig);
    assert!(vault.get_status().frozen);

    let replay = vault.try_pull_cord(&None, &s.token_id, &safe_haven, &0, &good_sig);
    assert_contract_error(replay, Error::BadNonce);
}

#[test]
fn test_pull_cord_rejects_swapped_safe_recipient_phishing() {
    let s = setup();
    let vault = PullCordVaultClient::new(&s.env, &s.vault_id);
    let safe_haven = Address::generate(&s.env);
    let attacker = Address::generate(&s.env);

    let sig_for_safe = sign_pull_digest(
        &s,
        None,
        &s.token_id,
        &safe_haven,
        0,
        &s.rescue_sk,
        MLDSA_CONTEXT,
    );
    let res = vault.try_pull_cord(&None, &s.token_id, &attacker, &0, &sig_for_safe);
    assert!(res.is_err());
    let status = vault.get_status();
    assert!(!status.frozen);
    assert_eq!(status.rescue_nonce, 0);
    let token = token::Client::new(&s.env, &s.token_id);
    assert_eq!(token.balance(&s.vault_id), 5000_0000000);
}

#[test]
fn test_hot_key_cannot_unfreeze_rotate_or_modify_allowlist() {
    let s = setup();
    let vault = PullCordVaultClient::new(&s.env, &s.vault_id);
    let thief = Address::generate(&s.env);

    // The hot key cannot satisfy any ML-DSA-65 gated entrypoint.
    let fake_sig = BytesN::from_array(&s.env, &[1u8; 3309]);
    let allow_res = vault.try_set_allowlist(&thief, &true, &0, &fake_sig);
    assert!(allow_res.is_err());
    let rotate_sig = sign_rotate_digest(
        &s,
        &s.hot_pub,
        true,
        0,
        &s.rescue_sk,
    );
    // Valid rescue signature is only accepted with the rescue key; replaying it via
    // hot key-shaped calls still cannot be minted by the hot key itself. Here we
    // assert a bogus hot-key-derived signature fails.
    let bogus = BytesN::from_array(&s.env, &[0u8; 3309]);
    let rotate_res = vault.try_rotate_hot_key(&s.hot_pub, &true, &0, &bogus);
    assert!(rotate_res.is_err());
    assert!(!vault.is_allowed(&thief));
    assert!(!vault.get_status().frozen);
    let _ = rotate_sig;

    // Even a valid rescue rotation cannot be triggered by hot key because the hot
    // key has no API surface to produce an ML-DSA signature.
    let status = vault.get_status();
    assert_eq!(status.hot_key, s.hot_pub);
    assert_eq!(status.rescue_nonce, 0);
}

#[test]
fn test_direct_token_transfer_bypass_blocked_by_check_auth() {
    let s = setup();
    let token = token::Client::new(&s.env, &s.token_id);
    let thief = Address::generate(&s.env);
    let amount = 100_0000000;

    // Supply a real authorization entry for the vault contract address. Since
    // the vault is a custom account, the host invokes its __check_auth, which
    // must unconditionally reject with DirectAuthForbidden.
    let invoke = MockAuthInvoke {
        contract: &s.token_id,
        fn_name: "transfer",
        args: (&s.vault_id, &thief, &amount).into_val(&s.env),
        sub_invokes: &[],
    };
    let mock = MockAuth {
        address: &s.vault_id,
        invoke: &invoke,
    };
    let entry: soroban_sdk::xdr::SorobanAuthorizationEntry = (&mock).into();
    s.env.set_auths(&[entry]);

    // Calling the custom-account hook directly proves it returns the exact
    // DirectAuthForbidden contract error (#11) for every auth request.
    let payload = s.env.crypto().sha256(&Bytes::from_array(&s.env, &[0u8; 32]));
    let hook_result = <PullCordVault as CustomAccountInterface>::__check_auth(
        s.env.clone(),
        payload,
        (),
        Vec::new(&s.env),
    );
    assert_eq!(hook_result, Err(Error::DirectAuthForbidden));

    let balance_before = token.balance(&s.vault_id);
    let failed = token.try_transfer(&s.vault_id, &thief, &amount);
    assert!(failed.is_err(), "direct vault transfer must be rejected");
    assert_eq!(token.balance(&s.vault_id), balance_before);
    assert_eq!(token.balance(&thief), 0);
}

#[test]
fn test_hot_key_revoked_after_cord_pulled() {
    let s = setup();
    let vault = PullCordVaultClient::new(&s.env, &s.vault_id);
    let safe_haven = Address::generate(&s.env);
    let thief = Address::generate(&s.env);

    let sig = sign_pull_digest(
        &s,
        None,
        &s.token_id,
        &safe_haven,
        0,
        &s.rescue_sk,
        MLDSA_CONTEXT,
    );
    vault.pull_cord(&None, &s.token_id, &safe_haven, &0, &sig);

    let spend_sig = sign_spend_digest(&s, &s.token_id, &thief, 5_0000000, 0);
    let spend = vault.try_spend_fast(&s.token_id, &thief, &5_0000000, &0, &spend_sig);
    assert_contract_error(spend, Error::HotKeyRevoked);

    let queue_sig = sign_queue_digest(&s, &s.token_id, &thief, 5_0000000, 0);
    let queue = vault.try_queue_transfer(&s.token_id, &thief, &5_0000000, &0, &queue_sig);
    assert_contract_error(queue, Error::HotKeyRevoked);

    let settle = vault.try_settle_queued(&1);
    assert_contract_error(settle, Error::HotKeyRevoked);
}

#[test]
fn test_golden_digest_vectors_match_ts() {
    let raw = include_str!("../../../test-vectors/pullcord-vectors.json");
    let doc: serde_json::Value = serde_json::from_str(raw).unwrap();
    let env = Env::default();
    let network_id_arr: [u8; 32] =
        hex::decode(doc["networkId"].as_str().unwrap()).unwrap().try_into().unwrap();
    let network_id = BytesN::from_array(&env, &network_id_arr);
    let contract_id = Address::from_str(&env, doc["contractId"].as_str().unwrap());
    assert_eq!(doc["context"].as_str().unwrap(), "pullcord:v1");
    assert_eq!(MLDSA_CONTEXT, b"pullcord:v1");

    for vector in doc["vectors"].as_array().unwrap() {
        let action = vector["action"].as_str().unwrap();
        let nonce: u64 = vector["nonce"].as_str().unwrap().parse().unwrap();
        let expected = vector["digest"].as_str().unwrap();
        let digest = match action {
            "SPEND_FAST" => {
                let token = Address::from_str(&env, vector["token"].as_str().unwrap());
                let to = Address::from_str(&env, vector["to"].as_str().unwrap());
                let amount: i128 = vector["amount"].as_str().unwrap().parse().unwrap();
                PullCordVault::digest_spend_fast(
                    &env,
                    &network_id,
                    &contract_id,
                    &token,
                    &to,
                    amount,
                    nonce,
                )
            }
            "QUEUE_TX" => {
                let token = Address::from_str(&env, vector["token"].as_str().unwrap());
                let to = Address::from_str(&env, vector["to"].as_str().unwrap());
                let amount: i128 = vector["amount"].as_str().unwrap().parse().unwrap();
                PullCordVault::digest_queue_transfer(
                    &env,
                    &network_id,
                    &contract_id,
                    &token,
                    &to,
                    amount,
                    nonce,
                )
            }
            "PULL_CORD" => {
                let token = Address::from_str(&env, vector["token"].as_str().unwrap());
                let safe = Address::from_str(&env, vector["safeRecipient"].as_str().unwrap());
                let cancel_id = match &vector["cancelId"] {
                    serde_json::Value::Null => None,
                    other => Some(other.as_str().unwrap().parse::<u64>().unwrap()),
                };
                PullCordVault::digest_pull_cord(
                    &env,
                    &network_id,
                    &contract_id,
                    cancel_id,
                    &token,
                    &safe,
                    nonce,
                )
            }
            "ROTATE_KEY" => {
                let key_arr: [u8; 32] =
                    hex::decode(vector["newHotKey"].as_str().unwrap()).unwrap().try_into().unwrap();
                let new_hot = BytesN::from_array(&env, &key_arr);
                let unfreeze = vector["unfreeze"].as_bool().unwrap();
                PullCordVault::digest_rotate_hot_key(
                    &env,
                    &network_id,
                    &contract_id,
                    &new_hot,
                    unfreeze,
                    nonce,
                )
            }
            "SET_ALLOW" => {
                let target = Address::from_str(&env, vector["target"].as_str().unwrap());
                let allowed = vector["allowed"].as_bool().unwrap();
                PullCordVault::digest_set_allowlist(
                    &env,
                    &network_id,
                    &contract_id,
                    &target,
                    allowed,
                    nonce,
                )
            }
            other => panic!("unknown action {other}"),
        };
        assert_eq!(
            hex::encode(digest.to_array()),
            expected,
            "vector {} mismatch",
            vector["name"]
        );
    }
}

#[test]
fn test_rotate_hot_key_with_mldsa_and_unfreeze() {
    let s = setup();
    let vault = PullCordVaultClient::new(&s.env, &s.vault_id);
    let token = token::Client::new(&s.env, &s.token_id);
    let safe_haven = Address::generate(&s.env);
    let thief = Address::generate(&s.env);

    let pull_sig = sign_pull_digest(
        &s,
        None,
        &s.token_id,
        &safe_haven,
        0,
        &s.rescue_sk,
        MLDSA_CONTEXT,
    );
    vault.pull_cord(&None, &s.token_id, &safe_haven, &0, &pull_sig);
    assert!(vault.get_status().frozen);

    let new_hot_sk = EdSigningKey::from_bytes(&[0x77u8; 32]);
    let new_hot_pub = BytesN::from_array(&s.env, &new_hot_sk.verifying_key().to_bytes());
    let rotate_sig = sign_rotate_digest(&s, &new_hot_pub, true, 1, &s.rescue_sk);
    vault.rotate_hot_key(&new_hot_pub, &true, &1, &rotate_sig);

    let status = vault.get_status();
    assert_eq!(status.hot_key, new_hot_pub);
    assert_eq!(status.hot_nonce, 0);
    assert_eq!(status.rescue_nonce, 2);
    assert!(!status.frozen);

    // Refill the vault after the rescue sweep so the rotated hot key can spend.
    TestUsdcClient::new(&s.env, &s.token_id).mint(&s.vault_id, &100_0000000);

    // Old hot key signature is rejected because the key changed.
    let old_digest = PullCordVault::digest_spend_fast(
        &s.env,
        &s.env.ledger().network_id(),
        &s.vault_id,
        &s.token_id,
        &thief,
        5_0000000,
        0,
    );
    let old_sig = hot_sign(&s.env, &s.hot_sk, &old_digest);
    let old_res = vault.try_spend_fast(&s.token_id, &thief, &5_0000000, &0, &old_sig);
    assert!(old_res.is_err());

    // New hot key spends successfully.
    let new_sig = hot_sign(&s.env, &new_hot_sk, &old_digest);
    vault.spend_fast(&s.token_id, &thief, &5_0000000, &0, &new_sig);
    let thief_addr = Address::generate(&s.env);
    let d2 = PullCordVault::digest_spend_fast(
        &s.env,
        &s.env.ledger().network_id(),
        &s.vault_id,
        &s.token_id,
        &thief_addr,
        5_0000000,
        1,
    );
    let s2 = hot_sign(&s.env, &new_hot_sk, &d2);
    vault.spend_fast(&s.token_id, &thief_addr, &5_0000000, &1, &s2);
    assert_eq!(token.balance(&thief), 5_0000000);
    assert_eq!(token.balance(&thief_addr), 5_0000000);

    // Valid rescue-gated allowlist update works and increments rescue nonce.
    let allow_sig = sign_allow_digest(&s, &thief, true, 2, &s.rescue_sk);
    vault.set_allowlist(&thief, &true, &2, &allow_sig);
    assert!(vault.is_allowed(&thief));
    assert_eq!(vault.get_status().rescue_nonce, 3);
}

/// Small deterministic generator, so a failing sequence can be replayed from its seed.
struct Rng(u64);

impl Rng {
    fn below(&mut self, n: u64) -> u64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        self.0 % n
    }
}

/// Mixed deposits, spends, queues, settles, cord pulls and unfreezes. After every step the tUSDC
/// ever deposited must equal what is in the vault plus what was paid out or swept, and each call
/// must succeed or fail as a simple model of the vault's rules predicts.
#[test]
fn test_no_tusdc_is_created_or_lost_across_mixed_sequences() {
    const UNIT: i128 = 1_0000000;
    let mut done = [0u32; 5]; // fast spends, queues, settles, cord pulls, unfreezes

    for seed in [1u64, 7, 42, 2026] {
        let s = setup();
        let vault = PullCordVaultClient::new(&s.env, &s.vault_id);
        let token = token::Client::new(&s.env, &s.token_id);
        let mint = TestUsdcClient::new(&s.env, &s.token_id);
        let merchant = Address::generate(&s.env);
        let safe_haven = Address::generate(&s.env);
        let mut rng = Rng(seed.wrapping_mul(0x9E37_79B9_7F4A_7C15));

        let mut deposited = 5000 * UNIT; // minted by setup()
        let mut balance = deposited;
        let mut frozen = false;
        let mut now = START_TS;
        let mut day = now / 86_400;
        let mut spent_today = 0i128;
        let mut hot_nonce = 0u64;
        let mut rescue_nonce = 0u64;
        // (id, amount, execute_after, still open)
        let mut queued: std::vec::Vec<(u64, i128, u64, bool)> = std::vec::Vec::new();

        for step in 0..80 {
            match rng.below(7) {
                0 => {
                    let amount = (1 + rng.below(300) as i128) * UNIT;
                    mint.mint(&s.vault_id, &amount);
                    deposited += amount;
                    balance += amount;
                }
                1 => {
                    let amount = (1 + rng.below(180) as i128) * UNIT;
                    let trusted = rng.below(2) == 0;
                    let to = if trusted { &s.allowed } else { &merchant };
                    if now / 86_400 != day {
                        day = now / 86_400;
                        spent_today = 0;
                    }
                    let expected = !frozen
                        && (amount <= FAST_CAP || trusted)
                        && spent_today + amount <= DAILY_CAP
                        && amount <= balance;
                    let sig = sign_spend_digest(&s, &s.token_id, to, amount, hot_nonce);
                    let ok = vault
                        .try_spend_fast(&s.token_id, to, &amount, &hot_nonce, &sig)
                        .is_ok();
                    assert_eq!(ok, expected, "spend_fast, seed {seed} step {step}");
                    if ok {
                        hot_nonce += 1;
                        spent_today += amount;
                        balance -= amount;
                        done[0] += 1;
                    }
                }
                2 => {
                    let amount = (1 + rng.below(2000) as i128) * UNIT;
                    let sig = sign_queue_digest(&s, &s.token_id, &merchant, amount, hot_nonce);
                    let res = vault.try_queue_transfer(
                        &s.token_id,
                        &merchant,
                        &amount,
                        &hot_nonce,
                        &sig,
                    );
                    assert_eq!(res.is_ok(), !frozen, "queue_transfer, seed {seed} step {step}");
                    if !frozen {
                        let id = vault.get_status().next_pending_id - 1;
                        queued.push((id, amount, now + DELAY, true));
                        hot_nonce += 1;
                        done[1] += 1;
                    }
                }
                3 => {
                    if queued.is_empty() {
                        continue;
                    }
                    let i = rng.below(queued.len() as u64) as usize;
                    let (id, amount, execute_after, open) = queued[i];
                    let expected = !frozen && open && now >= execute_after && amount <= balance;
                    let ok = vault.try_settle_queued(&id).is_ok();
                    assert_eq!(ok, expected, "settle_queued, seed {seed} step {step}");
                    if ok {
                        queued[i].3 = false;
                        balance -= amount;
                        done[2] += 1;
                    }
                }
                4 => {
                    // Pull the cord now and then, not so often that nothing else can run.
                    if rng.below(2) == 0 {
                        continue;
                    }
                    let open = queued.iter().position(|q| q.3);
                    let cancel = open.map(|i| queued[i].0);
                    let sig = sign_pull_digest(
                        &s,
                        cancel,
                        &s.token_id,
                        &safe_haven,
                        rescue_nonce,
                        &s.rescue_sk,
                        MLDSA_CONTEXT,
                    );
                    vault.pull_cord(&cancel, &s.token_id, &safe_haven, &rescue_nonce, &sig);
                    if let Some(i) = open {
                        queued[i].3 = false;
                    }
                    rescue_nonce += 1;
                    balance = 0;
                    frozen = true;
                    done[3] += 1;
                }
                5 => {
                    if !frozen {
                        continue;
                    }
                    let sig = sign_rotate_digest(&s, &s.hot_pub, true, rescue_nonce, &s.rescue_sk);
                    vault.rotate_hot_key(&s.hot_pub, &true, &rescue_nonce, &sig);
                    rescue_nonce += 1;
                    hot_nonce = 0;
                    frozen = false;
                    done[4] += 1;
                }
                _ => {
                    now += 1 + rng.below(30_000);
                    s.env.ledger().set_timestamp(now);
                }
            }

            assert_eq!(token.balance(&s.vault_id), balance, "seed {seed} step {step}");
            let out = token.balance(&merchant)
                + token.balance(&s.allowed)
                + token.balance(&safe_haven);
            assert_eq!(balance + out, deposited, "seed {seed} step {step}");
        }
    }

    // Guard against a sequence that only ever hits rejections.
    assert!(done.iter().all(|&n| n > 0), "not every action ran: {done:?}");
}

#[test]
fn test_frozen_vault_refuses_to_settle_a_queued_transfer() {
    let s = setup();
    let vault = PullCordVaultClient::new(&s.env, &s.vault_id);
    let token = token::Client::new(&s.env, &s.token_id);
    let thief = Address::generate(&s.env);
    let safe_haven = Address::generate(&s.env);

    let qsig = sign_queue_digest(&s, &s.token_id, &thief, 500_0000000, 0);
    let id = vault.queue_transfer(&s.token_id, &thief, &500_0000000, &0, &qsig);

    // Pull the cord without naming the queued transfer.
    let sig = sign_pull_digest(&s, None, &s.token_id, &safe_haven, 0, &s.rescue_sk, MLDSA_CONTEXT);
    vault.pull_cord(&None, &s.token_id, &safe_haven, &0, &sig);

    // Even with new funds in the vault and the delay over, it cannot leave.
    TestUsdcClient::new(&s.env, &s.token_id).mint(&s.vault_id, &1000_0000000);
    s.env.ledger().set_timestamp(START_TS + DELAY);
    let res = vault.try_settle_queued(&id);
    assert_contract_error(res, Error::HotKeyRevoked);
    assert_eq!(token.balance(&thief), 0);
    assert_eq!(token.balance(&s.vault_id), 1000_0000000);
}

#[test]
fn test_cancelled_transfer_stays_cancelled_after_unfreeze() {
    let s = setup();
    let vault = PullCordVaultClient::new(&s.env, &s.vault_id);
    let token = token::Client::new(&s.env, &s.token_id);
    let thief = Address::generate(&s.env);
    let safe_haven = Address::generate(&s.env);

    let qsig = sign_queue_digest(&s, &s.token_id, &thief, 500_0000000, 0);
    let id = vault.queue_transfer(&s.token_id, &thief, &500_0000000, &0, &qsig);
    let sig = sign_pull_digest(&s, Some(id), &s.token_id, &safe_haven, 0, &s.rescue_sk, MLDSA_CONTEXT);
    vault.pull_cord(&Some(id), &s.token_id, &safe_haven, &0, &sig);
    let rotate = sign_rotate_digest(&s, &s.hot_pub, true, 1, &s.rescue_sk);
    vault.rotate_hot_key(&s.hot_pub, &true, &1, &rotate);

    TestUsdcClient::new(&s.env, &s.token_id).mint(&s.vault_id, &1000_0000000);
    s.env.ledger().set_timestamp(START_TS + DELAY);
    let res = vault.try_settle_queued(&id);
    assert_contract_error(res, Error::AlreadyCancelled);
    assert_eq!(token.balance(&thief), 0);
}

#[test]
fn test_settle_opens_exactly_when_the_delay_ends() {
    let s = setup();
    let vault = PullCordVaultClient::new(&s.env, &s.vault_id);
    let token = token::Client::new(&s.env, &s.token_id);
    let to = Address::generate(&s.env);

    let qsig = sign_queue_digest(&s, &s.token_id, &to, 500_0000000, 0);
    let id = vault.queue_transfer(&s.token_id, &to, &500_0000000, &0, &qsig);

    s.env.ledger().set_timestamp(START_TS + DELAY - 1);
    let early = vault.try_settle_queued(&id);
    assert_contract_error(early, Error::TimelockNotElapsed);
    assert_eq!(token.balance(&to), 0);

    s.env.ledger().set_timestamp(START_TS + DELAY);
    vault.settle_queued(&id);
    assert_eq!(token.balance(&to), 500_0000000);
}

#[test]
fn test_removed_address_loses_instant_payments() {
    let s = setup();
    let vault = PullCordVaultClient::new(&s.env, &s.vault_id);
    let token = token::Client::new(&s.env, &s.token_id);
    let amount = 150_0000000; // above the fast cap

    let remove = sign_allow_digest(&s, &s.allowed, false, 0, &s.rescue_sk);
    vault.set_allowlist(&s.allowed, &false, &0, &remove);
    assert!(!vault.is_allowed(&s.allowed));

    let sig = sign_spend_digest(&s, &s.token_id, &s.allowed, amount, 0);
    let res = vault.try_spend_fast(&s.token_id, &s.allowed, &amount, &0, &sig);
    assert_contract_error(res, Error::ExceedsFastLane);
    assert_eq!(token.balance(&s.allowed), 0);
}

#[test]
fn test_old_rescue_signature_cannot_unfreeze_again() {
    let s = setup();
    let vault = PullCordVaultClient::new(&s.env, &s.vault_id);
    let safe_haven = Address::generate(&s.env);

    let first = sign_pull_digest(&s, None, &s.token_id, &safe_haven, 0, &s.rescue_sk, MLDSA_CONTEXT);
    vault.pull_cord(&None, &s.token_id, &safe_haven, &0, &first);
    let unfreeze = sign_rotate_digest(&s, &s.hot_pub, true, 1, &s.rescue_sk);
    vault.rotate_hot_key(&s.hot_pub, &true, &1, &unfreeze);
    let second = sign_pull_digest(&s, None, &s.token_id, &safe_haven, 2, &s.rescue_sk, MLDSA_CONTEXT);
    vault.pull_cord(&None, &s.token_id, &safe_haven, &2, &second);

    // Replaying the earlier unfreeze, with its old nonce or the current one, fails.
    let replay = vault.try_rotate_hot_key(&s.hot_pub, &true, &1, &unfreeze);
    assert_contract_error(replay, Error::BadNonce);
    let renumbered = vault.try_rotate_hot_key(&s.hot_pub, &true, &3, &unfreeze);
    assert!(renumbered.is_err());
    assert!(vault.get_status().frozen);
}

#[test]
fn test_rejects_reinit_bad_settings_and_bad_transfers() {
    let s = setup();
    let vault = PullCordVaultClient::new(&s.env, &s.vault_id);
    let someone = Address::generate(&s.env);
    let rescue_pub = BytesN::from_array(&s.env, &[0u8; 1952]);
    let none: Vec<Address> = Vec::new(&s.env);

    // Nobody can take over a vault by initialising it a second time.
    let again = vault.try_init(&s.hot_pub, &rescue_pub, &FAST_CAP, &DAILY_CAP, &DELAY, &none);
    assert_contract_error(again, Error::AlreadyInitialized);

    let fresh_id = s.env.register(PullCordVault, ());
    let fresh = PullCordVaultClient::new(&s.env, &fresh_id);
    let short = fresh.try_init(&s.hot_pub, &rescue_pub, &FAST_CAP, &DAILY_CAP, &9, &none);
    assert_contract_error(short, Error::InvalidAmount);
    let inverted = fresh.try_init(&s.hot_pub, &rescue_pub, &DAILY_CAP, &FAST_CAP, &DELAY, &none);
    assert_contract_error(inverted, Error::InvalidAmount);

    // These are refused before any signature is looked at.
    let blank = BytesN::from_array(&s.env, &[0u8; 64]);
    let zero = vault.try_spend_fast(&s.token_id, &someone, &0, &0, &blank);
    assert_contract_error(zero, Error::InvalidAmount);
    let negative = vault.try_queue_transfer(&s.token_id, &someone, &-1, &0, &blank);
    assert_contract_error(negative, Error::InvalidAmount);
    let to_self = vault.try_queue_transfer(&s.token_id, &s.vault_id, &1, &0, &blank);
    assert_contract_error(to_self, Error::SelfTransfer);
}
