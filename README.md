# WokCraft（灶艺）

> 面向中文烹饪学习者的开源、无服务端、离线优先桌面与跨平台做菜学习应用——从厨房小白到家常熟手，乃至专业中餐基础。

[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)

## 核心理念

- **原理先行，再动手实践**：不止罗列步骤，更讲清每一步背后的食品科学（焯水去血沫、锅热倒油防粘、美拉德反应、收汁糊化、锅气形成）。
- **开箱即用，零服务端依赖**：免登录、无需自建后端、内置本地知识库 `knowledge.db`，首次打开离线即可完整学习。
- **科学路径与间隔复习**：四条学习路径 + 熟手快速定级跳级 + **FSRS 间隔重复**与「一法通百菜」变体菜推荐，形成真正的肌肉记忆。
- **开源合规与数据安全**：MIT 协议开源，源码零硬编码密钥/个人域名；三层存储物理隔离，应用通过 GitHub Release 自动更新时绝不覆盖用户数据与配置。
- **原生 AI 与双向 MCP**：BYOK（自带 API Key，存系统钥匙串）内置问答助手，同时支持作为 MCP Client 扩展外部工具，并作为本地 MCP Server 向 Claude / Cursor / Antigravity 等外部 Agent 开放菜谱、库存与学习进度。

## 技术选型

| 层级 | 技术栈 |
| :--- | :--- |
| 跨平台壳与原生能力 | **Tauri v2**（优先 Windows / macOS / Linux，架构预留 iOS / Android） |
| 本地后端与 MCP | **Rust**（`rusqlite` / `sqlx`, `rmcp >= 2.1`, `keyring`, `tauri-plugin-updater`） |
| 前端界面与可视化 | **TypeScript + React + Vite + Tailwind CSS** + 离线交互式 SVG 图解 |
| 数据存储（三层隔离） | 只读 `knowledge.db`（SQLite + FTS5） / 用户 `user.db` / `settings.json` + OS Keyring |
| 菜谱上游数据 | `Anduin2017/HowToCook`（Unlicense）等合规开源仓库 + 构建期 ETL 增强管线 |
| 构建与自动更新 | GitHub Actions 多平台矩阵构建 → GitHub Release + 签名校验自动更新 |

## 文档与规格导航

本项目采用 **Spec 驱动开发（Spec-Driven Development）**，完整设计与工程契约位于 `docs/spec/`：

- [00. 项目愿景与分阶段路线图](./docs/spec/00-overview-roadmap.md)（v0.1 MVP → v0.5 进阶体验 → v1.0 完整版）
- [01. 产品功能需求 PRD](./docs/spec/01-prd-features.md)（学习路径、FSRS 复习、原理卡片、搜索、掌勺模式、翻车诊断、冰箱平替、多菜时间轴、味型矩阵）
- [02. 系统架构与三层隔离设计](./docs/spec/02-architecture.md)（Tauri v2 分层、IPC 边界、升级零覆盖保障、移动端预留）
- [03. 数据模型与 ETL 管线规格](./docs/spec/03-data-schema.md)（`knowledge.db` / `user.db` DDL、FTS5、FSRS 状态、版权白名单）
- [04. AI 助手与双向 MCP 规格](./docs/spec/04-ai-mcp.md)（多 Provider BYOK、Keyring 安全、`rmcp` Server/Client 工具契约）
- [05. 视觉与交互设计系统](./docs/spec/05-ui-visual-system.md)（交互式 SVG 规范、WebP 与视频离线降级、防油污掌勺模式）
- [06. 多平台发布与自动更新规格](./docs/spec/06-release-updater.md)（GitHub Actions 矩阵、GitHub Release、Tauri Updater 签名与回滚）

## AI Coding Agent 协作配置

- **全局规则**：[AGENTS.md](./AGENTS.md)
- **专项技能（`.agents/skills/`）**：
  - [`recipe-etl-enrichment`](./.agents/skills/recipe-etl-enrichment/SKILL.md) — 开源菜谱抓取、版权校验与原理/价格/时令字段补全
  - [`cooking-domain-modeling`](./.agents/skills/cooking-domain-modeling/SKILL.md) — 中餐原理、味型矩阵、翻车诊断与 FSRS 技法建模
  - [`tauri-app-dev`](./.agents/skills/tauri-app-dev/SKILL.md) — Tauri v2 双库隔离、掌勺模式与 SVG 视觉组件开发
  - [`mcp-and-ai-integration`](./.agents/skills/mcp-and-ai-integration/SKILL.md) — 双向 MCP（`rmcp`）、多模型 BYOK 与钥匙串安全
  - [`cross-platform-release`](./.agents/skills/cross-platform-release/SKILL.md) — 多平台构建、GitHub Release 自动发布与零覆盖升级验证
  - [`spec-driven-dev`](./.agents/skills/spec-driven-dev/SKILL.md) — Spec 驱动开发与变更同步验收工作流

## 开源协议与致谢

- 项目代码基于 [MIT License](./LICENSE) 发布。
- 内置菜谱数据源严格遵循上游开源许可（默认主源 `Anduin2017/HowToCook`，Unlicense），详见 `docs/spec/03-data-schema.md` 中的版权合规清单。
