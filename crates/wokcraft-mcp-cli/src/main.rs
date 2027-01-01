use std::path::PathBuf;
use std::sync::Arc;

use rmcp::ServiceExt;
use tracing_subscriber::EnvFilter;
use wokcraft_core::WokCraftService;
use wokcraft_core::mcp::server::WokCraftMcpServer;

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    // Log strictly to stderr so stdout remains a clean JSON-RPC stdio transport stream.
    tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info")),
        )
        .with_writer(std::io::stderr)
        .with_ansi(false)
        .init();

    let app_data_dir = resolve_app_data_dir();
    let bundled_db = std::env::var_os("WOKCRAFT_BUNDLED_KNOWLEDGE_DB").map(PathBuf::from);

    tracing::info!(
        data_dir = %app_data_dir.display(),
        "starting wokcraft-mcp stdio server"
    );

    let service = Arc::new(WokCraftService::open(app_data_dir, bundled_db)?);
    let server = WokCraftMcpServer::new(service);

    let running = server.serve(rmcp::transport::stdio()).await?;
    running.waiting().await?;
    Ok(())
}

fn resolve_app_data_dir() -> PathBuf {
    if let Some(dir) = std::env::var_os("WOKCRAFT_DATA_DIR") {
        let p = PathBuf::from(dir);
        if !p.as_os_str().is_empty() {
            return p;
        }
    }

    #[cfg(target_os = "macos")]
    if let Some(home) = std::env::var_os("HOME") {
        return PathBuf::from(home)
            .join("Library")
            .join("Application Support")
            .join("io.wokcraft.app");
    }

    #[cfg(target_os = "windows")]
    if let Some(appdata) = std::env::var_os("APPDATA") {
        return PathBuf::from(appdata).join("io.wokcraft.app");
    }

    if let Some(xdg) = std::env::var_os("XDG_DATA_HOME") {
        return PathBuf::from(xdg).join("io.wokcraft.app");
    }
    if let Some(home) = std::env::var_os("HOME") {
        return PathBuf::from(home)
            .join(".local")
            .join("share")
            .join("io.wokcraft.app");
    }
    PathBuf::from(".wokcraft-data")
}
