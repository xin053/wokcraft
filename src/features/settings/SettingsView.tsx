import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import {
  Check,
  Copy,
  Database,
  Download,
  Flame,
  KeyRound,
  Layers,
  Monitor,
  Moon,
  Plus,
  Plug,
  Server,
  ShieldCheck,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  AiProviderProfile,
  AppSettings,
  BackupBundle,
  ExternalMcpServerConfig,
  ThemePreference,
} from '@/types/domain';
import { ipc } from '@/services/ipc';
import { useAppStore } from '@/store/useAppStore';
import { ImeSafeInput } from '@/components/ui';

const THEME_OPTIONS: ReadonlyArray<{
  value: ThemePreference;
  label: string;
  desc: string;
  icon: typeof Monitor;
}> = [
  { value: 'system', label: '跟随系统', desc: '自动适配系统明暗', icon: Monitor },
  { value: 'light', label: '暖瓷亮色', desc: '日间清爽耐看', icon: Sun },
  { value: 'dark', label: '铁锅暗色', desc: '夜间/灶台护眼', icon: Moon },
];

function isValidBackupBundle(data: unknown): data is BackupBundle {
  if (typeof data !== 'object' || data === null) return false;
  const candidate = data as Record<string, unknown>;
  return (
    typeof candidate.backup_version === 'number' &&
    typeof candidate.profile === 'object' &&
    candidate.profile !== null &&
    typeof candidate.settings === 'object' &&
    candidate.settings !== null &&
    Array.isArray(candidate.bookmarks) &&
    Array.isArray(candidate.fsrs_states) &&
    Array.isArray(candidate.cooking_logs) &&
    Array.isArray(candidate.pantry_items)
  );
}

