use std::collections::HashMap;
use std::path::Path;
use std::sync::Arc;

use rmcp::handler::server::wrapper::Parameters;
use rusqlite::{Connection, params};
use serde_json::json;
use tempfile::TempDir;
use wokcraft_core::WokCraftService;
use wokcraft_core::ai::secrets::MemorySecretStore;
use wokcraft_core::db::knowledge::init_knowledge_schema;
use wokcraft_core::db::user::LATEST_USER_SCHEMA_VERSION;
use wokcraft_core::mcp::server::{
    GetRecipeDetailToolArgs, LogCookingSessionToolArgs, SearchRecipesToolArgs,
    UpsertPantryItemToolArgs, WokCraftMcpServer,
};
use wokcraft_core::models::{PantryItem, SearchRecipesParams};

/// Populates a realistic read-only `knowledge.db` fixture for integration testing.
fn build_fixture_knowledge_db(path: &Path, pack_version: &str) {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).expect("create knowledge dir");
    }
    let conn = Connection::open(path).expect("create fixture knowledge db");
    init_knowledge_schema(&conn).expect("init knowledge schema");

    conn.execute(
        "INSERT INTO meta_info (key, value) VALUES ('pack_version', ?1)",
        params![pack_version],
    )
    .expect("insert pack_version");

    conn.execute(
        "INSERT INTO meta_attributions (id, source_name, source_url, license, commit_sha)
         VALUES ('attr-htc', 'Anduin2017/HowToCook', 'https://github.com/Anduin2017/HowToCook', 'Unlicense', 'abc1234')",
        [],
    )
    .expect("insert attribution");

    // Ingredients
    let ingredients = [
        (
            "ing-pork",
            "猪里脊",
            r#"["里脊肉","猪肉丝"]"#,
            "main",
            22.0,
            28.0,
            "500g",
            "fridge",
            1,
            2,
            "冷藏密封，尽快食用",
            "高蛋白低脂主料，逆纹切丝上浆可锁水嫩滑",
        ),
        (
            "ing-ribs",
            "猪肋排",
            r#"["排骨","小排"]"#,
            "main",
            28.0,
            36.0,
            "500g",
            "fridge",
            1,
            2,
            "冷藏避水，冷水焯去血沫",
            "含骨髓与结缔组织，小火慢炖释放胶质与鲜味",
        ),
        (
            "ing-radish",
            "白萝卜",
            r#"["菜头"]"#,
            "vegetable",
            2.0,
            4.0,
            "500g",
            "fridge",
            5,
            10,
            "保鲜膜包裹冷藏防糠心",
            "吸汤解腻，久炖清甜",
        ),
        (
            "ing-green-pepper",
            "青椒",
            r#"["尖椒","柿子椒"]"#,
            "vegetable",
            4.0,
            6.0,
            "500g",
            "fridge",
            3,
            7,
            "擦干表面水分冷藏",
            "高温快炒释放清香与脆嫩口感",
        ),
        (
            "sea-salt",
            "食盐",
            r#"["盐","精盐"]"#,
            "seasoning",
            3.0,
            5.0,
            "400g袋",
            "cool_dry",
            365,
            1095,
            "密封防潮",
            "基础咸味与渗透压调节",
        ),
        (
            "sea-light-soy",
            "生抽",
            r#"["味极鲜","酱油"]"#,
            "seasoning",
            10.0,
            16.0,
            "500ml瓶",
            "cool_dry",
            180,
            365,
            "开封后避光或冷藏",
            "提供氨基酸鲜味与咸度，沿锅边淋入激发焦香",
        ),
    ];

    for (id, name, aliases, kind, pmin, pmax, unit, mode, smin, smax, tips, role) in ingredients {
        conn.execute(
            "INSERT INTO ingredients
             (id, name, aliases_json, kind, price_min_cny, price_max_cny, price_unit,
              storage_mode, shelf_life_days_min, shelf_life_days_max, storage_tips, culinary_role)
             VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12)",
            params![
                id, name, aliases, kind, pmin, pmax, unit, mode, smin, smax, tips, role
            ],
        )
        .expect("insert ingredient");
    }

    // Recipes: 2 stir-fries (canonical + variant) + 1 passive simmer soup
    let recipes = [
        (
            "sichuan-yuxiang-rousi",
            "鱼香肉丝",
            r#"["鱼香猪柳"]"#,
            "荤菜",
            "川菜",
            3,
            10,
            6,
            2,
            r#"["all"]"#,
            r#"[]"#,
            16.0,
            24.0,
            2,
            "先上浆锁水，再热锅凉油滑散，最后旺火烹入鱼香碗汁激发美拉德与酸甜香气。",
        ),
        (
            "home-qingjiao-rousi",
            "青椒肉丝",
            r#"["辣椒炒肉丝"]"#,
            "荤菜",
            "家常",
            2,
            8,
            5,
            2,
            r#"["spring","summer","autumn"]"#,
            r#"["立夏"]"#,
            14.0,
            20.0,
            1,
            "与鱼香肉丝同属旺火滑炒体系：肉丝滑至变色先盛出，青椒旺火断生再合炒。",
        ),
        (
            "winter-radish-rib-soup",
            "白萝卜炖排骨汤",
            r#"["萝卜排骨汤"]"#,
            "汤羹",
            "家常",
            2,
            10,
            40,
            2,
            r#"["autumn","winter"]"#,
            r#"["冬至","立冬"]"#,
            24.0,
            34.0,
            2,
            "冷水下排骨缓慢升温逼出血水，再转微沸小火保持汤清肉烂。",
        ),
    ];

    for (
        id,
        title,
        aliases,
        cat,
        cuisine,
        diff,
        prep,
        cook,
        serv,
        seasons,
        terms,
        cmin,
        cmax,
        tier,
        principle,
    ) in recipes
    {
        conn.execute(
            "INSERT INTO recipes
             (id, title, aliases_json, category, cuisine, difficulty, prep_minutes, cook_minutes,
              servings_base, seasons_json, solar_terms_json, cost_min_cny, cost_max_cny, cost_tier,
              flavor_profile_id, principle_summary, cover_media_path, video_refs_json, attribution_id)
             VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,NULL,?15,NULL,'[]','attr-htc')",
            params![
                id, title, aliases, cat, cuisine, diff, prep, cook, serv, seasons, terms, cmin,
                cmax, tier, principle
            ],
        )
        .expect("insert recipe");
    }

    // FTS5 index with CJK bigrams
    conn.execute(
        "INSERT INTO recipes_fts (recipe_id, title, aliases, ingredient_names, ingredient_aliases, concept_titles)
         VALUES
           ('sichuan-yuxiang-rousi', '鱼香 香肉 肉丝 鱼香肉丝', '鱼香 猪柳', '猪里 里脊 食盐 生抽', '里脊 猪肉', '热锅 凉油'),
           ('home-qingjiao-rousi', '青椒 椒肉 肉丝 青椒肉丝', '辣椒 炒肉', '猪里 里脊 青椒 生抽', '尖椒 柿子椒', '热锅 凉油'),
           ('winter-radish-rib-soup', '白萝 萝卜 排骨 骨汤', '萝卜 排骨', '猪肋 肋排 白萝 萝卜 食盐', '排骨 菜头', '冷水 焯水')",
        [],
    )
    .expect("insert fts");

    // Recipe ingredients (with linear 1.0 for meat/veg and non-linear 0.8 for salt/soy sauce)
    let ri_rows = [
        (
            "sichuan-yuxiang-rousi",
            "ing-pork",
            "main",
            Some(250.0),
            "g",
            1.0,
        ),
        (
            "sichuan-yuxiang-rousi",
            "sea-salt",
            "seasoning",
            Some(4.0),
            "g",
            0.8,
        ),
        (
            "sichuan-yuxiang-rousi",
            "sea-light-soy",
            "seasoning",
            Some(15.0),
            "ml",
            0.82,
        ),
        (
            "home-qingjiao-rousi",
            "ing-pork",
            "main",
            Some(200.0),
            "g",
            1.0,
        ),
        (
            "home-qingjiao-rousi",
            "ing-green-pepper",
            "sub",
            Some(150.0),
            "g",
            1.0,
        ),
        (
            "home-qingjiao-rousi",
            "sea-light-soy",
            "seasoning",
            Some(15.0),
            "ml",
            0.82,
        ),
        (
            "winter-radish-rib-soup",
            "ing-ribs",
            "main",
            Some(400.0),
            "g",
            1.0,
        ),
        (
            "winter-radish-rib-soup",
            "ing-radish",
            "sub",
            Some(300.0),
            "g",
            1.0,
        ),
        (
            "winter-radish-rib-soup",
            "sea-salt",
            "seasoning",
            Some(5.0),
            "g",
            0.8,
        ),
    ];
    for (rid, iid, role, amt, unit, exp) in ri_rows {
        conn.execute(
            "INSERT INTO recipe_ingredients
             (recipe_id, ingredient_id, role, amount_value, amount_unit, scaling_exponent)
             VALUES (?1,?2,?3,?4,?5,?6)",
            params![rid, iid, role, amt, unit, exp],
        )
        .expect("insert recipe_ingredient");
    }

    // Recipe steps (including PREP, MARINATE, PASSIVE_COOK, ACTIVE_COOK, FINISH)
    let steps = [
        (
            "st-yx-1",
            "sichuan-yuxiang-rousi",
            1,
            "PREP",
            "切肉丝与配料",
            "猪里脊逆纹切丝",
            "粗细均匀不连刀",
            "逆纹切断肌纤维，口感更嫩",
            "none",
            Some(240),
        ),
        (
            "st-yx-2",
            "sichuan-yuxiang-rousi",
            2,
            "MARINATE",
            "肉丝上浆腌制",
            "加盐、淀粉抓匀静置",
            "表面微粘无多余出水",
            "淀粉形成保护层减少高温失水",
            "none",
            Some(300),
        ),
        (
            "st-yx-3",
            "sichuan-yuxiang-rousi",
            3,
            "ACTIVE_COOK",
            "热锅凉油滑炒肉丝",
            "锅热润油后滑散肉丝并烹汁",
            "肉丝发白即出香味",
            "莱顿弗罗斯特防粘与旺火美拉德增香",
            "high",
            Some(300),
        ),
        (
            "st-qj-1",
            "home-qingjiao-rousi",
            1,
            "PREP",
            "切青椒与肉丝",
            "青椒去籽切丝，里脊切丝",
            "青椒丝与肉丝长度一致",
            "大小均匀受热同步",
            "none",
            Some(240),
        ),
        (
            "st-qj-2",
            "home-qingjiao-rousi",
            2,
            "ACTIVE_COOK",
            "旺火合炒青椒肉丝",
            "先滑肉丝再炒青椒最后淋生抽",
            "青椒翠绿带虎皮香",
            "分段控温防止肉老椒生",
            "high",
            Some(300),
        ),
        (
            "st-rb-1",
            "winter-radish-rib-soup",
            1,
            "PREP",
            "排骨泡水萝卜切块",
            "白萝卜滚刀切块",
            "块面均匀不易炖碎",
            "滚刀块增大受热吸汤面积",
            "none",
            Some(240),
        ),
        (
            "st-rb-2",
            "winter-radish-rib-soup",
            2,
            "PASSIVE_COOK",
            "小火慢炖排骨萝卜",
            "冷水焯水后转小火炖煮30分钟",
            "汤面微沸呈清亮乳白",
            "微沸避免剧烈翻滚浑汤，充分溶出鲜味",
            "low",
            Some(1800),
        ),
        (
            "st-rb-3",
            "winter-radish-rib-soup",
            3,
            "FINISH",
            "出锅加盐调味",
            "关火前加入食盐尝味",
            "萝卜筷子一戳即透",
            "后放盐避免肉质过早渗透脱水发紧",
            "none",
            Some(60),
        ),
    ];
    for (id, rid, order, phase, title, action, cue, why, heat, dur) in steps {
        conn.execute(
            "INSERT INTO recipe_steps
             (id, recipe_id, step_order, phase, title, action_text, sensory_cue, why_principle, heat_level, duration_sec, concept_ids_json)
             VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,'[\"hot-wok-cold-oil\"]')",
            params![id, rid, order, phase, title, action, cue, why, heat, dur],
        )
        .expect("insert step");
    }

    // Concept card
    conn.execute(
        "INSERT INTO concepts (id, title, category, summary, science_detail, common_mistakes_json, svg_diagram_id)
         VALUES ('hot-wok-cold-oil', '热锅凉油', '火候', '先烧热锅体再下凉油，利用微膜隔离实现铁锅不粘。', '铁锅微孔受热膨胀并形成热边界层。', '[{\"mistake\":\"冷锅冷油直接下肉\",\"symptom\":\"肉丝死粘锅底\",\"fix\":\"空锅烧至微冒青烟再润凉油\"}]', 'svg-oil-temp')",
        [],
    )
    .expect("insert concept");

    // Learning track & skill node
    conn.execute(
        "INSERT INTO learning_tracks (id, name, target_audience, description, sort_order)
         VALUES ('home-cook', '家常熟手', '会基础炒菜的进阶者', '掌握中餐核心滑炒与炖煮技法', 2)",
        [],
    )
    .expect("insert track");

    conn.execute(
        "INSERT INTO skill_nodes
         (id, track_id, name, level, prerequisite_ids_json, core_concept_ids_json, canonical_recipe_id, variant_recipe_ids_json)
         VALUES ('skill-stir-fry-meat', 'home-cook', '旺火滑炒肉丝', 2, '[]', '[\"hot-wok-cold-oil\"]', 'sichuan-yuxiang-rousi', '[\"home-qingjiao-rousi\"]')",
        [],
    )
    .expect("insert skill node");

    // Troubleshooting case
    conn.execute(
        "INSERT INTO troubleshooting_cases (id, symptom, category, likely_causes_json, related_skill_ids_json)
         VALUES ('ts-tough-meat', '炒肉片发柴咬不动', '肉类', '[{\"cause\":\"顺纹切或未上浆且久炒\",\"fix_action\":\"逆纹切片并加淀粉锁水，变色即盛出\",\"concept_id\":\"hot-wok-cold-oil\"}]', '[\"skill-stir-fry-meat\"]')",
        [],
    )
    .expect("insert troubleshooting");
}

