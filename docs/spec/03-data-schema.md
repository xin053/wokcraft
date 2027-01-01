# 03. 数据模型与 ETL 管线规格

> 文档状态：Baseline v1.0 | 存储引擎：SQLite 3（双库分离：`knowledge.db` 只读 + `user.db` 读写）

---

## 1. 上游开源数据源与版权合规策略

### 1.1 许可白名单（License Allowlist）
项目以 **MIT License** 开源，ETL 管线在抓取任何上游仓库前**必须**执行自动许可校验：
- **允许接入**：`Unlicense`、`CC0-1.0`、`MIT`、`BSD-2-Clause`、`BSD-3-Clause`、`Apache-2.0`、`CC-BY-4.0`（须保留署名）。
- **禁止接入**：无明确 `LICENSE` 文件的仓库、`GPL/AGPL`（传染性）、`NC`（非商业限制，与 MIT 冲突）、商业美食网站爬虫抓取内容。

### 1.2 推荐上游源优先级
1. **主数据源**：`Anduin2017/HowToCook`（`Unlicense`，370+ 结构化中餐家常菜与配图，覆盖难度星级、必备原料与工具、计算、操作步骤）。
2. **可扩展适配器**：通过 `etl/adapters/<source>.ts` 插件化接入其他合规中文菜谱仓库（如 `YunYouJun/cook` MIT 等）或社区 PR 原创菜谱（位于 `data/curated/`）。
3. **署名留痕**：每次 ETL 产出的 `knowledge.db` 必须在 `meta_attributions` 表中记录每道菜的 `source_repo`、`source_path`、`source_license` 与 `commit_sha`。

---

## 2. 只读知识库 Schema（`knowledge.db`）

`knowledge.db` 在构建期生成并做 `VACUUM` + `ANALYZE` 优化，App 运行期以只读模式打开。