export function SettingsView() {
  const settings = useAppStore((s) => s.settings);
  const capabilities = useAppStore((s) => s.capabilities);
  const setTheme = useAppStore((s) => s.setTheme);
  const refreshSettings = useAppStore((s) => s.refreshSettings);
  const refreshProfile = useAppStore((s) => s.refreshProfile);

  const [draft, setDraft] = useState<AppSettings | null>(settings);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Write-only API key inputs (cleared immediately after saving to OS Keyring)
  const [keyDrafts, setKeyDrafts] = useState<Record<string, string>>({});
  const [copiedMcp, setCopiedMcp] = useState(false);

  // Add external MCP server form state
  const [mcpName, setMcpName] = useState('');
  const [mcpTransport, setMcpTransport] = useState<'stdio' | 'streamable_http'>('stdio');
  const [mcpCommand, setMcpCommand] = useState('');
  const [mcpArgsText, setMcpArgsText] = useState('');
  const [mcpUrl, setMcpUrl] = useState('');

  const importInputRef = useRef<HTMLInputElement>(null);
  const mirrorInputId = useId();
  const mcpPortId = useId();
  const extNameId = useId();
  const extTransportId = useId();
  const extCommandId = useId();
  const extArgsId = useId();
  const extUrlId = useId();

  useEffect(() => {
    if (settings) {
      setDraft(settings);
    }
  }, [settings]);

  const showToast = (msg: string) => {
    setErrorMessage(null);
    setStatusMessage(msg);
  };

  const showError = (msg: string) => {
    setStatusMessage(null);
    setErrorMessage(msg);
  };

  const persistSettings = async (next: AppSettings, toast?: string) => {
    setDraft(next);
    await ipc.updateSettings(next);
    await refreshSettings();
    if (toast) showToast(toast);
  };

  const mcpStdioSnippet = useMemo(() => {
    const allowWrites = draft?.mcp_server.allow_writes ?? false;
    return JSON.stringify(
      {
        mcpServers: {
          wokcraft: {
            command: 'wokcraft-mcp',
            args: allowWrites ? ['--stdio', '--allow-writes'] : ['--stdio'],
          },
        },
      },
      null,
      2,
    );
  }, [draft?.mcp_server.allow_writes]);

  const handleCopyMcpSnippet = async () => {
    try {
      await navigator.clipboard.writeText(mcpStdioSnippet);
      setCopiedMcp(true);
      setTimeout(() => setCopiedMcp(false), 2000);
    } catch {
      showError('当前浏览器环境限制剪贴板写入，请手动选中复制 JSON。');
    }
  };

  const updateProviderField = (
    profileId: string,
    patch: Partial<AiProviderProfile>,
  ) => {
    if (!draft) return;
    const next: AppSettings = {
      ...draft,
      ai_providers: draft.ai_providers.map((p) =>
        p.profile_id === profileId ? { ...p, ...patch } : p,
      ),
    };
    setDraft(next);
  };

  const handleActivateProvider = async (profileId: string) => {
    if (!draft) return;
    const next: AppSettings = {
      ...draft,
      ai_providers: draft.ai_providers.map((p) => ({
        ...p,
        is_active: p.profile_id === profileId,
      })),
    };
    await persistSettings(next, '已切换当前激活的 AI 模型配置');
  };

  const handleSaveProviderMeta = async (profileId: string) => {
    if (!draft) return;
    await persistSettings(draft, `已保存模型配置（${profileId}）`);
  };

  const handleSaveProviderKey = async (profileId: string) => {
    const rawKey = (keyDrafts[profileId] ?? '').trim();
    if (!rawKey) return;
    await ipc.setProviderKey(profileId, rawKey);
    // Immediately clear write-only input from memory
    setKeyDrafts((prev) => ({ ...prev, [profileId]: '' }));
    await refreshSettings();
    showToast('API Key 已安全写入系统钥匙串（本地 JSON 与前端状态均不保存明文）。');
  };

  const handleDeleteProviderKey = async (profileId: string) => {
    await ipc.deleteProviderKey(profileId);
    await refreshSettings();
    showToast('已从系统钥匙串移除该模型的 API Key。');
  };

  const handleAddExternalMcp = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!draft) return;
    const trimmedName = mcpName.trim();
    if (!trimmedName) return;

    const newServer: ExternalMcpServerConfig =
      mcpTransport === 'stdio'
        ? {
            id: `mcp-${Date.now()}`,
            name: trimmedName,
            transport: 'stdio',
            command: mcpCommand.trim(),
            args: mcpArgsText
              .trim()
              .split(/\s+/)
              .filter(Boolean),
            enabled: true,
          }
        : {
            id: `mcp-${Date.now()}`,
            name: trimmedName,
            transport: 'streamable_http',
            url: mcpUrl.trim(),
            enabled: true,
          };

    const next: AppSettings = {
      ...draft,
      external_mcp_servers: [...draft.external_mcp_servers, newServer],
    };
    await persistSettings(next, `已添加外部 MCP Server：${trimmedName}`);
    setMcpName('');
    setMcpCommand('');
    setMcpArgsText('');
    setMcpUrl('');
  };

  const handleToggleExternalMcp = async (id: string) => {
    if (!draft) return;
    const next: AppSettings = {
      ...draft,
      external_mcp_servers: draft.external_mcp_servers.map((srv) =>
        srv.id === id ? { ...srv, enabled: !srv.enabled } : srv,
      ),
    };
    await persistSettings(next);
  };

  const handleRemoveExternalMcp = async (id: string) => {
    if (!draft) return;
    const next: AppSettings = {
      ...draft,
      external_mcp_servers: draft.external_mcp_servers.filter((srv) => srv.id !== id),
    };
    await persistSettings(next, '已移除外部 MCP Server');
  };

  const handleExportBackup = async () => {
    try {
      const bundle = await ipc.exportBackup();
      const json = JSON.stringify(bundle, null, 2);
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const dateStamp = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `wokcraft-${dateStamp}.wokcraft-backup.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('已导出用户数据备份（.wokcraft-backup.json，不含任何 API Key 明文）。');
    } catch (err: unknown) {
      showError(err instanceof Error ? err.message : '导出备份失败');
    }
  };

  const handleImportBackup = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed: unknown = JSON.parse(text);
      if (!isValidBackupBundle(parsed)) {
        showError('备份文件格式不正确，请选择有效的 WokCraft JSON 备份文件。');
        return;
      }
      await ipc.importBackup(parsed);
      await Promise.all([refreshProfile(), refreshSettings()]);
      showToast(
        `已成功恢复备份（导出于 ${parsed.exported_at}，含 ${parsed.cooking_logs.length} 条复盘、${parsed.pantry_items.length} 项库存）。`,
      );
    } catch (err: unknown) {
      showError(err instanceof Error ? err.message : '导入备份失败，请确认文件内容为有效 JSON。');
    } finally {
      if (importInputRef.current) {
        importInputRef.current.value = '';
      }
    }
  };

  if (!draft) {
    return (
      <div className="mx-auto max-w-4xl space-y-4">
        <div className="h-32 animate-pulse rounded-2xl bg-stone-100 dark:bg-stone-900" />
        <div className="h-64 animate-pulse rounded-2xl bg-stone-100 dark:bg-stone-900" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-10">
      <header>
        <p className="text-xs font-semibold tracking-wider text-orange-600 uppercase dark:text-orange-400">
          离线优先 · 零服务端 · 密钥隔离
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
          应用设置与数据管理
        </h1>
        <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
          管理外观与灶具偏好、BYOK AI 模型钥匙串密钥、双向 MCP 协议以及用户数据一键备份。
        </p>
      </header>

      {statusMessage ? (
        <div
          role="status"
          className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200"
        >
          {statusMessage}
        </div>
      ) : null}

      {errorMessage ? (
        <div
          role="alert"
          className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-xs font-medium text-red-900 dark:border-red-800 dark:bg-red-950/60 dark:text-red-200"
        >
          {errorMessage}
        </div>
      ) : null}

      {/* SECTION 1: APPEARANCE & KITCHEN PREFERENCES */}
      <section className="wok-card space-y-5 p-5">
        <div className="flex items-center gap-2">
          <Flame className="h-5 w-5 text-orange-600 dark:text-orange-400" aria-hidden="true" />
          <h2 className="text-base font-bold text-stone-900 dark:text-stone-100">
            外观与厨房偏好
          </h2>
        </div>

        {/* Theme Switcher */}
        <div className="space-y-2">
          <div className="text-xs font-semibold text-stone-600 dark:text-stone-300">
            主题模式
          </div>
          <div className="grid gap-2.5 sm:grid-cols-3" role="group" aria-label="主题模式切换">
            {THEME_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const active = draft.theme === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setDraft({ ...draft, theme: opt.value });
                    void setTheme(opt.value);
                  }}
                  className={[
                    'flex items-center gap-3 rounded-xl border p-3 text-left transition-colors',
                    active
                      ? 'border-orange-600 bg-orange-50/80 dark:border-orange-500 dark:bg-orange-950/45'
                      : 'border-stone-200 bg-white hover:border-orange-300 dark:border-stone-800 dark:bg-stone-900',
                  ].join(' ')}
                >
                  <Icon
                    className={[
                      'h-4 w-4 shrink-0',
                      active
                        ? 'text-orange-600 dark:text-orange-400'
                        : 'text-stone-500 dark:text-stone-400',
                    ].join(' ')}
                    aria-hidden="true"
                  />
                  <div>
                    <div className="text-xs font-bold text-stone-900 dark:text-stone-100">
                      {opt.label}
                    </div>
                    <div className="text-[11px] text-stone-500 dark:text-stone-400">
                      {opt.desc}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Burner count & auto-update */}
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <div className="text-xs font-semibold text-stone-600 dark:text-stone-300">
              默认灶眼数量（用于多菜并行排程）
            </div>
            <div className="grid grid-cols-3 gap-2" role="group" aria-label="默认灶眼数量">
              {([1, 2, 3] as const).map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={draft.burner_count === n}
                  onClick={() =>
                    void persistSettings(
                      { ...draft, burner_count: n },
                      `已将默认灶眼数设为 ${n} 眼灶`,
                    )
                  }
                  className={[
                    'rounded-xl border py-2 text-xs font-semibold tabular-nums transition-colors',
                    draft.burner_count === n
                      ? 'border-orange-600 bg-orange-600 text-white dark:border-orange-500 dark:bg-orange-500 dark:text-stone-950'
                      : 'border-stone-200 bg-stone-50 text-stone-700 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200',
                  ].join(' ')}
                >
                  {n} 眼灶
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-stone-200/80 bg-[#faf5ec]/70 p-3.5 dark:border-stone-800 dark:bg-stone-950/50">
            <label className="flex cursor-pointer items-start justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-stone-900 dark:text-stone-100">
                  启动时自动检查新版本
                </div>
                <p className="mt-0.5 text-[11px] text-stone-500 dark:text-stone-400">
                  仅从公开 GitHub Release 检查签名更新，绝不上传任何用户数据。
                </p>
              </div>
              <input
                type="checkbox"
                checked={draft.auto_check_updates}
                onChange={(e) =>
                  void persistSettings(
                    { ...draft, auto_check_updates: e.target.checked },
                    e.target.checked ? '已开启自动更新检查' : '已关闭自动更新检查',
                  )
                }
                className="mt-1 h-4 w-4 accent-orange-600"
              />
            </label>
          </div>
        </div>

        {/* User-configured optional mirror URL */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void persistSettings(draft, '已保存自定义更新镜像地址');
          }}
          className="space-y-1.5"
        >
          <label
            htmlFor={mirrorInputId}
            className="block text-xs font-semibold text-stone-600 dark:text-stone-300"
          >
            可选自定义更新镜像 URL（留空使用默认官方 Release，源码不硬编码私有域名）
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <ImeSafeInput
              id={mirrorInputId}
              type="url"
              value={draft.custom_update_mirror}
              onChange={(val) => setDraft({ ...draft, custom_update_mirror: val })}
              submitOnEnter={false}
              placeholder="例如 https://your-mirror.example.com/latest.json（可留空）"
              className="flex-1"
            />
            <button type="submit" className="wok-btn-secondary px-4 py-2 text-xs">
              保存地址
            </button>
          </div>
        </form>
      </section>

      {/* SECTION 2: BYOK AI PROVIDERS (OS KEYRING) */}
      <section className="wok-card space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <KeyRound className="h-5 w-5 text-orange-600 dark:text-orange-400" aria-hidden="true" />
            <div>
              <h2 className="text-base font-bold text-stone-900 dark:text-stone-100">
                BYOK AI 模型配置（系统钥匙串安全存储）
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                API Key 为「只写不回显」模式，桌面端由 Rust 直接存入 OS Keyring，绝不落盘至 settings.json 或备份文件。
              </p>
            </div>
          </div>
        </div>

        <div className="space-y-3">
          {draft.ai_providers.map((provider) => {
            const isOllama = provider.provider_type === 'ollama';
            const keyInputValue = keyDrafts[provider.profile_id] ?? '';
            return (
              <div
                key={provider.profile_id}
                className={[
                  'rounded-2xl border p-4 transition-colors',
                  provider.is_active
                    ? 'border-orange-400 bg-orange-50/40 dark:border-orange-600/80 dark:bg-orange-950/20'
                    : 'border-stone-200/90 bg-white/80 dark:border-stone-800 dark:bg-stone-950/40',
                ].join(' ')}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100">
                      {provider.display_name}
                    </h3>
                    <span className="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-[11px] text-stone-600 dark:bg-stone-800 dark:text-stone-300">
                      {provider.provider_type}
                    </span>
                    {isOllama ? (
                      <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                        本地免密钥
                      </span>
                    ) : provider.has_key ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                        <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                        已存入系统钥匙串
                      </span>
                    ) : (
                      <span className="rounded-full bg-stone-200/80 px-2.5 py-0.5 text-[11px] font-medium text-stone-600 dark:bg-stone-800 dark:text-stone-400">
                        未配置密钥
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleActivateProvider(provider.profile_id)}
                    disabled={provider.is_active}
                    className={[
                      'rounded-xl px-3 py-1 text-xs font-semibold transition-colors',
                      provider.is_active
                        ? 'bg-orange-600 text-white dark:bg-orange-500 dark:text-stone-950'
                        : 'wok-btn-secondary',
                    ].join(' ')}
                  >
                    {provider.is_active ? '当前使用中' : '设为默认模型'}
                  </button>
                </div>

                {/* Base URL & Model ID */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleSaveProviderMeta(provider.profile_id);
                  }}
                  className="mt-3 grid gap-2.5 sm:grid-cols-12"
                >
                  <div className="sm:col-span-6">
                    <label
                      htmlFor={`url-${provider.profile_id}`}
                      className="mb-1 block text-[11px] font-medium text-stone-500 dark:text-stone-400"
                    >
                      Base URL
                    </label>
                    <input
                      id={`url-${provider.profile_id}`}
                      type="url"
                      value={provider.base_url}
                      onChange={(e) =>
                        updateProviderField(provider.profile_id, {
                          base_url: e.target.value,
                        })
                      }
                      className="w-full rounded-xl border border-stone-300/90 bg-white px-3 py-1.5 font-mono text-xs text-stone-900 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
                    />
                  </div>

                  <div className="sm:col-span-4">
                    <label
                      htmlFor={`model-${provider.profile_id}`}
                      className="mb-1 block text-[11px] font-medium text-stone-500 dark:text-stone-400"
                    >
                      Model ID
                    </label>
                    <input
                      id={`model-${provider.profile_id}`}
                      type="text"
                      value={provider.model_id}
                      onChange={(e) =>
                        updateProviderField(provider.profile_id, {
                          model_id: e.target.value,
                        })
                      }
                      className="w-full rounded-xl border border-stone-300/90 bg-white px-3 py-1.5 font-mono text-xs text-stone-900 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
                    />
                  </div>

                  <div className="flex items-end sm:col-span-2">
                    <button
                      type="submit"
                      className="wok-btn-secondary w-full py-1.5 text-xs"
                    >
                      保存参数
                    </button>
                  </div>
                </form>

                {/* Write-only API Key input */}
                {!isOllama ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleSaveProviderKey(provider.profile_id);
                    }}
                    className="mt-3 flex flex-col gap-2 border-t border-stone-200/70 pt-3 sm:flex-row sm:items-end dark:border-stone-800"
                  >
                    <div className="flex-1">
                      <label
                        htmlFor={`key-${provider.profile_id}`}
                        className="mb-1 block text-[11px] font-medium text-stone-500 dark:text-stone-400"
                      >
                        API Key（只写不回显，保存后立即从界面内存清除）
                      </label>
                      <input
                        id={`key-${provider.profile_id}`}
                        type="password"
                        autoComplete="off"
                        value={keyInputValue}
                        onChange={(e) =>
                          setKeyDrafts((prev) => ({
                            ...prev,
                            [provider.profile_id]: e.target.value,
                          }))
                        }
                        placeholder={
                          provider.has_key
                            ? '已安全存入钥匙串，输入新 Key 可覆盖更新...'
                            : '粘贴你的 API Key...'
                        }
                        className="w-full rounded-xl border border-stone-300/90 bg-white px-3 py-1.5 text-xs text-stone-900 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
                      />
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="submit"
                        disabled={!keyInputValue.trim()}
                        className="wok-btn-primary px-3.5 py-1.5 text-xs disabled:opacity-50"
                      >
                        写入钥匙串
                      </button>
                      {provider.has_key ? (
                        <button
                          type="button"
                          onClick={() => void handleDeleteProviderKey(provider.profile_id)}
                          className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>移除密钥</span>
                        </button>
                      ) : null}
                    </div>
                  </form>
                ) : null}
              </div>
            );
          })}
        </div>
      </section>

      {/* SECTION 3: BIDIRECTIONAL MCP CONFIGURATION */}
      <section className="wok-card space-y-5 p-5">
        <div className="flex items-center gap-2">
          <Server className="h-5 w-5 text-orange-600 dark:text-orange-400" aria-hidden="true" />
          <div>
            <h2 className="text-base font-bold text-stone-900 dark:text-stone-100">
              双向 MCP 协议配置（基于官方 rmcp）
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              既可将本地菜谱库作为 MCP Server 暴露给外部 Agent，也可作为 MCP Client 接入第三方工具。
            </p>
          </div>
        </div>

        {/* Local MCP Server */}
        <div className="space-y-3 rounded-2xl border border-stone-200/80 bg-[#faf5ec]/75 p-4 dark:border-stone-800 dark:bg-stone-950/50">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100">
                本地 MCP Server（Claude Desktop / Cursor / Antigravity 接入配置）
              </h3>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                默认仅通过本地 <code className="font-mono">stdio</code> 传输运行，无网络暴露面。
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleCopyMcpSnippet()}
              className="wok-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
            >
              {copiedMcp ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                  <span>已复制 JSON</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>复制 stdio 配置</span>
                </>
              )}
            </button>
          </div>

          <pre className="overflow-x-auto rounded-xl border border-stone-200/80 bg-stone-900 p-3.5 font-mono text-xs text-stone-100 dark:border-stone-700">
            <code>{mcpStdioSnippet}</code>
          </pre>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex cursor-pointer items-start justify-between gap-3 rounded-xl border border-stone-200/80 bg-white p-3 dark:border-stone-800 dark:bg-stone-900">
              <div>
                <div className="text-xs font-bold text-stone-900 dark:text-stone-100">
                  允许外部 Agent 写入用户数据（默认关闭）
                </div>
                <p className="mt-0.5 text-[11px] text-stone-500 dark:text-stone-400">
                  开启后允许通过 MCP 增删冰箱库存与提交做菜复盘记录；关闭时仅提供只读查询。
                </p>
              </div>
              <input
                type="checkbox"
                checked={draft.mcp_server.allow_writes}
                onChange={(e) =>
                  void persistSettings(
                    {
                      ...draft,
                      mcp_server: {
                        ...draft.mcp_server,
                        allow_writes: e.target.checked,
                      },
                    },
                    e.target.checked ? '已允许 MCP 写入权限' : '已切换为 MCP 只读模式',
                  )
                }
                className="mt-1 h-4 w-4 accent-orange-600"
              />
            </label>

            <div className="space-y-2 rounded-xl border border-stone-200/80 bg-white p-3 dark:border-stone-800 dark:bg-stone-900">
              <label className="flex cursor-pointer items-start justify-between gap-3">
                <div>
                  <div className="text-xs font-bold text-stone-900 dark:text-stone-100">
                    启用本地 Streamable HTTP（127.0.0.1 显式开关）
                  </div>
                  <p className="mt-0.5 text-[11px] text-stone-500 dark:text-stone-400">
                    仅绑定本机回环 <code className="font-mono">127.0.0.1</code> 并强制校验随机 Bearer Token，绝不监听公网。
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={draft.mcp_server.http_enabled}
                  onChange={(e) =>
                    void persistSettings({
                      ...draft,
                      mcp_server: {
                        ...draft.mcp_server,
                        http_enabled: e.target.checked,
                      },
                    })
                  }
                  className="mt-1 h-4 w-4 accent-orange-600"
                />
              </label>

              {draft.mcp_server.http_enabled ? (
                <div className="flex items-center gap-2 pt-1">
                  <label
                    htmlFor={mcpPortId}
                    className="text-xs font-medium text-stone-600 dark:text-stone-300"
                  >
                    监听端口：
                  </label>
                  <input
                    id={mcpPortId}
                    type="number"
                    min={1024}
                    max={65535}
                    value={draft.mcp_server.http_port}
                    onChange={(e) => {
                      const port = Math.max(
                        1024,
                        Math.min(65535, Number(e.target.value) || 39481),
                      );
                      setDraft({
                        ...draft,
                        mcp_server: { ...draft.mcp_server, http_port: port },
                      });
                    }}
                    onBlur={() => void persistSettings(draft, '已保存本地 MCP HTTP 端口')}
                    className="w-24 rounded-lg border border-stone-300 bg-white px-2.5 py-1 font-mono text-xs tabular-nums dark:border-stone-700 dark:bg-stone-950"
                  />
                  <span className="font-mono text-[11px] text-stone-500">
                    http://127.0.0.1:{draft.mcp_server.http_port}/mcp
                  </span>
                </div>
              ) : null}
            </div>
          </div>
        </div>

        {/* External MCP Client Servers */}
        <div className="space-y-3">
          <div className="flex items-center gap-1.5">
            <Plug className="h-4 w-4 text-orange-600 dark:text-orange-400" aria-hidden="true" />
            <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100">
              外部 MCP Client 服务列表（{draft.external_mcp_servers.length}）
            </h3>
          </div>

          {draft.external_mcp_servers.length > 0 ? (
            <ul className="space-y-2">
              {draft.external_mcp_servers.map((srv) => (
                <li
                  key={srv.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200/80 bg-white px-3.5 py-2.5 text-xs dark:border-stone-800 dark:bg-stone-950/50"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-stone-900 dark:text-stone-100">
                        {srv.name}
                      </span>
                      <span className="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-[10px] text-stone-600 dark:bg-stone-800 dark:text-stone-300">
                        {srv.transport}
                      </span>
                    </div>
                    <div className="mt-0.5 truncate font-mono text-[11px] text-stone-500 dark:text-stone-400">
                      {srv.transport === 'stdio'
                        ? `${srv.command ?? ''} ${(srv.args ?? []).join(' ')}`
                        : srv.url ?? ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs">
                      <input
                        type="checkbox"
                        checked={srv.enabled}
                        onChange={() => void handleToggleExternalMcp(srv.id)}
                        className="h-4 w-4 accent-orange-600"
                      />
                      <span>{srv.enabled ? '启用' : '停用'}</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => void handleRemoveExternalMcp(srv.id)}
                      aria-label={`删除 ${srv.name}`}
                      className="rounded-lg p-1.5 text-stone-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/50"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-stone-500 dark:text-stone-400">
              尚未添加外部 MCP Server。你可以在下方添加一个本地 stdio 或远程 Streamable HTTP 工具服务。
            </p>
          )}

          <form
            onSubmit={handleAddExternalMcp}
            className="grid gap-2.5 rounded-xl border border-dashed border-stone-300 p-3.5 sm:grid-cols-12 dark:border-stone-700"
          >
            <div className="sm:col-span-3">
              <label
                htmlFor={extNameId}
                className="mb-1 block text-[11px] font-medium text-stone-500 dark:text-stone-400"
              >
                服务名称 *
              </label>
              <ImeSafeInput
                id={extNameId}
                value={mcpName}
                onChange={setMcpName}
                submitOnEnter={false}
                placeholder="例如：营养计算器"
              />
            </div>

            <div className="sm:col-span-3">
              <label
                htmlFor={extTransportId}
                className="mb-1 block text-[11px] font-medium text-stone-500 dark:text-stone-400"
              >
                传输协议
              </label>
              <select
                id={extTransportId}
                value={mcpTransport}
                onChange={(e) =>
                  setMcpTransport(e.target.value as 'stdio' | 'streamable_http')
                }
                className="w-full rounded-xl border border-stone-300/90 bg-white px-3 py-2 text-sm text-stone-900 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
              >
                <option value="stdio">stdio（本地子进程）</option>
                <option value="streamable_http">streamable_http</option>
              </select>
            </div>

            {mcpTransport === 'stdio' ? (
              <>
                <div className="sm:col-span-2">
                  <label
                    htmlFor={extCommandId}
                    className="mb-1 block text-[11px] font-medium text-stone-500 dark:text-stone-400"
                  >
                    可执行命令 *
                  </label>
                  <input
                    id={extCommandId}
                    type="text"
                    value={mcpCommand}
                    onChange={(e) => setMcpCommand(e.target.value)}
                    placeholder="npx / uvx"
                    className="w-full rounded-xl border border-stone-300/90 bg-white px-3 py-2 font-mono text-xs dark:border-stone-700 dark:bg-stone-900"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label
                    htmlFor={extArgsId}
                    className="mb-1 block text-[11px] font-medium text-stone-500 dark:text-stone-400"
                  >
                    参数（空格分隔）
                  </label>
                  <input
                    id={extArgsId}
                    type="text"
                    value={mcpArgsText}
                    onChange={(e) => setMcpArgsText(e.target.value)}
                    placeholder="-y @pkg/mcp"
                    className="w-full rounded-xl border border-stone-300/90 bg-white px-3 py-2 font-mono text-xs dark:border-stone-700 dark:bg-stone-900"
                  />
                </div>
              </>
            ) : (
              <div className="sm:col-span-4">
                <label
                  htmlFor={extUrlId}
                  className="mb-1 block text-[11px] font-medium text-stone-500 dark:text-stone-400"
                >
                  Endpoint URL *
                </label>
                <input
                  id={extUrlId}
                  type="url"
                  value={mcpUrl}
                  onChange={(e) => setMcpUrl(e.target.value)}
                  placeholder="http://127.0.0.1:8080/mcp"
                  className="w-full rounded-xl border border-stone-300/90 bg-white px-3 py-2 font-mono text-xs dark:border-stone-700 dark:bg-stone-900"
                />
              </div>
            )}

            <div className="flex items-end sm:col-span-2">
              <button
                type="submit"
                disabled={
                  !mcpName.trim() ||
                  (mcpTransport === 'stdio' ? !mcpCommand.trim() : !mcpUrl.trim())
                }
                className="wok-btn-primary inline-flex w-full items-center justify-center gap-1 py-2 text-xs disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>添加</span>
              </button>
            </div>
          </form>
        </div>
      </section>

      {/* SECTION 4: DATA SAFETY, VERSION & ONE-CLICK BACKUP */}
      <section className="wok-card space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Database className="h-5 w-5 text-orange-600 dark:text-orange-400" aria-hidden="true" />
            <div>
              <h2 className="text-base font-bold text-stone-900 dark:text-stone-100">
                数据安全、版本信息与一键备份
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                三层物理存储隔离设计，应用升级或更新知识包绝不覆盖你的复盘、进度、收藏与库存。
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 text-xs tabular-nums">
            <span className="rounded-full bg-stone-100 px-2.5 py-1 font-semibold text-stone-700 dark:bg-stone-800 dark:text-stone-200">
              应用版本 v{capabilities?.app_version ?? '0.1.0'}
            </span>
            <span className="rounded-full bg-orange-100 px-2.5 py-1 font-semibold text-orange-800 dark:bg-orange-950 dark:text-orange-200">
              知识包 {capabilities?.knowledge_pack_version ?? 'local'}
            </span>
          </div>
        </div>

        {/* 3-Layer Zero-Overwrite Guarantee */}
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-stone-200/80 bg-[#faf5ec]/70 p-3.5 text-xs dark:border-stone-800 dark:bg-stone-950/50">
            <div className="flex items-center gap-1.5 font-bold text-stone-900 dark:text-stone-100">
              <Layers className="h-4 w-4 text-orange-600 dark:text-orange-400" aria-hidden="true" />
              <span>1. 应用二进制层</span>
            </div>
            <p className="mt-1 leading-relaxed text-stone-600 dark:text-stone-400">
              由安装器与 Tauri Updater 独立升级，仅替换程序本体。
            </p>
          </div>
          <div className="rounded-xl border border-stone-200/80 bg-[#faf5ec]/70 p-3.5 text-xs dark:border-stone-800 dark:bg-stone-950/50">
            <div className="flex items-center gap-1.5 font-bold text-stone-900 dark:text-stone-100">
              <Database className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              <span>2. 只读知识库层</span>
            </div>
            <p className="mt-1 leading-relaxed text-stone-600 dark:text-stone-400">
              <code className="font-mono">knowledge.db</code> 以只读模式挂载，版本化替换菜谱、原理与图解。
            </p>
          </div>
          <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/60 p-3.5 text-xs dark:border-emerald-900/70 dark:bg-emerald-950/30">
            <div className="flex items-center gap-1.5 font-bold text-emerald-900 dark:text-emerald-200">
              <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              <span>3. 用户数据与钥匙串层</span>
            </div>
            <p className="mt-1 leading-relaxed text-emerald-800/90 dark:text-emerald-300/90">
              <code className="font-mono">user.db</code> 仅执行向前兼容 Migration，升级零覆盖；API Key 独立存 OS 钥匙串。
            </p>
          </div>
        </div>

        {/* Export / Import buttons */}
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            onClick={() => void handleExportBackup()}
            className="wok-btn-primary inline-flex items-center gap-2 px-4 py-2 text-sm"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>一键导出 JSON 备份</span>
          </button>

          <input
            ref={importInputRef}
            type="file"
            accept=".json,application/json"
            onChange={(e) => void handleImportBackup(e)}
            className="sr-only"
            id="wokcraft-import-backup-input"
          />
          <label
            htmlFor="wokcraft-import-backup-input"
            className="wok-btn-secondary inline-flex cursor-pointer items-center gap-2 px-4 py-2 text-sm"
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            <span>导入 JSON 备份恢复</span>
          </label>
        </div>
      </section>
    </div>
  );
}
