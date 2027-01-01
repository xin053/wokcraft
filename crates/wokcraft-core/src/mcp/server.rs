use std::net::{IpAddr, Ipv4Addr, SocketAddr};
use std::sync::Arc;

use rand::RngCore;
use rmcp::handler::server::router::tool::ToolRouter;
use rmcp::handler::server::wrapper::Parameters;
use rmcp::model::{
    CallToolResult, ContentBlock, Implementation, ListResourceTemplatesResult, ListResourcesResult,
    PaginatedRequestParams, ReadResourceRequestParams, ReadResourceResponse, ReadResourceResult,
    Resource, ResourceContents, ResourceTemplate, ServerCapabilities, ServerConfig,
};
use rmcp::service::{RequestContext, RoleServer};
use rmcp::{ErrorData as McpError, ServerHandler, tool, tool_handler, tool_router};
use schemars::JsonSchema;
use serde::Deserialize;

use crate::error::{AppError, AppResult};
use crate::models::{PantryItem, SearchRecipesParams};
use crate::service::WokCraftService;

/// Generates a 256-bit cryptographically secure random Bearer token (64 hex chars)
/// for the optional local Streamable HTTP MCP endpoint.
pub fn generate_local_bearer_token() -> String {
    let mut bytes = [0u8; 32];
    rand::rngs::OsRng.fill_bytes(&mut bytes);
    hex::encode(bytes)
}

/// Validates that the Streamable HTTP MCP server only ever binds to loopback `127.0.0.1`.
/// Rejects `0.0.0.0`, wildcard, or any non-loopback address per `04-ai-mcp.md`.
pub fn validate_local_http_bind_addr(addr: &str) -> AppResult<SocketAddr> {
    let parsed: SocketAddr = addr.parse().map_err(|err| AppError::ValidationFailed {
        field: "http_bind_addr".to_string(),
        message: format!("invalid socket address '{addr}': {err}"),
    })?;
    if parsed.ip() != IpAddr::V4(Ipv4Addr::LOCALHOST) {
        return Err(AppError::ValidationFailed {
            field: "http_bind_addr".to_string(),
            message: format!(
                "MCP Streamable HTTP server MUST bind strictly to 127.0.0.1, refused '{}'",
                parsed.ip()
            ),
        });
    }
    if parsed.port() == 0 {
        return Err(AppError::ValidationFailed {
            field: "http_port".to_string(),
            message: "port must be non-zero".to_string(),
        });
    }
    Ok(parsed)
}

/// Validates HTTP `Origin` header to protect local Streamable HTTP MCP against DNS rebinding.
pub fn validate_local_origin(origin: Option<&str>) -> AppResult<()> {
    let Some(raw) = origin.map(str::trim).filter(|s| !s.is_empty()) else {
        return Ok(());
    };
    let lower = raw.to_lowercase();
    let allowed = lower.starts_with("http://127.0.0.1")
        || lower.starts_with("http://localhost")
        || lower.starts_with("https://tauri.localhost")
        || lower.starts_with("tauri://localhost");
    if allowed {
        Ok(())
    } else {
        Err(AppError::McpError {
            server: "wokcraft-local-http".to_string(),
            message: format!("rejected untrusted Origin header: {raw}"),
        })
    }
}

// -----------------------------------------------------------------------------
// Tool Parameter Schemas
// -----------------------------------------------------------------------------

#[derive(Debug, Default, Deserialize, JsonSchema)]
pub struct SearchRecipesToolArgs {
    #[schemars(description = "Keyword query for dish title, alias, ingredient, or concept")]
    pub query: Option<String>,
    #[schemars(description = "List of available ingredients to match (supports aliases)")]
    pub ingredients: Option<Vec<String>>,
    #[schemars(description = "Dish category filter (e.g., 荤菜, 素菜, 汤羹, 主食, 凉拌)")]
    pub category: Option<String>,
    #[schemars(description = "Season filter: spring, summer, autumn, winter, or all")]
    pub season: Option<String>,
    #[schemars(description = "Maximum difficulty level (1-5)")]
    pub max_difficulty: Option<u8>,
    #[schemars(description = "Maximum estimated cost in CNY")]
    pub max_cost_cny: Option<f64>,
    #[schemars(description = "Maximum number of results (default 20)")]
    pub limit: Option<usize>,
}

