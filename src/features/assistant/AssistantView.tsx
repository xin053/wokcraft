import { Fragment, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import {
  Bot,
  ChefHat,
  Cpu,
  SendHorizontal,
  Settings2,
  Sparkles,
  Trash2,
  User,
  X,
} from 'lucide-react';
import type {
  ChatMessage,
  ConceptCard,
  RecipeSummary,
} from '@/types/domain';
import { ipc } from '@/services/ipc';
import { useAppStore } from '@/store/useAppStore';
import { ConceptChip, ImeSafeInput } from '@/components/ui';

const QUICK_PROMPTS: ReadonlyArray<string> = [
  '土豆和西红柿能做什么快手菜？',
  '为什么炒肉总是发柴？',
  '帮我规划今晚两菜一汤',
  '红烧肉炒糖色怎么不发苦？',
];

const WELCOME_MESSAGE: ChatMessage = {
  id: 'welcome-msg',
  role: 'assistant',
  created_at: new Date().toISOString(),
  content:
    '你好！我是 **WokCraft 灶台助手**。\n\n我可以结合本地离线中餐知识库（菜谱、烹饪原理、食材平替与冰箱库存），为你解答火候、翻车诊断、菜谱推荐与多菜排程问题。\n\n点击下方快捷提问，或直接输入你手头的食材与困惑吧！',
};

const TOKEN_REGEX = /(\[\[recipe:([^\]]+)\]\]|\[\[concept:([^\]]+)\]\]|\*\*([^*]+)\*\*)/g;

function renderFormattedLine(
  line: string,
  recipeMap: Map<string, RecipeSummary>,
  conceptMap: Map<string, ConceptCard>,
  onOpenRecipe: (id: string) => void,
  onOpenConcept: (id: string) => void,
): ReactNode[] {
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  TOKEN_REGEX.lastIndex = 0;
  while ((match = TOKEN_REGEX.exec(line)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(
        <Fragment key={`t-${keyIdx++}`}>
          {line.slice(lastIndex, match.index)}
        </Fragment>,
      );
    }

    const recipeId = match[2];
    const conceptId = match[3];
    const boldText = match[4];

    if (recipeId) {
      const rec = recipeMap.get(recipeId);
      nodes.push(
        <button
          key={`r-${keyIdx++}`}
          type="button"
          onClick={() => onOpenRecipe(recipeId)}
          className="mx-0.5 inline-flex items-center gap-1 rounded-full border border-orange-300 bg-orange-50 px-2.5 py-0.5 align-baseline text-xs font-semibold text-orange-800 transition-colors hover:bg-orange-100 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-orange-600 dark:border-orange-700/80 dark:bg-orange-950/60 dark:text-orange-200 dark:hover:bg-orange-900/70"
        >
          <ChefHat className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>{rec ? rec.title : recipeId}</span>
        </button>,
      );
    } else if (conceptId) {
      const concept = conceptMap.get(conceptId);
      nodes.push(
        <ConceptChip
          key={`c-${keyIdx++}`}
          conceptId={conceptId}
          label={concept ? concept.title : conceptId}
          onClick={onOpenConcept}
          size="sm"
          className="mx-0.5 align-baseline"
        />,
      );
    } else if (boldText) {
      nodes.push(
        <strong
          key={`b-${keyIdx++}`}
          className="font-semibold text-stone-950 dark:text-white"
        >
          {boldText}
        </strong>,
      );
    }

    lastIndex = TOKEN_REGEX.lastIndex;
  }

  if (lastIndex < line.length) {
    nodes.push(<Fragment key={`e-${keyIdx++}`}>{line.slice(lastIndex)}</Fragment>);
  }

  return nodes;
}

