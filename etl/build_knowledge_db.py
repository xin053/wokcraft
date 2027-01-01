#!/usr/bin/env python3
"""Build WokCraft (灶艺) read-only SQLite knowledge.db and browser knowledge-preview.json.

Implements the exact schema from docs/spec/03-data-schema.md and enforces all
license, referential integrity, DAG, sensory/principle coverage, price/shelf-life,
and FTS5 CJK search quality gates.
"""

from __future__ import annotations

import hashlib
import json
import re
import sqlite3
import sys
import time
from collections import deque
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

# Ensure local imports work regardless of current working directory
ETL_DIR = Path(__file__).resolve().parent
ROOT_DIR = ETL_DIR.parent
if str(ETL_DIR) not in sys.path:
    sys.path.insert(0, str(ETL_DIR))

from curated_data import (  # noqa: E402
    ATTRIBUTIONS,
    CONCEPTS,
    COOKWARE,
    FLAVOR_MATRICES,
    INGREDIENTS,
    LEARNING_TRACKS,
    RECIPES,
    SKILL_NODES,
    SUBSTITUTIONS,
    TROUBLESHOOTING_CASES,
)

PACK_VERSION = "0.1.0"
SCHEMA_VERSION = "1"
MAX_BUNDLE_BYTES = 25 * 1024 * 1024  # 25 MB spec ceiling

LICENSE_ALLOWLIST = frozenset(
    {
        "Unlicense",
        "MIT",
        "CC0-1.0",
        "CC-BY-4.0",
        "Apache-2.0",
        "BSD-2-Clause",
        "BSD-3-Clause",
    }
)

ALLOWED_VIDEO_PLATFORMS = frozenset({"bilibili", "youtube"})
SENSITIVE_SEASONING_IDS = frozenset(
    {
        "sea-salt",
        "sea-sugar",
        "sea-rock-sugar",
        "sea-light-soy",
        "sea-dark-soy",
        "sea-steamed-fish-soy",
        "sea-aged-vinegar",
        "sea-rice-vinegar",
        "sea-doubanjiang",
    }
)

