# AGENTS.md — WokCraft（灶艺）开发与协作总规范

本文件是所有 AI Coding Agent（Antigravity、Claude Code、Codex、Cursor 等）参与 **WokCraft（灶艺）** 项目开发时的最高优先级上下文入口与工程红线。开始任何设计、编码或发布工作前，请先遵循本规范，并按需查阅 `docs/spec/` 与 `.agents/skills/`。

---

## 1. 项目一句话定位

**WokCraft（灶艺）** 是一款 MIT 开源、无服务端、免登录、离线优先的跨平台中餐学习应用（Tauri v2: Rust + TypeScript/React + SQLite），坚持「原理先行、技法迁移、可视化教学」，覆盖从小白到家常熟手乃至专业中餐基础的全周期成长，并提供内置 BYOK AI 助手与双向 MCP 能力。

---

## 2. 仓库结构与文档地图

```text
.
├── AGENTS.md                         # 本文件：全局工程红线与路由表
├── README.md                         # 开源项目概览
├── LICENSE                           # MIT License
├── docs/spec/                        # 唯一事实源（Single Source of Truth）
│   ├── 00-overview-roadmap.md        # 愿景、开源边界、v0.1/v0.5/v1.0 里程碑
│   ├── 01-prd-features.md            # 全量功能需求 PRD（映射 cook.md 1~12 条）
│   ├── 02-architecture.md            # Tauri v2 分层架构、三层隔离、移动端预留
│   ├── 03-data-schema.md             # knowledge.db / user.db Schema、ETL 与版权清单
│   ├── 04-ai-mcp.md                  # BYOK 多模型路由、Keyring 安全、双向 MCP 契约
│   ├── 05-ui-visual-system.md        # 离线 SVG 图解、WebP/视频降级、掌勺模式 UX
│   └── 06-release-updater.md         # GitHub Actions 矩阵、Release、Updater 零覆盖升级
├── .agents/skills/                   # 按任务激活的专项工作流技能
│   ├── recipe-etl-enrichment/
│   ├── cooking-domain-modeling/
│   ├── tauri-app-dev/
│   ├── mcp-and-ai-integration/
│   ├── cross-platform-release/
│   └── spec-driven-dev/
└── (后续实现阶段按 02-architecture.md 创建 src/、src-tauri/、etl/、.github/)
```

---

## 3. 不可违背的工程红线（Non-Negotiable Invariants）

1. **零服务端与免登录（Serverless & Zero-Auth）**
   - 应用核心学习、搜索、复习、掌勺、库存、备菜功能必须 **100% 离线可用**，严禁引入自建业务后端、强制账号体系或隐式遥测上报。
2. **开源零泄露（Zero Secrets / Zero Private Domains）**
   - 严禁在源码、配置文件、测试样例或文档中硬编码任何 API Key、签名私钥、个人邮箱、私有域名或个人 GitHub 仓库地址。
   - 发布仓库坐标与 Tauri Updater 公钥统一通过占位符与 CI 环境变量注入（见 `docs/spec/06-release-updater.md`）。
3. **三层物理存储隔离与升级零覆盖（Zero-Overwrite Updates）**
   - 必须严格分离：
     - **应用二进制**（由安装器/Updater 管理）
     - **只读知识库**（`knowledge.db` + 压缩 WebP 媒体包，存 `app_data_dir/knowledge/`）
     - **用户数据层**（`user.db` + `settings.json` 存 `app_data_dir/user/`，API Key 存 OS 系统钥匙串 `keyring`）
   - 应用升级或数据包更新**绝不允许**覆盖、清空或破坏 `user.db`、`settings.json` 或钥匙串凭证；`user.db` 变更只能使用向前兼容的版本化 SQL Migration，并支持一键 JSON 导出/导入。
4. **内容与媒体版权合规（MIT-Compatible Only）**
   - 仅允许采集和分发开源许可证兼容的数据源（`Unlicense`、`MIT`、`CC0`、`CC-BY` 带署名）。严禁抓取商业菜谱网站或引入无授权照片/视频。
   - 所有调料、厨具、刀工、火候图解优先以原创 MIT 矢量/交互式 SVG 实现；视频仅保存合法外部平台引用并在离线时自动降级。