#[test]
fn nonlinear_seasoning_scaling_on_recipe_detail() {
    let dir = TempDir::new().expect("tempdir");
    let kdb = dir.path().join("knowledge/v1/knowledge.db");
    build_fixture_knowledge_db(&kdb, "1.0.0");

    let svc = WokCraftService::open_with_secrets(
        dir.path().to_path_buf(),
        Some(kdb),
        Arc::new(MemorySecretStore::new()),
    )
    .expect("open service");

    // Base servings = 2, target servings = 4 (2x)
    let detail = svc
        .get_recipe_detail("sichuan-yuxiang-rousi", Some(4))
        .expect("get detail");

    let pork = detail
        .ingredients
        .iter()
        .find(|i| i.ingredient_id == "ing-pork")
        .expect("pork");
    let salt = detail
        .ingredients
        .iter()
        .find(|i| i.ingredient_id == "sea-salt")
        .expect("salt");

    // Meat scales linearly: 250g -> 500g
    assert_eq!(pork.scaled_amount_value, Some(500.0));
    // Salt scales non-linearly (exp 0.8): 4g * 2^0.8 = 6.96 -> 7.0g (strictly less than 8.0g!)
    let scaled_salt = salt.scaled_amount_value.expect("scaled salt");
    assert!(scaled_salt > 4.0 && scaled_salt < 8.0);
    assert!((scaled_salt - 7.0).abs() < 1e-6);
}

