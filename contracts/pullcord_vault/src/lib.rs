#![no_std]
#[cfg(test)]
extern crate std;
use soroban_sdk::{
    auth::{Context, CustomAccountInterface},
    contract, contracterror, contractevent, contractimpl, contracttype, crypto::Hash,
    panic_with_error, token, xdr::ToXdr, Address, Bytes, BytesN, Env, Vec,
};

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    AlreadyInitialized = 1,
    HotKeyRevoked = 2,
    NotInitialized = 3,
    InvalidAmount = 4,
    SelfTransfer = 5,
    ExceedsFastLane = 6,
    PendingNotFound = 7,
    AlreadyCancelled = 8,
    TimelockNotElapsed = 9,
    BadNonce = 10,
    DirectAuthForbidden = 11,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Config {
    pub hot_key: BytesN<32>,
    pub rescue_pubkey: BytesN<1952>,
    pub fast_cap: i128,
    pub daily_cap: i128,
    pub delay_secs: u64,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PendingTx {
    pub id: u64,
    pub to: Address,
    pub amount: i128,
    pub token: Address,
    pub execute_after: u64,
    pub cancelled: bool,
    pub settled: bool,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct VaultStatus {
    pub hot_key: BytesN<32>,
    pub rescue_pubkey_hash: BytesN<32>,
    pub fast_cap: i128,
    pub daily_cap: i128,
    pub delay_secs: u64,
    pub frozen: bool,
    pub hot_nonce: u64,
    pub rescue_nonce: u64,
    pub daily_bucket: u64,
    pub daily_spent: i128,
    pub next_pending_id: u64,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum DataKey {
    Config,
    Frozen,
    HotNonce,
    RescueNonce,
    NextPendingId,
    DailyBucket,
    DailySpent,
    Allowlist(Address),
    Pending(u64),
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct FastSpend {
    #[topic]
    pub to: Address,
    pub token: Address,
    pub amount: i128,
    pub nonce: u64,
    pub daily_spent: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct OutflowQueued {
    #[topic]
    pub id: u64,
    pub to: Address,
    pub token: Address,
    pub amount: i128,
    pub execute_after: u64,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct OutflowSettled {
    #[topic]
    pub id: u64,
    pub to: Address,
    pub token: Address,
    pub amount: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct CordPulled {
    #[topic]
    pub safe_recipient: Address,
    pub cancelled_id: Option<u64>,
    pub token: Address,
    pub swept_amount: i128,
    pub rescue_nonce: u64,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct HotKeyRotated {
    #[topic]
    pub new_hot_key: BytesN<32>,
    pub unfreeze: bool,
    pub rescue_nonce: u64,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AllowlistUpdated {
    #[topic]
    pub target: Address,
    pub allowed: bool,
    pub rescue_nonce: u64,
}

pub const MLDSA_CONTEXT: &[u8] = b"pullcord:v1";
const PREFIX: &[u8] = b"PULLCORD_V1:";
const DAY_SECS: u64 = 86_400;

#[contract]
pub struct PullCordVault;

#[contractimpl]
impl PullCordVault {
    pub fn init(
        env: Env,
        hot_key: BytesN<32>,
        rescue_pubkey: BytesN<1952>,
        fast_cap: i128,
        daily_cap: i128,
        delay_secs: u64,
        initial_allowlist: Vec<Address>,
    ) {
        let storage = env.storage().instance();
        if storage.has(&DataKey::Config) {
            panic_with_error!(&env, Error::AlreadyInitialized);
        }
        if fast_cap < 0 || daily_cap < fast_cap || delay_secs < 10 {
            panic_with_error!(&env, Error::InvalidAmount);
        }
        storage.set(
            &DataKey::Config,
            &Config {
                hot_key,
                rescue_pubkey,
                fast_cap,
                daily_cap,
                delay_secs,
            },
        );
        storage.set(&DataKey::Frozen, &false);
        storage.set(&DataKey::HotNonce, &0u64);
        storage.set(&DataKey::RescueNonce, &0u64);
        storage.set(&DataKey::NextPendingId, &1u64);
        storage.set(&DataKey::DailyBucket, &0u64);
        storage.set(&DataKey::DailySpent, &0i128);
        let p = env.storage().persistent();
        for addr in initial_allowlist.iter() {
            let key = DataKey::Allowlist(addr);
            p.set(&key, &true);
            p.extend_ttl(&key, 120, 518400);
        }
    }

    pub fn spend_fast(
        env: Env,
        token: Address,
        to: Address,
        amount: i128,
        nonce: u64,
        hot_sig: BytesN<64>,
    ) {
        let cfg = Self::config(&env);
        Self::require_not_frozen(&env);
        Self::validate_transfer(&env, &to, amount);
        Self::check_and_bump_hot_nonce(&env, nonce);

        let digest = Self::digest_spend_fast(
            &env,
            &env.ledger().network_id(),
            &env.current_contract_address(),
            &token,
            &to,
            amount,
            nonce,
        );
        let digest_bytes = Bytes::from_array(&env, &digest.to_array());
        env.crypto().ed25519_verify(&cfg.hot_key, &digest_bytes, &hot_sig);

        let now = env.ledger().timestamp();
        let bucket = now / DAY_SECS;
        let mut daily_spent = Self::daily_spent_for_bucket(&env, bucket);
        let allowed_to = Self::is_allowed(env.clone(), to.clone());
        let under_caps = amount <= cfg.fast_cap && daily_spent + amount <= cfg.daily_cap;
        let allowlisted = allowed_to && daily_spent + amount <= cfg.daily_cap;
        if !under_caps && !allowlisted {
            panic_with_error!(&env, Error::ExceedsFastLane);
        }
        daily_spent += amount;
        env.storage().instance().set(&DataKey::DailySpent, &daily_spent);

        token::Client::new(&env, &token).transfer(
            &env.current_contract_address(),
            &to,
            &amount,
        );

        FastSpend {
            to,
            token,
            amount,
            nonce,
            daily_spent,
        }
        .publish(&env);
    }

    pub fn queue_transfer(
        env: Env,
        token: Address,
        to: Address,
        amount: i128,
        nonce: u64,
        hot_sig: BytesN<64>,
    ) -> u64 {
        let cfg = Self::config(&env);
        Self::require_not_frozen(&env);
        Self::validate_transfer(&env, &to, amount);
        Self::check_and_bump_hot_nonce(&env, nonce);

        let digest = Self::digest_queue_transfer(
            &env,
            &env.ledger().network_id(),
            &env.current_contract_address(),
            &token,
            &to,
            amount,
            nonce,
        );
        let digest_bytes = Bytes::from_array(&env, &digest.to_array());
        env.crypto().ed25519_verify(&cfg.hot_key, &digest_bytes, &hot_sig);

        let id: u64 = env
            .storage()
            .instance()
            .get(&DataKey::NextPendingId)
            .unwrap_or(1);
        let execute_after = env.ledger().timestamp() + cfg.delay_secs;
        let pending = PendingTx {
            id,
            to: to.clone(),
            amount,
            token: token.clone(),
            execute_after,
            cancelled: false,
            settled: false,
        };
        let key = DataKey::Pending(id);
        env.storage().persistent().set(&key, &pending);
        env.storage().persistent().extend_ttl(&key, 120, 518400);
        env.storage().instance().set(&DataKey::NextPendingId, &(id + 1));

        OutflowQueued {
            id,
            to,
            token,
            amount,
            execute_after,
        }
        .publish(&env);
        id
    }

    pub fn settle_queued(env: Env, id: u64) {
        Self::config(&env);
        Self::require_not_frozen(&env);
        let key = DataKey::Pending(id);
        let mut pending: PendingTx = env
            .storage()
            .persistent()
            .get(&key)
            .unwrap_or_else(|| panic_with_error!(&env, Error::PendingNotFound));
        if pending.cancelled {
            panic_with_error!(&env, Error::AlreadyCancelled);
        }
        if pending.settled {
            panic_with_error!(&env, Error::AlreadyCancelled);
        }
        if env.ledger().timestamp() < pending.execute_after {
            panic_with_error!(&env, Error::TimelockNotElapsed);
        }
        pending.settled = true;
        env.storage().persistent().set(&key, &pending);
        env.storage().persistent().extend_ttl(&key, 120, 518400);
        token::Client::new(&env, &pending.token).transfer(
            &env.current_contract_address(),
            &pending.to,
            &pending.amount,
        );
        OutflowSettled {
            id,
            to: pending.to,
            token: pending.token,
            amount: pending.amount,
        }
        .publish(&env);
    }

    pub fn pull_cord(
        env: Env,
        cancel_id: Option<u64>,
        token: Address,
        safe_recipient: Address,
        nonce: u64,
        ml_dsa_sig: BytesN<3309>,
    ) {
        let cfg = Self::config(&env);
        if safe_recipient == env.current_contract_address() {
            panic_with_error!(&env, Error::SelfTransfer);
        }
        if nonce != Self::rescue_nonce(&env) {
            panic_with_error!(&env, Error::BadNonce);
        }
        if let Some(id) = cancel_id {
            let key = DataKey::Pending(id);
            let mut pending: PendingTx = env
                .storage()
                .persistent()
                .get(&key)
                .unwrap_or_else(|| panic_with_error!(&env, Error::PendingNotFound));
            if pending.settled {
                panic_with_error!(&env, Error::AlreadyCancelled);
            }
            if pending.cancelled {
                panic_with_error!(&env, Error::AlreadyCancelled);
            }
            pending.cancelled = true;
            env.storage().persistent().set(&key, &pending);
            env.storage().persistent().extend_ttl(&key, 120, 518400);
        }

        let digest = Self::digest_pull_cord(
            &env,
            &env.ledger().network_id(),
            &env.current_contract_address(),
            cancel_id,
            &token,
            &safe_recipient,
            nonce,
        );
        let digest_bytes = Bytes::from_array(&env, &digest.to_array());
        let context = Bytes::from_slice(&env, MLDSA_CONTEXT);
        env.crypto()
            .ml_dsa_65_verify(&cfg.rescue_pubkey, &digest_bytes, &ml_dsa_sig, &context);

        env.storage()
            .instance()
            .set(&DataKey::RescueNonce, &(nonce + 1));
        env.storage().instance().set(&DataKey::Frozen, &true);

        let client = token::Client::new(&env, &token);
        let balance = client.balance(&env.current_contract_address());
        if balance > 0 {
            client.transfer(&env.current_contract_address(), &safe_recipient, &balance);
        }

        CordPulled {
            safe_recipient,
            cancelled_id: cancel_id,
            token,
            swept_amount: balance,
            rescue_nonce: nonce,
        }
        .publish(&env);
    }

    pub fn rotate_hot_key(
        env: Env,
        new_hot_key: BytesN<32>,
        unfreeze: bool,
        nonce: u64,
        ml_dsa_sig: BytesN<3309>,
    ) {
        let cfg = Self::config(&env);
        if nonce != Self::rescue_nonce(&env) {
            panic_with_error!(&env, Error::BadNonce);
        }
        let digest = Self::digest_rotate_hot_key(
            &env,
            &env.ledger().network_id(),
            &env.current_contract_address(),
            &new_hot_key,
            unfreeze,
            nonce,
        );
        let digest_bytes = Bytes::from_array(&env, &digest.to_array());
        let context = Bytes::from_slice(&env, MLDSA_CONTEXT);
        env.crypto()
            .ml_dsa_65_verify(&cfg.rescue_pubkey, &digest_bytes, &ml_dsa_sig, &context);

        let mut new_cfg = cfg;
        new_cfg.hot_key = new_hot_key.clone();
        env.storage().instance().set(&DataKey::Config, &new_cfg);
        env.storage().instance().set(&DataKey::HotNonce, &0u64);
        env.storage().instance().set(&DataKey::Frozen, &(!unfreeze));
        env.storage()
            .instance()
            .set(&DataKey::RescueNonce, &(nonce + 1));

        HotKeyRotated {
            new_hot_key,
            unfreeze,
            rescue_nonce: nonce,
        }
        .publish(&env);
    }

    pub fn set_allowlist(
        env: Env,
        target: Address,
        allowed: bool,
        nonce: u64,
        ml_dsa_sig: BytesN<3309>,
    ) {
        let cfg = Self::config(&env);
        if nonce != Self::rescue_nonce(&env) {
            panic_with_error!(&env, Error::BadNonce);
        }
        let digest = Self::digest_set_allowlist(
            &env,
            &env.ledger().network_id(),
            &env.current_contract_address(),
            &target,
            allowed,
            nonce,
        );
        let digest_bytes = Bytes::from_array(&env, &digest.to_array());
        let context = Bytes::from_slice(&env, MLDSA_CONTEXT);
        env.crypto()
            .ml_dsa_65_verify(&cfg.rescue_pubkey, &digest_bytes, &ml_dsa_sig, &context);

        let key = DataKey::Allowlist(target.clone());
        env.storage().persistent().set(&key, &allowed);
        env.storage().persistent().extend_ttl(&key, 120, 518400);
        env.storage()
            .instance()
            .set(&DataKey::RescueNonce, &(nonce + 1));

        AllowlistUpdated {
            target,
            allowed,
            rescue_nonce: nonce,
        }
        .publish(&env);
    }

    pub fn get_status(env: Env) -> VaultStatus {
        let cfg = Self::config(&env);
        let rescue_pubkey_hash = Self::rescue_hash(&env, &cfg.rescue_pubkey);
        VaultStatus {
            hot_key: cfg.hot_key,
            rescue_pubkey_hash,
            fast_cap: cfg.fast_cap,
            daily_cap: cfg.daily_cap,
            delay_secs: cfg.delay_secs,
            frozen: Self::is_frozen(&env),
            hot_nonce: Self::hot_nonce(&env),
            rescue_nonce: Self::rescue_nonce(&env),
            daily_bucket: env.ledger().timestamp() / DAY_SECS,
            daily_spent: Self::current_daily_spent(&env),
            next_pending_id: env
                .storage()
                .instance()
                .get(&DataKey::NextPendingId)
                .unwrap_or(1),
        }
    }

    pub fn get_pending(env: Env, id: u64) -> Option<PendingTx> {
        Self::config(&env);
        let key = DataKey::Pending(id);
        let res = env.storage().persistent().get(&key);
        if res.is_some() {
            env.storage().persistent().extend_ttl(&key, 120, 518400);
        }
        res
    }

    pub fn get_rescue_pubkey_hash(env: Env) -> BytesN<32> {
        let cfg = Self::config(&env);
        Self::rescue_hash(&env, &cfg.rescue_pubkey)
    }

    pub fn is_allowed(env: Env, addr: Address) -> bool {
        Self::config(&env);
        let key = DataKey::Allowlist(addr);
        let res = env.storage().persistent().get(&key).unwrap_or(false);
        if env.storage().persistent().has(&key) {
            env.storage().persistent().extend_ttl(&key, 120, 518400);
        }
        res
    }

    fn config(env: &Env) -> Config {
        env.storage()
            .instance()
            .get(&DataKey::Config)
            .unwrap_or_else(|| panic_with_error!(env, Error::NotInitialized))
    }

    fn is_frozen(env: &Env) -> bool {
        env.storage()
            .instance()
            .get(&DataKey::Frozen)
            .unwrap_or(false)
    }

    fn require_not_frozen(env: &Env) {
        if Self::is_frozen(env) {
            panic_with_error!(env, Error::HotKeyRevoked);
        }
    }

    fn hot_nonce(env: &Env) -> u64 {
        env.storage().instance().get(&DataKey::HotNonce).unwrap_or(0)
    }

    fn rescue_nonce(env: &Env) -> u64 {
        env.storage()
            .instance()
            .get(&DataKey::RescueNonce)
            .unwrap_or(0)
    }

    fn check_and_bump_hot_nonce(env: &Env, nonce: u64) {
        if nonce != Self::hot_nonce(env) {
            panic_with_error!(env, Error::BadNonce);
        }
        env.storage().instance().set(&DataKey::HotNonce, &(nonce + 1));
    }

    fn validate_transfer(env: &Env, to: &Address, amount: i128) {
        if amount <= 0 {
            panic_with_error!(env, Error::InvalidAmount);
        }
        if *to == env.current_contract_address() {
            panic_with_error!(env, Error::SelfTransfer);
        }
    }

    fn daily_spent_for_bucket(env: &Env, bucket: u64) -> i128 {
        let stored_bucket: u64 = env
            .storage()
            .instance()
            .get(&DataKey::DailyBucket)
            .unwrap_or(0);
        if stored_bucket == bucket {
            env.storage()
                .instance()
                .get(&DataKey::DailySpent)
                .unwrap_or(0)
        } else {
            env.storage().instance().set(&DataKey::DailyBucket, &bucket);
            env.storage().instance().set(&DataKey::DailySpent, &0i128);
            0
        }
    }

    fn current_daily_spent(env: &Env) -> i128 {
        let bucket = env.ledger().timestamp() / DAY_SECS;
        let stored_bucket: u64 = env
            .storage()
            .instance()
            .get(&DataKey::DailyBucket)
            .unwrap_or(0);
        if stored_bucket == bucket {
            env.storage()
                .instance()
                .get(&DataKey::DailySpent)
                .unwrap_or(0)
        } else {
            0
        }
    }

    fn rescue_hash(env: &Env, pubkey: &BytesN<1952>) -> BytesN<32> {
        let pk_bytes = Bytes::from_array(env, &pubkey.to_array());
        env.crypto().sha256(&pk_bytes).to_bytes()
    }

    fn digest_prefix(
        env: &Env,
        network_id: &BytesN<32>,
        contract_id: &Address,
        action_tag: &[u8],
    ) -> Bytes {
        let mut buf = Bytes::new(env);
        buf.extend_from_slice(PREFIX);
        buf.extend_from_array(&network_id.to_array());
        let xdr = contract_id.clone().to_xdr(env);
        buf.append(&xdr);
        buf.extend_from_slice(&[action_tag.len() as u8]);
        buf.extend_from_slice(action_tag);
        buf
    }

    fn digest_spend_fast(
        env: &Env,
        network_id: &BytesN<32>,
        contract_id: &Address,
        token: &Address,
        to: &Address,
        amount: i128,
        nonce: u64,
    ) -> BytesN<32> {
        let mut buf = Self::digest_prefix(env, network_id, contract_id, b"SPEND_FAST");
        Self::append_u64(&mut buf, nonce);
        Self::append_addr_xdr(env, &mut buf, token);
        Self::append_addr_xdr(env, &mut buf, to);
        Self::append_i128(&mut buf, amount);
        env.crypto().sha256(&buf).to_bytes()
    }

    fn digest_queue_transfer(
        env: &Env,
        network_id: &BytesN<32>,
        contract_id: &Address,
        token: &Address,
        to: &Address,
        amount: i128,
        nonce: u64,
    ) -> BytesN<32> {
        let mut buf = Self::digest_prefix(env, network_id, contract_id, b"QUEUE_TX");
        Self::append_u64(&mut buf, nonce);
        Self::append_addr_xdr(env, &mut buf, token);
        Self::append_addr_xdr(env, &mut buf, to);
        Self::append_i128(&mut buf, amount);
        env.crypto().sha256(&buf).to_bytes()
    }

    fn digest_pull_cord(
        env: &Env,
        network_id: &BytesN<32>,
        contract_id: &Address,
        cancel_id: Option<u64>,
        token: &Address,
        safe_recipient: &Address,
        nonce: u64,
    ) -> BytesN<32> {
        let mut buf = Self::digest_prefix(env, network_id, contract_id, b"PULL_CORD");
        Self::append_u64(&mut buf, nonce);
        Self::append_option_u64(&mut buf, cancel_id);
        Self::append_addr_xdr(env, &mut buf, token);
        Self::append_addr_xdr(env, &mut buf, safe_recipient);
        env.crypto().sha256(&buf).to_bytes()
    }

    fn digest_rotate_hot_key(
        env: &Env,
        network_id: &BytesN<32>,
        contract_id: &Address,
        new_hot_key: &BytesN<32>,
        unfreeze: bool,
        nonce: u64,
    ) -> BytesN<32> {
        let mut buf = Self::digest_prefix(env, network_id, contract_id, b"ROTATE_KEY");
        Self::append_u64(&mut buf, nonce);
        buf.extend_from_array(&new_hot_key.to_array());
        buf.extend_from_array(&[if unfreeze { 1u8 } else { 0u8 }]);
        env.crypto().sha256(&buf).to_bytes()
    }

    fn digest_set_allowlist(
        env: &Env,
        network_id: &BytesN<32>,
        contract_id: &Address,
        target: &Address,
        allowed: bool,
        nonce: u64,
    ) -> BytesN<32> {
        let mut buf = Self::digest_prefix(env, network_id, contract_id, b"SET_ALLOW");
        Self::append_u64(&mut buf, nonce);
        Self::append_addr_xdr(env, &mut buf, target);
        buf.extend_from_array(&[if allowed { 1u8 } else { 0u8 }]);
        env.crypto().sha256(&buf).to_bytes()
    }

    fn append_u64(buf: &mut Bytes, v: u64) {
        buf.extend_from_array(&v.to_be_bytes());
    }

    fn append_i128(buf: &mut Bytes, v: i128) {
        buf.extend_from_array(&v.to_be_bytes());
    }

    fn append_option_u64(buf: &mut Bytes, v: Option<u64>) {
        match v {
            Some(n) => {
                buf.extend_from_array(&[1u8]);
                buf.extend_from_array(&n.to_be_bytes());
            }
            None => buf.extend_from_array(&[0u8]),
        }
    }

    fn append_addr_xdr(env: &Env, buf: &mut Bytes, addr: &Address) {
        let xdr = addr.to_xdr(env);
        buf.append(&xdr);
    }
}

#[contractimpl]
impl CustomAccountInterface for PullCordVault {
    type Signature = ();
    type Error = Error;

    fn __check_auth(
        env: Env,
        _signature_payload: Hash<32>,
        _signature: (),
        _auth_context: Vec<Context>,
    ) -> Result<(), Self::Error> {
        let _ = env;
        Err(Error::DirectAuthForbidden)
    }
}

#[cfg(test)]
mod test;
