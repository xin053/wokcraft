use std::collections::HashMap;

use chrono::{DateTime, Duration, Utc};

use crate::db::knowledge::KnowledgeRepo;
use crate::error::{AppError, AppResult};
use crate::models::{DueReviewItem, FsrsSkillState, RecipeSummary, SkillNode};

/// Computes the next FSRS skill state for a cooking review rating (`1..=4`).
///
/// Ratings:
/// - `1` = Again (翻车 / 需重练) -> lapses + 1, resets to `relearning`, short review interval
/// - `2` = Hard (勉强成功) -> modest stability growth, slight difficulty increase
/// - `3` = Good (稳定掌握) -> standard FSRS stability growth
/// - `4` = Easy (游刃有余) -> accelerated stability growth, lower difficulty
pub fn review_skill(
    prev: Option<&FsrsSkillState>,
    skill_node_id: &str,
    recipe_id: &str,
    rating: u8,
    now: DateTime<Utc>,
) -> AppResult<FsrsSkillState> {
    if !(1..=4).contains(&rating) {
        return Err(AppError::ValidationFailed {
            field: "rating".to_string(),
            message: format!("FSRS rating must be between 1 and 4, got {rating}"),
        });
    }

    let (next_state, next_stability, next_difficulty, reps, lapses, interval_days) = match prev {
        None => init_first_review(rating),
        Some(st) if st.reps == 0 || st.state == "new" => init_first_review(rating),
        Some(st) => {
            let elapsed_days = st
                .last_review_at
                .as_deref()
                .and_then(|ts| DateTime::parse_from_rfc3339(ts).ok())
                .map(|dt| {
                    let secs = (now - dt.with_timezone(&Utc)).num_seconds().max(0);
                    (secs as f64) / 86_400.0
                })
                .unwrap_or(st.stability.max(1.0));

            let s = st.stability.max(0.4);
            let d = st.difficulty.clamp(1.0, 10.0);

            // Retrievability R(t, S) = (1 + t / (9 * S))^-1
            let retrievability = (1.0 + elapsed_days / (9.0 * s)).powf(-1.0);

            // Difficulty update with mean reversion toward 5.0
            let delta_d = -0.65 * (f64::from(rating) - 3.0);
            let next_d = (d + delta_d + 0.05 * (5.0 - d)).clamp(1.0, 10.0);

            match rating {
                1 => {
                    // Lapse: drop stability sharply and enter relearning
                    let new_s = (s * 0.35).max(0.5);
                    (
                        "relearning".to_string(),
                        round2(new_s),
                        round2(next_d),
                        st.reps + 1,
                        st.lapses + 1,
                        1.0,
                    )
                }
                2 => {
                    let gain = 1.0
                        + 0.45
                            * (11.0 - next_d)
                            * s.powf(-0.15)
                            * ((0.6 * (1.0 - retrievability)).exp() - 1.0)
                        + 0.25;
                    let new_s = (s * gain).max(s * 1.15).min(365.0);
                    (
                        "review".to_string(),
                        round2(new_s),
                        round2(next_d),
                        st.reps + 1,
                        st.lapses,
                        new_s.max(1.5),
                    )
                }
                3 => {
                    let gain = 1.0
                        + 0.90
                            * (11.0 - next_d)
                            * s.powf(-0.15)
                            * ((0.8 * (1.0 - retrievability)).exp() - 1.0)
                        + 0.65;
                    let new_s = (s * gain).max(s * 1.5).min(365.0);
                    (
                        "review".to_string(),
                        round2(new_s),
                        round2(next_d),
                        st.reps + 1,
                        st.lapses,
                        new_s.max(2.0),
                    )
                }
                _ => {
                    let gain = 1.0
                        + 1.35
                            * (11.0 - next_d)
                            * s.powf(-0.15)
                            * ((0.9 * (1.0 - retrievability)).exp() - 1.0)
                        + 1.10;
                    let new_s = (s * gain).max(s * 2.1).min(365.0);
                    (
                        "review".to_string(),
                        round2(new_s),
                        round2(next_d),
                        st.reps + 1,
                        st.lapses,
                        new_s.max(4.0),
                    )
                }
            }
        }
    };

    let interval_secs = (interval_days * 86_400.0).round() as i64;
    let due_at = now + Duration::seconds(interval_secs.max(3_600));

    Ok(FsrsSkillState {
        skill_node_id: skill_node_id.to_string(),
        state: next_state,
        stability: next_stability,
        difficulty: next_difficulty,
        reps,
        lapses,
        last_recipe_id: Some(recipe_id.to_string()),
        last_review_at: Some(now.to_rfc3339()),
        due_at: due_at.to_rfc3339(),
    })
}