5. **AI 与 MCP 安全边界**
   - 用户配置的 LLM API Key 严禁写入 `settings.json`、`user.db`、日志或前端 `localStorage`，必须由 Rust 侧通过 OS Keyring 读写，前端仅持有脱敏标识。
   - 外部 LLM 请求仅由 Rust 侧发出（避免浏览器侧 CORS 与密钥暴露）；本地 MCP Server 使用官方 `rmcp >= 2.1.0`，默认仅启用 `stdio`，Streamable HTTP 必须显式开关、仅绑定 `127.0.0.1` 并强制随机 Bearer Token 校验。
6. **核心逻辑与 UI/平台解耦（移动端预留）**
   - 所有搜索、FSRS 调度、多菜并行编排、成本计算、食材平替、AI/MCP 编排均收敛于独立 Rust Core Crate（`wokcraft-core`），前端与 Tauri 仅做薄适配，严禁在 React 组件内直接写 SQL 或重业务算法。

---

## 4. 技术栈与编码约定

| 维度 | 规范 |
| :--- | :--- |
| **Rust 后端** | Rust Edition 2024 / stable，启用 `clippy::all`，禁止生产路径 `unwrap()`/`expect()`，统一使用 `thiserror` 定义领域错误并映射为结构化 IPC 错误码。 |
| **前端** | TypeScript `strict: true` + React 19 + Vite + Tailwind CSS；Tauri IPC 调用统一封装在 `src/services/ipc.ts` 并与 Rust DTO 保持类型同步。 |
| **SQLite** | 启用 `WAL` 模式与 `foreign_keys = ON`；`knowledge.db` 以只读模式挂载（`SQLITE_OPEN_READ_ONLY`），全文检索使用 `FTS5` + 中文分词策略（见 `03-data-schema.md`）。 |
| **国际化与文案** | 默认简体中文，技术术语与代码标识符使用标准英文；烹饪度量统一提供克/毫升与家常换算（如「1 瓷勺 ≈ 15ml」）。 |
| **提交与版本** | Conventional Commits（`feat:`, `fix:`, `docs:`, `data:`, `chore:`），Semantic Versioning（`v0.1.0` 等）。 |

---

## 5. 按任务路由到对应 Skill

执行专项任务前，必须先读取对应的 `.agents/skills/<name>/SKILL.md` 与关联 Spec：

| 任务场景 | 应激活的 Skill | 必读 Spec |
| :--- | :--- | :--- |
| 抓取/更新 GitHub 菜谱、补全原理/价格/保质期/时令、生成 `knowledge.db` | `recipe-etl-enrichment` | `03-data-schema.md` |
| 设计或扩充原理卡片、厨具/调料百科、味型矩阵、翻车诊断、FSRS 映射 | `cooking-domain-modeling` | `01-prd-features.md`, `03-data-schema.md` |
| 开发 Tauri v2 页面、Rust 命令、双库迁移、掌勺模式、离线 SVG 视觉组件 | `tauri-app-dev` | `02-architecture.md`, `05-ui-visual-system.md` |
| 实现内置 AI 助手、多 Provider 适配、Keyring 安全、双向 `rmcp` MCP | `mcp-and-ai-integration` | `04-ai-mcp.md` |
| 配置 GitHub Actions、多平台签名打包、GitHub Release、Updater 零覆盖测试 | `cross-platform-release` | `06-release-updater.md` |
| 需求变更、里程碑拆解、按 Spec 验收与文档同步 | `spec-driven-dev` | `00-overview-roadmap.md`, `01-prd-features.md` |

---

## 6. 变更与验收清单（Definition of Done）

在宣称任何功能或文档变更完成前，必须核对：

1. **Spec 同步**：若改动涉及数据模型、IPC 契约、MCP Tool 或功能行为，必须同步更新对应 `docs/spec/*.md`。
2. **安全扫描**：确认 `git diff` 不含真实密钥、Token、私钥、个人域名或未授权媒体文件。
3. **离线降级**：新增或修改的界面/能力必须在断网状态下验证可用或具备优雅降级提示。
4. **测试通过**（代码阶段启用）：
   - Rust：`cargo fmt --check && cargo clippy --workspace -- -D warnings && cargo test --workspace`
   - Frontend：`pnpm typecheck && pnpm lint && pnpm test`
   - 升级隔离测试：旧版本 `user.db` + `settings.json` 迁移到新版本后数据 100% 无损。
