---
name: mcp-and-ai-integration
description: >-
  Use this skill when implementing or modifying WokCraft's built-in BYOK AI
  assistant (OpenAI-compatible, Anthropic, Gemini, Ollama), OS Keyring secret
  management, or bidirectional MCP Server and Client using the official Rust
  rmcp SDK.
---

# AI Assistant (BYOK) & Bidirectional MCP Workflow

本技能用于规范 WokCraft 内置多模型 AI 副厨、OS Keyring 密钥安全以及基于官方 Rust `rmcp` 的双向 MCP（Server + Client）开发与安全验收。

必读参考：[04. AI 副厨与双向 MCP 规格](../../../docs/spec/04-ai-mcp.md)

## 执行步骤

### 1. BYOK 密钥与多 Provider 路由安全规范
1. **OS Keyring 独占存储**：所有 LLM API Key 与外部 MCP 认证 Token 必须通过 `SecretStore` Trait（桌面端 `keyring` Crate，Service `io.wokcraft.app`）读写。
2. **严禁明文泄露**：
   - API Key 不得写入 `settings.json`、`user.db`、日志文件、错误堆栈或备份导出的 JSON。
   - Tauri Command 仅提供 `ai_set_provider_key` / `ai_delete_provider_key` / `ai_test_provider`，**禁止**任何向前端返回明文 Key 的接口。
3. **统一 Provider 抽象**：在 `crates/wokcraft-core/src/ai/` 中实现 `LlmProvider` Trait，覆盖：
   - `openai_compat`（支持自定义 `base_url` 与 `model`，兼容 OpenAI / DeepSeek / 通义 / Moonshot / 硅基流动 / Ollama）
   - `anthropic`（Messages API）
   - `gemini`（GenerateContent / StreamGenerateContent）
   - `ollama`（本地离线端点）
4. 所有 HTTP 请求在 Rust 侧执行，使用 `tauri::ipc::Channel` 推送流式 Token，并将 `[[recipe:id]]` / `[[concept:id]]` 结构化标记透传前端渲染为交互卡片。

### 2. 本地 MCP Server 实现（向外部 Agent 暴露能力）
1. 锁定依赖 `rmcp >= 2.1.0`（规避 CVE-2026-64684 跨源重定向 Header 泄露风险）。
2. 所有 Tool / Resource / Prompt 处理器写在 `crates/wokcraft-core/src/mcp/server.rs`，并同时复用于：
   - 独立 CLI 二进制 `crates/wokcraft-mcp-cli`（默认 **`stdio`** 模式，供 Claude Desktop / Cursor / Antigravity 直接拉起）；
   - App 内嵌可选 **Streamable HTTP** 服务（默认关闭，仅当用户显式开启时监听 `127.0.0.1:<port>`，强制 256-bit 随机 Bearer Token 与 `Origin` 校验）。
3. 严格区分读工具与写工具：
   - 读工具（`search_recipes`、`get_recipe_detail`、`get_cooking_concept`、`recommend_daily_menu`、`get_learning_progress`、`list_pantry`、`plan_meal_timeline`、`diagnose_cooking_issue`）默认可用；
   - 写工具（`upsert_pantry_item`、`log_cooking_session`）必须校验用户配置项 `mcp_server.allow_writes`（默认 `false`），未授权时返回明确权限错误。

### 3. 内置 MCP Client 实现（接入外部工具）
1. 通过 `rmcp` Client 管理用户在设置页添加的外部 MCP Server（支持 `stdio` 与 `Streamable HTTP`）。
2. HTTP 鉴权头优先使用标准 `Authorization` Header，自定义敏感头必须标记为 `sensitive` 并禁止随跨源重定向转发。
3. 对未声明 `readOnlyHint: true` 的外部工具调用，必须在 UI 弹出一次性操作确认卡片，用户批准后再执行 `call_tool`。
4. 任何外部 MCP Server 启动失败或超时必须隔离降级，绝不阻塞 App 启动与本地 AI 对话。

## 验收检查清单（Validation）
- [ ] 全仓搜索与运行时磁盘扫描确认 `settings.json`、`user.db` 与日志中**零明文 API Key**。
- [ ] `rmcp` 版本号 `>= 2.1.0`，Streamable HTTP 绑定地址硬性断言为 `127.0.0.1`。
- [ ] 无 Key / 断网状态下 App 正常启动，仅在 AI 面板提示配置 Key 或切换本地 Ollama。
- [ ] 使用 MCP Inspector 或外部客户端通过 `stdio` 调用 `search_recipes` 与 `get_recipe_detail` 返回有效 JSON Schema 数据；在 `allow_writes=false` 时调用 `log_cooking_session` 被正确拒绝。