#[test]
fn fsrs_scheduling_and_variant_dish_rotation() {
    let dir = TempDir::new().expect("tempdir");
    let kdb = dir.path().join("knowledge/v1/knowledge.db");
    build_fixture_knowledge_db(&kdb, "1.0.0");

    let svc = WokCraftService::open_with_secrets(
        dir.path().to_path_buf(),
        Some(kdb),
        Arc::new(MemorySecretStore::new()),
    )
    .expect("open service");

    // Initially due review recommends canonical recipe (鱼香肉丝)
    let initial_due = svc.get_due_reviews(Some("home-cook"), 7).expect("due");
    assert_eq!(initial_due.len(), 1);
    assert_eq!(
        initial_due[0].recommended_recipe.id,
        "sichuan-yuxiang-rousi"
    );
    assert!(!initial_due[0].is_variant_suggestion);

    // Review canonical dish with Good (3)
    let (_log, fsrs_after_good) = svc
        .submit_cooking_review(
            "sichuan-yuxiang-rousi",
            None,
            3,
            Some(18),
            vec!["正好".to_string()],
            vec![],
            "第一次成功".to_string(),
            vec![],
        )
        .expect("submit good review");
    let st = fsrs_after_good.expect("fsrs updated");
    assert_eq!(st.state, "review");
    assert_eq!(st.reps, 1);

    // Horizon 30 days should now recommend the variant dish (青椒肉丝), NOT 鱼香肉丝!
    let next_due = svc
        .get_due_reviews(Some("home-cook"), 30)
        .expect("next due");
    assert_eq!(next_due.len(), 1);
    assert!(next_due[0].is_variant_suggestion);
    assert_eq!(next_due[0].recommended_recipe.id, "home-qingjiao-rousi");

    // If user fails variant with Again (1), FSRS enters relearning and reverts to canonical dish!
    let (_log2, fsrs_after_again) = svc
        .submit_cooking_review(
            "home-qingjiao-rousi",
            None,
            1,
            Some(22),
            vec!["偏咸".to_string()],
            vec!["ts-tough-meat".to_string()],
            "肉炒老了".to_string(),
            vec![],
        )
        .expect("submit again review");
    let st2 = fsrs_after_again.expect("fsrs updated again");
    assert_eq!(st2.state, "relearning");
    assert_eq!(st2.lapses, 1);

    let relearn_due = svc
        .get_due_reviews(Some("home-cook"), 7)
        .expect("relearn due");
    assert_eq!(
        relearn_due[0].recommended_recipe.id,
        "sichuan-yuxiang-rousi"
    );
    assert!(!relearn_due[0].is_variant_suggestion);
}