```sql
-- 1. 数据包元信息与上游署名
CREATE TABLE meta_info (
    key TEXT PRIMARY KEY,              -- pack_version, built_at, schema_version, sha256
    value TEXT NOT NULL
);

CREATE TABLE meta_attributions (
    id TEXT PRIMARY KEY,
    source_name TEXT NOT NULL,         -- e.g., "Anduin2017/HowToCook"
    source_url TEXT NOT NULL,
    license TEXT NOT NULL,             -- e.g., "Unlicense"
    commit_sha TEXT NOT NULL
);

-- 2. 核心菜谱表
CREATE TABLE recipes (
    id TEXT PRIMARY KEY,               -- 稳定语义 ID，如 "sichuan-yuxiang-rousi"（更新不可随意改名）
    title TEXT NOT NULL,               -- 菜名，如 "鱼香肉丝"
    aliases_json TEXT NOT NULL,        -- 别名数组 JSON，如 ["鱼香猪柳"]
    category TEXT NOT NULL,            -- 荤菜/素菜/汤羹/主食/凉拌/早餐/酱料
    cuisine TEXT,                      -- 川菜/粤菜/家常/湘菜/鲁菜/淮扬等
    difficulty INTEGER NOT NULL CHECK(difficulty BETWEEN 1 AND 5),
    prep_minutes INTEGER NOT NULL,
    cook_minutes INTEGER NOT NULL,
    servings_base INTEGER NOT NULL DEFAULT 2,
    seasons_json TEXT NOT NULL,        -- ["spring","summer","autumn","winter"] 或 ["all"]
    solar_terms_json TEXT NOT NULL,    -- 关联节气数组，可为空 []
    cost_min_cny REAL NOT NULL,        -- 参考最低成本（元/基础份）
    cost_max_cny REAL NOT NULL,        -- 参考最高成本（元/基础份）
    cost_tier INTEGER NOT NULL CHECK(cost_tier BETWEEN 1 AND 3), -- 1:平价 2:适中 3:小贵
    flavor_profile_id TEXT,            -- 关联 flavor_matrices.id
    principle_summary TEXT NOT NULL,   -- 「先懂原理再开火」核心科学综述
    cover_media_path TEXT,             -- 相对路径，如 "media/recipes/yuxiang-rousi.webp"
    video_refs_json TEXT NOT NULL,     -- 外部教学视频引用 [{platform, title, url, start_sec}]
    attribution_id TEXT NOT NULL REFERENCES meta_attributions(id),
    source_rel_path TEXT
);

-- 3. 食材与调料主表（统一实体，通过 kind 区分）
CREATE TABLE ingredients (
    id TEXT PRIMARY KEY,               -- 如 "ing-potato", "sea-light-soy-sauce"
    name TEXT NOT NULL,                -- 标准名："土豆" / "生抽"
    aliases_json TEXT NOT NULL,        -- ["马铃薯","洋芋"]
    kind TEXT NOT NULL CHECK(kind IN ('main','vegetable','seasoning','aromatic','staple')),
    price_min_cny REAL NOT NULL,       -- 常见采购价下限
    price_max_cny REAL NOT NULL,       -- 常见采购价上限
    price_unit TEXT NOT NULL,          -- 如 "500g" / "500ml瓶" / "把"
    storage_mode TEXT NOT NULL,        -- room / fridge / freezer / cool_dry
    shelf_life_days_min INTEGER NOT NULL,
    shelf_life_days_max INTEGER NOT NULL,
    storage_tips TEXT NOT NULL,        -- 保鲜方法与变质特征
    culinary_role TEXT NOT NULL,       -- 食材特性或调料作用（原理先行）
    usage_timing TEXT,                 -- 调料推荐下锅时机与误区
    visual_asset_path TEXT             -- SVG 图标或 WebP 配图路径
);

-- 4. 菜谱-食材关联表（支撑按部分材料搜索与用量换算）
CREATE TABLE recipe_ingredients (
    recipe_id TEXT NOT NULL REFERENCES recipes(id),
    ingredient_id TEXT NOT NULL REFERENCES ingredients(id),
    role TEXT NOT NULL CHECK(role IN ('main','sub','seasoning','garnish')),
    amount_value REAL,                 -- 数值（可空，如"少许"）
    amount_unit TEXT NOT NULL,         -- "g" / "ml" / "勺" / "根" / "适量"
    home_measure TEXT,                 -- 家常换算，如 "约 1 瓷勺"
    scaling_exponent REAL NOT NULL DEFAULT 1.0, -- 换算幂次：主料 1.0，盐/糖/醋 0.78~0.85
    prep_note TEXT,                    -- 如 "切火柴棍粗细丝，泡水去淀粉"
    is_optional INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (recipe_id, ingredient_id, role)
);

-- 5. 结构化菜谱步骤表（强制包含「为什么这么做」与并行阶段）
CREATE TABLE recipe_steps (
    id TEXT PRIMARY KEY,
    recipe_id TEXT NOT NULL REFERENCES recipes(id),
    step_order INTEGER NOT NULL,
    phase TEXT NOT NULL CHECK(phase IN ('PREP','MARINATE','PASSIVE_COOK','ACTIVE_COOK','FINISH')),
    title TEXT NOT NULL,
    action_text TEXT NOT NULL,         -- 明确动作与用量
    sensory_cue TEXT NOT NULL,         -- 感官判断标准（颜色/气味/冒泡/声响）
    why_principle TEXT NOT NULL,       -- 本步操作的科学原因与意义
    heat_level TEXT CHECK(heat_level IN ('none','low','medium_low','medium','medium_high','high')),
    duration_sec INTEGER,              -- 可选计时器秒数
    concept_ids_json TEXT NOT NULL,    -- 关联 concepts.id 数组，如 ["blanching","wok-hei"]
    media_path TEXT,                   -- 可选步骤图或交互 SVG ID
    UNIQUE(recipe_id, step_order)
);

-- 6. 烹饪原理与概念卡片（焯水/改刀/锅热倒油/盐焗/收汁/锅气等）
CREATE TABLE concepts (
    id TEXT PRIMARY KEY,               -- e.g. "blanching", "hot-wok-cold-oil", "wok-hei"
    title TEXT NOT NULL,
    category TEXT NOT NULL,            -- 刀工/火候/预处理/调味/食品科学/安全
    summary TEXT NOT NULL,
    science_detail TEXT NOT NULL,      -- 深入原理解析（Markdown）
    common_mistakes_json TEXT NOT NULL,
    svg_diagram_id TEXT                -- 对应前端离线交互式 SVG 组件 ID
);

-- 7. 厨具可视化图鉴
CREATE TABLE cookware (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    category TEXT NOT NULL,            -- 锅具/刀具/小工具/电器
    beginner_priority INTEGER NOT NULL CHECK(beginner_priority BETWEEN 1 AND 3), -- 1:必备 2:推荐 3:进阶
    price_min_cny REAL NOT NULL,
    price_max_cny REAL NOT NULL,
    use_cases_json TEXT NOT NULL,
    buying_guide TEXT NOT NULL,
    seasoning_and_care TEXT NOT NULL,  -- 开锅与保养指南
    metrics_json TEXT NOT NULL,        -- {heat_speed: 5, heat_retention: 3, weight: 3, non_stick: 3}
    svg_asset_id TEXT NOT NULL
);

-- 8. 教学路径与技能树节点（支撑「由易到难」与「一法通百菜」）
CREATE TABLE learning_tracks (
    id TEXT PRIMARY KEY,               -- survival / home-cook / banquet / pro-basics
    name TEXT NOT NULL,
    target_audience TEXT NOT NULL,
    description TEXT NOT NULL,
    sort_order INTEGER NOT NULL
);

CREATE TABLE skill_nodes (
    id TEXT PRIMARY KEY,               -- 如 "skill-cold-water-blanch", "skill-stir-fry-meat"
    track_id TEXT NOT NULL REFERENCES learning_tracks(id),
    name TEXT NOT NULL,
    level INTEGER NOT NULL CHECK(level BETWEEN 1 AND 5),
    prerequisite_ids_json TEXT NOT NULL,
    core_concept_ids_json TEXT NOT NULL,
    canonical_recipe_id TEXT NOT NULL REFERENCES recipes(id),  -- 教学代表菜
    variant_recipe_ids_json TEXT NOT NULL                      -- 「一法通百菜」变体复习菜数组
);

-- 9. 食材平替映射表
CREATE TABLE ingredient_substitutions (
    id TEXT PRIMARY KEY,
    target_ingredient_id TEXT NOT NULL REFERENCES ingredients(id),
    substitute_ingredient_id TEXT NOT NULL REFERENCES ingredients(id),
    ratio_note TEXT NOT NULL,          -- 如 "1:0.8，需补少许白糖"
    flavor_delta TEXT NOT NULL,        -- 风味与口感差异说明
    caution_note TEXT                  -- 不可用于哪些场景
);

-- 10. 味型矩阵表
CREATE TABLE flavor_matrices (
    id TEXT PRIMARY KEY,               -- yuxiang / gongbao / sweet-sour / hongshao / mala ...
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    axes_json TEXT NOT NULL,           -- {salty, sweet, sour, spicy, numbing, umami, aroma} 0-5
    ratio_formula_json TEXT NOT NULL,  -- [{ingredient_id, parts, unit_hint, role}]
    representative_recipe_ids_json TEXT NOT NULL
);

-- 11. 翻车诊断规则表
CREATE TABLE troubleshooting_cases (
    id TEXT PRIMARY KEY,
    symptom TEXT NOT NULL,             -- 如 "炒肉片发柴咬不动" / "青菜炒完一盘水"
    category TEXT NOT NULL,            -- 肉类/蔬菜/火候/调味/锅具
    likely_causes_json TEXT NOT NULL,  -- [{cause, fix_action, concept_id}]
    related_skill_ids_json TEXT NOT NULL
);

-- 12. 全文检索虚拟表（支撑菜名、别名、食材名与别名毫秒级检索）
CREATE VIRTUAL TABLE recipes_fts USING fts5(
    recipe_id UNINDEXED,
    title,
    aliases,
    ingredient_names,
    ingredient_aliases,
    concept_titles,
    tokenize = 'unicode61'
);
```

