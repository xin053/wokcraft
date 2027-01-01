# 04. AI 副厨与双向 MCP 规格

> 文档状态：Baseline v1.0 | 协议基线：Model Context Protocol（Rust 官方 SDK `rmcp >= 2.1.0`）

---

## 1. 设计目标与安全边界

1. **零默认联网依赖**：用户不配置任何 API Key 时，App 100% 正常使用；配置后解锁内置「AI 副厨」问答与工具调用。
2. **BYOK（Bring Your Own Key）全主流兼容**：
   - **OpenAI 兼容协议**（可自定义 `base_url` 与 `model`，覆盖 OpenAI、DeepSeek、通义千问 DashScope、Moonshot、硅基流动、OpenRouter 等）
   - **Anthropic Messages API**（Claude 系列）
   - **Google Gemini API**
   - **本地 Ollama / OpenAI-compat 本地端点**（支持完全断网运行本地大模型）
3. **密钥零明文落盘**：
   - API Key 仅存放在操作系统原生钥匙串（OS Keyring：macOS Keychain / Windows Credential Manager / Linux Secret Service），Service ID 固定为 `io.wokcraft.app`，Account 格式为 `ai_provider:{profile_id}`。
   - `settings.json` 仅保存非敏感元数据（`profile_id`, `provider_type`, `display_name`, `base_url`, `model_id`, `has_key: bool`）。
   - 前端 React 仅可提交新 Key（write-only）或查询是否存在（`has_key`），**绝不允许**把明文 Key 回传至 WebView、写入日志或打包进备份文件。
   - 所有对外 LLM HTTP 请求统一由 Rust 侧 `reqwest` 发出，并禁用将敏感 Header 随跨源重定向转发。

---

## 2. 内置 AI 副厨上下文与工具调用架构

```mermaid
sequenceDiagram
    participant U as 用户 (React UI)
    participant Core as wokcraft-core (AI Orchestrator)
    participant Local as 本地工具集 (SQLite / FSRS / Timeline)
    participant ExtMCP as 外部 MCP Server (可选)
    participant LLM as 用户配置的 LLM Provider

    U->>Core: 提问("冰箱剩半颗白菜和五花肉，晚饭做什么？火候注意啥？")
    Core->>Local: 自动注入轻量上下文(当前菜谱/学习级别/忌口)
    Core->>LLM: Chat Request (System Prompt + Tools Schema)
    LLM-->>Core: Tool Call: search_recipes_by_ingredients(["白菜","五花肉"])
    Core->>Local: 执行本地检索
    Local-->>Core: 返回匹配菜谱 + 原理要点 + 缺失食材
    opt 用户挂载了外部 MCP Server
        LLM-->>Core: Tool Call: ext_mcp::<tool>
        Core->>ExtMCP: rmcp Client call_tool
        ExtMCP-->>Core: Tool Result
    end
    Core->>LLM: 回传 Tool Results
    LLM-->>Core: 流式回复 (SSE/Chunk)
    Core-->>U: Tauri Channel 实时渲染 + 可点击菜谱/原理卡片引用
```

### AI 副厨内置 System Prompt 准则
- 始终遵守「原理先行」：回答做菜疑问时先说明核心机理（温度/水分/蛋白/调味平衡），再给可量化、带感官信号的实操步骤。
- 优先引用本地 `knowledge.db` 中的菜谱与原理卡片 ID，使前端可将回复中的 `[[recipe:id]]` / `[[concept:id]]` 渲染为可点击卡片。
- 涉及食品安全（如豆角/四季豆彻底煮熟、生熟砧板分离、油锅起火禁用冷水）时强制给出醒目警示。

---

## 3. 双向 MCP 架构设计（基于 `rmcp >= 2.1.0`）

> **安全依赖基线**：必须锁定 `rmcp >= 2.1.0`（修复了早期版本跨源 307/308 重定向可能泄露自定义 Header 的 CVE-2026-64684），且所有鉴权头优先使用标准 `Authorization` Header 或显式标记为 sensitive。

### 3.1 方向一：App 作为本地 MCP Server（向外赋能）
让外部 AI 客户端（Claude Desktop、Cursor、Antigravity、Windsurf 等）直接查询与操作用户的本地厨艺库、冰箱库存和学习进度。

