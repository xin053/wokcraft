# 02. 系统架构与三层隔离设计

> 文档状态：Baseline v1.0 | 目标技术栈：Tauri v2（Rust + TypeScript/React + SQLite）

---

## 1. 总体分层架构

为了同时满足「离线高性能」「桌面端原生体验」「双向 MCP 原生集成」「未来低成本扩展至 iOS/Android」四大目标，系统采用 **核心逻辑下沉 Rust Workspace + 薄壳 UI/平台适配** 的四层架构：

```mermaid
flowchart TB
    subgraph UI["表现层 (src/ — React 19 + TypeScript + Tailwind + Interactive SVG)"]
        Pages["业务视图: 今日灶台 / 学习路径 / 菜谱 / 百科 / 掌勺模式 / AI副厨"]
        Store["状态管理 (Zustand + TanStack Query 缓存层)"]
        IPCClient["强类型 IPC 适配层 (src/services/ipc.ts)"]
    end

    subgraph Shell["Tauri v2 宿主与平台适配层 (src-tauri/)"]
        Cmds["Tauri Commands & Event Streams"]
        Platform["平台抽象 Trait: WakeLock / Notification / Keyring / FilePicker"]
        Updater["Updater 插件 (GitHub Release 签名校验)"]
    end

    subgraph Core["纯 Rust 领域核心 Workspace (crates/wokcraft-core)"]
        Search["FTS5 检索 & 别名匹配引擎"]
        FSRS["FSRS 调度 & 一法通百菜变体推荐"]
        Timeline["多菜并行编排 & 味型非线性换算"]
        AIOrch["AI BYOK 多 Provider 路由"]
        MCP["双向 MCP 引擎 (rmcp Client + Server)"]
        DataMgr["双库管理 & 版本化 Migration & 备份导出"]
    end

    subgraph Storage["三层物理隔离存储"]
        AppBin["Layer 1: 应用二进制 (只读安装目录)"]
        KnowDB["Layer 2: 只读知识库 (knowledge.db + WebP 媒体包)"]
        UserData["Layer 3: 用户数据层 (user.db + settings.json + photos/ + OS Keyring)"]
    end

    Pages --> Store --> IPCClient --> Cmds
    Cmds --> Core
    Cmds --> Platform
    Cmds --> Updater
    Core --> KnowDB
    Core --> UserData
    Updater -.替换.-> AppBin
    DataMgr -.增量热替换.-> KnowDB
```

---

## 2. 推荐工程目录蓝图（后续实现阶段遵循）

```text
.
├── docs/spec/                        # 架构与产品规格
├── .agents/skills/                   # Agent 工程技能
├── crates/
│   ├── wokcraft-core/                # 平台无关核心业务逻辑（可被桌面、移动、独立 CLI/MCP 复用）
│   │   ├── src/db/                   # knowledge.db / user.db 仓储与 migration
│   │   ├── src/domain/               # Recipe, Principle, SkillNode, Pantry, FlavorMatrix
│   │   ├── src/engines/              # search, fsrs, recommendation, timeline, scaler
│   │   ├── src/ai/                   # OpenAI-compat / Anthropic / Gemini / Ollama 客户端
│   │   └── src/mcp/                  # rmcp Server handler & Client manager
│   └── wokcraft-mcp-cli/             # 独立轻量二进制（供外部 Agent 通过 stdio 启动本地 MCP Server）
├── src-tauri/                        # Tauri v2 宿主（桌面 + 预留 gen/android, gen/apple）
│   ├── src/commands/                 # 薄包装 Tauri #[tauri::command]
│   ├── src/platform/                 # OS Keyring / WakeLock / 路径解析
│   └── tauri.conf.json               # 不含私钥与硬编码个人域名
├── src/                              # React + TypeScript 前端
│   ├── components/visuals/           # 原创离线交互式 SVG（火候/刀工/油温/厨具/味型）
│   ├── features/                     # 按业务域划分页面与组件
│   ├── services/ipc.ts               # Tauri invoke/listen 强类型封装
│   └── types/generated/              # ts-rs 或 specta 生成的 Rust->TS 类型定义
├── etl/                              # 构建期菜谱抓取、版权审计与增强脚本
└── .github/workflows/                # CI 校验与多平台 Release 流水线
```

---

## 3. 三层物理存储隔离与零覆盖更新保障

这是满足 `cook.md`「自动更新不覆盖用户配置」的核心架构设计：

### 3.1 各平台标准目录布局
所有持久化数据统一落在 Tauri `app_data_dir()`（绝不写入安装目录，避免 Windows `Program Files` 权限问题及升级清理）：