> **中文分词说明**：SQLite 默认 `unicode61` 对中文按连续字符串切分，无法满足「土豆」匹配「酸辣土豆丝」等子串检索。ETL 阶段生成 `recipes_fts` 时，必须对中文字段执行 **CJK Bigram + 词典分词预切片**（例如 `"酸辣土豆丝"` 同时索引 `"酸辣 土豆 丝 酸辣 辣土 土豆 豆丝"`），确保任意 2 字及以上食材/菜名片段在 50ms 内精准召回。

---

## 3. 用户数据层 Schema（`user.db`）

`user.db` 独立存放于 `app_data_dir/user/user.db`，所有外键引用 `knowledge.db` 时使用稳定的语义 `TEXT ID`（不做跨库强外键约束），确保知识库更新时用户数据永不报错或丢失。

```sql
-- 1. Schema 迁移版本记录
CREATE TABLE schema_migrations (
    version INTEGER PRIMARY KEY,
    applied_at TEXT NOT NULL
);

-- 2. 用户学习档案与定级状态
CREATE TABLE user_profile (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    active_track_id TEXT NOT NULL DEFAULT 'home-cook',
    assessed_level INTEGER NOT NULL DEFAULT 1,
    household_servings INTEGER NOT NULL DEFAULT 2,
    dietary_restrictions_json TEXT NOT NULL DEFAULT '[]', -- 忌口/过敏原
    updated_at TEXT NOT NULL
);

-- 3. 收藏、自定义标签与个人备注
CREATE TABLE recipe_bookmarks (
    recipe_id TEXT PRIMARY KEY,
    is_favorite INTEGER NOT NULL DEFAULT 1,
    tags_json TEXT NOT NULL DEFAULT '[]',
    personal_note TEXT NOT NULL DEFAULT '',
    step_notes_json TEXT NOT NULL DEFAULT '{}', -- {step_order: "个人微调记录"}
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

-- 4. FSRS 间隔重复状态表（按 skill_node 维度跟踪熟练度）
CREATE TABLE fsrs_skill_states (
    skill_node_id TEXT PRIMARY KEY,
    state TEXT NOT NULL CHECK(state IN ('new','learning','review','relearning')),
    stability REAL NOT NULL DEFAULT 0.0,
    difficulty REAL NOT NULL DEFAULT 5.0,
    reps INTEGER NOT NULL DEFAULT 0,
    lapses INTEGER NOT NULL DEFAULT 0,
    last_recipe_id TEXT,               -- 上次练习使用的菜谱（用于下次优先切换变体菜）
    last_review_at TEXT,
    due_at TEXT NOT NULL
);

-- 5. 做菜实操日志与复盘日记
CREATE TABLE cooking_logs (
    id TEXT PRIMARY KEY,               -- UUID v7
    recipe_id TEXT NOT NULL,
    skill_node_id TEXT,
    cooked_at TEXT NOT NULL,
    rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 4), -- FSRS 1:Again 2:Hard 3:Good 4:Easy
    actual_minutes INTEGER,
    taste_tags_json TEXT NOT NULL DEFAULT '[]', -- ["正好","偏咸","火候略大"]
    troubleshooting_ids_json TEXT NOT NULL DEFAULT '[]',
    notes TEXT NOT NULL DEFAULT '',
    photo_paths_json TEXT NOT NULL DEFAULT '[]' -- 相对于 user/photos/
);

-- 6. 冰箱与厨房库存台账
CREATE TABLE pantry_items (
    id TEXT PRIMARY KEY,
    ingredient_id TEXT,                -- 关联 knowledge.db ingredients.id（可空支持自定义）
    custom_name TEXT NOT NULL,
    quantity_note TEXT NOT NULL,       -- 如 "半颗" / "300g" / "余量充足"
    storage_mode TEXT NOT NULL CHECK(storage_mode IN ('room','fridge','freezer')),
    added_at TEXT NOT NULL,
    expires_at TEXT,                   -- 自动由默认保质期推算，可手动修正
    status TEXT NOT NULL CHECK(status IN ('fresh','expiring','consumed','discarded'))
);

-- 7. 多菜菜单与备菜清单历史
CREATE TABLE meal_plans (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    servings INTEGER NOT NULL DEFAULT 2,
    recipe_ids_json TEXT NOT NULL,
    checked_grocery_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
);

-- 8. AI 对话历史（纯本地存储，不上传）
CREATE TABLE ai_conversations (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    context_recipe_id TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE ai_messages (
    id TEXT PRIMARY KEY,
    conversation_id TEXT NOT NULL REFERENCES ai_conversations(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK(role IN ('system','user','assistant','tool')),
    content TEXT NOT NULL,
    tool_calls_json TEXT,
    created_at TEXT NOT NULL
);
```

