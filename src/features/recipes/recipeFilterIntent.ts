/**
 * Lightweight in-memory handoff between HomeView (pantry expiring reminder)
 * and RecipesView (multi-ingredient reverse lookup), keeping feature state
 * decoupled without modifying global store files.
 */

let pendingIngredientFilter: string | null = null;

export function setPendingRecipeIngredientFilter(ingredientName: string): void {
  const trimmed = ingredientName.trim();
  pendingIngredientFilter = trimmed.length > 0 ? trimmed : null;
}

export function consumePendingRecipeIngredientFilter(): string | null {
  const value = pendingIngredientFilter;
  pendingIngredientFilter = null;
  return value;
}
