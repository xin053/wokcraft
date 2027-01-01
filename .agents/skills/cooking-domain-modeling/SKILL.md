---
name: cooking-domain-modeling
description: >-
  Use this skill when designing or authoring Chinese culinary domain content and
  algorithms: culinary principle cards, cookware/seasoning encyclopedias, flavor
  matrices, troubleshooting diagnosis graphs, learning track skill trees, or
  FSRS spaced-repetition variant-dish scheduling.
---

# Cooking Domain Modeling Workflow

本技能用于确保 WokCraft 的烹饪知识体系、教学路径与复习算法具备专业准确度、小白可读性与高度结构化，彻底贯彻「原理先行」与「一法通百菜」。

必读参考：[01. 产品功能需求 PRD](../../../docs/spec/01-prd-features.md) · [03. 数据模型与 ETL 管线规格](../../../docs/spec/03-data-schema.md)

## 执行步骤

### 1. 编写「原理先行」概念卡片（`concepts`）
每张核心概念卡（如焯水、改刀、锅热倒油、上浆、炒糖色、盐焗、勾芡、收汁、锅气）必须包含：
1. **一句话直觉总结（`summary`）**：小白 10 秒能读懂。
2. **食品科学解析（`science_detail`）**：准确说明物理/化学机理（如冷水焯水利用蛋白质逐步受热凝结逼出血沫；锅热倒油通过填平锅面微孔与莱顿弗罗斯特效应防粘），**禁止伪科学或迷信说法**。
3. **高频误区清单（`common_mistakes_json`）**：明确列出「错在哪 → 现象是什么 → 怎么改」。
4. **可视化锚点（`svg_diagram_id`）**：关联对应离线交互式 SVG 组件（如 `OilTempThermometerSvg`、`KnifeCutVisualizerSvg`、`HeatControlWokSvg`）。

### 2. 建模学习路径与技能树（`learning_tracks` & `skill_nodes`）
1. 维护 4 条主路径：`survival`（生存独居）、`home-cook`（家常熟手）、`banquet`（宴客进阶）、`pro-basics`（专业中餐基础）。
2. 每个 `skill_node` 聚焦**一项可迁移技法**（而非孤立单菜），必须绑定：
   - 合法的 `prerequisite_ids_json`（严禁形成环路，须做 DAG 拓扑校验）；
   - 1 道 `canonical_recipe_id`（最适合新手入门的代表菜）；
   - 至少 2 道 `variant_recipe_ids_json`（共享同核心技法但换主料或换味型的变体菜，用于 FSRS 复习迁移）。
3. 能力自测定级题目必须映射到具体 `skill_node` 门槛，确保熟手跳过基础节点后不会漏掉安全与关键前置。

### 3. FSRS +「一法通百菜」复习调度规范
1. 复习粒度绑定到 `fsrs_skill_states.skill_node_id`，评分映射为：`1=Again`、`2=Hard`、`3=Good`、`4=Easy`。
2. 当某技能节点进入 `due_at <= now` 复习窗口时：
   - 读取 `last_recipe_id`；
   - 默认优先从 `variant_recipe_ids_json` 中挑选 `!= last_recipe_id` 且契合当前季节/冰箱库存的变体菜；
   - 同时保留「复做原菜打磨细节」选项；若上次评分为 `1 (Again)`，则默认建议复做原菜并展示对应翻车诊断。

### 4. 建模调料/厨具、味型矩阵、食材平替与翻车诊断
- **调料与厨具**：明确适用场景、下锅时机/保养要点、新手避坑指南与量化对比维度（厨具 4 维雷达值 1~5）。
- **味型矩阵（`flavor_matrices`）**：提供 7 维风味坐标（咸/甜/酸/辣/麻/鲜/香）与基础配比公式；校验非线性人数换算不会在 6~8 人份时过咸。
- **食材平替（`ingredient_substitutions`）**：必须写明换算比例、风味差异与不可替代场景（如涉及食品安全或核心凝固/发酵反应）。
- **翻车诊断（`troubleshooting_cases`）**：从用户可感知的失败症状出发（炒糊、出水、粘锅、肉老、腥味重、发苦），给出按概率排序的 Top 3 根因、修正动作与 `concept_id` 跳转。

## 验收检查清单（Validation）
- [ ] `skill_nodes` 依赖图为严格有向无环图（DAG），所有 `canonical_recipe_id` 与变体菜均存在。
- [ ] FSRS 单元测试覆盖 4 种评分路径、`Again` 重学逻辑以及连续两次复习不重复推送同一道变体菜。
- [ ] 味型计算器在 1 人份 / 2 人份 / 4 人份 / 8 人份下的盐糖换算曲线通过边界测试。
- [ ] 涉及食品安全的食材/步骤（如四季豆/豆角熟透、油锅起火处理）均包含明确安全提示。