export function AssistantView() {
  const storeContextRecipeId = useAppStore((s) => s.assistantContextRecipeId);
  const openRecipe = useAppStore((s) => s.openRecipe);
  const openConcept = useAppStore((s) => s.openConcept);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const settings = useAppStore((s) => s.settings);
  const capabilities = useAppStore((s) => s.capabilities);

  const [recipes, setRecipes] = useState<RecipeSummary[]>([]);
  const [concepts, setConcepts] = useState<ConceptCard[]>([]);
  const [contextRecipeId, setContextRecipeId] = useState<string | null>(
    storeContextRecipeId,
  );
  const [messages, setMessages] = useState<ChatMessage[]>([WELCOME_MESSAGE]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);

  const streamEndRef = useRef<HTMLDivElement>(null);
  const contextSelectId = useId();
  const chatInputId = useId();

  useEffect(() => {
    setContextRecipeId(storeContextRecipeId);
  }, [storeContextRecipeId]);

  useEffect(() => {
    let active = true;
    Promise.all([ipc.searchRecipes({ limit: 120 }), ipc.listConcepts()]).then(
      ([rec, conc]) => {
        if (!active) return;
        setRecipes(rec);
        setConcepts(conc);
      },
    );
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    streamEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, sending]);

  const recipeMap = useMemo(
    () => new Map(recipes.map((r) => [r.id, r])),
    [recipes],
  );
  const conceptMap = useMemo(
    () => new Map(concepts.map((c) => [c.id, c])),
    [concepts],
  );

  const activeProvider = useMemo(() => {
    if (!settings) return null;
    return (
      settings.ai_providers.find((p) => p.is_active) ??
      settings.ai_providers[0] ??
      null
    );
  }, [settings]);

  const attachedRecipe = contextRecipeId
    ? recipeMap.get(contextRecipeId) ?? null
    : null;

  const sendMessageText = async (rawText: string) => {
    const text = rawText.trim();
    if (!text || sending) return;

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: text,
      created_at: new Date().toISOString(),
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setDraft('');
    setSending(true);

    try {
      const reply = await ipc.sendAiChat(
        text,
        nextHistory.filter((m) => m.id !== WELCOME_MESSAGE.id),
        contextRecipeId,
      );
      setMessages((prev) => [...prev, reply]);
    } catch (err: unknown) {
      const errMsg =
        err instanceof Error ? err.message : '请求失败，请检查模型配置或稍后重试。';
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          content: `发送遇到问题：${errMsg}\n\n你仍可在无网环境下点击菜谱或百科查看完整离线教学内容，或在「设置」中检查 BYOK API Key / 本地 Ollama 配置。`,
          created_at: new Date().toISOString(),
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleFormSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void sendMessageText(draft);
  };

  const handleClearChat = () => {
    setMessages([WELCOME_MESSAGE]);
  };

  return (
    <div className="mx-auto flex h-[calc(100dvh-6.5rem)] max-w-4xl flex-col gap-3 md:h-[calc(100dvh-3rem)]">
      {/* Top header & context banner */}
      <header className="wok-card shrink-0 space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-100 text-orange-700 dark:bg-orange-950/80 dark:text-orange-300">
              <Bot className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-base font-bold text-stone-900 dark:text-stone-100">
                灶台 AI 助手
              </h1>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                BYOK 密钥仅存于系统钥匙串 · 支持引用本地菜谱与烹饪原理卡片
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Active AI Provider Badge */}
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className="inline-flex items-center gap-1.5 rounded-full border border-stone-200 bg-stone-50 px-3 py-1 text-xs font-medium text-stone-700 transition-colors hover:border-orange-300 hover:text-orange-700 dark:border-stone-700 dark:bg-stone-800/80 dark:text-stone-200"
              title="前往设置管理模型与 API Key"
            >
              <Cpu className="h-3.5 w-3.5 text-orange-600 dark:text-orange-400" aria-hidden="true" />
              <span>
                {capabilities?.is_tauri && activeProvider
                  ? `${activeProvider.display_name} · ${activeProvider.model_id}`
                  : activeProvider?.has_key
                    ? `${activeProvider.display_name}（本地知识增强）`
                    : '本地离线知识检索模式'}
              </span>
              <Settings2 className="h-3 w-3 opacity-70" aria-hidden="true" />
            </button>

            {messages.length > 1 ? (
              <button
                type="button"
                onClick={handleClearChat}
                className="inline-flex items-center gap-1 rounded-lg border border-stone-200 px-2.5 py-1 text-xs text-stone-500 hover:border-red-300 hover:text-red-600 dark:border-stone-700 dark:text-stone-400"
                title="清空当前对话"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>新对话</span>
              </button>
            ) : null}
          </div>
        </div>

        {/* Attached recipe context bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200/80 bg-[#faf5ec]/80 px-3 py-2 text-xs dark:border-stone-800 dark:bg-stone-950/50">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-stone-700 dark:text-stone-300">
              当前挂载菜谱上下文：
            </span>
            {attachedRecipe ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-100 px-2.5 py-0.5 font-semibold text-orange-900 dark:bg-orange-950 dark:text-orange-200">
                <button
                  type="button"
                  onClick={() => openRecipe(attachedRecipe.id)}
                  className="inline-flex items-center gap-1 hover:underline"
                >
                  <ChefHat className="h-3 w-3" aria-hidden="true" />
                  <span>{attachedRecipe.title}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setContextRecipeId(null)}
                  aria-label="移除挂载菜谱"
                  className="rounded-full p-0.5 hover:bg-orange-200/80 dark:hover:bg-orange-900"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </span>
            ) : (
              <span className="text-stone-500 dark:text-stone-400">未指定（全局中餐问答）</span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <label htmlFor={contextSelectId} className="sr-only">
              切换挂载菜谱上下文
            </label>
            <select
              id={contextSelectId}
              value={contextRecipeId ?? ''}
              onChange={(e) => setContextRecipeId(e.target.value || null)}
              className="rounded-lg border border-stone-300/90 bg-white px-2.5 py-1 text-xs text-stone-800 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200"
            >
              <option value="">不挂载特定菜谱</option>
              {recipes.map((r) => (
                <option key={r.id} value={r.id}>
                  挂载：{r.title}
                </option>
              ))}
            </select>
          </div>
        </div>
      </header>

      {/* Message stream */}
      <section
        aria-label="对话消息记录"
        className="wok-card min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-5"
      >
        {messages.map((msg) => {
          const isUser = msg.role === 'user';
          const lines = msg.content.split('\n');
          return (
            <div
              key={msg.id}
              className={[
                'flex items-start gap-3',
                isUser ? 'flex-row-reverse' : 'flex-row',
              ].join(' ')}
            >
              <div
                className={[
                  'flex h-8 w-8 shrink-0 items-center justify-center rounded-xl',
                  isUser
                    ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-950'
                    : 'bg-orange-100 text-orange-700 dark:bg-orange-950/80 dark:text-orange-300',
                ].join(' ')}
              >
                {isUser ? (
                  <User className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Bot className="h-4 w-4" aria-hidden="true" />
                )}
              </div>

              <div
                className={[
                  'max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed',
                  isUser
                    ? 'bg-orange-600 text-white dark:bg-orange-500 dark:text-stone-950'
                    : 'border border-stone-200/80 bg-[#faf5ec]/85 text-stone-800 dark:border-stone-800 dark:bg-stone-950/60 dark:text-stone-200',
                ].join(' ')}
              >
                <div className="space-y-1.5">
                  {lines.map((line, i) =>
                    line.trim() === '' ? (
                      <div key={i} className="h-1" />
                    ) : (
                      <p key={i} className="break-words">
                        {isUser
                          ? line
                          : renderFormattedLine(
                              line,
                              recipeMap,
                              conceptMap,
                              openRecipe,
                              openConcept,
                            )}
                      </p>
                    ),
                  )}
                </div>

                {/* Extra referenced chips if present and helpful */}
                {!isUser &&
                ((msg.referenced_recipes && msg.referenced_recipes.length > 0) ||
                  (msg.referenced_concepts && msg.referenced_concepts.length > 0)) ? (
                  <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-stone-200/70 pt-2.5 dark:border-stone-800">
                    <span className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
                      快速直达：
                    </span>
                    {Array.from(new Set(msg.referenced_recipes ?? [])).map((rid) => {
                      const rec = recipeMap.get(rid);
                      return (
                        <button
                          key={rid}
                          type="button"
                          onClick={() => openRecipe(rid)}
                          className="inline-flex items-center gap-1 rounded-full border border-orange-200 bg-white px-2.5 py-0.5 text-xs font-medium text-orange-800 hover:bg-orange-50 dark:border-orange-800 dark:bg-stone-900 dark:text-orange-200"
                        >
                          <ChefHat className="h-3 w-3" aria-hidden="true" />
                          <span>{rec ? rec.title : rid}</span>
                        </button>
                      );
                    })}
                    {Array.from(new Set(msg.referenced_concepts ?? [])).map((cid) => {
                      const concept = conceptMap.get(cid);
                      return (
                        <ConceptChip
                          key={cid}
                          conceptId={cid}
                          label={concept ? concept.title : cid}
                          onClick={openConcept}
                        />
                      );
                    })}
                  </div>
                ) : null}
              </div>
            </div>
          );
        })}

        {sending ? (
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-orange-100 text-orange-700 dark:bg-orange-950/80 dark:text-orange-300">
              <Bot className="h-4 w-4 animate-pulse" aria-hidden="true" />
            </div>
            <div className="rounded-2xl border border-stone-200/80 bg-[#faf5ec]/85 px-4 py-2.5 text-xs text-stone-500 dark:border-stone-800 dark:bg-stone-950/60 dark:text-stone-400">
              正在检索本地知识库并组织回答...
            </div>
          </div>
        ) : null}

        <div ref={streamEndRef} />
      </section>

      {/* Quick prompts & IME-safe composer */}
      <footer className="wok-card shrink-0 space-y-2.5 p-3.5">
        <div className="flex flex-wrap gap-1.5" aria-label="快捷提问">
          {QUICK_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              disabled={sending}
              onClick={() => void sendMessageText(prompt)}
              className="inline-flex items-center gap-1 rounded-full border border-stone-200 bg-stone-50 px-3 py-1 text-xs font-medium text-stone-700 transition-colors hover:border-orange-300 hover:bg-orange-50 hover:text-orange-800 disabled:opacity-50 dark:border-stone-700 dark:bg-stone-800/80 dark:text-stone-200 dark:hover:border-orange-700 dark:hover:bg-orange-950/60"
            >
              <Sparkles className="h-3 w-3 text-orange-500" aria-hidden="true" />
              <span>{prompt}</span>
            </button>
          ))}
        </div>

        <form onSubmit={handleFormSubmit} className="flex items-end gap-2.5">
          <div className="min-w-0 flex-1">
            <label htmlFor={chatInputId} className="sr-only">
              输入你的烹饪问题（Enter 发送，Shift+Enter 换行）
            </label>
            <ImeSafeInput
              as="textarea"
              id={chatInputId}
              rows={2}
              value={draft}
              onChange={setDraft}
              submitOnEnter
              onSubmit={(val) => {
                void sendMessageText(val);
              }}
              disabled={sending}
              placeholder="输入食材、菜名或翻车现象（Enter 发送，Shift+Enter 换行，安全兼容中文输入法）..."
              className="min-h-[52px]"
            />
          </div>
          <button
            type="submit"
            disabled={sending || !draft.trim()}
            className="wok-btn-primary inline-flex h-[52px] shrink-0 items-center justify-center gap-1.5 px-4 text-sm disabled:opacity-50"
          >
            <SendHorizontal className="h-4 w-4" aria-hidden="true" />
            <span>发送</span>
          </button>
        </form>
      </footer>
    </div>
  );
}
