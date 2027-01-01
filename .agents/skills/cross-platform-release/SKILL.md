---
name: cross-platform-release
description: >-
  Use this skill when configuring GitHub Actions CI/CD, multi-platform Tauri v2
  bundling (Windows/macOS/Linux), GitHub Release publishing, Tauri Updater
  signing and latest.json generation, or verifying zero-overwrite user data
  upgrades.
---

# Cross-Platform Release & Zero-Overwrite Updater Workflow

本技能用于维护 WokCraft 的无服务端多平台构建、GitHub Release 自动发布、签名自动更新以及用户配置/数据零覆盖升级回归测试。

必读参考：[06. 多平台构建、GitHub Release 发布与自动更新规格](../../../docs/spec/06-release-updater.md)

## 执行步骤

### 1. 开源零泄露配置检查
1. 核查 `src-tauri/tauri.conf.json`、`.github/workflows/*.yml` 与构建脚本：
   - 严禁硬编码私钥、口令、个人邮箱、私有代理域名或固定个人仓库路径。
   - Updater `endpoints` 仅使用占位符，在 CI 发布阶段通过 `--config` 合并注入 `${{ github.repository }}` 与 `vars.TAURI_UPDATER_PUBKEY`。
2. 确保 `.gitignore` 屏蔽 `*.key`、`*.pem`、`*.sig`、`tauri.signing.key*`、`.env*`。

### 2. 配置 GitHub Actions 多平台发布矩阵
1. **CI 门禁（`ci.yml`）**：每次 PR/Push 运行 Rust lint/test、前端 typecheck/lint/test、ETL 数据与许可门禁、敏感信息扫描。
2. **Release 流水线（`release.yml`）**：
   - 触发条件：推送语义化 Tag `v*.*.*` 或手动 `workflow_dispatch`（Draft 演练）。
   - 构建矩阵：`windows-latest`（NSIS/MSI）、`macos-14`（ARM64 DMG + `.app.tar.gz`）、`macos-13`（x64 DMG + `.app.tar.gz`）、`ubuntu-22.04`（AppImage + deb + rpm）。
   - 同步产出独立 `wokcraft-mcp` 平台二进制、`knowledge-pack-v{ver}.tar.zst`、`knowledge-pack-manifest.json` 与 `SHA256SUMS.txt`。
   - 当配置了 `TAURI_SIGNING_PRIVATE_KEY` 时自动生成 `.sig` 与全平台聚合 `latest.json` 上传至 GitHub Release；未配置 Apple 公证 Secret 时优雅降级并在 Release Notes 说明。

### 3. 自动更新与数据包热切换安全实现
1. **应用本体更新**：通过 `tauri-plugin-updater` 拉取 `releases/latest/download/latest.json`，强制校验 Ed25519 签名；更新提示不得打断掌勺模式。
2. **知识包增量更新**：下载至临时目录 → 校验 SHA-256 与 `min_app_schema_version` → 解压至 `knowledge/v{new}/` → `PRAGMA quick_check` 验库 → 原子替换 `active.json`；保留上一版本支持异常瞬时回滚。

### 4. 执行零覆盖升级回归测试（发布前强制）
1. 使用上一正式版的 `user.db` + `settings.json` 夹具运行集成测试 `upgrade_preservation`：
   - 验证启动前已生成 `user.db.bak-v{old}` 备份；
   - 验证收藏、分步批注、FSRS 状态、复盘日记、冰箱库存与自定义设置 100% 无损保留；
   - 验证 `settings.json` 新增默认字段已补齐且未知字段未丢失；
   - 验证 `knowledge.db` 切换新版（含废弃菜 ID 场景）不崩溃且保留用户笔记。
2. 模拟坏包/截断下载，验证自动回退旧版知识库正常运行。

## 验收检查清单（Validation）
- [ ] 全仓敏感信息扫描（密钥/私钥/私有域名）结果为 0 命中。
- [ ] `latest.json` 中各平台 URL 与 `.sig` 签名字段完整且指向当前仓库 GitHub Release 资产。
- [ ] `upgrade_preservation` 升级零覆盖与坏包回滚测试全部通过。
- [ ] Release Notes 清晰标注版本号、变更内容、数据归属署名与可选自定义镜像设置说明。