#[derive(Debug, Default, Deserialize, JsonSchema)]
pub struct GetRecipeDetailToolArgs {
    #[schemars(description = "Stable semantic recipe ID (e.g., 'sichuan-yuxiang-rousi')")]
    pub recipe_id: String,
    #[schemars(description = "Optional target servings for non-linear ingredient scaling")]
    pub servings: Option<i32>,
}

#[derive(Debug, Default, Deserialize, JsonSchema)]
pub struct GetCookingConceptToolArgs {
    #[schemars(description = "Concept ID or keyword (e.g., 'blanching', '热锅凉油', 'wok-hei')")]
    pub concept_id_or_keyword: String,
}

#[derive(Debug, Default, Deserialize, JsonSchema)]
pub struct RecommendDailyMenuToolArgs {
    #[schemars(description = "Optional YYYY-MM-DD date (defaults to today)")]
    pub date: Option<String>,
    #[schemars(description = "Optional shuffle offset (0, 1, 2...)")]
    pub seed_offset: Option<u64>,
    #[schemars(description = "Whether to prioritize pantry / expiring items (default true)")]
    pub use_pantry_first: Option<bool>,
    #[schemars(description = "Optional target budget in CNY")]
    pub budget_cny: Option<f64>,
}

#[derive(Debug, Default, Deserialize, JsonSchema)]
pub struct GetLearningProgressToolArgs {
    #[schemars(description = "Optional learning track ID (defaults to active user track)")]
    pub track_id: Option<String>,
}

#[derive(Debug, Default, Deserialize, JsonSchema)]
pub struct ListPantryToolArgs {
    #[schemars(description = "Optional status filter: 'fresh', 'expiring', or 'all'")]
    pub status: Option<String>,
}

#[derive(Debug, Default, Deserialize, JsonSchema)]
pub struct PlanMealTimelineToolArgs {
    #[schemars(description = "List of recipe IDs to cook together")]
    pub recipe_ids: Vec<String>,
    #[schemars(description = "Target servings (defaults to household servings)")]
    pub servings: Option<i32>,
    #[schemars(description = "Optional burner count override (1-3)")]
    pub burner_count: Option<u8>,
}

#[derive(Debug, Default, Deserialize, JsonSchema)]
pub struct DiagnoseCookingIssueToolArgs {
    #[schemars(description = "Symptom description (e.g., '炒肉片发柴咬不动', '青菜出水')")]
    pub symptom: String,
    #[schemars(description = "Optional recipe ID for contextual diagnosis")]
    pub recipe_id: Option<String>,
}

#[derive(Debug, Default, Deserialize, JsonSchema)]
pub struct UpsertPantryItemToolArgs {
    #[schemars(description = "Optional existing pantry item ID to update")]
    pub id: Option<String>,
    #[schemars(description = "Ingredient display name (e.g., '五花肉', '大白菜')")]
    pub name: String,
    #[schemars(description = "Quantity description (e.g., '300g', '半颗')")]
    pub quantity_note: String,
    #[schemars(description = "Storage mode: 'room', 'fridge', or 'freezer'")]
    pub storage_mode: String,
    #[schemars(description = "Optional expiry date (YYYY-MM-DD)")]
    pub expires_at: Option<String>,
    #[schemars(description = "Optional status: 'fresh', 'expiring', 'consumed', or 'discarded'")]
    pub status: Option<String>,
}

#[derive(Debug, Default, Deserialize, JsonSchema)]
pub struct LogCookingSessionToolArgs {
    #[schemars(description = "Recipe ID that was cooked")]
    pub recipe_id: String,
    #[schemars(description = "FSRS self-rating: 1=Again, 2=Hard, 3=Good, 4=Easy")]
    pub rating: u8,
    #[schemars(description = "Optional reflection notes")]
    pub notes: Option<String>,
    #[schemars(description = "Optional taste tags (e.g., ['正好', '锅气足'])")]
    pub taste_tags: Option<Vec<String>>,
    #[schemars(description = "Optional actual cooking duration in minutes")]
    pub actual_minutes: Option<i32>,
}

// -----------------------------------------------------------------------------
// WokCraft Local MCP Server Handler (rmcp >= 3.17)
// -----------------------------------------------------------------------------

#[derive(Clone)]
pub struct WokCraftMcpServer {
    service: Arc<WokCraftService>,
    tool_router: ToolRouter<Self>,
}

impl WokCraftMcpServer {
    pub fn new(service: Arc<WokCraftService>) -> Self {
        Self {
            service,
            tool_router: Self::tool_router(),
        }
    }