SCHEMA_SQL = """
-- 1. 数据包元信息与上游署名
CREATE TABLE meta_info (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE TABLE meta_attributions (
    id TEXT PRIMARY KEY,
    source_name TEXT NOT NULL,
    source_url TEXT NOT NULL,
    license TEXT NOT NULL,
    commit_sha TEXT NOT NULL
);

-- 2. 核心菜谱表
CREATE TABLE recipes (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    aliases_json TEXT NOT NULL,
    category TEXT NOT NULL,
    cuisine TEXT,
    difficulty INTEGER NOT NULL CHECK(difficulty BETWEEN 1 AND 5),
    prep_minutes INTEGER NOT NULL,
    cook_minutes INTEGER NOT NULL,
    servings_base INTEGER NOT NULL DEFAULT 2,
    seasons_json TEXT NOT NULL,
    solar_terms_json TEXT NOT NULL,
    cost_min_cny REAL NOT NULL,
    cost_max_cny REAL NOT NULL,
    cost_tier INTEGER NOT NULL CHECK(cost_tier BETWEEN 1 AND 3),
    flavor_profile_id TEXT,
    principle_summary TEXT NOT NULL,
    cover_media_path TEXT,
    video_refs_json TEXT NOT NULL,
    attribution_id TEXT NOT NULL REFERENCES meta_attributions(id),
    source_rel_path TEXT
);

-- 3. 食材与调料主表
CREATE TABLE ingredients (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    aliases_json TEXT NOT NULL,
    kind TEXT NOT NULL CHECK(kind IN ('main','vegetable','seasoning','aromatic','staple')),
    price_min_cny REAL NOT NULL,
    price_max_cny REAL NOT NULL,
    price_unit TEXT NOT NULL,
    storage_mode TEXT NOT NULL,
    shelf_life_days_min INTEGER NOT NULL,
    shelf_life_days_max INTEGER NOT NULL,
    storage_tips TEXT NOT NULL,
    culinary_role TEXT NOT NULL,
    usage_timing TEXT,
    visual_asset_path TEXT
);

-- 4. 菜谱-食材关联表
CREATE TABLE recipe_ingredients (
    recipe_id TEXT NOT NULL REFERENCES recipes(id),
    ingredient_id TEXT NOT NULL REFERENCES ingredients(id),
    role TEXT NOT NULL CHECK(role IN ('main','sub','seasoning','garnish')),
    amount_value REAL,
    amount_unit TEXT NOT NULL,
    home_measure TEXT,
    scaling_exponent REAL NOT NULL DEFAULT 1.0,
    prep_note TEXT,
    is_optional INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (recipe_id, ingredient_id, role)
);

-- 5. 结构化菜谱步骤表
CREATE TABLE recipe_steps (
    id TEXT PRIMARY KEY,
    recipe_id TEXT NOT NULL REFERENCES recipes(id),
    step_order INTEGER NOT NULL,
    phase TEXT NOT NULL CHECK(phase IN ('PREP','MARINATE','PASSIVE_COOK','ACTIVE_COOK','FINISH')),
    title TEXT NOT NULL,
    action_text TEXT NOT NULL,
    sensory_cue TEXT NOT NULL,
    why_principle TEXT NOT NULL,
    heat_level TEXT CHECK(heat_level IN ('none','low','medium_low','medium','medium_high','high')),
    duration_sec INTEGER,
    concept_ids_json TEXT NOT NULL,
    media_path TEXT,
    UNIQUE(recipe_id, step_order)
);

-- 6. 烹饪原理与概念卡片
CREATE TABLE concepts (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    category TEXT NOT NULL,
    summary TEXT NOT NULL,
    science_detail TEXT NOT NULL,
    common_mistakes_json TEXT NOT NULL,
    svg_diagram_id TEXT
);

-- 7. 厨具可视化图鉴
CREATE TABLE cookware (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    beginner_priority INTEGER NOT NULL CHECK(beginner_priority BETWEEN 1 AND 3),
    price_min_cny REAL NOT NULL,
    price_max_cny REAL NOT NULL,
    use_cases_json TEXT NOT NULL,
    buying_guide TEXT NOT NULL,
    seasoning_and_care TEXT NOT NULL,
    metrics_json TEXT NOT NULL,
    svg_asset_id TEXT NOT NULL
);

-- 8. 教学路径与技能树节点
CREATE TABLE learning_tracks (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    target_audience TEXT NOT NULL,
    description TEXT NOT NULL,
    sort_order INTEGER NOT NULL
);

CREATE TABLE skill_nodes (
    id TEXT PRIMARY KEY,
    track_id TEXT NOT NULL REFERENCES learning_tracks(id),
    name TEXT NOT NULL,
    level INTEGER NOT NULL CHECK(level BETWEEN 1 AND 5),
    prerequisite_ids_json TEXT NOT NULL,
    core_concept_ids_json TEXT NOT NULL,
    canonical_recipe_id TEXT NOT NULL REFERENCES recipes(id),
    variant_recipe_ids_json TEXT NOT NULL
);

-- 9. 食材平替映射表
CREATE TABLE ingredient_substitutions (
    id TEXT PRIMARY KEY,
    target_ingredient_id TEXT NOT NULL REFERENCES ingredients(id),
    substitute_ingredient_id TEXT NOT NULL REFERENCES ingredients(id),
    ratio_note TEXT NOT NULL,
    flavor_delta TEXT NOT NULL,
    caution_note TEXT
);

-- 10. 味型矩阵表
CREATE TABLE flavor_matrices (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    axes_json TEXT NOT NULL,
    ratio_formula_json TEXT NOT NULL,
    representative_recipe_ids_json TEXT NOT NULL
);

-- 11. 翻车诊断规则表
CREATE TABLE troubleshooting_cases (
    id TEXT PRIMARY KEY,
    symptom TEXT NOT NULL,
    category TEXT NOT NULL,
    likely_causes_json TEXT NOT NULL,
    related_skill_ids_json TEXT NOT NULL
);

-- 12. 全文检索虚拟表
CREATE VIRTUAL TABLE recipes_fts USING fts5(
    recipe_id UNINDEXED,
    title,
    aliases,
    ingredient_names,
    ingredient_aliases,
    concept_titles,
    tokenize = 'unicode61'
);

-- Performance indexes for foreign keys and common filters
CREATE INDEX idx_recipes_category ON recipes(category);
CREATE INDEX idx_recipes_difficulty ON recipes(difficulty);
CREATE INDEX idx_recipes_flavor ON recipes(flavor_profile_id);
CREATE INDEX idx_recipe_ingredients_ing ON recipe_ingredients(ingredient_id);
CREATE INDEX idx_recipe_steps_recipe ON recipe_steps(recipe_id, step_order);
CREATE INDEX idx_skill_nodes_track ON skill_nodes(track_id, level);
CREATE INDEX idx_substitutions_target ON ingredient_substitutions(target_ingredient_id);
"""

CJK_RUN_RE = re.compile(r"[\u4e00-\u9fff]+")
ASCII_WORD_RE = re.compile(r"[A-Za-z0-9_+-]+")


def dump_json(obj: Any) -> str:
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"))


def build_dictionary() -> set[str]:
    """Build culinary domain dictionary for pre-tokenizing CJK text into FTS5."""
    vocab: set[str] = {
        "土豆", "马铃薯", "洋芋", "西红柿", "番茄", "鸡蛋", "青椒", "甜椒", "尖椒",
        "五花肉", "猪腩肉", "里脊肉", "排骨", "肋排", "牛腩", "鸡翅", "鸡丁", "鸡腿",
        "鸡胸", "鲈鱼", "草鱼", "黑鱼", "大虾", "对虾", "豆腐", "嫩豆腐", "黄瓜",
        "青瓜", "生菜", "茄子", "四季豆", "豆角", "菜心", "木耳", "黑木耳", "胡萝卜",
        "冬笋", "蒜苗", "酸菜", "豆芽", "紫菜", "花生", "葱油", "蒜蓉", "酸辣",
        "糖醋", "红烧", "鱼香", "宫保", "麻婆", "回锅", "干煸", "清蒸", "油焖",
        "白灼", "水煮", "东坡", "水蒸蛋", "鸡蛋羹", "蛋花汤", "拌面", "肉丝", "肉片",
        "焯水", "改刀", "刀工", "上浆", "滑油", "糖色", "盐焗", "勾芡", "收汁",
        "锅气", "去腥", "油温", "脱水", "美拉德", "热锅冷油",
    }
    for ing in INGREDIENTS:
        vocab.add(ing["name"])
        vocab.update(ing["aliases"])
    for rec in RECIPES:
        vocab.add(rec["title"])
        vocab.update(rec["aliases"])
    for c in CONCEPTS:
        vocab.add(c["title"])
    return {w for w in vocab if len(w) >= 2}


