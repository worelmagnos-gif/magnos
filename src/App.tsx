import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FileDown, MessageSquare, Moon, Pause, Play, Plus, Sun } from 'lucide-react';
import { BitMatrix } from './components/BitMatrix';
import { ChatbotDrawer } from './components/ChatbotDrawer';
import {
  createSnapshotFromDecoded,
  DecodeStopBalloon,
  FrozenCodeSnapshot,
  matchesStopRule,
  StopMatchMode,
  StopTermBase,
} from './components/DecodeStopBalloon';
import { InterpretationsPanel } from './components/InterpretationsPanel';
import { LiveInputsBar } from './components/LiveInputsBar';
import { LiveOscilloscope } from './components/LiveOscilloscope';
import { NewVariableModal } from './components/NewVariableModal';
import { WatchlistSidebar } from './components/WatchlistSidebar';
import { exportVariableReportPdf } from './utils/pdfExport';
import { INITIAL_VARIABLES, PATTERN_LABELS } from './data/presets';
import { BinaryVariable, BitWidth, Endianness, StreamPattern } from './types/binary';
import {
  appendHistorySample,
  decodeAllInterpretations,
  formatBitsMetric,
  formatBytesMetric,
  MAX_BUFFER_BYTES,
  resizeBytes,
  stepVariableStream,
} from './utils/binaryCodec';

type PageResolution = 'padrao' | 'compacta' | 'foco';