fn init_first_review(rating: u8) -> (String, f64, f64, i32, i32, f64) {
    match rating {
        1 => ("relearning".to_string(), 0.5, 7.2, 1, 1, 1.0),
        2 => ("learning".to_string(), 1.5, 6.0, 1, 0, 1.5),
        3 => ("review".to_string(), 3.0, 5.0, 1, 0, 3.0),
        _ => ("review".to_string(), 7.0, 3.8, 1, 0, 7.0),
    }
}

/// Selects the next practice recipe for a `SkillNode` implementing "一法通百菜":
/// - On `new` or `relearning` (Again): recommends the canonical teaching dish.
/// - On `review`/`learning` with prior reps: rotates to a variant dish that differs from `last_recipe_id`.
pub fn pick_next_recipe_id(node: &SkillNode, state: &FsrsSkillState) -> (String, bool, String) {
    if state.state == "relearning" {
        return (
            node.canonical_recipe_id.clone(),
            false,
            "上次练习遇到阻力，建议先用代表菜巩固核心技法与感官判断".to_string(),
        );
    }

    if state.reps == 0 || state.state == "new" {
        return (
            node.canonical_recipe_id.clone(),
            false,
            "首次学习该技法，从经典代表菜上手最容易理解原理".to_string(),
        );
    }

    let last = state.last_recipe_id.as_deref();
    // Prefer a variant dish distinct from the last practiced dish
    if let Some(variant_id) = node
        .variant_recipe_ids
        .iter()
        .find(|vid| Some(vid.as_str()) != last)
    {
        return (
            variant_id.clone(),
            true,
            "一法通百菜：换一道同技法变体菜复习，真正把底层手法迁移到新食材".to_string(),
        );
    }

    // If the only variant was just practiced, rotate back to canonical if distinct
    if Some(node.canonical_recipe_id.as_str()) != last {
        return (
            node.canonical_recipe_id.clone(),
            false,
            "轮换回代表菜复盘关键火候与调味细节".to_string(),
        );
    }

    // Fallback to first variant or canonical
    if let Some(first_variant) = node.variant_recipe_ids.first() {
        (
            first_variant.clone(),
            true,
            "一法通百菜：使用同技法变体菜巩固肌肉记忆".to_string(),
        )
    } else {
        (
            node.canonical_recipe_id.clone(),
            false,
            "使用代表菜完成间隔复习".to_string(),
        )
    }
}