#[test]
fn multi_dish_parallel_timeline_and_pantry_deducted_grocery_merge() {
    let dir = TempDir::new().expect("tempdir");
    let kdb = dir.path().join("knowledge/v1/knowledge.db");
    build_fixture_knowledge_db(&kdb, "1.0.0");

    let svc = WokCraftService::open_with_secrets(
        dir.path().to_path_buf(),
        Some(kdb),
        Arc::new(MemorySecretStore::new()),
    )
    .expect("open service");

    // Put salt in pantry so it gets marked in_pantry=true & deducted from shopping cost
    svc.upsert_pantry_item(&PantryItem {
        id: String::new(),
        ingredient_id: Some("sea-salt".to_string()),
        custom_name: "食盐".to_string(),
        quantity_note: "半袋".to_string(),
        storage_mode: "room".to_string(),
        added_at: String::new(),
        expires_at: None,
        status: "fresh".to_string(),
    })
    .expect("add salt to pantry");

    let recipes = vec![
        "winter-radish-rib-soup".to_string(),
        "home-qingjiao-rousi".to_string(),
        "sichuan-yuxiang-rousi".to_string(),
    ];

    let plan_1_burner = svc
        .plan_meal_timeline(&recipes, Some(2), Some(1))
        .expect("plan 1 burner");
    let plan_2_burners = svc
        .plan_meal_timeline(&recipes, Some(2), Some(2))
        .expect("plan 2 burners");

    // With 2 burners, active stir-fries run in parallel with the 30-min passive soup simmer!
    assert!(
        plan_2_burners.total_minutes < plan_1_burner.total_minutes,
        "2 burners ({}m) should finish faster than 1 burner ({}m)",
        plan_2_burners.total_minutes,
        plan_1_burner.total_minutes
    );

    // Pork is used by both 鱼香肉丝 (250g) and 青椒肉丝 (200g) -> merged into 450g
    let pork_grocery = plan_2_burners
        .grocery_list
        .iter()
        .find(|g| g.ingredient_id == "ing-pork")
        .expect("merged pork item");
    assert_eq!(pork_grocery.total_amount_text, "450g");
    assert_eq!(pork_grocery.used_in_recipes.len(), 2);
    assert!(!pork_grocery.in_pantry);

    // Salt is in pantry -> deducted (est cost 0.0)
    let salt_grocery = plan_2_burners
        .grocery_list
        .iter()
        .find(|g| g.ingredient_id == "sea-salt")
        .expect("salt item");
    assert!(salt_grocery.in_pantry);
    assert_eq!(salt_grocery.est_cost_min_cny, 0.0);
    assert_eq!(salt_grocery.est_cost_max_cny, 0.0);
}

