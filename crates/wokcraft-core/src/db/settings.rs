use std::io::Write;
use std::path::{Path, PathBuf};

use chrono::Utc;
use uuid::Uuid;

use crate::db::user::UserRepo;
use crate::error::{AppError, AppResult};
use crate::models::{AppSettings, BackupBundle, CURRENT_SETTINGS_SCHEMA_VERSION};

const FORBIDDEN_SECRET_KEYS: &[&str] = &[
    "api_key",
    "apiKey",
    "secret_key",
    "secretKey",
    "bearer_token",
    "bearerToken",
    "private_key",
    "privateKey",
];

/// Manages `app_data_dir/user/settings.json` with Default-Merge preservation
/// and atomic temp-file + fsync + rename persistence.
pub struct SettingsStore {
    path: PathBuf,
}

impl SettingsStore {
    pub fn new(app_data_dir: &Path) -> Self {
        Self {
            path: app_data_dir.join("user").join("settings.json"),
        }
    }

    pub fn path(&self) -> &Path {
        &self.path
    }

    /// Loads `settings.json` using Default-Merge:
    /// - New fields missing in older files fall back to defaults.
    /// - Existing user fields are preserved verbatim.
    /// - Unknown extra JSON keys are preserved in `settings.extra` so downgrades/upgrades never drop config.
    pub fn load(&self) -> AppResult<AppSettings> {
        if !self.path.exists() {
            return Ok(AppSettings::default());
        }
        let raw = std::fs::read_to_string(&self.path)?;
        if raw.trim().is_empty() {
            return Ok(AppSettings::default());
        }
        let mut settings: AppSettings = serde_json::from_str(&raw)?;
        settings.burner_count = settings.burner_count.clamp(1, 3);
        if settings.schema_version < CURRENT_SETTINGS_SCHEMA_VERSION {
            settings.schema_version = CURRENT_SETTINGS_SCHEMA_VERSION;
        }
        strip_forbidden_keys(&mut settings);
        Ok(settings)
    }

    /// Atomically writes `settings.json` using temporary file + `sync_all` + `rename`.
    pub fn save(&self, settings: &AppSettings) -> AppResult<()> {
        let mut to_write = settings.clone();
        to_write.burner_count = to_write.burner_count.clamp(1, 3);
        if to_write.schema_version < CURRENT_SETTINGS_SCHEMA_VERSION {
            to_write.schema_version = CURRENT_SETTINGS_SCHEMA_VERSION;
        }
        strip_forbidden_keys(&mut to_write);

        if let Some(parent) = self.path.parent() {
            std::fs::create_dir_all(parent)?;
        }

        let payload = serde_json::to_string_pretty(&to_write)?;
        let tmp_path = self
            .path
            .with_file_name(format!("settings.json.tmp.{}", Uuid::now_v7()));

        let mut file = std::fs::File::create(&tmp_path)?;
        file.write_all(payload.as_bytes())?;
        file.write_all(b"\n")?;
        file.sync_all()?;
        drop(file);

        std::fs::rename(&tmp_path, &self.path)?;
        Ok(())
    }

    /// Exports all user data and non-sensitive settings into a `.wokcraft-backup.json` bundle.
    /// API keys are strictly excluded and `has_key` flags are cleared.
    pub fn export_backup(&self, user_repo: &UserRepo) -> AppResult<BackupBundle> {
        let mut settings = self.load()?;
        strip_forbidden_keys(&mut settings);
        for provider in &mut settings.ai_providers {
            provider.has_key = false;
        }

        Ok(BackupBundle {
            backup_version: 1,
            exported_at: Utc::now().to_rfc3339(),
            note: "WokCraft 用户数据备份（出于安全考虑不包含任何 AI API Key 或系统钥匙串凭证）"
                .to_string(),
            profile: user_repo.get_profile()?,
            settings,
            bookmarks: user_repo.list_bookmarks()?,
            fsrs_states: user_repo.list_fsrs_states()?,
            cooking_logs: user_repo.list_cooking_logs(10_000)?,
            pantry_items: user_repo.list_pantry_items(None)?,
        })
    }

    /// Imports a `.wokcraft-backup.json` bundle, merging settings safely without trusting any key fields.
    pub fn import_backup(&self, bundle: &BackupBundle, user_repo: &UserRepo) -> AppResult<()> {
        if bundle.backup_version == 0 {
            return Err(AppError::ValidationFailed {
                field: "backup_version".to_string(),
                message: "invalid backup_version 0".to_string(),
            });
        }
        let mut merged_settings = bundle.settings.clone();
        strip_forbidden_keys(&mut merged_settings);
        for provider in &mut merged_settings.ai_providers {
            provider.has_key = false;
        }
        self.save(&merged_settings)?;
        user_repo.import_backup_entities(bundle)?;
        Ok(())
    }
}

fn strip_forbidden_keys(settings: &mut AppSettings) {
    for forbidden in FORBIDDEN_SECRET_KEYS {
        settings.extra.remove(*forbidden);
    }
}
