import { beforeEach, describe, expect, it } from 'vitest';
import { ipc, scaleIngredientAmount } from '@/services/ipc';

function installMemoryLocalStorage(): Map<string, string> {
  const store = new Map<string, string>();
  const mockStorage: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: mockStorage,
    configurable: true,
    writable: true,
  });
  return store;
}

describe('scaleIngredientAmount nonlinear scaling', () => {
  it('scales main ingredients linearly when exponent is 1.0', () => {
    expect(scaleIngredientAmount(200, 2, 8, 1.0)).toBe(800);
    expect(scaleIngredientAmount(150, 2, 4, 1.0)).toBe(300);
    expect(scaleIngredientAmount(200, 2, 1, 1.0)).toBe(100);
  });

  it('scales salt and sugar gentler than linear at 4x servings to prevent oversalting', () => {
    const baseSaltGrams = 4;
    const baseSugarGrams = 15;

    const linearSalt4x = scaleIngredientAmount(baseSaltGrams, 2, 8, 1.0);
    const nonlinearSalt4x = scaleIngredientAmount(baseSaltGrams, 2, 8, 0.78);

    const linearSugar4x = scaleIngredientAmount(baseSugarGrams, 2, 8, 1.0);
    const nonlinearSugar4x = scaleIngredientAmount(baseSugarGrams, 2, 8, 0.82);

    expect(linearSalt4x).toBe(16);
    expect(nonlinearSalt4x).not.toBeNull();
    expect(nonlinearSalt4x!).toBeGreaterThan(baseSaltGrams);
    expect(nonlinearSalt4x!).toBeLessThan(linearSalt4x!);

    expect(linearSugar4x).toBe(60);
    expect(nonlinearSugar4x).not.toBeNull();
    expect(nonlinearSugar4x!).toBeGreaterThan(baseSugarGrams);
    expect(nonlinearSugar4x!).toBeLessThan(linearSugar4x!);
  });

  it('returns null when base amount is null (e.g. "适量")', () => {
    expect(scaleIngredientAmount(null, 2, 6, 0.8)).toBeNull();
  });

  it('clamps non-positive serving counts safely to at least 1', () => {
    expect(scaleIngredientAmount(100, 0, 2, 1.0)).toBe(200);
    expect(scaleIngredientAmount(100, 2, 0, 1.0)).toBe(50);
  });
});

describe('Settings & BackupBundle zero-secret guarantee', () => {
  let backingStore: Map<string, string>;

  beforeEach(() => {
    backingStore = installMemoryLocalStorage();
  });

  it('default settings contain no plaintext api_key fields and keep MCP writes disabled', async () => {
    const settings = await ipc.getSettings();

    expect(settings.ai_providers.length).toBeGreaterThanOrEqual(4);
    expect(settings.mcp_server.allow_writes).toBe(false);
    expect(settings.mcp_server.http_enabled).toBe(false);
    expect(settings.custom_update_mirror).toBe('');

    for (const provider of settings.ai_providers) {
      const keys = Object.keys(provider);
      expect(keys).not.toContain('api_key');
      expect(keys).not.toContain('secret');
      expect(keys).not.toContain('token');
      expect(typeof provider.has_key).toBe('boolean');
    }
  });

  it('never leaks plaintext API keys into localStorage or exported BackupBundle JSON', async () => {
    const fakeSecret = 'sk-wokcraft-test-secret-do-not-leak-88421';

    await ipc.setProviderKey('openai-compat-default', fakeSecret);

    // Settings should reflect only boolean status flag
    const settings = await ipc.getSettings();
    const openai = settings.ai_providers.find(
      (p) => p.profile_id === 'openai-compat-default',
    );
    expect(openai?.has_key).toBe(true);

    // Raw localStorage must never hold the plaintext key
    const allStoredValues = Array.from(backingStore.values()).join('\n');
    expect(allStoredValues).not.toContain(fakeSecret);

    // Exported BackupBundle JSON must never contain the plaintext key
    const bundle = await ipc.exportBackup();
    const serialized = JSON.stringify(bundle);
    expect(bundle.backup_version).toBe(1);
    expect(bundle.note).toContain('不含任何 API Key 明文');
    expect(serialized).not.toContain(fakeSecret);

    // Deleting key clears boolean flag cleanly
    await ipc.deleteProviderKey('openai-compat-default');
    const afterDelete = await ipc.getSettings();
    const openaiAfter = afterDelete.ai_providers.find(
      (p) => p.profile_id === 'openai-compat-default',
    );
    expect(openaiAfter?.has_key).toBe(false);
  });
});