def tokenize_cjk_fts(texts: list[str], dictionary: set[str]) -> str:
    """Emit original phrases + dictionary matches + CJK 2-grams/3-grams + ASCII words."""
    tokens: list[str] = []
    seen: set[str] = set()

    def add(tok: str) -> None:
        cleaned = tok.strip().lower()
        if cleaned and cleaned not in seen:
            seen.add(cleaned)
            tokens.append(cleaned)

    for text in texts:
        if not text:
            continue
        for run in CJK_RUN_RE.findall(text):
            add(run)
            n = len(run)
            # CJK bigrams
            if n >= 2:
                for i in range(n - 1):
                    add(run[i : i + 2])
            # CJK trigrams (ensures 3-char queries like 西红柿/马铃薯/土豆丝/五花肉 hit directly)
            if n >= 3:
                for i in range(n - 2):
                    add(run[i : i + 3])
            # Dictionary substring matching (handles 4+ char terms like 酸辣土豆丝/郫县豆瓣酱)
            for term in dictionary:
                if term in run:
                    add(term)
        for word in ASCII_WORD_RE.findall(text):
            add(word)

    return " ".join(tokens)


def validate_license_gate() -> None:
    if not ATTRIBUTIONS:
        raise ValueError("LICENSE GATE FAILED: meta_attributions cannot be empty")
    for attr in ATTRIBUTIONS:
        lic = attr["license"]
        if lic not in LICENSE_ALLOWLIST:
            raise ValueError(
                f"LICENSE GATE FAILED: '{attr['source_name']}' has forbidden license '{lic}'"
            )


def validate_dag(skill_nodes: list[dict[str, Any]]) -> None:
    """Verify skill_nodes form a strict DAG using Kahn's topological sort."""
    node_ids = {n["id"] for n in skill_nodes}
    in_degree: dict[str, int] = {nid: 0 for nid in node_ids}
    adj: dict[str, list[str]] = {nid: [] for nid in node_ids}

    for node in skill_nodes:
        nid = node["id"]
        for prereq in node["prerequisite_ids"]:
            if prereq not in node_ids:
                raise ValueError(f"DAG GATE FAILED: skill '{nid}' references missing prereq '{prereq}'")
            if prereq == nid:
                raise ValueError(f"DAG GATE FAILED: skill '{nid}' self-references as prerequisite")
            adj[prereq].append(nid)
            in_degree[nid] += 1

    q = deque([nid for nid, deg in in_degree.items() if deg == 0])
    visited = 0
    while q:
        curr = q.popleft()
        visited += 1
        for nxt in adj[curr]:
            in_degree[nxt] -= 1
            if in_degree[nxt] == 0:
                q.append(nxt)

    if visited != len(node_ids):
        raise ValueError(
            f"DAG GATE FAILED: cycle detected in skill_nodes (visited {visited}/{len(node_ids)})"
        )