/// Builds the list of due FSRS review items (including unstarted skills in the active track
/// and skills due within the next 7 days).
pub fn build_due_reviews(
    knowledge: &KnowledgeRepo,
    states: &[FsrsSkillState],
    track_id: Option<&str>,
    now: DateTime<Utc>,
    horizon_days: i64,
) -> AppResult<Vec<DueReviewItem>> {
    let nodes = knowledge.list_skill_nodes(track_id)?;
    let all_recipes = knowledge.list_all_recipes()?;
    let recipe_map: HashMap<String, RecipeSummary> =
        all_recipes.into_iter().map(|r| (r.id.clone(), r)).collect();
    let state_map: HashMap<&str, &FsrsSkillState> = states
        .iter()
        .map(|s| (s.skill_node_id.as_str(), s))
        .collect();

    let horizon = now + Duration::days(horizon_days.max(0));
    let mut due_items: Vec<(DueReviewItem, DateTime<Utc>, bool)> = Vec::new();

    for node in nodes {
        let Some(canonical) = recipe_map.get(&node.canonical_recipe_id).cloned() else {
            continue;
        };

        let (fsrs_state, due_dt, is_overdue_or_due) = match state_map.get(node.id.as_str()) {
            Some(existing) => {
                let dt = DateTime::parse_from_rfc3339(&existing.due_at)
                    .map(|d| d.with_timezone(&Utc))
                    .unwrap_or(now);
                let due = dt <= horizon;
                ((*existing).clone(), dt, due)
            }
            None => (
                FsrsSkillState {
                    skill_node_id: node.id.clone(),
                    state: "new".to_string(),
                    stability: 0.0,
                    difficulty: 5.0,
                    reps: 0,
                    lapses: 0,
                    last_recipe_id: None,
                    last_review_at: None,
                    due_at: now.to_rfc3339(),
                },
                now,
                true,
            ),
        };

        if !is_overdue_or_due {
            continue;
        }

        let (rec_id, is_variant, reason) = pick_next_recipe_id(&node, &fsrs_state);
        let recommended = recipe_map
            .get(&rec_id)
            .cloned()
            .unwrap_or_else(|| canonical.clone());

        let is_active_review = fsrs_state.reps > 0;
        due_items.push((
            DueReviewItem {
                skill_node: node,
                fsrs_state,
                recommended_recipe: recommended,
                canonical_recipe: canonical,
                is_variant_suggestion: is_variant,
                reason,
            },
            due_dt,
            is_active_review,
        ));
    }

    // Prioritize due existing reviews before brand-new skills, then earliest due date, then skill level
    due_items.sort_by(|a, b| {
        b.2.cmp(&a.2)
            .then_with(|| a.1.cmp(&b.1))
            .then_with(|| a.0.skill_node.level.cmp(&b.0.skill_node.level))
    });

    Ok(due_items.into_iter().map(|(item, _, _)| item).collect())
}

fn round2(v: f64) -> f64 {
    (v * 100.0).round() / 100.0
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_node() -> SkillNode {
        SkillNode {
            id: "skill-stir-fry".to_string(),
            track_id: "home-cook".to_string(),
            name: "旺火滑炒".to_string(),
            level: 2,
            prerequisite_ids: vec![],
            core_concept_ids: vec!["hot-wok-cold-oil".to_string()],
            canonical_recipe_id: "yuxiang-rousi".to_string(),
            variant_recipe_ids: vec!["qingjiao-rousi".to_string(), "gongbao-jiding".to_string()],
        }
    }

    #[test]
    fn fsrs_good_then_easy_increases_stability_and_rotates_variant() {
        let now = Utc::now();
        let node = sample_node();

        let s1 =
            review_skill(None, &node.id, &node.canonical_recipe_id, 3, now).expect("first review");
        assert_eq!(s1.state, "review");
        assert_eq!(s1.reps, 1);
        assert!(s1.stability >= 3.0);

        // Next pick must avoid canonical (last_recipe_id) and pick a variant
        let (next_id, is_variant, _) = pick_next_recipe_id(&node, &s1);
        assert!(is_variant);
        assert_ne!(next_id, node.canonical_recipe_id);
        assert_eq!(next_id, "qingjiao-rousi");

        // Second review on variant with Easy (4) grows stability significantly
        let later = now + Duration::days(3);
        let s2 = review_skill(Some(&s1), &node.id, &next_id, 4, later).expect("second review");
        assert!(s2.stability > s1.stability * 2.0);
        assert_eq!(s2.reps, 2);

        // Third pick avoids qingjiao-rousi and picks gongbao-jiding
        let (third_id, is_variant_2, _) = pick_next_recipe_id(&node, &s2);
        assert!(is_variant_2);
        assert_eq!(third_id, "gongbao-jiding");
    }

    #[test]
    fn fsrs_again_triggers_relearning_and_returns_canonical_dish() {
        let now = Utc::now();
        let node = sample_node();
        let s1 =
            review_skill(None, &node.id, &node.canonical_recipe_id, 3, now).expect("first review");
        let s2 = review_skill(
            Some(&s1),
            &node.id,
            "qingjiao-rousi",
            1,
            now + Duration::days(3),
        )
        .expect("lapse review");

        assert_eq!(s2.state, "relearning");
        assert_eq!(s2.lapses, 1);
        assert!(s2.stability < s1.stability);

        let (rec_id, is_variant, _) = pick_next_recipe_id(&node, &s2);
        assert!(!is_variant);
        assert_eq!(rec_id, node.canonical_recipe_id);
    }
}
