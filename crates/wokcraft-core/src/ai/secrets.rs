use std::collections::HashMap;
use std::sync::Mutex;

use crate::error::{AppError, AppResult};

/// Fixed OS Keyring service identifier per `docs/spec/04-ai-mcp.md`.
pub const KEYRING_SERVICE: &str = "io.wokcraft.app";

/// Formats the keyring account name for an AI provider profile.
pub fn ai_provider_account(profile_id: &str) -> String {
    format!("ai_provider:{profile_id}")
}

/// Account name for the local Streamable HTTP MCP bearer token.
pub const MCP_HTTP_BEARER_ACCOUNT: &str = "mcp_http_bearer_token";

/// Platform-independent secret storage abstraction (OS Keyring on desktop, Keychain/Keystore on mobile,
/// in-memory store for deterministic tests).
pub trait SecretStore: Send + Sync {
    fn set_secret(&self, account: &str, secret: &str) -> AppResult<()>;
    fn get_secret(&self, account: &str) -> AppResult<Option<String>>;
    fn delete_secret(&self, account: &str) -> AppResult<()>;

    fn has_secret(&self, account: &str) -> bool {
        self.get_secret(account)
            .ok()
            .flatten()
            .is_some_and(|s| !s.trim().is_empty())
    }
}

/// Desktop OS Keyring implementation backed by `keyring` crate
/// (macOS Keychain / Windows Credential Manager / Linux Secret Service).
#[cfg(any(target_os = "macos", target_os = "windows", target_os = "linux"))]
#[derive(Debug, Default)]
pub struct OsKeyringStore;

#[cfg(any(target_os = "macos", target_os = "windows", target_os = "linux"))]
impl OsKeyringStore {
    pub fn new() -> Self {
        Self
    }
}

#[cfg(any(target_os = "macos", target_os = "windows", target_os = "linux"))]
impl SecretStore for OsKeyringStore {
    fn set_secret(&self, account: &str, secret: &str) -> AppResult<()> {
        if secret.trim().is_empty() {
            return Err(AppError::ValidationFailed {
                field: "api_key".to_string(),
                message: "secret cannot be empty".to_string(),
            });
        }
        let entry = keyring::Entry::new(KEYRING_SERVICE, account).map_err(|err| {
            AppError::KeyringUnavailable {
                message: format!("failed to initialize keyring entry: {err}"),
            }
        })?;
        entry
            .set_password(secret)
            .map_err(|err| AppError::KeyringUnavailable {
                message: format!("failed to store secret in OS keyring: {err}"),
            })
    }

    fn get_secret(&self, account: &str) -> AppResult<Option<String>> {
        let entry = keyring::Entry::new(KEYRING_SERVICE, account).map_err(|err| {
            AppError::KeyringUnavailable {
                message: format!("failed to initialize keyring entry: {err}"),
            }
        })?;
        match entry.get_password() {
            Ok(secret) => Ok(Some(secret)),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(err) => Err(AppError::KeyringUnavailable {
                message: format!("failed to read secret from OS keyring: {err}"),
            }),
        }
    }

    fn delete_secret(&self, account: &str) -> AppResult<()> {
        let entry = keyring::Entry::new(KEYRING_SERVICE, account).map_err(|err| {
            AppError::KeyringUnavailable {
                message: format!("failed to initialize keyring entry: {err}"),
            }
        })?;
        match entry.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(err) => Err(AppError::KeyringUnavailable {
                message: format!("failed to delete secret from OS keyring: {err}"),
            }),
        }
    }
}

/// Mobile fallback secret store (Android / iOS): keeps API keys strictly in volatile memory
/// (zero plaintext disk writes) until native Keystore/Keychain plugin bridge is attached.
#[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
#[derive(Debug, Default)]
pub struct OsKeyringStore {
    inner: MemorySecretStore,
}

#[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
impl OsKeyringStore {
    pub fn new() -> Self {
        Self::default()
    }
}

#[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
impl SecretStore for OsKeyringStore {
    fn set_secret(&self, account: &str, secret: &str) -> AppResult<()> {
        self.inner.set_secret(account, secret)
    }

    fn get_secret(&self, account: &str) -> AppResult<Option<String>> {
        self.inner.get_secret(account)
    }

    fn delete_secret(&self, account: &str) -> AppResult<()> {
        self.inner.delete_secret(account)
    }
}

/// In-memory secret store for tests and headless environments without a system keyring daemon.
/// Never writes secrets to disk and masks values in `Debug`.
#[derive(Default)]
pub struct MemorySecretStore {
    secrets: Mutex<HashMap<String, String>>,
}

impl std::fmt::Debug for MemorySecretStore {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("MemorySecretStore")
            .field("entries", &"<redacted>")
            .finish()
    }
}

impl MemorySecretStore {
    pub fn new() -> Self {
        Self::default()
    }
}

impl SecretStore for MemorySecretStore {
    fn set_secret(&self, account: &str, secret: &str) -> AppResult<()> {
        if secret.trim().is_empty() {
            return Err(AppError::ValidationFailed {
                field: "api_key".to_string(),
                message: "secret cannot be empty".to_string(),
            });
        }
        let mut guard = self
            .secrets
            .lock()
            .map_err(|err| AppError::KeyringUnavailable {
                message: format!("memory secret store mutex poisoned: {err}"),
            })?;
        guard.insert(account.to_string(), secret.to_string());
        Ok(())
    }

    fn get_secret(&self, account: &str) -> AppResult<Option<String>> {
        let guard = self
            .secrets
            .lock()
            .map_err(|err| AppError::KeyringUnavailable {
                message: format!("memory secret store mutex poisoned: {err}"),
            })?;
        Ok(guard.get(account).cloned())
    }

    fn delete_secret(&self, account: &str) -> AppResult<()> {
        let mut guard = self
            .secrets
            .lock()
            .map_err(|err| AppError::KeyringUnavailable {
                message: format!("memory secret store mutex poisoned: {err}"),
            })?;
        guard.remove(account);
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn memory_secret_store_roundtrip_and_redacted_debug() {
        let store = MemorySecretStore::new();
        let acc = ai_provider_account("deepseek");
        assert!(!store.has_secret(&acc));
        store
            .set_secret(&acc, "sk-test-super-secret-value")
            .expect("set secret");
        assert!(store.has_secret(&acc));
        assert_eq!(
            store.get_secret(&acc).expect("get secret").as_deref(),
            Some("sk-test-super-secret-value")
        );
        let dbg = format!("{store:?}");
        assert!(!dbg.contains("sk-test-super-secret-value"));
        store.delete_secret(&acc).expect("delete secret");
        assert!(!store.has_secret(&acc));
    }
}
