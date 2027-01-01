# 06. 多平台构建、GitHub Release 发布与自动更新规格

> 文档状态：Baseline v1.0 | 目标：零服务端自动化发布 + 签名自动更新 + 用户数据零覆盖

---

## 1. 零密钥与零硬编码域名规范

遵循 `cook.md` 第 1 条「项目会开源，使用 MIT 协议，不暴露密码密钥域名等」：

1. **源码中绝不出现以下内容**：
   - Tauri Updater 签名私钥（`TAURI_SIGNING_PRIVATE_KEY`）及密码；
   - Apple 代码签名证书 / Notarization 账号密码 / Windows EV 签名证书；
   - 任何个人私有域名、自建中转服务器或硬编码的个人 Fork 仓库路径。
2. **动态注入机制**：
   - 在 `src-tauri/tauri.conf.json` 中，Updater 端点与公钥使用占位模板（如 `https://github.com/__WOKCRAFT_REPO__/releases/latest/download/latest.json` 与 `__WOKCRAFT_UPDATER_PUBKEY__`），由 GitHub Actions 在构建期通过 `tauri.conf.release.json`（或 `--config` 合并参数）动态注入当前仓库 `${{ github.repository }}` 与仓库 Variable `TAURI_UPDATER_PUBKEY`。
   - 任何社区开发者 Fork 本仓库后，只需在自己的 GitHub Repo Settings 配置对应 Secrets/Variables，即可零代码修改地发布自己的签名 Release 与自动更新流。

---

## 2. GitHub Actions 多平台构建与发布矩阵

### 2.1 触发机制
- **PR / Push CI（`.github/workflows/ci.yml`）**：
  - Rust `fmt` + `clippy -D warnings` + `cargo test --workspace`
  - Frontend `pnpm typecheck` + `pnpm lint` + `pnpm test`
  - ETL 数据质量门禁与许可证合规校验
  - 密钥/敏感字符串扫描（`gitleaks` 或等效正则门禁）
- **正式发布（`.github/workflows/release.yml`）**：
  - 监听语义化 Tag 推送：`v*.*.*`（如 `v0.1.0`、`v1.0.0`），并支持 `workflow_dispatch` 手动演练（Draft 模式）。

### 2.2 目标构建矩阵

| 平台 | Runner | 构建目标（Target） | 产出安装包 | Updater 签名包 |
| :--- | :--- | :--- | :--- | :--- |
| **Windows (x64)** | `windows-latest` | `x86_64-pc-windows-msvc` | `.exe` (NSIS), `.msi` | `.nsis.zip` + `.sig`（或 NSIS `.exe` + `.sig`） |
| **macOS (Apple Silicon)** | `macos-14` | `aarch64-apple-darwin` | `.dmg`, `.app.tar.gz` | `.app.tar.gz` + `.sig` |
| **macOS (Intel)** | `macos-13` | `x86_64-apple-darwin` | `.dmg`, `.app.tar.gz` | `.app.tar.gz` + `.sig` |
| **Linux (x64)** | `ubuntu-22.04` | `x86_64-unknown-linux-gnu` | `.AppImage`, `.deb`, `.rpm` | `.AppImage.tar.gz` + `.sig` |

> **附带发布产物**：
> 1. `latest.json`：由 `@tauri-apps/tauri-action` 自动聚合全平台签名与下载链接，直接上传至 GitHub Release 资产。
> 2. `knowledge-pack-v{ver}.tar.zst` + `knowledge-pack-manifest.json` + `SHA256SUMS.txt`：供现有用户免重启单独增量更新菜谱知识库。
> 3. `wokcraft-mcp-{target}`：独立 `stdio` MCP Server 二进制（随安装包内嵌，也单独打包供极客独立配置）。

### 2.3 GitHub Secrets / Variables 清单