#[test]
fn zero_plaintext_api_key_in_settings_and_backup_bundle() {
    let dir = TempDir::new().expect("tempdir");
    let kdb = dir.path().join("knowledge/v1/knowledge.db");
    build_fixture_knowledge_db(&kdb, "1.0.0");

    let secret_value = "sk-live-SUPER-SECRET-DO-NOT-LEAK-998877";
    let secrets = Arc::new(MemorySecretStore::new());
    let svc = WokCraftService::open_with_secrets(dir.path().to_path_buf(), Some(kdb), secrets)
        .expect("open service");

    svc.set_ai_provider_key("default-openai-compat", secret_value)
        .expect("set provider key");

    // Live settings reports has_key = true
    let live_settings = svc.get_settings().expect("get settings");
    let openai_profile = live_settings
        .ai_providers
        .iter()
        .find(|p| p.profile_id == "default-openai-compat")
        .expect("openai profile");
    assert!(openai_profile.has_key);

    // On-disk settings.json MUST NOT contain plaintext secret
    let raw_settings_json =
        std::fs::read_to_string(dir.path().join("user/settings.json")).expect("read settings.json");
    assert!(!raw_settings_json.contains(secret_value));

    // Exported BackupBundle MUST NOT contain plaintext secret and resets has_key = false
    let backup = svc.export_backup().expect("export backup");
    let backup_json = serde_json::to_string_pretty(&backup).expect("serialize backup");
    assert!(!backup_json.contains(secret_value));
    assert!(backup.settings.ai_providers.iter().all(|p| !p.has_key));
}

