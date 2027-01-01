import { create } from 'zustand';
import type {
  AppCapabilities,
  AppSettings,
  ThemePreference,
  UserProfile,
} from '@/types/domain';
import { ipc } from '@/services/ipc';

export type NavTab =
  | 'home'
  | 'learn'
  | 'recipes'
  | 'encyclopedia'
  | 'kitchen'
  | 'assistant'
  | 'settings';

interface AppStoreState {
  activeTab: NavTab;
  selectedRecipeId: string | null;
  cookingModeRecipeId: string | null;
  activeConceptId: string | null;
  mealBasketIds: string[];
  assistantContextRecipeId: string | null;
  profile: UserProfile | null;
  settings: AppSettings | null;
  capabilities: AppCapabilities | null;
  bootstrapped: boolean;

  setActiveTab: (tab: NavTab) => void;
  openRecipe: (recipeId: string) => void;
  closeRecipe: () => void;
  enterCookingMode: (recipeId: string) => void;
  exitCookingMode: () => void;
  openConcept: (conceptId: string | null) => void;
  toggleMealBasket: (recipeId: string) => void;
  clearMealBasket: () => void;
  askAssistantAboutRecipe: (recipeId: string) => void;
  setTheme: (theme: ThemePreference) => Promise<void>;
  refreshProfile: () => Promise<void>;
  refreshSettings: () => Promise<void>;
  bootstrap: () => Promise<void>;
}

function applyThemeToDocument(theme: ThemePreference): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (theme === 'system') {
    root.removeAttribute('data-theme');
  } else {
    root.setAttribute('data-theme', theme);
  }
}

export const useAppStore = create<AppStoreState>((set, get) => ({
  activeTab: 'home',
  selectedRecipeId: null,
  cookingModeRecipeId: null,
  activeConceptId: null,
  mealBasketIds: ['home-tomato-egg', 'hot-sour-potato-shreds'],
  assistantContextRecipeId: null,
  profile: null,
  settings: null,
  capabilities: null,
  bootstrapped: false,

  setActiveTab: (tab) => set({ activeTab: tab, selectedRecipeId: null }),
  openRecipe: (recipeId) => set({ activeTab: 'recipes', selectedRecipeId: recipeId }),
  closeRecipe: () => set({ selectedRecipeId: null }),
  enterCookingMode: (recipeId) => set({ cookingModeRecipeId: recipeId }),
  exitCookingMode: () => set({ cookingModeRecipeId: null }),
  openConcept: (conceptId) => set({ activeConceptId: conceptId }),

  toggleMealBasket: (recipeId) =>
    set((state) => {
      const exists = state.mealBasketIds.includes(recipeId);
      return {
        mealBasketIds: exists
          ? state.mealBasketIds.filter((id) => id !== recipeId)
          : [...state.mealBasketIds, recipeId],
      };
    }),
  clearMealBasket: () => set({ mealBasketIds: [] }),

  askAssistantAboutRecipe: (recipeId) =>
    set({ activeTab: 'assistant', assistantContextRecipeId: recipeId }),

  setTheme: async (theme) => {
    applyThemeToDocument(theme);
    const current = get().settings;
    if (current) {
      const updated = await ipc.updateSettings({ ...current, theme });
      set({ settings: updated });
    }
  },

  refreshProfile: async () => {
    const profile = await ipc.getUserProfile();
    set({ profile });
  },

  refreshSettings: async () => {
    const settings = await ipc.getSettings();
    applyThemeToDocument(settings.theme);
    set({ settings });
  },

  bootstrap: async () => {
    const [capabilities, profile, settings] = await Promise.all([
      ipc.getCapabilities(),
      ipc.getUserProfile(),
      ipc.getSettings(),
    ]);
    applyThemeToDocument(settings.theme);
    set({ capabilities, profile, settings, bootstrapped: true });
  },
}));