| 名称 | 类型 | 用途 | 必填阶段 |
| :--- | :--- | :--- | :--- |
| `GITHUB_TOKEN` | 内置 | 上传 Release 资产与生成 Release Notes | 必需 |
| `TAURI_SIGNING_PRIVATE_KEY` | Secret | Tauri Updater Ed25519 私钥（用于给更新包生成 `.sig`） | v0.5+ 自动更新 |
| `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | Secret | 上述私钥的保护口令 | v0.5+ 自动更新 |
| `TAURI_UPDATER_PUBKEY` | Variable | 对应的 Ed25519 公钥（公开可验证，非机密） | v0.5+ 自动更新 |
| `APPLE_SIGNING_IDENTITY` / `APPLE_ID` 等 | Secret | macOS 公证（未配置时自动降级为未公证社区构建并在 Release Notes 标注） | 可选 |

---

## 3. 自动更新机制（零服务端 + 零覆盖）

### 3.1 应用本体自动更新（`tauri-plugin-updater`）
1. **静默检查**：App 启动 5 秒后（且仅在用户开启「自动检查更新」且处于联网状态时）拉取：
   `https://github.com/<OWNER>/<REPO>/releases/latest/download/latest.json`
2. **版本对比与提示**：若远端 SemVer 大于本地版本，在侧栏顶部弹出非侵入式更新横幅（展示 Release Notes 摘要），用户可选择「立即更新」「稍后提醒」或「跳过此版本」；**绝不强制弹窗打断掌勺模式**。
3. **签名校验与安装**：`tauri-plugin-updater` 下载对应平台包并用内嵌公钥强制校验 Ed25519 签名；校验失败立即中止并清理临时文件。校验通过后提示重启生效。
4. **国内网络/离线友好降级**：若访问 GitHub 超时，静默失败并允许用户在「设置 → 关于与更新」中手动配置自定义镜像端点（用户自行填写，App 源码绝不内置第三方私有代理域名）或手动导入离线安装包。

### 3.2 知识数据包独立增量更新
- 菜谱与原理库可按独立周期通过 GitHub Release（Tag `data-v*` 或附带在 App Release 中）发布 `knowledge-pack-manifest.json`。
- 更新流程：
  1. 下载 `knowledge-pack-v{new}.tar.zst` 到临时目录。
  2. 校验 SHA-256 哈希与最低兼容 App Schema 版本（`min_app_schema_version`）。
  3. 解压到 `app_data_dir/knowledge/v{new}/`。
  4. 以只读方式打开 `knowledge.db` 执行 `PRAGMA quick_check` 与关键表完整性探针。
  5. 原子写入 `app_data_dir/knowledge/active.json` 指向 `v{new}`，保留前一个版本以便异常时一键回滚。
  6. 全程**绝不触碰** `app_data_dir/user/` 目录。

---

## 4. 零覆盖升级验证协议（发布前必过测试）

每次发布新版本（含 Schema 变更）前，CI 必须运行集成回归测试 `tests/upgrade_preservation.rs`：

1. **构造老版本夹具（Fixture）**：准备上一正式版产出的 `user.db`（含收藏、分步批注、FSRS 状态、复盘日志与照片路径、冰箱库存、多菜菜单）与旧版 `settings.json`（含自定义字段与未知扩展字段），以及模拟 Keyring 凭证。
2. **执行新版启动与迁移**：
   - 验证启动前自动创建了 `user.db.bak-v{old}` 备份文件。
   - 验证所有 Migration 幂等成功，记录数与业务字段 100% 一致。
   - 验证 `settings.json` 保留所有用户原有值，仅补充新版本默认键。
   - 验证 Keyring 中的 API Key 句柄不受影响。
   - 验证将 `knowledge.db` 切换到新版（含新增菜谱、修改文案、废弃某条旧菜）后，用户的收藏与备注依然可正常读取，被下架菜谱优雅显示「已归档菜谱（保留你的个人笔记）」。
3. **异常回滚演练**：模拟 `knowledge.db` 下载截断或哈希不匹配，验证 App 自动回退至旧 `active.json` 正常启动，零白屏、零崩溃。