| 层级 | 路径（相对于 `app_data_dir`） | 权限模式 | 升级行为 |
| :--- | :--- | :--- | :--- |
| **Layer 1：应用二进制** | 系统安装目录（`/Applications`、`%LOCALAPPDATA%`、AppImage） | 只读 | 由 Tauri Updater 整体替换 |
| **Layer 2：只读知识库** | `knowledge/v{pack_ver}/knowledge.db`<br>`knowledge/v{pack_ver}/media/*.webp`<br>`knowledge/active.json` | 运行期 `SQLITE_OPEN_READ_ONLY` | 安装包自带基线版；新数据包下载校验 SHA-256 后解压至新版本目录，原子切换 `active.json` 指针，保留上一版本用于瞬时回滚 |
| **Layer 3：用户数据层** | `user/user.db`（WAL 模式）<br>`user/settings.json`（含 `schema_version`）<br>`user/photos/`（复盘照片）<br>OS Keyring（Service: `io.wokcraft.app`） | 读写 | **永不被安装包或数据包覆盖**；仅由 `user.db` 向前兼容 Migration 升级结构，且迁移前自动生成 `user.db.bak-{ver}` 快照 |

### 3.2 `settings.json` 防破坏合并机制
- 读取配置时采用 **Default-Merge 策略**：新版本新增字段自动使用默认值补齐；老版本已有用户字段完整保留；未知字段透传不丢弃（防止降级回滚丢失配置）。
- 每次写入使用 **临时文件 + `fsync` + 原子重命名（atomic rename）**，避免崩溃或断电造成 JSON 截断损坏。
- 提供 **一键导出/导入备份（`.wokcraft-backup.json`）**：导出收藏、备注、学习与 FSRS 进度、复盘文字、冰箱库存与非敏感偏好设置；**明确排除 API Key**（出于安全考虑，导入新设备需重新填入 Key）。

---

## 4. 前后端 IPC 通信契约规范

1. **命名规范**：Tauri Command 统一 `<domain>_<action>` 蛇形命名（如 `recipe_search`、`fsrs_submit_review`、`timeline_plan_meal`、`ai_chat_stream`、`mcp_list_tools`）。
2. **类型安全**：使用 `ts-rs` 或 `tauri-specta` 在构建/测试期自动校验 Rust Struct 与 TypeScript Interface 一致性，禁止手写易漂移的 `any`。
3. **统一错误模型**：
   ```rust
   #[derive(Debug, serde::Serialize)]
   #[serde(tag = "code", content = "details")]
   pub enum AppError {
       NotFound { entity: String, id: String },
       ValidationFailed { field: String, message: String },
       DatabaseError { message: String },
       KeyringUnavailable { message: String },
       AiProviderError { provider: String, status: Option<u16>, message: String },
       McpError { server: String, message: String },
       OfflineUnavailable { feature: String },
   }
   ```
4. **流式输出**：AI 对话回复、数据包下载进度、软件更新进度均通过 Tauri Event / Channel（`tauri::ipc::Channel<T>`）推送到前端，避免长时间阻塞 UI 线程。

---

## 5. 跨平台与移动端预留设计

虽然 v0.1~v1.0 优先交付 **Windows / macOS / Linux**，但为确保未来低成本支持 **iOS / Android（Tauri v2 Mobile）**，必须遵守以下解耦边界：

1. **平台无关 Core**：`wokcraft-core` 不依赖任何桌面专属 API（如系统托盘、本地子进程 `stdio` 启动外部 MCP Server）。
2. **能力探针（Capability Flags）**：宿主启动时通过 `app_get_capabilities` 向前端下发能力矩阵：
   ```json
   {
     "platform": "macos",
     "supports_mcp_stdio_server": true,
     "supports_mcp_client_stdio": true,
     "supports_local_tts": true,
     "supports_wake_lock": true,
     "supports_auto_updater": true
   }
   ```
   未来在移动端，`supports_mcp_stdio_server` 为 `false` 时自动降级隐藏桌面专属本地进程配置，而 Streamable HTTP MCP Client、BYOK AI、离线学习与掌勺模式可无缝运行。
3. **响应式布局**：前端所有页面（尤其掌勺模式、菜谱详情与食材搜索）均按断点 `sm / md / lg` 设计，确保触屏最小点击热区 ≥ 44×44px。
4. **安全存储抽象**：定义 `SecretStore` Trait——桌面端默认绑定 `keyring`（macOS Keychain / Windows Credential Manager / Linux Secret Service）；移动端后续无缝替换为 iOS Keychain / Android Keystore 插件。

---

## 6. 性能与离线基准目标

| 指标 | 目标值 |
| :--- | :--- |
| 冷启动到首页可交互 | ≤ 1.5s（桌面中端配置） |
| 菜谱/食材 FTS5 检索延迟 | ≤ 50ms（1,000+ 菜谱规模） |
| 桌面端基础安装包体积（含基线 `knowledge.db` 与精选 WebP） | ≤ 60MB（单平台） |
| 离线可用覆盖率 | 100% 核心学习、搜索、FSRS、百科、掌勺、库存、备菜、味型功能 |
| 联网增强项（断网自动优雅降级） | 在线视频播放、BYOK 云端 AI 对话（本地 Ollama 可离线）、数据包与软件更新检查 |