    pub fn service(&self) -> &Arc<WokCraftService> {
        &self.service
    }

    fn json_tool_ok<T: serde::Serialize>(value: &T) -> Result<CallToolResult, McpError> {
        let json_str = serde_json::to_string_pretty(value)
            .map_err(|err| McpError::internal_error(format!("serialize error: {err}"), None))?;
        Ok(CallToolResult::success(vec![ContentBlock::text(json_str)]))
    }

    fn tool_domain_err(err: AppError) -> Result<CallToolResult, McpError> {
        Ok(CallToolResult::error(vec![ContentBlock::text(
            err.to_string(),
        )]))
    }

    fn check_write_permission(&self) -> Result<(), CallToolResult> {
        match self.service.get_settings() {
            Ok(settings) if settings.mcp_server.allow_writes => Ok(()),
            Ok(_) => Err(CallToolResult::error(vec![ContentBlock::text(
                "Permission denied: external MCP write tools are disabled by default. Enable 'mcp_server.allow_writes' in WokCraft Settings to allow writes.",
            )])),
            Err(err) => Err(CallToolResult::error(vec![ContentBlock::text(format!(
                "Failed to read MCP permission settings: {err}"
            ))])),
        }
    }
}

#[tool_router]
impl WokCraftMcpServer {
    #[tool(
        name = "search_recipes",
        description = "Search local offline Chinese recipes by keyword, partial ingredients (with alias & pantry coverage matching), season, difficulty, or budget."
    )]
    pub fn search_recipes(
        &self,
        Parameters(args): Parameters<SearchRecipesToolArgs>,
    ) -> Result<CallToolResult, McpError> {
        let params = SearchRecipesParams {
            query: args.query,
            ingredients: args.ingredients,
            category: args.category,
            season: args.season,
            max_difficulty: args.max_difficulty,
            max_cost_cny: args.max_cost_cny,
            favorites_only: None,
            limit: args.limit.or(Some(20)),
        };
        match self.service.search_recipes(&params) {
            Ok(recipes) => Self::json_tool_ok(&recipes),
            Err(err) => Self::tool_domain_err(err),
        }
    }

    #[tool(
        name = "get_recipe_detail",
        description = "Get complete structured recipe detail with non-linear serving scaling, sensory cues, scientific why-principles per step, pantry flags, and personal notes."
    )]
    pub fn get_recipe_detail(
        &self,
        Parameters(args): Parameters<GetRecipeDetailToolArgs>,
    ) -> Result<CallToolResult, McpError> {
        match self
            .service
            .get_recipe_detail(&args.recipe_id, args.servings)
        {
            Ok(detail) => Self::json_tool_ok(&detail),
            Err(err) => Self::tool_domain_err(err),
        }
    }

    #[tool(
        name = "get_cooking_concept",
        description = "Look up a Chinese cooking principle card (e.g., blanching, hot-wok-cold-oil, wok-hei) with scientific explanation and common mistakes."
    )]
    pub fn get_cooking_concept(
        &self,
        Parameters(args): Parameters<GetCookingConceptToolArgs>,
    ) -> Result<CallToolResult, McpError> {
        match self.service.get_concept(&args.concept_id_or_keyword) {
            Ok(card) => Self::json_tool_ok(&card),
            Err(err) => Self::tool_domain_err(err),
        }
    }

    #[tool(
        name = "recommend_daily_menu",
        description = "Recommend a 3-dish seasonal daily menu based on the 24 Chinese solar terms, pantry/expiring ingredients, and budget."
    )]
    pub fn recommend_daily_menu(
        &self,
        Parameters(args): Parameters<RecommendDailyMenuToolArgs>,
    ) -> Result<CallToolResult, McpError> {
        match self.service.recommend_daily_menu(
            args.date.as_deref(),
            args.seed_offset.unwrap_or(0),
            args.use_pantry_first.unwrap_or(true),
            args.budget_cny,
        ) {
            Ok(menu) => Self::json_tool_ok(&menu),
            Err(err) => Self::tool_domain_err(err),
        }
    }

    #[tool(
        name = "get_learning_progress",
        description = "Inspect user learning track, skill tree mastery, and 7-day FSRS spaced-repetition review queue with variant-dish recommendations."
    )]
    pub fn get_learning_progress(
        &self,
        Parameters(args): Parameters<GetLearningProgressToolArgs>,
    ) -> Result<CallToolResult, McpError> {
        match self.service.get_learning_progress(args.track_id.as_deref()) {
            Ok(report) => Self::json_tool_ok(&report),
            Err(err) => Self::tool_domain_err(err),
        }
    }

    #[tool(
        name = "list_pantry",
        description = "List current kitchen and fridge pantry inventory items with expiry status."
    )]
    pub fn list_pantry(
        &self,
        Parameters(args): Parameters<ListPantryToolArgs>,
    ) -> Result<CallToolResult, McpError> {
        match self.service.list_pantry(args.status.as_deref()) {
            Ok(items) => Self::json_tool_ok(&items),
            Err(err) => Self::tool_domain_err(err),
        }
    }

    #[tool(
        name = "plan_meal_timeline",
        description = "Generate a multi-dish parallel cooking timeline respecting stove burner count, plus a pantry-deducted merged grocery list and cost range."
    )]
    pub fn plan_meal_timeline(
        &self,
        Parameters(args): Parameters<PlanMealTimelineToolArgs>,
    ) -> Result<CallToolResult, McpError> {
        match self
            .service
            .plan_meal_timeline(&args.recipe_ids, args.servings, args.burner_count)
        {
            Ok(plan) => Self::json_tool_ok(&plan),
            Err(err) => Self::tool_domain_err(err),
        }
    }

    #[tool(
        name = "diagnose_cooking_issue",
        description = "Diagnose a cooking failure symptom and return scientific causes, corrective actions, and related principle cards."
    )]
    pub fn diagnose_cooking_issue(
        &self,
        Parameters(args): Parameters<DiagnoseCookingIssueToolArgs>,
    ) -> Result<CallToolResult, McpError> {
        match self
            .service
            .diagnose_cooking_issue(&args.symptom, args.recipe_id.as_deref())
        {
            Ok(cases) => Self::json_tool_ok(&cases),
            Err(err) => Self::tool_domain_err(err),
        }
    }

    #[tool(
        name = "upsert_pantry_item",
        description = "[WRITE - requires allow_writes=true] Add or update an ingredient in the local pantry inventory."
    )]
    pub fn upsert_pantry_item(
        &self,
        Parameters(args): Parameters<UpsertPantryItemToolArgs>,
    ) -> Result<CallToolResult, McpError> {
        if let Err(denied) = self.check_write_permission() {
            return Ok(denied);
        }
        let item = PantryItem {
            id: args.id.unwrap_or_default(),
            ingredient_id: None,
            custom_name: args.name,
            quantity_note: args.quantity_note,
            storage_mode: args.storage_mode,
            added_at: String::new(),
            expires_at: args.expires_at,
            status: args.status.unwrap_or_else(|| "fresh".to_string()),
        };
        match self.service.upsert_pantry_item(&item) {
            Ok(saved) => Self::json_tool_ok(&saved),
            Err(err) => Self::tool_domain_err(err),
        }
    }

    #[tool(
        name = "log_cooking_session",
        description = "[WRITE - requires allow_writes=true] Record a cooking practice session with FSRS rating (1-4) and automatically update skill mastery."
    )]
    pub fn log_cooking_session(
        &self,
        Parameters(args): Parameters<LogCookingSessionToolArgs>,
    ) -> Result<CallToolResult, McpError> {
        if let Err(denied) = self.check_write_permission() {
            return Ok(denied);
        }
        match self.service.submit_cooking_review(
            &args.recipe_id,
            None,
            args.rating,
            args.actual_minutes,
            args.taste_tags.unwrap_or_default(),
            Vec::new(),
            args.notes.unwrap_or_default(),
            Vec::new(),
        ) {
            Ok((log, fsrs_state)) => Self::json_tool_ok(&serde_json::json!({
                "cooking_log": log,
                "fsrs_state": fsrs_state
            })),
            Err(err) => Self::tool_domain_err(err),
        }
    }
}