def compute_content_sha256() -> str:
    payload = {
        "pack_version": PACK_VERSION,
        "schema_version": SCHEMA_VERSION,
        "attributions": ATTRIBUTIONS,
        "concepts": CONCEPTS,
        "cookware": COOKWARE,
        "ingredients": INGREDIENTS,
        "substitutions": SUBSTITUTIONS,
        "flavor_matrices": FLAVOR_MATRICES,
        "learning_tracks": LEARNING_TRACKS,
        "skill_nodes": SKILL_NODES,
        "troubleshooting_cases": TROUBLESHOOTING_CASES,
        "recipes": RECIPES,
    }
    raw = json.dumps(payload, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(raw).hexdigest()


def populate_database(db_path: Path, built_at: str, content_sha256: str) -> None:
    db_path.parent.mkdir(parents=True, exist_ok=True)
    if db_path.exists():
        db_path.unlink()

    conn = sqlite3.connect(str(db_path))
    try:
        conn.execute("PRAGMA journal_mode = WAL;")
        conn.execute("PRAGMA foreign_keys = ON;")
        conn.executescript(SCHEMA_SQL)

        # 1. meta_info & meta_attributions
        meta_rows = [
            ("pack_version", PACK_VERSION),
            ("built_at", built_at),
            ("schema_version", SCHEMA_VERSION),
            ("sha256", content_sha256),
        ]
        conn.executemany("INSERT INTO meta_info (key, value) VALUES (?, ?)", meta_rows)

        conn.executemany(
            """
            INSERT INTO meta_attributions (id, source_name, source_url, license, commit_sha)
            VALUES (:id, :source_name, :source_url, :license, :commit_sha)
            """,
            ATTRIBUTIONS,
        )

        # 2. concepts
        conn.executemany(
            """
            INSERT INTO concepts (id, title, category, summary, science_detail, common_mistakes_json, svg_diagram_id)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            [
                (
                    c["id"],
                    c["title"],
                    c["category"],
                    c["summary"],
                    c["science_detail"],
                    dump_json(c["common_mistakes"]),
                    c["svg_diagram_id"],
                )
                for c in CONCEPTS
            ],
        )

        # 3. cookware
        conn.executemany(
            """
            INSERT INTO cookware (
                id, name, category, beginner_priority, price_min_cny, price_max_cny,
                use_cases_json, buying_guide, seasoning_and_care, metrics_json, svg_asset_id
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            [
                (
                    cw["id"],
                    cw["name"],
                    cw["category"],
                    cw["beginner_priority"],
                    cw["price_min_cny"],
                    cw["price_max_cny"],
                    dump_json(cw["use_cases"]),
                    cw["buying_guide"],
                    cw["seasoning_and_care"],
                    dump_json(cw["metrics"]),
                    cw["svg_asset_id"],
                )
                for cw in COOKWARE
            ],
        )

        # 4. ingredients
        conn.executemany(
            """
            INSERT INTO ingredients (
                id, name, aliases_json, kind, price_min_cny, price_max_cny, price_unit,
                storage_mode, shelf_life_days_min, shelf_life_days_max, storage_tips,
                culinary_role, usage_timing, visual_asset_path
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            [
                (
                    ing["id"],
                    ing["name"],
                    dump_json(ing["aliases"]),
                    ing["kind"],
                    ing["price_min_cny"],
                    ing["price_max_cny"],
                    ing["price_unit"],
                    ing["storage_mode"],
                    ing["shelf_life_days_min"],
                    ing["shelf_life_days_max"],
                    ing["storage_tips"],
                    ing["culinary_role"],
                    ing["usage_timing"],
                    ing["visual_asset_path"],
                )
                for ing in INGREDIENTS
            ],
        )

        # 5. flavor_matrices
        conn.executemany(
            """
            INSERT INTO flavor_matrices (
                id, name, description, axes_json, ratio_formula_json, representative_recipe_ids_json
            ) VALUES (?, ?, ?, ?, ?, ?)
            """,
            [
                (
                    fm["id"],
                    fm["name"],
                    fm["description"],
                    dump_json(fm["axes"]),
                    dump_json(fm["ratio_formula"]),
                    dump_json(fm["representative_recipe_ids"]),
                )
                for fm in FLAVOR_MATRICES
            ],
        )

        # 6. recipes, recipe_ingredients, recipe_steps
        ing_map = {ing["id"]: ing for ing in INGREDIENTS}
        concept_map = {c["id"]: c for c in CONCEPTS}
        dictionary = build_dictionary()

        for rec in RECIPES:
            conn.execute(
                """
                INSERT INTO recipes (
                    id, title, aliases_json, category, cuisine, difficulty,
                    prep_minutes, cook_minutes, servings_base, seasons_json, solar_terms_json,
                    cost_min_cny, cost_max_cny, cost_tier, flavor_profile_id, principle_summary,
                    cover_media_path, video_refs_json, attribution_id, source_rel_path
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    rec["id"],
                    rec["title"],
                    dump_json(rec["aliases"]),
                    rec["category"],
                    rec["cuisine"],
                    rec["difficulty"],
                    rec["prep_minutes"],
                    rec["cook_minutes"],
                    rec["servings_base"],
                    dump_json(rec["seasons"]),
                    dump_json(rec["solar_terms"]),
                    rec["cost_min_cny"],
                    rec["cost_max_cny"],
                    rec["cost_tier"],
                    rec["flavor_profile_id"],
                    rec["principle_summary"],
                    rec["cover_media_path"],
                    dump_json(rec["video_refs"]),
                    rec["attribution_id"],
                    rec["source_rel_path"],
                ),
            )

            ing_names: list[str] = []
            ing_aliases: list[str] = []
            for ri in rec["ingredients"]:
                conn.execute(
                    """
                    INSERT INTO recipe_ingredients (
                        recipe_id, ingredient_id, role, amount_value, amount_unit,
                        home_measure, scaling_exponent, prep_note, is_optional
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        rec["id"],
                        ri["ingredient_id"],
                        ri["role"],
                        ri["amount_value"],
                        ri["amount_unit"],
                        ri["home_measure"],
                        ri["scaling_exponent"],
                        ri["prep_note"],
                        1 if ri["is_optional"] else 0,
                    ),
                )
                ing_obj = ing_map[ri["ingredient_id"]]
                ing_names.append(ing_obj["name"])
                ing_aliases.extend(ing_obj["aliases"])

            concept_titles: list[str] = []
            for step in rec["steps"]:
                step_id = f"{rec['id']}-step-{step['step_order']}"
                conn.execute(
                    """
                    INSERT INTO recipe_steps (
                        id, recipe_id, step_order, phase, title, action_text,
                        sensory_cue, why_principle, heat_level, duration_sec,
                        concept_ids_json, media_path
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        step_id,
                        rec["id"],
                        step["step_order"],
                        step["phase"],
                        step["title"],
                        step["action_text"],
                        step["sensory_cue"],
                        step["why_principle"],
                        step["heat_level"],
                        step["duration_sec"],
                        dump_json(step["concept_ids"]),
                        step["media_path"],
                    ),
                )
                for cid in step["concept_ids"]:
                    if cid in concept_map:
                        concept_titles.append(concept_map[cid]["title"])

            # Insert FTS5 record with CJK bigram + trigram + dictionary pre-tokenization
            conn.execute(
                """
                INSERT INTO recipes_fts (
                    recipe_id, title, aliases, ingredient_names, ingredient_aliases, concept_titles
                ) VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    rec["id"],
                    tokenize_cjk_fts([rec["title"]], dictionary),
                    tokenize_cjk_fts(rec["aliases"], dictionary),
                    tokenize_cjk_fts(ing_names, dictionary),
                    tokenize_cjk_fts(ing_aliases, dictionary),
                    tokenize_cjk_fts(concept_titles, dictionary),
                ),
            )

        # 7. learning_tracks & skill_nodes
        conn.executemany(
            """
            INSERT INTO learning_tracks (id, name, target_audience, description, sort_order)
            VALUES (:id, :name, :target_audience, :description, :sort_order)
            """,
            LEARNING_TRACKS,
        )

        conn.executemany(
            """
            INSERT INTO skill_nodes (
                id, track_id, name, level, prerequisite_ids_json, core_concept_ids_json,
                canonical_recipe_id, variant_recipe_ids_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            [
                (
                    sn["id"],
                    sn["track_id"],
                    sn["name"],
                    sn["level"],
                    dump_json(sn["prerequisite_ids"]),
                    dump_json(sn["core_concept_ids"]),
                    sn["canonical_recipe_id"],
                    dump_json(sn["variant_recipe_ids"]),
                )
                for sn in SKILL_NODES
            ],
        )

        # 8. ingredient_substitutions
        conn.executemany(
            """
            INSERT INTO ingredient_substitutions (
                id, target_ingredient_id, substitute_ingredient_id,
                ratio_note, flavor_delta, caution_note
            ) VALUES (:id, :target_ingredient_id, :substitute_ingredient_id, :ratio_note, :flavor_delta, :caution_note)
            """,
            SUBSTITUTIONS,
        )

        # 9. troubleshooting_cases
        conn.executemany(
            """
            INSERT INTO troubleshooting_cases (
                id, symptom, category, likely_causes_json, related_skill_ids_json
            ) VALUES (?, ?, ?, ?, ?)
            """,
            [
                (
                    tc["id"],
                    tc["symptom"],
                    tc["category"],
                    dump_json(tc["likely_causes"]),
                    dump_json(tc["related_skill_ids"]),
                )
                for tc in TROUBLESHOOTING_CASES
            ],
        )

        conn.commit()

        # Optimize storage & query planner statistics
        conn.execute("PRAGMA journal_mode = DELETE;")
        conn.execute("VACUUM;")
        conn.execute("ANALYZE;")
    finally:
        conn.close()


def run_quality_gates(db_path: Path) -> dict[str, Any]:
    """Execute all CI quality gates against the freshly built SQLite database."""
    conn = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
    conn.row_factory = sqlite3.Row
    try:
        # Gate 1: Foreign keys
        fk_violations = conn.execute("PRAGMA foreign_key_check;").fetchall()
        if fk_violations:
            raise ValueError(f"FK GATE FAILED: {len(fk_violations)} violations: {[dict(r) for r in fk_violations]}")

        # Gate 2: License allowlist on DB records
        attrs = conn.execute("SELECT id, source_name, license FROM meta_attributions").fetchall()
        for row in attrs:
            if row["license"] not in LICENSE_ALLOWLIST:
                raise ValueError(f"DB LICENSE GATE FAILED: {row['source_name']} ({row['license']})")

        # Gate 3: Zero empty principle_summary / why_principle / sensory_cue / action_text
        empty_principles = conn.execute(
            "SELECT id FROM recipes WHERE trim(principle_summary) = ''"
        ).fetchall()
        if empty_principles:
            raise ValueError(f"PRINCIPLE GATE FAILED: empty principle_summary in {[r['id'] for r in empty_principles]}")

        empty_steps = conn.execute(
            """
            SELECT id FROM recipe_steps
            WHERE trim(title) = '' OR trim(action_text) = ''
               OR trim(sensory_cue) = '' OR trim(why_principle) = ''
            """
        ).fetchall()
        if empty_steps:
            raise ValueError(f"STEP GATE FAILED: incomplete fields in {[r['id'] for r in empty_steps]}")

        # Gate 4: JSON cross-references (concepts, recipes, flavor_matrices, skill_nodes)
        concept_ids = {r["id"] for r in conn.execute("SELECT id FROM concepts").fetchall()}
        recipe_ids = {r["id"] for r in conn.execute("SELECT id FROM recipes").fetchall()}
        flavor_ids = {r["id"] for r in conn.execute("SELECT id FROM flavor_matrices").fetchall()}
        skill_ids = {r["id"] for r in conn.execute("SELECT id FROM skill_nodes").fetchall()}
        ingredient_ids = {r["id"] for r in conn.execute("SELECT id FROM ingredients").fetchall()}

        for row in conn.execute("SELECT id, flavor_profile_id, cover_media_path, video_refs_json FROM recipes").fetchall():
            if row["flavor_profile_id"] and row["flavor_profile_id"] not in flavor_ids:
                raise ValueError(f"FLAVOR REF FAILED: recipe {row['id']} -> {row['flavor_profile_id']}")
            if row["cover_media_path"] and row["cover_media_path"].startswith(("http://", "https://")):
                raise ValueError(f"MEDIA GATE FAILED: external hotlink in recipe {row['id']}")
            vrefs = json.loads(row["video_refs_json"])
            for vr in vrefs:
                if vr.get("platform") not in ALLOWED_VIDEO_PLATFORMS:
                    raise ValueError(f"VIDEO GATE FAILED: invalid platform in {row['id']}: {vr}")

        for row in conn.execute("SELECT id, concept_ids_json, media_path FROM recipe_steps").fetchall():
            cids = json.loads(row["concept_ids_json"])
            if not cids:
                raise ValueError(f"CONCEPT GATE FAILED: step {row['id']} has no concept_ids")
            for cid in cids:
                if cid not in concept_ids:
                    raise ValueError(f"CONCEPT REF FAILED: step {row['id']} -> {cid}")
            if row["media_path"] and row["media_path"].startswith(("http://", "https://")):
                raise ValueError(f"MEDIA GATE FAILED: external hotlink in step {row['id']}")

        for row in conn.execute("SELECT id, ratio_formula_json, representative_recipe_ids_json FROM flavor_matrices").fetchall():
            for item in json.loads(row["ratio_formula_json"]):
                if item["ingredient_id"] not in ingredient_ids:
                    raise ValueError(f"FLAVOR ING REF FAILED: {row['id']} -> {item['ingredient_id']}")
            for rid in json.loads(row["representative_recipe_ids_json"]):
                if rid not in recipe_ids:
                    raise ValueError(f"FLAVOR REC REF FAILED: {row['id']} -> {rid}")

        for row in conn.execute(
            "SELECT id, prerequisite_ids_json, core_concept_ids_json, canonical_recipe_id, variant_recipe_ids_json FROM skill_nodes"
        ).fetchall():
            for cid in json.loads(row["core_concept_ids_json"]):
                if cid not in concept_ids:
                    raise ValueError(f"SKILL CONCEPT REF FAILED: {row['id']} -> {cid}")
            variants = json.loads(row["variant_recipe_ids_json"])
            if len(variants) < 2:
                raise ValueError(f"SKILL VARIANT GATE FAILED: {row['id']} needs >= 2 variants")
            for vrid in variants:
                if vrid not in recipe_ids:
                    raise ValueError(f"SKILL VARIANT REF FAILED: {row['id']} -> {vrid}")
                if vrid == row["canonical_recipe_id"]:
                    raise ValueError(f"SKILL VARIANT GATE FAILED: {row['id']} variant duplicates canonical_recipe_id")

        for row in conn.execute("SELECT id, likely_causes_json, related_skill_ids_json FROM troubleshooting_cases").fetchall():
            causes = json.loads(row["likely_causes_json"])
            if len(causes) < 3:
                raise ValueError(f"TROUBLESHOOTING GATE FAILED: {row['id']} needs Top 3 causes")
            for cause in causes:
                if cause["concept_id"] not in concept_ids:
                    raise ValueError(f"TS CONCEPT REF FAILED: {row['id']} -> {cause['concept_id']}")
            for sid in json.loads(row["related_skill_ids_json"]):
                if sid not in skill_ids:
                    raise ValueError(f"TS SKILL REF FAILED: {row['id']} -> {sid}")

        # Gate 5: Price, shelf-life, cookware 5D metrics & scaling exponent sanity
        bad_prices = conn.execute(
            """
            SELECT id FROM ingredients
            WHERE price_min_cny <= 0 OR price_max_cny < price_min_cny
               OR shelf_life_days_min <= 0 OR shelf_life_days_max < shelf_life_days_min
            """
        ).fetchall()
        if bad_prices:
            raise ValueError(f"PRICE/SHELF GATE FAILED: ingredients {[r['id'] for r in bad_prices]}")

        bad_rec_costs = conn.execute(
            "SELECT id FROM recipes WHERE cost_min_cny <= 0 OR cost_max_cny < cost_min_cny"
        ).fetchall()
        if bad_rec_costs:
            raise ValueError(f"COST GATE FAILED: recipes {[r['id'] for r in bad_rec_costs]}")

        for row in conn.execute(
            "SELECT recipe_id, ingredient_id, role, scaling_exponent FROM recipe_ingredients"
        ).fetchall():
            exp = row["scaling_exponent"]
            if row["role"] == "main" and abs(exp - 1.0) > 1e-6:
                raise ValueError(
                    f"SCALING GATE FAILED: main ingredient {row['recipe_id']}/{row['ingredient_id']} exp={exp} != 1.0"
                )
            if row["ingredient_id"] in SENSITIVE_SEASONING_IDS and not (0.78 <= exp <= 0.85):
                raise ValueError(
                    f"SCALING GATE FAILED: sensitive seasoning {row['recipe_id']}/{row['ingredient_id']} exp={exp} outside 0.78..0.85"
                )

        for row in conn.execute("SELECT id, metrics_json FROM cookware").fetchall():
            m = json.loads(row["metrics_json"])
            for k in ("heat_speed", "heat_retention", "weight", "non_stick", "care_ease"):
                if k not in m or not (1 <= m[k] <= 5):
                    raise ValueError(f"COOKWARE METRIC GATE FAILED: {row['id']}.{k}={m.get(k)}")

        # Gate 6: FTS5 smoke tests & < 50ms latency check
        smoke_queries = [
            ("土豆", "hot-sour-potato-shreds"),
            ("马铃薯", "hot-sour-potato-shreds"),
            ("洋芋", "dongbei-di-san-xian"),
            ("西红柿", "home-tomato-egg"),
            ("番茄", "tomato-braised-beef-brisket"),
            ("青椒", "pepper-shredded-pork"),
            ("甜椒", "pepper-shredded-pork"),
            ("糖醋", "sweet-sour-pork-ribs"),
            ("鱼香", "sichuan-yuxiang-rousi"),
            ("五花肉", "braised-pork-belly"),
        ]
        fts_results: list[dict[str, Any]] = []
        for query, expected_id in smoke_queries:
            t0 = time.perf_counter()
            hits = [
                r["recipe_id"]
                for r in conn.execute(
                    "SELECT recipe_id FROM recipes_fts WHERE recipes_fts MATCH ? ORDER BY rank",
                    (query,),
                ).fetchall()
            ]
            elapsed_ms = (time.perf_counter() - t0) * 1000.0
            if expected_id not in hits:
                raise ValueError(
                    f"FTS5 GATE FAILED: query '{query}' expected '{expected_id}', got {hits}"
                )
            if elapsed_ms > 50.0:
                raise ValueError(
                    f"FTS5 LATENCY GATE FAILED: query '{query}' took {elapsed_ms:.2f}ms (> 50ms)"
                )
            fts_results.append({"query": query, "hits": len(hits), "ms": round(elapsed_ms, 3)})

        # Gate 7: Bundle size
        db_size = db_path.stat().st_size
        if db_size > MAX_BUNDLE_BYTES:
            raise ValueError(f"SIZE GATE FAILED: knowledge.db is {db_size} bytes (> 25MB)")

        counts = {
            "recipes": conn.execute("SELECT COUNT(*) FROM recipes").fetchone()[0],
            "recipe_ingredients": conn.execute("SELECT COUNT(*) FROM recipe_ingredients").fetchone()[0],
            "recipe_steps": conn.execute("SELECT COUNT(*) FROM recipe_steps").fetchone()[0],
            "concepts": conn.execute("SELECT COUNT(*) FROM concepts").fetchone()[0],
            "cookware": conn.execute("SELECT COUNT(*) FROM cookware").fetchone()[0],
            "ingredients": conn.execute("SELECT COUNT(*) FROM ingredients").fetchone()[0],
            "substitutions": conn.execute("SELECT COUNT(*) FROM ingredient_substitutions").fetchone()[0],
            "flavor_matrices": conn.execute("SELECT COUNT(*) FROM flavor_matrices").fetchone()[0],
            "troubleshooting_cases": conn.execute("SELECT COUNT(*) FROM troubleshooting_cases").fetchone()[0],
            "learning_tracks": conn.execute("SELECT COUNT(*) FROM learning_tracks").fetchone()[0],
            "skill_nodes": conn.execute("SELECT COUNT(*) FROM skill_nodes").fetchone()[0],
            "attributions": conn.execute("SELECT COUNT(*) FROM meta_attributions").fetchone()[0],
        }
        return {"counts": counts, "fts_smoke": fts_results, "db_size_bytes": db_size}
    finally:
        conn.close()


def export_preview_json(preview_path: Path, built_at: str, content_sha256: str) -> int:
    """Export public/knowledge-preview.json matching src/types/domain.ts interfaces 1:1."""
    ing_map = {ing["id"]: ing for ing in INGREDIENTS}
    attr_map = {a["id"]: a for a in ATTRIBUTIONS}

    recipes_detail: list[dict[str, Any]] = []
    for rec in RECIPES:
        attr = attr_map[rec["attribution_id"]]
        joined_ingredients: list[dict[str, Any]] = []
        for ri in rec["ingredients"]:
            ing = ing_map[ri["ingredient_id"]]
            joined_ingredients.append(
                {
                    "ingredient_id": ri["ingredient_id"],
                    "name": ing["name"],
                    "aliases": ing["aliases"],
                    "kind": ing["kind"],
                    "role": ri["role"],
                    "amount_value": ri["amount_value"],
                    "amount_unit": ri["amount_unit"],
                    "home_measure": ri["home_measure"],
                    "scaling_exponent": ri["scaling_exponent"],
                    "prep_note": ri["prep_note"],
                    "is_optional": bool(ri["is_optional"]),
                    "price_min_cny": ing["price_min_cny"],
                    "price_max_cny": ing["price_max_cny"],
                    "price_unit": ing["price_unit"],
                    "storage_mode": ing["storage_mode"],
                    "shelf_life_days_min": ing["shelf_life_days_min"],
                    "shelf_life_days_max": ing["shelf_life_days_max"],
                    "storage_tips": ing["storage_tips"],
                    "culinary_role": ing["culinary_role"],
                }
            )

        formatted_steps = [
            {
                "id": f"{rec['id']}-step-{s['step_order']}",
                "recipe_id": rec["id"],
                "step_order": s["step_order"],
                "phase": s["phase"],
                "title": s["title"],
                "action_text": s["action_text"],
                "sensory_cue": s["sensory_cue"],
                "why_principle": s["why_principle"],
                "heat_level": s["heat_level"],
                "duration_sec": s["duration_sec"],
                "concept_ids": s["concept_ids"],
                "media_path": s["media_path"],
            }
            for s in rec["steps"]
        ]

        recipes_detail.append(
            {
                "id": rec["id"],
                "title": rec["title"],
                "aliases": rec["aliases"],
                "category": rec["category"],
                "cuisine": rec["cuisine"],
                "difficulty": rec["difficulty"],
                "prep_minutes": rec["prep_minutes"],
                "cook_minutes": rec["cook_minutes"],
                "servings_base": rec["servings_base"],
                "seasons": rec["seasons"],
                "solar_terms": rec["solar_terms"],
                "cost_min_cny": rec["cost_min_cny"],
                "cost_max_cny": rec["cost_max_cny"],
                "cost_tier": rec["cost_tier"],
                "flavor_profile_id": rec["flavor_profile_id"],
                "principle_summary": rec["principle_summary"],
                "cover_media_path": rec["cover_media_path"],
                "video_refs": rec["video_refs"],
                "attribution_source": attr["source_name"],
                "attribution_license": attr["license"],
                "ingredients": joined_ingredients,
                "steps": formatted_steps,
                "bookmark": None,
            }
        )

    joined_substitutions = [
        {
            "id": sub["id"],
            "target_ingredient_id": sub["target_ingredient_id"],
            "target_name": ing_map[sub["target_ingredient_id"]]["name"],
            "substitute_ingredient_id": sub["substitute_ingredient_id"],
            "substitute_name": ing_map[sub["substitute_ingredient_id"]]["name"],
            "ratio_note": sub["ratio_note"],
            "flavor_delta": sub["flavor_delta"],
            "caution_note": sub["caution_note"],
        }
        for sub in SUBSTITUTIONS
    ]

    preview_bundle = {
        "meta": {
            "pack_version": PACK_VERSION,
            "built_at": built_at,
            "schema_version": SCHEMA_VERSION,
            "sha256": content_sha256,
        },
        "attributions": ATTRIBUTIONS,
        "recipes": recipes_detail,
        "ingredients": INGREDIENTS,
        "concepts": CONCEPTS,
        "cookware": COOKWARE,
        "learning_tracks": LEARNING_TRACKS,
        "skill_nodes": SKILL_NODES,
        "substitutions": joined_substitutions,
        "flavor_matrices": FLAVOR_MATRICES,
        "troubleshooting_cases": TROUBLESHOOTING_CASES,
    }

    preview_path.parent.mkdir(parents=True, exist_ok=True)
    serialized = json.dumps(preview_bundle, ensure_ascii=False, indent=2)
    preview_path.write_text(serialized + "\n", encoding="utf-8")
    return preview_path.stat().st_size


def main() -> int:
    built_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    db_path = ROOT_DIR / "data" / "built" / "knowledge.db"
    sha_path = ROOT_DIR / "data" / "built" / "knowledge.db.sha256"
    preview_path = ROOT_DIR / "public" / "knowledge-preview.json"

    print("[1/5] Running license allowlist & skill DAG pre-checks...")
    validate_license_gate()
    validate_dag(SKILL_NODES)

    print("[2/5] Computing deterministic knowledge content SHA-256...")
    content_sha256 = compute_content_sha256()

    print(f"[3/5] Building SQLite database -> {db_path}")
    populate_database(db_path, built_at, content_sha256)

    print("[4/5] Running strict quality gates (FK, coverage, prices, scaling, FTS5)...")
    report = run_quality_gates(db_path)

    file_sha256 = hashlib.sha256(db_path.read_bytes()).hexdigest()
    sha_path.write_text(f"{file_sha256}  knowledge.db\n", encoding="utf-8")

    print(f"[5/5] Exporting browser preview bundle -> {preview_path}")
    preview_size = export_preview_json(preview_path, built_at, content_sha256)

    print("\n=== WokCraft Knowledge ETL Summary ===")
    for k, v in report["counts"].items():
        print(f"  - {k}: {v}")
    print(f"  - knowledge.db size: {report['db_size_bytes']:,} bytes ({report['db_size_bytes'] / 1024:.1f} KB)")
    print(f"  - knowledge-preview.json size: {preview_size:,} bytes ({preview_size / 1024:.1f} KB)")
    print(f"  - content sha256 (meta_info): {content_sha256}")
    print(f"  - file sha256 (knowledge.db): {file_sha256}")
    print("  - FTS5 smoke tests:")
    for item in report["fts_smoke"]:
        print(f"      * '{item['query']}' -> {item['hits']} hit(s) in {item['ms']} ms")
    print("ALL QUALITY GATES PASSED!")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
