use crate::models::{FlavorMatrix, RecipeIngredientItem};

/// Non-linear serving scaler using `scaling_exponent`.
///
/// Main ingredients typically use exponent `1.0` (linear), while seasonings such as
/// salt, soy sauce, sugar, and vinegar use `0.78..=0.85` so doubling servings does
/// not make a dish overly salty or cloying.
pub fn scale_amount(
    base_amount: f64,
    base_servings: i32,
    target_servings: i32,
    scaling_exponent: f64,
) -> f64 {
    let base_s = base_servings.max(1) as f64;
    let target_s = target_servings.max(1) as f64;
    let exp = if scaling_exponent > 0.0 && scaling_exponent.is_finite() {
        scaling_exponent
    } else {
        1.0
    };
    let ratio = target_s / base_s;
    let raw = base_amount * ratio.powf(exp);
    round_culinary_amount(raw)
}

/// Applies non-linear serving scaling across a slice of recipe ingredients in-place.
pub fn scale_recipe_ingredients(
    ingredients: &mut [RecipeIngredientItem],
    base_servings: i32,
    target_servings: i32,
) {
    for item in ingredients {
        item.scaled_amount_value = item
            .amount_value
            .map(|base| scale_amount(base, base_servings, target_servings, item.scaling_exponent));
    }
}

/// Scales a flavor matrix ratio formula for a target serving count.
pub fn scale_flavor_matrix(
    matrix: &FlavorMatrix,
    base_servings: i32,
    target_servings: i32,
) -> Vec<(String, f64, String)> {
    matrix
        .ratio_formula
        .iter()
        .map(|item| {
            let scaled = scale_amount(
                item.base_grams,
                base_servings,
                target_servings,
                item.scaling_exponent,
            );
            let label = if item.ingredient_name.is_empty() {
                item.ingredient_id.clone()
            } else {
                item.ingredient_name.clone()
            };
            (label, scaled, item.unit_hint.clone())
        })
        .collect()
}

fn round_culinary_amount(val: f64) -> f64 {
    if !val.is_finite() || val <= 0.0 {
        return 0.0;
    }
    if val < 10.0 {
        (val * 10.0).round() / 10.0
    } else if val < 100.0 {
        (val * 2.0).round() / 2.0
    } else {
        val.round()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn linear_main_ingredient_doubles_for_double_servings() {
        let scaled = scale_amount(200.0, 2, 4, 1.0);
        assert!((scaled - 400.0).abs() < 1e-6);
    }

    #[test]
    fn nonlinear_seasoning_scales_sublinearly() {
        let scaled_salt = scale_amount(4.0, 2, 4, 0.8);
        assert!(scaled_salt > 4.0);
        assert!(scaled_salt < 8.0);
        // 4 * 2^0.8 = 6.964 -> rounds to 7.0
        assert!((scaled_salt - 7.0).abs() < 1e-6);
    }

    #[test]
    fn same_servings_returns_original() {
        let scaled = scale_amount(15.0, 2, 2, 0.82);
        assert!((scaled - 15.0).abs() < 1e-6);
    }
}
