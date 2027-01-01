---
name: tauri-app-dev
description: >-
  Use this skill when developing WokCraft desktop or mobile-ready application
  features in Tauri v2 (Rust + TypeScript/React + SQLite), including core crate
  logic, IPC commands, dual-DB storage isolation, SQLite migrations, offline
  interactive SVG visuals, or hands-free cooking mode UX.
---

# Tauri v2 Application Development Workflow

本技能规范 WokCraft 在 Tauri v2（Rust + TypeScript/React + SQLite）中的前后端分层、三层存储隔离、离线 SVG 可视化与掌勺模式开发。

必读参考：[02. 系统架构与三层隔离设计](../../../docs/spec/02-architecture.md) · [05. 视觉与交互设计系统](../../../docs/spec/05-ui-visual-system.md)

## 执行步骤

### 1. 恪守 Core / Shell / UI 三层边界
1. **领域逻辑进 `crates/wokcraft-core`**：搜索、FSRS、时令推荐、多菜并行时间轴、非线性配比换算、双库读写与备份逻辑一律写入纯 Rust `wokcraft-core`，不依赖任何桌面专属 GUI API。
2. **宿主薄壳进 `src-tauri/`**：`#[tauri::command]` 仅负责参数反序列化、调用 `wokcraft-core` 服务与将领域 `AppError` 转为结构化错误响应；严禁在 Command 中堆砌业务规则或裸 SQL。
3. **前端零直连 DB**：React 页面与组件仅通过 `src/services/ipc.ts` 强类型调用 Tauri Command / Channel；Rust 与 TS 类型通过 `ts-rs` 或 `tauri-specta` 保持同步。

### 2. 强制执行三层存储隔离与安全迁移
1. `knowledge.db` 必须以 `SQLITE_OPEN_READ_ONLY` 打开，路径通过 `app_data_dir/knowledge/active.json` 动态解析。
2. `user.db` 存放于 `app_data_dir/user/user.db`，开启 `PRAGMA journal_mode = WAL;` 与 `PRAGMA foreign_keys = ON;`。
3. 任何 `user.db` 结构变更必须新增递增编号的向前兼容 Migration（`migrations/000N_*.sql`），且执行迁移前自动复制 `user.db.bak-v{prev}`。
4. `settings.json` 读写必须使用 **Default-Merge + 临时文件 `fsync` + 原子重命名**，并保留未知键以兼容版本回滚。

### 3. 开发离线交互式 SVG 与媒体降级组件
1. 调料、厨具、油温、刀工、火候、味型图解统一实现为原生 React SVG 组件（`src/components/visuals/`），确保 100% 离线渲染、支持深浅色主题变量，且不依赖外部 CDN 字体/图标库。
2. 菜品 WebP 图片加载失败或缺失时，自动回退至分类矢量占位组件，禁止展示浏览器破图图标。
3. 教学视频面板必须先检测离线/在线状态；断网时自动降级展示关键步骤图解与交互 SVG 原理卡，并给出温和离线提示。

### 4. 开发掌勺模式与平台能力探针
1. 桌面专属能力（如 WakeLock、本地 TTS、系统托盘、`stdio` 子进程）必须通过 `PlatformAdapter` Trait 抽象，并通过 `app_get_capabilities` 下发前端，保证未来 Tauri Mobile（iOS/Android）可平滑降级。
2. 掌勺模式须满足：正文字号 ≥ 24px、触控/点击按钮 ≥ 64px 高、等宽数字计时器（`tabular-nums`）、支持多路并行计时且切换步骤不中断、支持键盘快捷键（`Space`/`→`/`R`/`T`）。

## 验收检查清单（Validation）
- [ ] `cargo fmt --check && cargo clippy --workspace -- -D warnings && cargo test --workspace` 全通过。
- [ ] `pnpm typecheck && pnpm lint && pnpm test` 全通过。
- [ ] 生产代码中无 `unwrap()` / `expect()`，无硬编码绝对路径或个人域名。
- [ ] 断网环境启动并完整操作：搜索菜谱 → 查看原理与 SVG → 进入掌勺模式多路计时 → 收藏与批注 → 重启验证数据留存。
