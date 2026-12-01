import React, { useEffect, useRef, useState } from 'react';
import { ExternalLink, Globe, RefreshCw, RotateCcw, Search, Send, X } from 'lucide-react';
import { BinaryVariable, DecodedData } from '../types/binary';

interface GroundingSource {
  title: string;
  uri: string;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  notice?: string;
  sources?: GroundingSource[];
  queries?: string[];
}

interface SearchResult {
  query: string;
  answer: string;
  sources: GroundingSource[];
  queries: string[];
}

interface ChatbotDrawerProps {
  open: boolean;
  onClose: () => void;
  variable: BinaryVariable;
  decoded: DecodedData;
}

const STARTER_PROMPTS = [
  'Explique os bits e interpretações desta variável atual.',
  'Pesquise no Google a especificação IEEE-754 ou padrão CAN deste formato.',
  'Qual máscara hexadecimal isola o byte mais significativo?',
];

export const ChatbotDrawer: React.FC<ChatbotDrawerProps> = ({
  open,
  onClose,
  variable,
  decoded,
}) => {
  const [activeTab, setActiveTab] = useState<'chat' | 'search'>('chat');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [lastChatPrompt, setLastChatPrompt] = useState<string | null>(null);
  const [useWebSearch, setUseWebSearch] = useState(true);
  const [isStreaming, setIsStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Direct Google Search tab state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchResult, setSearchResult] = useState<SearchResult | null>(null);
  const [searchConnected, setSearchConnected] = useState<boolean | null>(null);
  const [webOnline, setWebOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const handleOnline = () => setWebOnline(true);
    const handleOffline = () => setWebOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const checkStatus = async () => {
    try {
      const [healthRes, searchRes] = await Promise.all([
        fetch('/api/health'),
        fetch('/api/search-status'),
      ]);
      const healthOk = healthRes.ok;
      const searchData = (await searchRes.json()) as { connected?: boolean };
      setSearchConnected(Boolean(healthOk && searchData.connected && webOnline));
    } catch {
      setSearchConnected(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    void checkStatus();
  }, [open, webOnline]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isStreaming]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  if (!open) return null;

  const buildContextPayload = () => ({
    name: variable.name,
    category: variable.category,
    bitWidth: variable.bitWidth,
    endianness: variable.endianness,
    hexPrefixed: decoded.hexPrefixed,
    binaryGrouped: decoded.binaryGrouped,
    unsignedStr: decoded.unsignedStr,
    signedStr: decoded.signedStr,
    float32: decoded.float32?.formatted ?? null,
    float64: decoded.float64?.formatted ?? null,
    utf8Text: decoded.utf8Text,
    ipv4: decoded.ipv4,
    colorHex: decoded.colorHex,
    onesCount: decoded.stats.onesCount,
    totalBits: decoded.stats.totalBits,
    parity: decoded.stats.parity,
  });

  const fetchWithReconnect = async (
    url: string,
    init: RequestInit,
    retries = 1
  ): Promise<Response> => {
    if (!navigator.onLine) {
      throw new Error('Sem conexão com a internet no navegador.');
    }
    try {
      return await fetch(url, init);
    } catch (err) {
      if ((err as Error).name === 'AbortError' || retries <= 0) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 500));
      return fetchWithReconnect(url, init, retries - 1);
    }
  };

  const sendMessage = async (rawText: string, overrideHistory?: ChatMessage[]) => {
    const trimmed = rawText.trim();
    if (!trimmed || isStreaming) return;

    setError(null);
    setLastChatPrompt(trimmed);

    const baseMessages = overrideHistory ?? messages;
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed,
    };
    const modelMsgId = `m-${Date.now() + 1}`;
    const nextHistory = [...baseMessages, userMsg];

    setMessages([...nextHistory, { id: modelMsgId, role: 'model', text: '' }]);
    setInput('');
    setIsStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const response = await fetchWithReconnect('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          useWebSearch,
          messages: nextHistory.map((m) => ({ role: m.role, text: m.text })),
          context: buildContextPayload(),
        }),
      });

      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || `Erro ${response.status} ao consultar o servidor.`);
      }

      if (!response.body) {
        throw new Error('Resposta sem fluxo de dados.');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() ?? '';

        for (const evt of events) {
          const line = evt.split('\n').find((l) => l.startsWith('data: '));
          if (!line) continue;
          const jsonStr = line.slice(6).trim();
          if (!jsonStr) continue;
          const parsed = JSON.parse(jsonStr) as {
            type?: string;
            text?: string;
            error?: string;
            sources?: GroundingSource[];
            queries?: string[];
          };

          if (parsed.type === 'delta' && parsed.text) {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === modelMsgId ? { ...m, text: m.text + parsed.text } : m
              )
            );
          } else if (parsed.type === 'notice' && parsed.text) {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === modelMsgId ? { ...m, notice: parsed.text } : m
              )
            );
          } else if (parsed.type === 'sources') {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === modelMsgId
                  ? {
                      ...m,
                      sources: parsed.sources ?? [],
                      queries: parsed.queries ?? [],
                    }
                  : m
              )
            );
          } else if (parsed.type === 'error') {
            throw new Error(parsed.error || 'Erro ao gerar resposta.');
          }
        }
      }
      setSearchConnected(true);
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      const raw = err instanceof Error ? err.message : '';
      const msg =
        raw === 'Failed to fetch'
          ? 'Falha temporária de conexão com o servidor. Clique em Tentar novamente.'
          : raw || 'Não foi possível obter resposta do assistente.';
      setError(msg);
      setMessages((prev) =>
        prev.filter((m) => !(m.id === modelMsgId && m.text.length === 0))
      );
    } finally {
      setIsStreaming(false);
      abortRef.current = null;
    }
  };

  const handleRetryChat = () => {
    if (!lastChatPrompt || isStreaming) return;
    const withoutTrailingFailedUser =
      messages.length > 0 && messages[messages.length - 1].role === 'user'
        ? messages.slice(0, -1)
        : messages;
    void sendMessage(lastChatPrompt, withoutTrailingFailedUser);
  };

  const runGoogleSearch = async (queryText: string) => {
    const q = queryText.trim();
    if (!q || searchLoading) return;

    setSearchError(null);
    setSearchLoading(true);
    setSearchQuery(q);

    try {
      const response = await fetchWithReconnect('/api/google-search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: q,
          context: buildContextPayload(),
        }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        answer?: string;
        sources?: GroundingSource[];
        queries?: string[];
        error?: string;
      };
      if (!response.ok) {
        throw new Error(data.error || `Erro ${response.status} na pesquisa Google.`);
      }
      setSearchResult({
        query: q,
        answer: data.answer ?? '',
        sources: data.sources ?? [],
        queries: data.queries ?? [],
      });
      setSearchConnected(true);
    } catch (err) {
      const raw = err instanceof Error ? err.message : '';
      setSearchError(
        raw === 'Failed to fetch'
          ? 'Falha temporária de conexão com o servidor. Clique em Tentar novamente.'
          : raw || 'Falha ao consultar Google Search.'
      );
    } finally {
      setSearchLoading(false);
    }
  };

  const handleSubmitChat = (e: React.FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  const handleSubmitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    void runGoogleSearch(searchQuery);
  };

  const handleClear = () => {
    abortRef.current?.abort();
    setIsStreaming(false);
    setMessages([]);
    setError(null);
    setLastChatPrompt(null);
  };

  return (
    <section
      aria-label="Assistente de Análise Binária e Google Search"
      className="fixed inset-y-0 right-0 z-50 w-full max-w-[430px] flex flex-col border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E131D] shadow-2xl"
    >
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
        <div className="min-w-0">
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
            Assistente e Google Search
          </h2>
          <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
            {variable.name} · {decoded.hexPrefixed}
          </p>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {activeTab === 'chat' && messages.length > 0 && (
            <button
              type="button"
              onClick={handleClear}
              title="Limpar conversa"
              aria-label="Limpar conversa"
              className="p-1.5 rounded text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            title="Fechar painel"
            aria-label="Fechar painel"
            className="p-1.5 rounded text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Mode Tabs + Connection Bar */}
      <div className="px-4 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#111724] flex items-center justify-between gap-2 shrink-0">
        <div
          role="tablist"
          aria-label="Modo do assistente"
          className="inline-flex rounded border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#0B0F17] p-0.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'chat'}
            onClick={() => setActiveTab('chat')}
            className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
              activeTab === 'chat'
                ? 'bg-white dark:bg-[#1E293B] text-blue-600 dark:text-blue-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            Chat IA
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'search'}
            onClick={() => setActiveTab('search')}
            className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
              activeTab === 'search'
                ? 'bg-white dark:bg-[#1E293B] text-blue-600 dark:text-blue-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            Google Search
          </button>
        </div>

        {activeTab === 'chat' ? (
          <button
            type="button"
            role="switch"
            aria-checked={useWebSearch}
            onClick={() => setUseWebSearch((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded border transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
              useWebSearch
                ? 'border-blue-500 bg-blue-600 text-white'
                : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-[#141B29] text-slate-600 dark:text-slate-300'
            }`}
          >
            <Globe className="w-3 h-3" aria-hidden="true" />
            <span>{useWebSearch ? 'googleSearch Ativo' : 'Modo Local'}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void checkStatus()}
            className="text-[11px] font-mono text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 whitespace-nowrap"
          >
            {!webOnline
              ? 'Conexão Web offline'
              : searchConnected === false
                ? 'Reconectar googleSearch'
                : 'googleSearch conectado'}
          </button>
        )}
      </div>

      {/* TAB 1: Chat IA */}
      {activeTab === 'chat' && (
        <>
          <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-3.5">
            {messages.length === 0 ? (
              <div className="space-y-3">
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  Pergunte sobre qualquer bit, máscara, IEEE-754 ou faça pesquisas em tempo real no Google Search e URLs da web.
                </p>
                <div className="space-y-2 pt-1">
                  {STARTER_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void sendMessage(prompt)}
                      className="w-full text-left px-3 py-2 text-xs rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#141B29] text-slate-700 dark:text-slate-200 hover:border-blue-500/60 hover:bg-blue-50/40 dark:hover:bg-blue-950/30 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => {
                const isUser = msg.role === 'user';
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                  >
                    <span className="text-[10px] font-medium text-slate-400 dark:text-slate-500 mb-1">
                      {isUser ? 'Você' : 'BitScope Assistente'}
                    </span>

                    {!isUser && msg.notice && (
                      <div className="mb-1.5 max-w-[94%] px-2.5 py-1.5 rounded border border-amber-300/80 dark:border-amber-800/80 bg-amber-50/80 dark:bg-amber-950/30 text-[11px] text-amber-800 dark:text-amber-200">
                        {msg.notice}
                      </div>
                    )}

                    <div
                      className={`max-w-[94%] rounded-md px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap break-words ${
                        isUser
                          ? 'bg-blue-600 text-white'
                          : 'border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#141B29] text-slate-800 dark:text-slate-100'
                      }`}
                    >
                      {msg.text ||
                        (isStreaming ? 'Consultando dados e Google Search...' : '')}
                    </div>

                    {!isUser && msg.sources && msg.sources.length > 0 && (
                      <div className="mt-1.5 max-w-[94%] space-y-1">
                        <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                          Fontes Google Search
                        </div>
                        <div className="flex flex-col gap-1">
                          {msg.sources.slice(0, 6).map((src) => (
                            <a
                              key={src.uri}
                              href={src.uri}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 text-[11px] text-blue-600 dark:text-blue-400 hover:underline truncate"
                            >
                              <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                              <span className="truncate">{src.title}</span>
                            </a>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}

            {error && (
              <div
                role="alert"
                className="p-3 rounded-md border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-700 dark:text-rose-300 space-y-2"
              >
                <p>{error}</p>
                {lastChatPrompt && (
                  <button
                    type="button"
                    onClick={handleRetryChat}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded border border-rose-300 dark:border-rose-700 bg-white dark:bg-[#141B29] text-rose-700 dark:text-rose-200 hover:bg-rose-100/70 dark:hover:bg-rose-900/40"
                  >
                    <RefreshCw className="w-3 h-3" aria-hidden="true" />
                    <span>Tentar novamente</span>
                  </button>
                )}
              </div>
            )}
          </div>

          <form
            onSubmit={handleSubmitChat}
            className="p-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#0B0F17] shrink-0"
          >
            <div className="flex items-end gap-2">
              <textarea
                rows={2}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void sendMessage(input);
                  }
                }}
                placeholder={
                  useWebSearch
                    ? 'Pergunte, cole uma URL ou pesquise no Google...'
                    : 'Pergunte sobre bits, máscaras ou dados...'
                }
                aria-label="Mensagem para o assistente"
                className="flex-1 resize-none px-3 py-2 text-xs rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141B29] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              />
              <button
                type="submit"
                disabled={isStreaming || !input.trim()}
                aria-label="Enviar mensagem"
                className="h-9 px-3 rounded-md bg-blue-600 hover:bg-blue-700 disabled:opacity-45 disabled:pointer-events-none text-white flex items-center justify-center transition-colors shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          </form>
        </>
      )}

      {/* TAB 2: Direct Google Search */}
      {activeTab === 'search' && (
        <div className="flex-1 flex flex-col overflow-hidden">
          <form
            onSubmit={handleSubmitSearch}
            className="p-4 border-b border-slate-200 dark:border-slate-800 space-y-2.5 shrink-0"
          >
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search
                  className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Pesquisar no Google (ex: IEEE 754 float32, CAN bus)..."
                  aria-label="Consulta Google Search"
                  className="w-full pl-8 pr-3 py-2 text-xs rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141B29] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                />
              </div>
              <button
                type="submit"
                disabled={searchLoading || !searchQuery.trim()}
                className="px-3 py-2 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-700 disabled:opacity-45 text-white whitespace-nowrap shrink-0 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                {searchLoading ? 'Buscando...' : 'Pesquisar'}
              </button>
            </div>

            <button
              type="button"
              disabled={searchLoading}
              onClick={() =>
                void runGoogleSearch(
                  `Explique e busque referências na web sobre "${variable.name}" (${decoded.hexPrefixed}, ${decoded.bitCount} bits)`
                )
              }
              className="w-full text-left px-2.5 py-1.5 text-[11px] rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#141B29] text-slate-700 dark:text-slate-300 hover:border-blue-500/60 transition-colors truncate"
            >
              Pesquisar variável ativa no Google: {variable.name} ({decoded.hexPrefixed})
            </button>
          </form>

          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {searchLoading && (
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Consultando Google Search...
              </div>
            )}

            {searchError && (
              <div
                role="alert"
                className="p-3 rounded-md border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-700 dark:text-rose-300 space-y-2.5"
              >
                <p>{searchError}</p>
                <div className="flex flex-wrap items-center gap-2">
                  {searchQuery.trim() && (
                    <button
                      type="button"
                      onClick={() => void runGoogleSearch(searchQuery)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded border border-rose-300 dark:border-rose-700 bg-white dark:bg-[#141B29] text-rose-700 dark:text-rose-200 hover:bg-rose-100/70 dark:hover:bg-rose-900/40"
                    >
                      <RefreshCw className="w-3 h-3" aria-hidden="true" />
                      <span>Tentar novamente</span>
                    </button>
                  )}
                  {searchQuery.trim() && (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('chat');
                        void sendMessage(searchQuery);
                      }}
                      className="px-2.5 py-1 text-[11px] font-medium rounded bg-blue-600 hover:bg-blue-700 text-white"
                    >
                      Perguntar no Chat IA
                    </button>
                  )}
                </div>
              </div>
            )}

            {!searchLoading && searchResult && (
              <div className="space-y-3">
                {searchResult.queries.length > 0 && (
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                    Consultas Google: {searchResult.queries.join(' · ')}
                  </div>
                )}

                <div className="p-3 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#141B29] text-xs leading-relaxed text-slate-800 dark:text-slate-100 whitespace-pre-wrap break-words">
                  {searchResult.answer}
                </div>

                {searchResult.sources.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                      Resultados e Fontes ({searchResult.sources.length})
                    </div>
                    <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden">
                      {searchResult.sources.map((src) => (
                        <a
                          key={src.uri}
                          href={src.uri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center justify-between gap-2 px-3 py-2 text-xs bg-white dark:bg-[#0B0F17] hover:bg-slate-50 dark:hover:bg-slate-800/40 text-blue-600 dark:text-blue-400 transition-colors"
                        >
                          <span className="truncate">{src.title}</span>
                          <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {!searchLoading && !searchResult && !searchError && (
              <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Use a barra acima para consultar diretamente o Google Search com respostas resumidas e links verificados em tempo real.
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
