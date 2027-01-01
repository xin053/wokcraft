---
name: spec-driven-dev
description: >-
  Use this skill when planning a new feature, refining requirements, updating
  architecture or schemas, breaking down milestones (v0.1/v0.5/v1.0), or
  verifying that implementation changes stay strictly aligned with docs/spec/
  and AGENTS.md.
---

# Spec-Driven Development Workflow

本技能保障 WokCraft 在持续迭代与多人/多 Agent 协作过程中，始终以 `docs/spec/` 作为唯一事实源（Single Source of Truth），杜绝代码与设计文档漂移。

必读参考：[AGENTS.md](../../../AGENTS.md) · [00. 项目愿景与分阶段路线图](../../../docs/spec/00-overview-roadmap.md)

## 执行步骤

### 1. 变更前定位事实源（Spec First）
1. 接到任何新需求、重构或缺陷修复前，先定位涉及的 Spec 文档：
   - 产品行为/交互变更 → `docs/spec/01-prd-features.md`、`05-ui-visual-system.md`
   - 分层/存储/IPC 变更 → `docs/spec/02-architecture.md`
   - 表结构/索引/ETL 变更 → `docs/spec/03-data-schema.md`
   - AI Provider / MCP 契约变更 → `docs/spec/04-ai-mcp.md`
   - 构建/发布/更新策略变更 → `docs/spec/06-release-updater.md`
2. 核查该变更是否触碰 `AGENTS.md` 第 3 节的 **6 条工程红线**（零服务端、开源零泄露、三层隔离零覆盖、MIT 版权合规、AI/MCP 安全边界、移动端预留解耦）；若存在冲突，必须先提出方案与用户对齐，严禁擅自绕过红线。

### 2. 增量修订 Spec 再动代码
1. 若任务会改变既定接口、数据库字段、MCP Tool Schema 或里程碑范围，**先更新对应 `docs/spec/*.md`**（同步更新追溯表或版本号说明）。
2. 将需求拆解为可独立验证的垂直切片，明确每个切片对应的单元测试、集成测试与离线验收场景。

### 3. 实施与双向核对
1. 根据任务类型激活对应专项 Skill（`recipe-etl-enrichment` / `cooking-domain-modeling` / `tauri-app-dev` / `mcp-and-ai-integration` / `cross-platform-release`）。
2. 实现完成后，逐条对照 Spec 中的验收标准与边界条件（断网降级、空状态、非法输入、跨版本迁移）进行验证。
3. 若实现过程中发现 Spec 存在更优工程落地细节，及时回写 Spec 保持文档与代码完全一致。

## 验收检查清单（Validation）
- [ ] 对应 `docs/spec/*.md` 与实现代码无契约漂移（表字段、IPC 名称、MCP Tool 参数、错误码完全一致）。
- [ ] `AGENTS.md` 中的 6 条工程红线全部满足。
- [ ] 本次变更已映射至明确里程碑（`v0.1` / `v0.5` / `v1.0`）并通过相应验收门禁。
- [ ] 若新增了长期复用的工程流程，已沉淀更新至 `.agents/skills/`。