---

## 4. 构建期 ETL 与知识增强管线

```mermaid
flowchart LR
    A["1. 上游拉取\n(HowToCook 等白名单仓库)"] --> B["2. 许可合规审计\n(校验 LICENSE + 记录 SHA)"]
    B --> C["3. Markdown 结构化解析\n(菜名/原料/用量/步骤/星级)"]
    C --> D["4. 领域知识增强\n(原理/感官点/价格/保质期/时令/技法映射)"]
    D --> E["5. 媒体处理\n(WebP 压缩 <= 120KB/张 + SVG ID 校验)"]
    E --> F["6. SQLite 打包与校验\n(构建 knowledge.db + FTS5 Bigram + SHA-256)"]
```

### ETL 质量门禁（CI 强制阻断）
任何 `knowledge.db` 在进入安装包或 GitHub Release 数据包前，必须通过自动化校验脚本：
1. **零孤立引用**：所有 `recipe_ingredients.ingredient_id`、`recipe_steps.concept_ids_json`、`skill_nodes.canonical_recipe_id` 必须存在对应主记录。
2. **原理覆盖率**：100% 菜谱具备非空 `principle_summary`，且 100% 步骤具备非空 `why_principle` 与 `sensory_cue`。
3. **价格与保质期完整性**：100% 食材与菜谱具备有效价格区间（`min > 0 && max >= min`）和保质期天数。
4. **版权完整**：100% 菜谱具备有效 `attribution_id` 且许可证在白名单内；零外链未授权商业图床 URL。
5. **包体控制**：基线 `knowledge.db` + 缩略 WebP 压缩后总大小不超过 25MB。
