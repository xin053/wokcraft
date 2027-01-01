mod commands;

use std::path::{Path, PathBuf};
use std::sync::Arc;

use tauri::Manager;
use tracing_subscriber::{EnvFilter, fmt, layer::SubscriberExt, util::SubscriberInitExt};
use wokcraft_core::WokCraftService;

#[cfg(desktop)]
const PLACEHOLDER_PUBKEY: &str = "__WOKCRAFT_UPDATER_PUBKEY__";
#[cfg(desktop)]
const PLACEHOLDER_REPO: &str = "__WOKCRAFT_REPO__";

/// Embedded baseline read-only `knowledge.db` (~520 KB) so Android/iOS (where APK/IPA assets
/// cannot be opened directly as POSIX paths by SQLite) materialize the database cleanly on
/// first launch inside `app_data_dir/knowledge/bundled/knowledge.db`.
const EMBEDDED_KNOWLEDGE_DB: &[u8] = include_bytes!("../../data/built/knowledge.db");

/// Shared application state managed by Tauri and injected into every IPC command.
pub struct AppState {
    pub service: Arc<WokCraftService>,
    pub updater_configured: bool,
}

/// Returns true only when `plugins.updater` has a real Ed25519 pubkey and real
/// repository endpoint injected (not the open-source template placeholders).
/// This guarantees local `tauri dev` and unsigned community builds never fail
/// due to placeholder updater metadata.
#[cfg(desktop)]
fn is_updater_configured(config: &tauri::Config) -> bool {
    let Some(updater_cfg) = config.plugins.0.get("updater") else {
        return false;
    };

    let pubkey_valid = updater_cfg
        .get("pubkey")
        .and_then(|v| v.as_str())
        .map(|s| {
            let trimmed = s.trim();
            !trimmed.is_empty() && !trimmed.contains(PLACEHOLDER_PUBKEY)
        })
        .unwrap_or(false);

    let endpoints_valid = updater_cfg
        .get("endpoints")
        .and_then(|v| v.as_array())
        .map(|arr| {
            !arr.is_empty()
                && arr.iter().all(|item| {
                    item.as_str()
                        .map(|url| !url.trim().is_empty() && !url.contains(PLACEHOLDER_REPO))
                        .unwrap_or(false)
                })
        })
        .unwrap_or(false);

    pubkey_valid && endpoints_valid
}

/// Materialize the embedded baseline `knowledge.db` into `app_data_dir/knowledge/bundled/`
/// atomically (temp file + rename) whenever missing or size differs (e.g., after app upgrade).
/// Never touches `app_data_dir/user/`.
fn materialize_embedded_knowledge_db(app_data_dir: &Path) -> std::io::Result<PathBuf> {
    let bundled_dir = app_data_dir.join("knowledge").join("bundled");
    std::fs::create_dir_all(&bundled_dir)?;
    let target = bundled_dir.join("knowledge.db");

    let needs_write = match std::fs::metadata(&target) {
        Ok(meta) => meta.len() != EMBEDDED_KNOWLEDGE_DB.len() as u64,
        Err(_) => true,
    };

    if needs_write {
        let tmp = bundled_dir.join("knowledge.db.tmp");
        std::fs::write(&tmp, EMBEDDED_KNOWLEDGE_DB)?;
        std::fs::rename(&tmp, &target)?;
    }
    Ok(target)
}

/// Resolve the bundled read-only `knowledge.db` path from Tauri's resource directory,
/// falling back to workspace-local paths during development, and finally materializing
/// the embedded baseline DB (critical on Android/iOS).
fn resolve_bundled_knowledge_db(app: &tauri::App, app_data_dir: &Path) -> Option<PathBuf> {
    let mut candidates = Vec::new();

    if let Ok(resource_dir) = app.path().resource_dir() {
        candidates.push(resource_dir.join("knowledge").join("knowledge.db"));
        candidates.push(resource_dir.join("knowledge.db"));
    }

    // Development fallbacks when launched from workspace root or src-tauri/
    candidates.push(PathBuf::from("data/built/knowledge.db"));
    candidates.push(PathBuf::from("../data/built/knowledge.db"));

    if let Some(found) = candidates.into_iter().find(|path| path.is_file()) {
        return Some(found);
    }

    match materialize_embedded_knowledge_db(app_data_dir) {
        Ok(path) => Some(path),
        Err(err) => {
            tracing::error!(error = %err, "Failed to materialize embedded knowledge.db");
            None
        }
    }
}