export default function App() {
  const [variables, setVariables] = useState<BinaryVariable[]>(INITIAL_VARIABLES);
  const [activeId, setActiveId] = useState<string>(INITIAL_VARIABLES[0].id);
  const [globalRunning, setGlobalRunning] = useState<boolean>(true);
  const [refreshHz, setRefreshHz] = useState<number>(4);
  const [isDark, setIsDark] = useState<boolean>(true);
  const [pageResolution, setPageResolution] = useState<PageResolution>('padrao');
  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const [chatOpen, setChatOpen] = useState<boolean>(false);
  const [dragActive, setDragActive] = useState<boolean>(false);

  // Post-decode breakpoint (BIN / HEX / DEC) & Code Balloon state
  const [stopTerm, setStopTerm] = useState<StopTermBase>('next');
  const [stopMatchMode, setStopMatchMode] = useState<StopMatchMode>('contains');
  const [stopValue, setStopValue] = useState<string>('18A4');
  const [balloonText, setBalloonText] = useState<string>('');
  const [stopArmed, setStopArmed] = useState<boolean>(false);
  const [codeBalloon, setCodeBalloon] = useState<FrozenCodeSnapshot | null>(null);

  const tickRef = useRef<number>(0);
  const armedSinceUpdatedAtRef = useRef<number>(0);
  const isCompact = pageResolution === 'compacta';
  const isFocus = pageResolution === 'foco';

  // Sync dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [isDark]);

  // Real-time stream engine updating all streaming variables at configured Hz
  useEffect(() => {
    if (!globalRunning) return;
    const intervalMs = Math.max(50, Math.round(1000 / refreshHz));
    const timer = window.setInterval(() => {
      tickRef.current += 1;
      const tick = tickRef.current;
      setVariables((prev) =>
        prev.map((v) => (v.streaming ? stepVariableStream(v, tick) : v))
      );
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [globalRunning, refreshHz]);

  const activeVariable = useMemo(
    () => variables.find((v) => v.id === activeId) ?? variables[0],
    [variables, activeId]
  );

  const decoded = useMemo(
    () =>
      decodeAllInterpretations(
        activeVariable.bytes,
        activeVariable.bitWidth,
        activeVariable.endianness
      ),
    [activeVariable.bytes, activeVariable.bitWidth, activeVariable.endianness]
  );

  // Evaluate post-decode stop condition right after decoding completes
  useEffect(() => {
    if (!stopArmed) return;
    if (
      stopTerm === 'next' &&
      activeVariable.updatedAt === armedSinceUpdatedAtRef.current
    ) {
      return;
    }

    if (matchesStopRule(decoded, stopTerm, stopMatchMode, stopValue, balloonText)) {
      const reason =
        stopTerm === 'next'
          ? 'Próxima Decodificação'
          : stopTerm === 'text'
            ? 'Texto Preenchido'
            : `Termo ${stopTerm.toUpperCase()} "${stopValue.trim()}"`;
      setGlobalRunning(false);
      setStopArmed(false);
      setCodeBalloon(createSnapshotFromDecoded(activeVariable, decoded, reason));
    }
  }, [
    stopArmed,
    stopTerm,
    stopMatchMode,
    stopValue,
    balloonText,
    activeVariable,
    decoded,
  ]);

  const handleToggleStopArm = () => {
    if (stopArmed) {
      setStopArmed(false);
      return;
    }
    armedSinceUpdatedAtRef.current = activeVariable.updatedAt;
    setStopArmed(true);
    if (!globalRunning && activeVariable.streaming) {
      setGlobalRunning(true);
    }
  };

  const handleTriggerImmediateStop = () => {
    setGlobalRunning(false);
    setStopArmed(false);
    setCodeBalloon(
      createSnapshotFromDecoded(
        activeVariable,
        decoded,
        'Parada manual (BIN / HEX / DEC)'
      )
    );
  };

  const handleResumeFromBalloon = () => {
    setCodeBalloon(null);
    setGlobalRunning(true);
  };

  const updateActiveVariable = useCallback(
    (updater: (prev: BinaryVariable) => BinaryVariable) => {
      setVariables((prev) =>
        prev.map((v) => (v.id === activeVariable.id ? updater(v) : v))
      );
    },
    [activeVariable.id]
  );

  const handleUpdateBytes = useCallback(
    (nextBytes: Uint8Array) => {
      updateActiveVariable((prev) =>
        appendHistorySample({
          ...prev,
          bytes: nextBytes,
        })
      );
    },
    [updateActiveVariable]
  );

  const handleChangeBitWidth = (nextWidth: BitWidth) => {
    updateActiveVariable((prev) => {
      const resized = resizeBytes(prev.bytes, nextWidth, prev.endianness);
      return appendHistorySample({
        ...prev,
        bitWidth: nextWidth,
        bytes: resized,
      });
    });
  };

  const handleChangeEndianness = (nextEndian: Endianness) => {
    updateActiveVariable((prev) => ({
      ...prev,
      endianness: nextEndian,
      updatedAt: Date.now(),
    }));
  };

  const handleChangePattern = (nextPattern: StreamPattern) => {
    updateActiveVariable((prev) => ({
      ...prev,
      pattern: nextPattern,
      streaming: nextPattern !== 'manual',
      updatedAt: Date.now(),
    }));
  };

  const handleToggleVariableStream = (id: string) => {
    setVariables((prev) =>
      prev.map((v) =>
        v.id === id
          ? {
              ...v,
              streaming: !v.streaming,
              pattern: !v.streaming && v.pattern === 'manual' ? 'counter' : v.pattern,
            }
          : v
      )
    );
  };

  const handleDeleteVariable = (id: string) => {
    setVariables((prev) => {
      if (prev.length <= 1) return prev;
      const next = prev.filter((v) => v.id !== id);
      if (id === activeId && next.length > 0) {
        setActiveId(next[0].id);
      }
      return next;
    });
  };

  const handleCreateVariable = (newVar: BinaryVariable) => {
    setVariables((prev) => [newVar, ...prev]);
    setActiveId(newVar.id);
  };

  const handleImportFile = (fileName: string, bytes: Uint8Array) => {
    const now = Date.now();
    const last = bytes[bytes.length - 1] ?? 0;
    const imported: BinaryVariable = {
      id: `file-${now}`,
      name: fileName,
      category: 'Arquivo',
      bitWidth: 'bytes',
      bytes,
      endianness: 'big',
      pattern: 'manual',
      streaming: false,
      updatedAt: now,
      history: [{ ts: now, numeric: last, byte0: last }],
    };
    setVariables((prev) => [imported, ...prev]);
    setActiveId(imported.id);
  };

  const handleDropFile = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    try {
      const buf = await file.slice(0, MAX_BUFFER_BYTES).arrayBuffer();
      const bytes = new Uint8Array(buf);
      handleImportFile(file.name, bytes.length > 0 ? bytes : new Uint8Array([0]));
    } catch {
      // Ignore unreadable drop
    }
  };

  const handleClearHistory = () => {
    updateActiveVariable((prev) => {
      const last = prev.history[prev.history.length - 1];
      return {
        ...prev,
        history: last ? [last] : [],
      };
    });
  };

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  };

  const anyStreaming = globalRunning && variables.some((v) => v.streaming);

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragActive(true);
      }}
      onDragLeave={() => setDragActive(false)}
      onDrop={handleDropFile}
      className="min-h-dvh lg:h-dvh lg:overflow-hidden flex flex-col bg-white dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100"
    >
      {/* Top Bar: 3-zone contract */}
      <header
        className={`${
          isCompact ? 'h-11 px-4' : 'h-13 px-5'
        } border-b border-slate-200 dark:border-slate-800/90 flex items-center justify-between gap-6 bg-white dark:bg-[#0B0F17] shrink-0`}
      >
        <a
          href="#topo"
          className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
        >
          BitScope
        </a>

        <nav
          aria-label="Navegação do inspetor"
          className="hidden md:flex items-center gap-6 text-xs font-medium text-slate-600 dark:text-slate-400"
        >
          <button
            type="button"
            onClick={() => scrollToSection('entradas-sincronizadas')}
            className="hover:text-slate-900 dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Entradas
          </button>
          <button
            type="button"
            onClick={() => scrollToSection('matriz-bits')}
            className="hover:text-slate-900 dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Matriz de Bits
          </button>
          <button
            type="button"
            onClick={() => scrollToSection('calculadora-logica')}
            className="hover:text-slate-900 dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Operações Lógicas
          </button>
          <button
            type="button"
            onClick={() => scrollToSection('decodificador')}
            className="hover:text-slate-900 dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Interpretações
          </button>
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Nova Variável</span>
          </button>
        </div>
      </header>

      {/* Workspace Control Toolbar */}
      <div
        className={`${
          isCompact ? 'px-4 py-1.5' : 'px-5 py-2.5'
        } border-b border-slate-200 dark:border-slate-800/90 bg-slate-50/80 dark:bg-[#0F1521] flex flex-wrap items-center justify-between gap-3 shrink-0`}
      >
        <div className="min-w-0">
          <h1 className="font-display text-sm sm:text-base font-semibold text-slate-900 dark:text-white truncate">
            {activeVariable.name}
          </h1>
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <span>{activeVariable.category}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {activeVariable.bitWidth === 'bytes'
                ? `${activeVariable.bytes.length.toLocaleString('pt-BR')} bytes · ${formatBytesMetric(activeVariable.bytes.length)} (${formatBitsMetric(activeVariable.bytes.length * 8)})`
                : `${activeVariable.bitWidth} bits`}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {activeVariable.endianness === 'big' ? 'Big-Endian' : 'Little-Endian'}
            </span>
            <span aria-hidden="true">·</span>
            <span
              className={
                anyStreaming && activeVariable.streaming
                  ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                  : 'text-slate-500 dark:text-slate-400'
              }
            >
              {anyStreaming && activeVariable.streaming
                ? `Fluxo ativo (${refreshHz} Hz)`
                : globalRunning
                  ? 'Edição direta'
                  : 'Transmissão pausada'}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Bit-width Segmented Control */}
          <div
            role="group"
            aria-label="Largura da variável em bits"
            className="inline-flex rounded-md border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#141B29] p-0.5"
          >
            {([8, 16, 32, 64, 'bytes'] as BitWidth[]).map((w) => {
              const selected = activeVariable.bitWidth === w;
              return (
                <button
                  key={String(w)}
                  type="button"
                  onClick={() => handleChangeBitWidth(w)}
                  className={`px-2.5 py-1 text-xs font-mono font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                    selected
                      ? 'bg-white dark:bg-[#1E293B] text-blue-600 dark:text-blue-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {w === 'bytes' ? 'Bytes' : `${w}b`}
                </button>
              );
            })}
          </div>

          {/* Endianness Segmented Control */}
          <div
            role="group"
            aria-label="Ordem dos bytes"
            className="inline-flex rounded-md border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#141B29] p-0.5"
          >
            <button
              type="button"
              onClick={() => handleChangeEndianness('big')}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                activeVariable.endianness === 'big'
                  ? 'bg-white dark:bg-[#1E293B] text-blue-600 dark:text-blue-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Big-Endian
            </button>
            <button
              type="button"
              onClick={() => handleChangeEndianness('little')}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                activeVariable.endianness === 'little'
                  ? 'bg-white dark:bg-[#1E293B] text-blue-600 dark:text-blue-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Little-Endian
            </button>
          </div>

          {/* Stream Pattern Selector for Active Variable */}
          <select
            value={activeVariable.pattern}
            onChange={(e) => handleChangePattern(e.target.value as StreamPattern)}
            aria-label="Padrão de atualização da variável"
            className="px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141B29] text-slate-700 dark:text-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            {Object.entries(PATTERN_LABELS).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>

          {/* Refresh Rate + Global Play/Pause */}
          <div className="inline-flex items-center rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141B29]">
            <button
              type="button"
              onClick={() => setGlobalRunning((r) => !r)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-l-md transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              {globalRunning ? (
                <>
                  <Pause className="w-3.5 h-3.5 text-amber-500" aria-hidden="true" />
                  <span>Pausar Tempo Real</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
                  <span>Retomar Tempo Real</span>
                </>
              )}
            </button>
            <select
              value={refreshHz}
              onChange={(e) => setRefreshHz(Number(e.target.value))}
              aria-label="Frequência de amostragem em Hertz"
              className="px-2 py-1.5 text-xs font-mono tabular-nums border-l border-slate-200 dark:border-slate-800 bg-transparent text-slate-600 dark:text-slate-300 rounded-r-md focus:outline-none"
            >
              <option value={1}>1 Hz</option>
              <option value={4}>4 Hz</option>
              <option value={10}>10 Hz</option>
              <option value={20}>20 Hz</option>
            </select>
          </div>

          {/* Page Resolution / Layout Density Switcher */}
          <div
            role="group"
            aria-label="Resolução e layout da página"
            className="inline-flex rounded-md border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#141B29] p-0.5"
          >
            {(
              [
                { id: 'padrao', label: 'Padrão' },
                { id: 'compacta', label: 'Compacta' },
                { id: 'foco', label: 'Foco Matriz' },
              ] as { id: PageResolution; label: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPageResolution(opt.id)}
                className={`px-2 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  pageResolution === opt.id
                    ? 'bg-white dark:bg-[#1E293B] text-blue-600 dark:text-blue-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Export Natural-Language PDF */}
          <button
            type="button"
            onClick={() => exportVariableReportPdf(activeVariable, decoded)}
            title="Exportar tradução da variável para linguagem natural em PDF"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141B29] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <FileDown className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            <span>Exportar PDF</span>
          </button>

          {/* Chatbot Toggle */}
          <button
            type="button"
            onClick={() => setChatOpen((o) => !o)}
            aria-expanded={chatOpen}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
              chatOpen
                ? 'border-blue-500 bg-blue-600 text-white'
                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141B29] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Assistente IA</span>
          </button>

          {/* Theme Switch */}
          <button
            type="button"
            onClick={() => setIsDark((d) => !d)}
            aria-label={isDark ? 'Alternar para modo claro' : 'Alternar para modo escuro'}
            title={isDark ? 'Modo Claro' : 'Modo Escuro'}
            className="p-2 rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141B29] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Single-Screen 3-Column Workbench */}
      <main className="flex-1 min-h-0 flex flex-col lg:flex-row lg:overflow-hidden">
        {/* Left: Variable Watchlist & Live Channels */}
        {!isFocus && (
          <WatchlistSidebar
            variables={variables}
            activeId={activeVariable.id}
            onSelect={setActiveId}
            onToggleStream={handleToggleVariableStream}
            onDelete={handleDeleteVariable}
            onImportFile={handleImportFile}
            compact={isCompact}
          />
        )}

        {/* Center: Synchronized Inputs + Bit Matrix + Live Oscilloscope */}
        <div
          id="entradas-sincronizadas"
          className="flex-1 min-w-0 min-h-0 flex flex-col lg:overflow-y-auto bg-white dark:bg-[#0B0F17]"
        >
          <LiveInputsBar
            variable={activeVariable}
            decoded={decoded}
            onUpdateBytes={handleUpdateBytes}
            compact={isCompact}
          />

          <DecodeStopBalloon
            stopTerm={stopTerm}
            stopMatchMode={stopMatchMode}
            stopValue={stopValue}
            balloonText={balloonText}
            decodedUtf8Text={decoded.utf8Text}
            armed={stopArmed}
            isStreamingActive={anyStreaming}
            balloon={codeBalloon}
            compact={isCompact}
            onChangeStopTerm={setStopTerm}
            onChangeStopMatchMode={setStopMatchMode}
            onChangeStopValue={setStopValue}
            onChangeBalloonText={setBalloonText}
            onToggleArm={handleToggleStopArm}
            onTriggerImmediateStop={handleTriggerImmediateStop}
            onResumeStream={handleResumeFromBalloon}
            onCloseBalloon={() => setCodeBalloon(null)}
          />

          <div className="flex-1">
            <BitMatrix
              variable={activeVariable}
              onUpdateBytes={handleUpdateBytes}
              compact={isCompact}
            />
          </div>

          <LiveOscilloscope
            history={activeVariable.history}
            variableName={activeVariable.name}
            onClearHistory={handleClearHistory}
          />
        </div>

        {/* Right: All Decoded Data & Statistics in Real Time */}
        {!isFocus && (
          <InterpretationsPanel
            variable={activeVariable}
            decoded={decoded}
            compact={isCompact}
          />
        )}
      </main>

      {/* Drag & Drop File Overlay */}
      {dragActive && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-blue-950/75 border-4 border-dashed border-blue-400 pointer-events-none">
          <div className="px-6 py-4 rounded-lg bg-slate-900 text-white text-sm font-medium shadow-lg">
            Solte qualquer arquivo aqui para inspecionar os bytes e bits em tempo real
          </div>
        </div>
      )}

      <NewVariableModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onCreate={handleCreateVariable}
      />

      <ChatbotDrawer
        open={chatOpen}
        onClose={() => setChatOpen(false)}
        variable={activeVariable}
        decoded={decoded}
      />
    </div>
  );
}
