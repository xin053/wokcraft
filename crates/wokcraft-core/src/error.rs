use serde::Serialize;

/// Unified structured domain error mapped directly across Tauri IPC and MCP layers.
#[derive(Debug, thiserror::Error, Serialize)]
#[serde(tag = "code", content = "details")]
pub enum AppError {
    #[error("{entity} not found: {id}")]
    NotFound { entity: String, id: String },

    #[error("validation failed on '{field}': {message}")]
    ValidationFailed { field: String, message: String },

    #[error("database error: {message}")]
    DatabaseError { message: String },

    #[error("keyring unavailable: {message}")]
    KeyringUnavailable { message: String },

    #[error("AI provider '{provider}' error (status={status:?}): {message}")]
    AiProviderError {
        provider: String,
        status: Option<u16>,
        message: String,
    },

    #[error("MCP error on '{server}': {message}")]
    McpError { server: String, message: String },

    #[error("offline unavailable for feature: {feature}")]
    OfflineUnavailable { feature: String },

    #[error("io error: {message}")]
    IoError { message: String },
}

pub type AppResult<T> = Result<T, AppError>;

impl From<rusqlite::Error> for AppError {
    fn from(err: rusqlite::Error) -> Self {
        Self::DatabaseError {
            message: err.to_string(),
        }
    }
}

impl From<serde_json::Error> for AppError {
    fn from(err: serde_json::Error) -> Self {
        Self::ValidationFailed {
            field: "json".to_string(),
            message: err.to_string(),
        }
    }
}

impl From<std::io::Error> for AppError {
    fn from(err: std::io::Error) -> Self {
        Self::IoError {
            message: err.to_string(),
        }
    }
}