fn init_tracing() {
    let filter = EnvFilter::try_from_default_env()
        .unwrap_or_else(|_| EnvFilter::new("wokcraft_app_lib=info,wokcraft_core=info,warn"));
    let _ = tracing_subscriber::registry()
        .with(filter)
        .with(fmt::layer())
        .try_init();
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    init_tracing();

    let builder = tauri::Builder::default()
        .setup(|app| {
            let app_data_dir = app.path().app_data_dir().map_err(|err| {
                std::io::Error::other(format!("failed to resolve app_data_dir: {err}"))
            })?;

            std::fs::create_dir_all(&app_data_dir)?;

            let bundled_knowledge_db = resolve_bundled_knowledge_db(app, &app_data_dir);
            tracing::info!(
                app_data_dir = %app_data_dir.display(),
                bundled_knowledge_db = ?bundled_knowledge_db,
                "Initializing WokCraftService with three-layer storage isolation"
            );

            let service =
                WokCraftService::open(app_data_dir, bundled_knowledge_db).map_err(|err| {
                    std::io::Error::other(format!("WokCraftService init failed: {err}"))
                })?;

            #[cfg(desktop)]
            let updater_configured = {
                let configured = is_updater_configured(app.config());
                if configured {
                    app.handle()
                        .plugin(tauri_plugin_updater::Builder::new().build())?;
                    tracing::info!("Tauri updater plugin registered");
                } else {
                    tracing::info!(
                        "Tauri updater plugin skipped (placeholder pubkey/endpoint detected)"
                    );
                }
                configured
            };

            #[cfg(not(desktop))]
            let updater_configured = false;

            app.manage(AppState {
                service: Arc::new(service),
                updater_configured,
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::app_get_capabilities,
            commands::recipe_search,
            commands::recipe_get_detail,
            commands::recommend_daily_menu,
            commands::encyclopedia_list_concepts,
            commands::encyclopedia_list_cookware,
            commands::encyclopedia_list_ingredients,
            commands::encyclopedia_list_flavor_matrices,
            commands::encyclopedia_get_substitutions,
            commands::encyclopedia_list_troubleshooting,
            commands::learning_get_tracks,
            commands::learning_get_skill_nodes,
            commands::learning_get_profile,
            commands::learning_update_profile,
            commands::learning_get_due_reviews,
            commands::learning_submit_review,
            commands::bookmark_upsert,
            commands::cooking_logs_list,
            commands::pantry_list,
            commands::pantry_upsert,
            commands::pantry_delete,
            commands::timeline_plan_meal,
            commands::settings_get,
            commands::settings_update,
            commands::ai_set_provider_key,
            commands::ai_delete_provider_key,
            commands::ai_chat_send,
            commands::backup_export_json,
            commands::backup_import_json,
        ]);

    if let Err(err) = builder.run(tauri::generate_context!()) {
        tracing::error!(error = %err, "Failed to start WokCraft Tauri application");
        std::process::exit(1);
    }
}

#[cfg(all(test, desktop))]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn placeholder_updater_config_is_not_treated_as_configured() {
        let mut config = tauri::Config::default();
        config.plugins.0.insert(
            "updater".to_string(),
            json!({
                "endpoints": ["https://github.com/__WOKCRAFT_REPO__/releases/latest/download/latest.json"],
                "pubkey": "__WOKCRAFT_UPDATER_PUBKEY__"
            }),
        );
        assert!(!is_updater_configured(&config));
    }

    #[test]
    fn real_updater_config_is_detected_as_configured() {
        let mut config = tauri::Config::default();
        config.plugins.0.insert(
            "updater".to_string(),
            json!({
                "endpoints": ["https://github.com/example-org/wokcraft/releases/latest/download/latest.json"],
                "pubkey": "dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk="
            }),
        );
        assert!(is_updater_configured(&config));
    }
}