#[tool_handler(router = self.tool_router)]
impl ServerHandler for WokCraftMcpServer {
    fn get_info(&self) -> ServerConfig {
        ServerConfig::new(
            ServerCapabilities::builder()
                .enable_tools()
                .enable_resources()
                .build(),
        )
        .with_server_info(Implementation::new(
            "wokcraft-mcp",
            env!("CARGO_PKG_VERSION"),
        ))
        .with_instructions(
            "WokCraft (灶艺) local offline-first Chinese cooking knowledge, FSRS learning tracker, pantry, and multi-dish timeline MCP server.",
        )
    }

    async fn list_resources(
        &self,
        _request: Option<PaginatedRequestParams>,
        _context: RequestContext<RoleServer>,
    ) -> Result<ListResourcesResult, McpError> {
        let resources = vec![
            Resource::new("wokcraft://pantry/current", "Current Pantry Inventory")
                .with_description("Live snapshot of fridge and kitchen pantry inventory")
                .with_mime_type("application/json"),
            Resource::new(
                "wokcraft://learning/due-reviews",
                "Due FSRS Cooking Reviews",
            )
            .with_description("Today's due cooking skills and recommended variant dishes")
            .with_mime_type("application/json"),
        ];
        Ok(ListResourcesResult::with_all_items(resources))
    }