#### 传输方式与安全策略
| 传输协议 | 默认状态 | 适用场景 | 安全约束 |
| :--- | :--- | :--- | :--- |
| **`stdio`**（通过随 App 分发的独立 `wokcraft-mcp` 二进制） | **默认可用**（桌面端） | Claude Desktop / Cursor / Antigravity 本地配置直接拉起 | 与宿主同用户权限，直接读取同一 `app_data_dir`（`knowledge.db` 只读 + `user.db` WAL 并发读写） |
| **Streamable HTTP**（App 内嵌本地服务） | **默认关闭**（需用户在设置页显式开启） | 支持 HTTP MCP 的外部客户端或局域网受控调试 | 强制仅监听 `127.0.0.1:<port>`（禁止 `0.0.0.0`），启动时生成 256-bit 随机 Bearer Token 存入 Keyring 并在设置页提供一键复制；严格校验 `Origin` 防止 DNS Rebinding |

#### 暴露的 MCP Tools 清单
| Tool 名称 | 权限 | 输入参数摘要 | 返回结果 |
| :--- | :--- | :--- | :--- |
| `search_recipes` | Read | `ingredients?: string[]`, `query?: string`, `season?: string`, `max_difficulty?: 1..5`, `max_cost_cny?: number`, `limit?: number` | 匹配菜谱列表（含匹配度、缺失食材、价格区间、核心原理摘要） |
| `get_recipe_detail` | Read | `recipe_id: string`, `servings?: number` | 完整菜谱：非线性换算后食材清单、逐步骤动作/感官信号/原理、关联概念与个人备注 |
| `get_cooking_concept` | Read | `concept_id_or_keyword: string` | 原理卡片全文、科学解析与常见误区 |
| `recommend_daily_menu` | Read | `date?: string`, `servings?: number`, `use_pantry_first?: boolean`, `budget_cny?: number` | 结合当前节气、FSRS 待复习技法与冰箱临期食材的今日推荐菜单 |
| `get_learning_progress` | Read | `track_id?: string` | 当前路径、能力等级、技能树完成度与未来 7 天 FSRS 复习队列 |
| `list_pantry` | Read | `status?: "fresh" \| "expiring" \| "all"` | 冰箱与厨房当前库存及临期提醒 |
| `plan_meal_timeline` | Read | `recipe_ids: string[]`, `servings?: number` | 合并采购清单、预估总价区间与多菜并行工序时间轴 |
| `diagnose_cooking_issue` | Read | `symptom: string`, `recipe_id?: string` | 翻车可能原因、修正动作与关联原理卡片 |
| `upsert_pantry_item` | Write | `name: string`, `quantity_note: string`, `storage_mode`, `expires_at?` | 新增或更新库存项（写操作受设置项「允许外部 MCP 写入」开关控制，默认仅开放读操作） |
| `log_cooking_session` | Write | `recipe_id: string`, `rating: 1..4`, `notes?: string`, `taste_tags?: string[]` | 记录一次做菜实操并自动触发 FSRS 状态更新 |

#### 暴露的 MCP Resources 与 Prompts
- **Resources**：
  - `wokcraft://recipes/{id}` — 菜谱结构化 Markdown/JSON
  - `wokcraft://concepts/{id}` — 烹饪原理卡片
  - `wokcraft://pantry/current` — 当前冰箱库存快照
  - `wokcraft://learning/due-reviews` — 今日 FSRS 待复习技法与推荐变体菜
- **Prompts**：
  - `weekly-meal-plan` — 基于用户忌口、预算与学习路径生成一周不重样带练菜谱
  - `troubleshoot-dish` — 引导外部 AI 结合原理卡片诊断用户做菜失败原因

### 3.2 方向二：App 作为 MCP Client（向内扩展）
用户可在「设置 → MCP 扩展」中挂载第三方外部 MCP Server（例如本地计时/智能家居、营养计算、个人笔记库）：
- 支持 `stdio`（桌面端）与 `Streamable HTTP`（桌面及未来移动端）。
- **防误操作与信任边界**：
  - 外部 MCP Server 的配置保存在 `settings.json`（凭证头存 OS Keyring）。
  - 外部工具在注册进内置 AI 副厨前，用户可按 Server 粒度启用/禁用；对标注为写操作（非 `readOnlyHint`）的外部工具调用，UI 必须弹出一次明确确认卡片后方可执行。
  - 若外部 MCP Server 启动失败或断网超时，仅在侧栏显示降级警告，绝不阻塞 App 启动或本地问答。
