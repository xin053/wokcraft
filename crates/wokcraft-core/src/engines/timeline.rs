use std::collections::{BTreeMap, HashMap, HashSet};

use crate::db::knowledge::KnowledgeRepo;
use crate::engines::scaler::scale_amount;
use crate::engines::search::ingredient_matches_term;
use crate::error::{AppError, AppResult};
use crate::models::{GroceryListItem, MealTimelinePlan, PantryItem, RecipeDetail, TimelineTask};

struct AggregatedGrocery {
    ingredient_id: String,
    name: String,
    category_group: String,
    unit_totals: BTreeMap<String, f64>,
    qualitative_units: Vec<String>,
    in_pantry: bool,
    est_cost_min_cny: f64,
    est_cost_max_cny: f64,
    used_in_recipes: Vec<String>,
}

/// Schedules multiple recipes in parallel respecting `burner_count` (1..=3),
/// merges scaled ingredients into a grouped grocery list deducting active pantry items,
/// and estimates the total cost range.
pub fn plan_meal_timeline(
    knowledge: &KnowledgeRepo,
    recipe_ids: &[String],
    servings: i32,
    burner_count: u8,
    pantry_items: &[PantryItem],
) -> AppResult<MealTimelinePlan> {
    if recipe_ids.is_empty() {
        return Err(AppError::ValidationFailed {
            field: "recipe_ids".to_string(),
            message: "at least one recipe_id is required".to_string(),
        });
    }

    let clamped_servings = servings.clamp(1, 20);
    let clamped_burners = burner_count.clamp(1, 3);

    let mut details: Vec<RecipeDetail> = Vec::with_capacity(recipe_ids.len());
    for rid in recipe_ids {
        let detail = knowledge
            .get_recipe_detail(rid)?
            .ok_or_else(|| AppError::NotFound {
                entity: "recipe".to_string(),
                id: rid.clone(),
            })?;
        details.push(detail);
    }

    let active_pantry_ids: HashSet<String> = pantry_items
        .iter()
        .filter(|p| p.status == "fresh" || p.status == "expiring")
        .filter_map(|p| p.ingredient_id.clone())
        .collect();
    let active_pantry_names: Vec<String> = pantry_items
        .iter()
        .filter(|p| p.status == "fresh" || p.status == "expiring")
        .map(|p| p.custom_name.trim().to_lowercase())
        .filter(|s| !s.is_empty())
        .collect();

    // 1. Merge & scale grocery list + estimate cost
    let mut grocery_map: HashMap<String, AggregatedGrocery> = HashMap::new();
    let mut est_total_cost_min = 0.0_f64;
    let mut est_total_cost_max = 0.0_f64;

    for detail in &details {
        let serving_ratio =
            (clamped_servings as f64) / (detail.summary.servings_base.max(1) as f64);
        let mut recipe_covered_weight = 0.0_f64;
        let mut recipe_total_weight = 0.0_f64;

        for ing in &detail.ingredients {
            let in_pantry = active_pantry_ids.contains(&ing.ingredient_id)
                || active_pantry_names
                    .iter()
                    .any(|term| ingredient_matches_term(ing, term));

            let weight = match ing.role.as_str() {
                "main" => 3.0,
                "sub" => 1.5,
                _ => 0.5,
            };
            recipe_total_weight += weight;
            if in_pantry {
                recipe_covered_weight += weight;
            }

            let group = match ing.kind.as_str() {
                "main" => "meat_seafood",
                "vegetable" => "veg_mushroom",
                _ => "seasoning_dry",
            };

            let entry = grocery_map
                .entry(ing.ingredient_id.clone())
                .or_insert_with(|| AggregatedGrocery {
                    ingredient_id: ing.ingredient_id.clone(),
                    name: ing.name.clone(),
                    category_group: group.to_string(),
                    unit_totals: BTreeMap::new(),
                    qualitative_units: Vec::new(),
                    in_pantry,
                    est_cost_min_cny: 0.0,
                    est_cost_max_cny: 0.0,
                    used_in_recipes: Vec::new(),
                });

            if in_pantry {
                entry.in_pantry = true;
            }

            if !entry.used_in_recipes.contains(&detail.summary.title) {
                entry.used_in_recipes.push(detail.summary.title.clone());
            }

            if let Some(base_val) = ing.amount_value {
                let scaled = scale_amount(
                    base_val,
                    detail.summary.servings_base,
                    clamped_servings,
                    ing.scaling_exponent,
                );
                *entry
                    .unit_totals
                    .entry(ing.amount_unit.clone())
                    .or_insert(0.0) += scaled;
            } else if !entry.qualitative_units.contains(&ing.amount_unit) {
                entry.qualitative_units.push(ing.amount_unit.clone());
            }

            // Proportional ingredient cost estimate (deducted if already in pantry)
            if !in_pantry {
                let portion_factor = match ing.role.as_str() {
                    "main" => 0.65 * serving_ratio.powf(0.95),
                    "sub" => 0.35 * serving_ratio.powf(0.95),
                    _ => 0.08 * serving_ratio.powf(0.8),
                };
                entry.est_cost_min_cny += ing.price_min_cny * portion_factor;
                entry.est_cost_max_cny += ing.price_max_cny * portion_factor;
            }
        }

        let remaining_ratio = if recipe_total_weight > 0.0 {
            1.0 - (recipe_covered_weight / recipe_total_weight) * 0.75
        } else {
            1.0
        };
        est_total_cost_min += detail.summary.cost_min_cny * serving_ratio * remaining_ratio;
        est_total_cost_max += detail.summary.cost_max_cny * serving_ratio * remaining_ratio;
    }

    let mut grocery_list: Vec<GroceryListItem> = grocery_map
        .into_values()
        .map(|agg| {
            let mut parts: Vec<String> = agg
                .unit_totals
                .iter()
                .map(|(unit, amt)| {
                    if (amt.fract()).abs() < 0.05 {
                        format!("{}{}", amt.round() as i64, unit)
                    } else {
                        format!("{amt:.1}{unit}")
                    }
                })
                .collect();
            for q in agg.qualitative_units {
                if !q.is_empty() {
                    parts.push(q);
                }
            }
            let total_amount_text = if parts.is_empty() {
                "适量".to_string()
            } else {
                parts.join(" + ")
            };
            GroceryListItem {
                ingredient_id: agg.ingredient_id,
                name: agg.name,
                category_group: agg.category_group,
                total_amount_text,
                in_pantry: agg.in_pantry,
                est_cost_min_cny: round1(if agg.in_pantry {
                    0.0
                } else {
                    agg.est_cost_min_cny
                }),
                est_cost_max_cny: round1(if agg.in_pantry {
                    0.0
                } else {
                    agg.est_cost_max_cny
                }),
                used_in_recipes: agg.used_in_recipes,
            }
        })
        .collect();

    grocery_list.sort_by(|a, b| {
        a.in_pantry
            .cmp(&b.in_pantry)
            .then_with(|| group_rank(&a.category_group).cmp(&group_rank(&b.category_group)))
            .then_with(|| a.name.cmp(&b.name))
    });

    // 2. Parallel multi-dish timeline scheduling
    // Order recipes so dishes with long PASSIVE_COOK (soups/stews) prep and hit burners first.
    let mut ordered_details = details;
    ordered_details.sort_by(|a, b| {
        let a_passive = passive_cook_minutes(a);
        let b_passive = passive_cook_minutes(b);
        b_passive
            .cmp(&a_passive)
            .then_with(|| b.summary.cook_minutes.cmp(&a.summary.cook_minutes))
    });

    let mut tasks: Vec<TimelineTask> = Vec::new();
    let mut recipe_ready_at: HashMap<String, i32> = HashMap::new();
    let mut chef_prep_cursor: i32 = 0;

    // Phase A: Schedule PREP sequentially on cutting board & MARINATE passively right after each recipe's PREP
    for detail in &ordered_details {
        let mut cursor = chef_prep_cursor;
        for step in &detail.steps {
            if step.phase == "PREP" {
                let dur = step_duration_min(step.duration_sec, 4);
                let start = cursor;
                let end = start + dur;
                tasks.push(TimelineTask {
                    id: format!("{}-s{}", detail.summary.id, step.step_order),
                    recipe_id: detail.summary.id.clone(),
                    recipe_title: detail.summary.title.clone(),
                    step_order: step.step_order,
                    step_title: step.title.clone(),
                    phase: step.phase.clone(),
                    start_min: start,
                    end_min: end,
                    burner_slot: None,
                    heat_level: step.heat_level.clone(),
                });
                cursor = end;
                chef_prep_cursor = end;
            }
        }

        let mut recipe_end = cursor;
        for step in &detail.steps {
            if step.phase == "MARINATE" {
                let dur = step_duration_min(step.duration_sec, 10);
                let start = recipe_end;
                let end = start + dur;
                tasks.push(TimelineTask {
                    id: format!("{}-s{}", detail.summary.id, step.step_order),
                    recipe_id: detail.summary.id.clone(),
                    recipe_title: detail.summary.title.clone(),
                    step_order: step.step_order,
                    step_title: step.title.clone(),
                    phase: step.phase.clone(),
                    start_min: start,
                    end_min: end,
                    burner_slot: None,
                    heat_level: step.heat_level.clone(),
                });
                recipe_end = end;
            }
        }
        recipe_ready_at.insert(detail.summary.id.clone(), recipe_end);
    }

    // Phase B: Event-driven earliest-start scheduling for stove & finish phases
    // across `clamped_burners`, allowing passive simmers on one burner to overlap
    // with active stir-fries on remaining burners.
    let mut burner_free_at = vec![0_i32; usize::from(clamped_burners)];
    let mut chef_active_free_at = chef_prep_cursor;

    struct RecipeCookQueue<'a> {
        detail: &'a RecipeDetail,
        remaining_steps: Vec<&'a crate::models::RecipeStep>,
        next_idx: usize,
        prev_end: i32,
        assigned_burner: Option<usize>,
    }

    let mut queues: Vec<RecipeCookQueue<'_>> = ordered_details
        .iter()
        .map(|detail| {
            let remaining_steps = detail
                .steps
                .iter()
                .filter(|s| s.phase != "PREP" && s.phase != "MARINATE")
                .collect();
            let prev_end = recipe_ready_at
                .get(&detail.summary.id)
                .copied()
                .unwrap_or(0);
            RecipeCookQueue {
                detail,
                remaining_steps,
                next_idx: 0,
                prev_end,
                assigned_burner: None,
            }
        })
        .collect();

    loop {
        // Choose the next ready step across all recipes with the earliest feasible start time.
        // Tie-break: PASSIVE_COOK first (start long simmers ASAP), then ACTIVE_COOK, then FINISH.
        let mut best_choice: Option<(usize, i32, u8, Option<usize>)> = None;

        for (q_idx, q) in queues.iter().enumerate() {
            let Some(step) = q.remaining_steps.get(q.next_idx) else {
                continue;
            };
            let needs_burner = step.heat_level != "none"
                || step.phase == "PASSIVE_COOK"
                || step.phase == "ACTIVE_COOK";
            let is_passive = step.phase == "PASSIVE_COOK";

            let (candidate_start, candidate_slot) = if needs_burner {
                let slot_idx = if let Some(existing) = q.assigned_burner {
                    existing
                } else {
                    burner_free_at
                        .iter()
                        .enumerate()
                        .min_by_key(|&(_, &free_t)| free_t)
                        .map(|(idx, _)| idx)
                        .unwrap_or(0)
                };
                let burner_avail = burner_free_at[slot_idx];
                let start_t = if is_passive {
                    q.prev_end.max(burner_avail)
                } else {
                    q.prev_end.max(burner_avail).max(chef_active_free_at)
                };
                (start_t, Some(slot_idx))
            } else {
                (q.prev_end.max(chef_active_free_at), None)
            };

            let phase_priority = match step.phase.as_str() {
                "PASSIVE_COOK" => 0,
                "ACTIVE_COOK" => 1,
                _ => 2,
            };

            let is_better = match best_choice {
                None => true,
                Some((_, best_start, best_prio, _)) => {
                    candidate_start < best_start
                        || (candidate_start == best_start && phase_priority < best_prio)
                }
            };
            if is_better {
                best_choice = Some((q_idx, candidate_start, phase_priority, candidate_slot));
            }
        }

        let Some((q_idx, start, _, chosen_slot)) = best_choice else {
            break;
        };

        let q = &mut queues[q_idx];
        let step = q.remaining_steps[q.next_idx];
        q.next_idx += 1;

        let dur = step_duration_min(step.duration_sec, 3);
        let end = start + dur;
        let is_passive = step.phase == "PASSIVE_COOK";

        let burner_slot = if let Some(slot_idx) = chosen_slot {
            q.assigned_burner = Some(slot_idx);
            burner_free_at[slot_idx] = end;
            if !is_passive {
                chef_active_free_at = end;
            }
            Some((slot_idx + 1) as u8)
        } else {
            chef_active_free_at = end;
            None
        };

        q.prev_end = end;
        tasks.push(TimelineTask {
            id: format!("{}-s{}", q.detail.summary.id, step.step_order),
            recipe_id: q.detail.summary.id.clone(),
            recipe_title: q.detail.summary.title.clone(),
            step_order: step.step_order,
            step_title: step.title.clone(),
            phase: step.phase.clone(),
            start_min: start,
            end_min: end,
            burner_slot,
            heat_level: step.heat_level.clone(),
        });
    }

    tasks.sort_by(|a, b| {
        a.start_min
            .cmp(&b.start_min)
            .then_with(|| a.end_min.cmp(&b.end_min))
            .then_with(|| a.step_order.cmp(&b.step_order))
    });

    let total_minutes = tasks.iter().map(|t| t.end_min).max().unwrap_or(0);

    Ok(MealTimelinePlan {
        servings: clamped_servings,
        burner_count: clamped_burners,
        total_minutes,
        est_total_cost_min_cny: round1(est_total_cost_min.max(0.0)),
        est_total_cost_max_cny: round1(est_total_cost_max.max(est_total_cost_min)),
        grocery_list,
        tasks,
    })
}

fn passive_cook_minutes(detail: &RecipeDetail) -> i32 {
    detail
        .steps
        .iter()
        .filter(|s| s.phase == "PASSIVE_COOK")
        .map(|s| step_duration_min(s.duration_sec, 10))
        .sum()
}

fn step_duration_min(duration_sec: Option<i32>, default_min: i32) -> i32 {
    match duration_sec {
        Some(sec) if sec > 0 => ((sec + 59) / 60).max(1),
        _ => default_min,
    }
}

fn group_rank(group: &str) -> u8 {
    match group {
        "meat_seafood" => 1,
        "veg_mushroom" => 2,
        _ => 3,
    }
}

fn round1(v: f64) -> f64 {
    (v * 10.0).round() / 10.0
}
