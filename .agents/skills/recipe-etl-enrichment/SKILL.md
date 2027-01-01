---
name: recipe-etl-enrichment
description: >-
  Use this skill when fetching, parsing, auditing licenses, enriching culinary
  principles/price ranges/shelf life/seasonality, optimizing media, or building
  the read-only knowledge.db SQLite package from open-source GitHub recipe
  repositories such as Anduin2017/HowToCook.
---

# Recipe ETL & Enrichment Workflow

本技能用于把开源 GitHub 菜谱仓库（默认主源 `Anduin2017/HowToCook`）转换为符合 WokCraft「原理先行、离线全检索、MIT 版权合规」标准的只读知识库 `knowledge.db` 与压缩媒体包。

必读参考：[03. 数据模型与 ETL 管线规格](../../../docs/spec/03-data-schema.md)

## 执行步骤

### 1. 上游拉取与许可证白名单审计
1. 仅拉取白名单许可仓库（`Unlicense`、`CC0-1.0`、`MIT`、`BSD-*`、`Apache-2.0`、`CC-BY-4.0`）。
2. 检查上游仓库根目录 `LICENSE` 文件并记录精确 `commit_sha`，写入 `meta_attributions` 表。
3. **严禁**抓取商业菜谱站点、无 `LICENSE` 仓库或含 `NC`/`GPL` 条款的内容；发现未授权图片外链一律剔除。

### 2. 结构化抽取与语义 ID 稳定性保障
1. 从 Markdown 提取：菜名、分类、难度星级、原料与用量、操作步骤、原始配图路径。
2. 为每道菜分配稳定语义 ID（如 `sichuan-yuxiang-rousi`）：
   - 已发布过的菜谱 ID **绝不可随意重命名**，否则会导致用户 `user.db` 中的收藏、备注与打卡记录脱钩。
   - 若上游删除或重命名文件，在 ETL 映射表中维护 `legacy_id -> canonical_id` 别名映射。
3. 食材名称必须归一化到 `ingredients` 主表，并维护 `aliases_json`（如 `土豆` ↔ `马铃薯/洋芋`，`西红柿` ↔ `番茄`）。

### 3. 原理先行与中餐结构化字段补全
每道入库菜谱必须补全以下高价值领域字段（严禁留空或敷衍占位）：
1. **`principle_summary`**：2~4 条概括成败关键机理（如锁水、去腥、油温、焦糖化、收汁）。
2. **逐步骤三要素**：
   - `action_text`：明确用量（克/毫升 + 家常瓷勺换算）与火候档位。
   - `sensory_cue`：可观察感官信号（冒泡、变色、出香、挂汁厚度），消除「适量/少许」模糊性。
   - `why_principle`：解释此步骤的科学意义，并关联 `concept_ids_json`。
   - `phase`：精准标注 `PREP` / `MARINATE` / `PASSIVE_COOK` / `ACTIVE_COOK` / `FINISH`（供多菜并行时间轴调度）。
3. **价格区间与保质期**：填充食材及成菜 `cost_min_cny` / `cost_max_cny` / `cost_tier`，以及储存模式、保质期区间与保鲜/变质提示。
4. **时令与节气**：标注 `seasons_json` 与 `solar_terms_json`（无明显季节性标 `["all"]`）。
5. **换算幂次**：`recipe_ingredients.scaling_exponent`——主料 `1.0`，盐/糖/醋/酱油等高敏调料 `0.78~0.85`。

### 4. 媒体优化与 FTS5 中文索引构建
1. 菜品合法配图统一转码为压缩 WebP（封面图宽度 ≤ 640px、体积 ≤ 80KB；步骤图 ≤ 120KB），写入相对路径 `media/recipes/...`。
2. 构建 `recipes_fts` 时，对菜名、别名、食材名、食材别名与关联概念做 **CJK Bigram + 词典分词预切分**，确保搜索任意 2 字片段（如「土豆」「茄子」「糖醋」）均可命中。
3. 执行 `VACUUM` + `ANALYZE`，计算数据包 `SHA-256` 并写入 `meta_info`。

## 验收检查清单（Validation）
- [ ] 所有上游源均在许可证白名单内，且 `meta_attributions` 完整无缺。
- [ ] `SELECT COUNT(*) FROM recipes WHERE trim(principle_summary) = ''` 为 `0`。
- [ ] `SELECT COUNT(*) FROM recipe_steps WHERE trim(why_principle) = '' OR trim(sensory_cue) = ''` 为 `0`。
- [ ] 外键引用检查零孤立记录（`PRAGMA foreign_key_check;` 返回空）。
- [ ] 按「土豆」「马铃薯」「西红柿」「番茄」执行 FTS5 检索均在 50ms 内返回预期菜谱。
- [ ] 基线 `knowledge.db` + WebP 媒体总大小 ≤ 25MB，且零硬编码外部私有图床域名。