    async fn list_resource_templates(
        &self,
        _request: Option<PaginatedRequestParams>,
        _context: RequestContext<RoleServer>,
    ) -> Result<ListResourceTemplatesResult, McpError> {
        let templates = vec![
            ResourceTemplate::new("wokcraft://recipes/{id}", "Recipe Detail")
                .with_description("Structured recipe with science principles and sensory cues")
                .with_mime_type("application/json"),
            ResourceTemplate::new("wokcraft://concepts/{id}", "Cooking Concept Card")
                .with_description("Chinese cooking science principle card")
                .with_mime_type("application/json"),
        ];
        Ok(ListResourceTemplatesResult::with_all_items(templates))
    }

    async fn read_resource(
        &self,
        request: ReadResourceRequestParams,
        _context: RequestContext<RoleServer>,
    ) -> Result<ReadResourceResponse, McpError> {
        let uri = request.uri.as_str();
        let json_payload = if uri == "wokcraft://pantry/current" {
            let items = self
                .service
                .list_pantry(None)
                .map_err(|e| McpError::internal_error(e.to_string(), None))?;
            serde_json::to_string_pretty(&items)
        } else if uri == "wokcraft://learning/due-reviews" {
            let due = self
                .service
                .get_due_reviews(None, 7)
                .map_err(|e| McpError::internal_error(e.to_string(), None))?;
            serde_json::to_string_pretty(&due)
        } else if let Some(recipe_id) = uri.strip_prefix("wokcraft://recipes/") {
            let detail = self
                .service
                .get_recipe_detail(recipe_id, None)
                .map_err(|e| McpError::resource_not_found(e.to_string(), None))?;
            serde_json::to_string_pretty(&detail)
        } else if let Some(concept_id) = uri.strip_prefix("wokcraft://concepts/") {
            let card = self
                .service
                .get_concept(concept_id)
                .map_err(|e| McpError::resource_not_found(e.to_string(), None))?;
            serde_json::to_string_pretty(&card)
        } else {
            return Err(McpError::resource_not_found(
                format!("unknown wokcraft resource URI: {uri}"),
                None,
            ));
        }
        .map_err(|e| McpError::internal_error(format!("serialize error: {e}"), None))?;

        let content =
            ResourceContents::text(json_payload, request.uri).with_mime_type("application/json");
        Ok(ReadResourceResult::new(vec![content]).into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bearer_token_is_256_bit_hex_and_unique() {
        let t1 = generate_local_bearer_token();
        let t2 = generate_local_bearer_token();
        assert_eq!(t1.len(), 64);
        assert_eq!(t2.len(), 64);
        assert_ne!(t1, t2);
        assert!(t1.chars().all(|c| c.is_ascii_hexdigit()));
    }

    #[test]
    fn bind_addr_validator_allows_only_127_0_0_1() {
        assert!(validate_local_http_bind_addr("127.0.0.1:38421").is_ok());
        assert!(validate_local_http_bind_addr("0.0.0.0:38421").is_err());
        assert!(validate_local_http_bind_addr("192.168.1.5:38421").is_err());
        assert!(validate_local_http_bind_addr("127.0.0.1:0").is_err());
    }

    #[test]
    fn origin_validator_blocks_external_origins() {
        assert!(validate_local_origin(None).is_ok());
        assert!(validate_local_origin(Some("http://127.0.0.1:1420")).is_ok());
        assert!(validate_local_origin(Some("http://localhost:5173")).is_ok());
        assert!(validate_local_origin(Some("https://evil.example.com")).is_err());
    }
}