#[test]
fn zero_overwrite_upgrade_preserves_v1_user_db_unknown_settings_and_creates_backup() {
    let dir = TempDir::new().expect("tempdir");
    let user_dir = dir.path().join("user");
    let know_v1_dir = dir.path().join("knowledge/v1");
    let know_v2_dir = dir.path().join("knowledge/v2");
    std::fs::create_dir_all(&user_dir).expect("create user dir");

    // Create two knowledge packs (v1 baseline and v2 updated pack)
    build_fixture_knowledge_db(&know_v1_dir.join("knowledge.db"), "1.0.0");
    build_fixture_knowledge_db(&know_v2_dir.join("knowledge.db"), "2.0.0");

    // Point active.json to v1 initially
    std::fs::write(
        dir.path().join("knowledge/active.json"),
        r#"{"active_version":"v1","db_rel_path":"v1/knowledge.db"}"#,
    )
    .expect("write active.json v1");

    // Simulate a legacy v1 user.db populated by an older version of WokCraft
    let v1_db_path = user_dir.join("user.db");
    {
        let conn = Connection::open(&v1_db_path).expect("create v1 user.db");
        conn.execute_batch(
            "
            CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL);
            CREATE TABLE user_profile (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                active_track_id TEXT NOT NULL,
                assessed_level INTEGER NOT NULL,
                household_servings INTEGER NOT NULL,
                dietary_restrictions_json TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE TABLE recipe_bookmarks (
                recipe_id TEXT PRIMARY KEY,
                is_favorite INTEGER NOT NULL,
                tags_json TEXT NOT NULL,
                personal_note TEXT NOT NULL,
                step_notes_json TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE TABLE fsrs_skill_states (
                skill_node_id TEXT PRIMARY KEY,
                state TEXT NOT NULL,
                stability REAL NOT NULL,
                difficulty REAL NOT NULL,
                reps INTEGER NOT NULL,
                lapses INTEGER NOT NULL,
                last_recipe_id TEXT,
                last_review_at TEXT,
                due_at TEXT NOT NULL
            );
            CREATE TABLE cooking_logs (
                id TEXT PRIMARY KEY,
                recipe_id TEXT NOT NULL,
                skill_node_id TEXT,
                cooked_at TEXT NOT NULL,
                rating INTEGER NOT NULL,
                actual_minutes INTEGER,
                taste_tags_json TEXT NOT NULL,
                troubleshooting_ids_json TEXT NOT NULL,
                notes TEXT NOT NULL,
                photo_paths_json TEXT NOT NULL
            );
            CREATE TABLE pantry_items (
                id TEXT PRIMARY KEY,
                ingredient_id TEXT,
                custom_name TEXT NOT NULL,
                quantity_note TEXT NOT NULL,
                storage_mode TEXT NOT NULL,
                added_at TEXT NOT NULL,
                expires_at TEXT,
                status TEXT NOT NULL
            );
            CREATE TABLE meal_plans (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                servings INTEGER NOT NULL,
                recipe_ids_json TEXT NOT NULL,
                checked_grocery_json TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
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
                role TEXT NOT NULL,
                content TEXT NOT NULL,
                tool_calls_json TEXT,
                created_at TEXT NOT NULL
            );

            INSERT INTO schema_migrations VALUES (1, '2026-01-01T00:00:00Z');
            INSERT INTO user_profile VALUES (1, 'banquet', 4, 5, '[\"花生过敏\",\"不吃香菜\"]', '2026-01-02T00:00:00Z');
            INSERT INTO recipe_bookmarks VALUES (
                'sichuan-yuxiang-rousi', 1, '[\"家宴必做\"]', '糖醋比例微调多半勺醋',
                '{\"3\":\"滑肉丝时油温不要太高\"}', '2026-01-03T00:00:00Z', '2026-01-03T00:00:00Z'
            );
            INSERT INTO fsrs_skill_states VALUES (
                'skill-stir-fry-meat', 'review', 12.5, 4.2, 4, 0,
                'sichuan-yuxiang-rousi', '2026-01-04T00:00:00Z', '2026-01-16T00:00:00Z'
            );
            INSERT INTO cooking_logs VALUES (
                'log-v1-001', 'sichuan-yuxiang-rousi', 'skill-stir-fry-meat',
                '2026-01-04T12:00:00Z', 4, 16, '[\"锅气足\"]', '[]', '完美复刻', '[]'
            );
            INSERT INTO pantry_items VALUES (
                'pantry-v1-001', 'ing-radish', '白萝卜', '半根', 'fridge',
                '2026-01-04T08:00:00Z', '2026-01-10', 'fresh'
            );
            INSERT INTO meal_plans VALUES (
                'plan-v1-001', '周末家宴', 4, '[\"sichuan-yuxiang-rousi\"]', '{}', '2026-01-04T09:00:00Z'
            );
            ",
        )
        .expect("seed v1 user.db");
    }

    // Simulate an older settings.json missing newer fields AND containing unknown future/custom keys
    let old_settings = json!({
        "schema_version": 1,
        "theme": "dark",
        "burner_count": 3,
        "custom_update_mirror": "https://mirror.example.org/wokcraft",
        "experimental_future_flag": true,
        "custom_plugin_meta": { "version": 42, "tag": "keep-me" }
    });
    std::fs::write(
        user_dir.join("settings.json"),
        serde_json::to_string_pretty(&old_settings).expect("serialize old settings"),
    )
    .expect("write old settings.json");

    // Now simulate upgrading the app + atomically hot-swapping knowledge pack to v2!
    std::fs::write(
        dir.path().join("knowledge/active.json"),
        r#"{"active_version":"v2","db_rel_path":"v2/knowledge.db"}"#,
    )
    .expect("hot swap active.json to v2");

    let svc = WokCraftService::open_with_secrets(
        dir.path().to_path_buf(),
        None,
        Arc::new(MemorySecretStore::new()),
    )
    .expect("open upgraded service");

    // 1. Knowledge pack switched cleanly to 2.0.0
    let caps = svc.get_capabilities(false).expect("caps");
    assert_eq!(caps.knowledge_pack_version, "2.0.0");

    // 2. Automatic pre-migration snapshot `user.db.bak-v1` exists!
    assert!(
        user_dir.join("user.db.bak-v1").exists(),
        "pre-migration backup user.db.bak-v1 must be created before migrating"
    );
    assert_eq!(
        svc.user_repo().schema_version().expect("schema version"),
        LATEST_USER_SCHEMA_VERSION
    );

    // 3. 100% of v1 user data is preserved losslessly
    let profile = svc.get_profile().expect("profile");
    assert_eq!(profile.active_track_id, "banquet");
    assert_eq!(profile.assessed_level, 4);
    assert_eq!(profile.household_servings, 5);
    assert_eq!(profile.dietary_restrictions, vec!["花生过敏", "不吃香菜"]);

    let bookmark = svc
        .get_bookmark("sichuan-yuxiang-rousi")
        .expect("get bookmark")
        .expect("bookmark preserved");
    assert!(bookmark.is_favorite);
    assert_eq!(bookmark.personal_note, "糖醋比例微调多半勺醋");
    assert_eq!(
        bookmark.step_notes,
        HashMap::from([("3".to_string(), "滑肉丝时油温不要太高".to_string())])
    );

    let fsrs_states = svc.user_repo().list_fsrs_states().expect("fsrs states");
    assert_eq!(fsrs_states.len(), 1);
    assert!((fsrs_states[0].stability - 12.5).abs() < 1e-6);

    let logs = svc.list_cooking_logs(20).expect("logs");
    assert_eq!(logs.len(), 1);
    assert_eq!(logs[0].notes, "完美复刻");
    assert_eq!(logs[0].recipe_title.as_deref(), Some("鱼香肉丝"));

    let pantry = svc.list_pantry(None).expect("pantry");
    assert_eq!(pantry.len(), 1);
    assert_eq!(pantry[0].custom_name, "白萝卜");

    let plans = svc.list_meal_plans().expect("meal plans");
    assert_eq!(plans.len(), 1);
    assert_eq!(plans[0].title, "周末家宴");

    // 4. Settings Default-Merge filled missing defaults AND preserved user & unknown extra keys!
    let loaded_settings = svc.get_settings().expect("load settings");
    assert_eq!(loaded_settings.theme, "dark");
    assert_eq!(loaded_settings.burner_count, 3);
    assert!(loaded_settings.auto_check_updates); // filled by default
    assert_eq!(
        loaded_settings.extra.get("experimental_future_flag"),
        Some(&json!(true))
    );
    assert_eq!(
        loaded_settings.extra.get("custom_plugin_meta"),
        Some(&json!({ "version": 42, "tag": "keep-me" }))
    );

    // Save settings back and verify unknown keys survive round-trip atomically
    svc.save_settings(&loaded_settings).expect("save settings");
    let reloaded = svc.get_settings().expect("reload settings");
    assert_eq!(
        reloaded.extra.get("experimental_future_flag"),
        Some(&json!(true))
    );
    assert_eq!(
        reloaded.extra.get("custom_plugin_meta"),
        Some(&json!({ "version": 42, "tag": "keep-me" }))
    );
}

#[test]
fn mcp_server_enforces_read_and_write_gate_and_cjk_alias_search() {
    let dir = TempDir::new().expect("tempdir");
    let kdb = dir.path().join("knowledge/v1/knowledge.db");
    build_fixture_knowledge_db(&kdb, "1.0.0");

    let svc = Arc::new(
        WokCraftService::open_with_secrets(
            dir.path().to_path_buf(),
            Some(kdb),
            Arc::new(MemorySecretStore::new()),
        )
        .expect("open service"),
    );

    // Search by ingredient alias ("尖椒" -> matches 青椒 -> 青椒肉丝)
    let results = svc
        .search_recipes(&SearchRecipesParams {
            ingredients: Some(vec!["尖椒".to_string()]),
            ..Default::default()
        })
        .expect("search by alias");
    assert_eq!(results.len(), 1);
    assert_eq!(results[0].id, "home-qingjiao-rousi");

    let mcp = WokCraftMcpServer::new(Arc::clone(&svc));

    // Read tool works by default
    let search_res = mcp
        .search_recipes(Parameters(SearchRecipesToolArgs {
            query: Some("鱼香".to_string()),
            ..Default::default()
        }))
        .expect("mcp search_recipes");
    assert_ne!(search_res.is_error, Some(true));

    let detail_res = mcp
        .get_recipe_detail(Parameters(GetRecipeDetailToolArgs {
            recipe_id: "sichuan-yuxiang-rousi".to_string(),
            servings: Some(4),
        }))
        .expect("mcp get_recipe_detail");
    assert_ne!(detail_res.is_error, Some(true));

    // Write tools MUST be refused when mcp_server.allow_writes = false (default)
    let denied_pantry = mcp
        .upsert_pantry_item(Parameters(UpsertPantryItemToolArgs {
            id: None,
            name: "五花肉".to_string(),
            quantity_note: "300g".to_string(),
            storage_mode: "fridge".to_string(),
            expires_at: None,
            status: None,
        }))
        .expect("mcp write call returns CallToolResult::error");
    assert_eq!(denied_pantry.is_error, Some(true));

    let denied_log = mcp
        .log_cooking_session(Parameters(LogCookingSessionToolArgs {
            recipe_id: "sichuan-yuxiang-rousi".to_string(),
            rating: 3,
            notes: Some("test".to_string()),
            taste_tags: None,
            actual_minutes: None,
        }))
        .expect("mcp write log call returns CallToolResult::error");
    assert_eq!(denied_log.is_error, Some(true));

    // Enable allow_writes = true and verify writes succeed
    let mut settings = svc.get_settings().expect("get settings");
    settings.mcp_server.allow_writes = true;
    svc.save_settings(&settings).expect("enable mcp writes");

    let allowed_pantry = mcp
        .upsert_pantry_item(Parameters(UpsertPantryItemToolArgs {
            id: None,
            name: "五花肉".to_string(),
            quantity_note: "300g".to_string(),
            storage_mode: "fridge".to_string(),
            expires_at: None,
            status: None,
        }))
        .expect("mcp write allowed");
    assert_ne!(allowed_pantry.is_error, Some(true));
    assert_eq!(svc.list_pantry(None).expect("list pantry").len(), 1);
}
