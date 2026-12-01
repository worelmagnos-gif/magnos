import React, { useMemo, useRef, useState } from 'react';
import { Pause, Play, Search, Trash2, Upload } from 'lucide-react';
import { BinaryVariable } from '../types/binary';
import { PATTERN_LABELS } from '../data/presets';
import {
  bytesToBigInt,
  formatBytesMetric,
  MAX_BUFFER_BYTES,
} from '../utils/binaryCodec';

interface WatchlistSidebarProps {
  variables: BinaryVariable[];
  activeId: string;
  onSelect: (id: string) => void;
  onToggleStream: (id: string) => void;
  onDelete: (id: string) => void;
  onImportFile: (name: string, bytes: Uint8Array) => void;
  compact?: boolean;
}

export const WatchlistSidebar: React.FC<WatchlistSidebarProps> = ({
  variables,
  activeId,
  onSelect,
  onToggleStream,
  onDelete,
  onImportFile,
  compact = false,
}) => {
  const [query, setQuery] = useState('');
  const [fileError, setFileError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return variables;
    return variables.filter(
      (v) =>
        v.name.toLowerCase().includes(q) ||
        v.category.toLowerCase().includes(q) ||
        (v.bitWidth === 'bytes' ? 'bytes' : `${v.bitWidth}`).includes(q)
    );
  }, [variables, query]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setFileError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const slice = file.slice(0, MAX_BUFFER_BYTES); // Up to 32 MiB (~268.44 Mbits)
      const buf = await slice.arrayBuffer();
      const bytes = new Uint8Array(buf);
      onImportFile(file.name, bytes.length > 0 ? bytes : new Uint8Array([0]));
    } catch {
      setFileError('Não foi possível ler o arquivo selecionado.');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <aside
      className={`flex flex-col border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800/90 bg-slate-50/70 dark:bg-[#0E131D] shrink-0 lg:min-h-0 ${
        compact ? 'lg:w-[228px] xl:w-[244px]' : 'lg:w-[244px] xl:w-[268px] 2xl:w-[288px]'
      }`}
    >
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800/90">
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <h2 className="text-xs font-semibold tracking-wide text-slate-700 dark:text-slate-200">
            Variáveis Monitoradas
          </h2>
          <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {variables.length}
          </span>
        </div>
        <div className="relative">
          <Search
            className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filtrar por nome ou tipo..."
            aria-label="Filtrar variáveis monitoradas"
            className="w-full pl-8 pr-3 py-1.5 text-xs rounded-md bg-white dark:bg-[#141B29] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          />
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-slate-200/80 dark:divide-slate-800/70 max-h-[240px] lg:max-h-none">
        {filtered.length === 0 ? (
          <div className="p-4 text-xs text-slate-500 dark:text-slate-400 text-center">
            Nenhuma variável encontrada para "{query}".
          </div>
        ) : (
          filtered.map((item) => {
            const isActive = item.id === activeId;
            const previewBytes = Array.from(item.bytes.subarray(0, 4));
            const hexPreview = previewBytes
              .map((b) => b.toString(16).toUpperCase().padStart(2, '0'))
              .join('');
            const lsbByte =
              item.endianness === 'little'
                ? item.bytes[0]
                : item.bytes[item.bytes.length - 1];
            const binTail = (lsbByte ?? 0).toString(2).padStart(8, '0');
            const uintPreview =
              item.bytes.length <= 8
                ? bytesToBigInt(item.bytes, item.endianness).toString(10)
                : formatBytesMetric(item.bytes.length);

            return (
              <div
                key={item.id}
                onClick={() => onSelect(item.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelect(item.id);
                  }
                }}
                aria-current={isActive ? 'true' : undefined}
                className={`group ${compact ? 'px-3 py-2' : 'px-4 py-2.5'} cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500 ${
                  isActive
                    ? 'bg-blue-50/90 dark:bg-blue-950/35'
                    : 'hover:bg-slate-100/80 dark:hover:bg-slate-800/35'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div
                      className={`text-xs font-semibold truncate ${
                        isActive
                          ? 'text-blue-700 dark:text-blue-300'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {item.name}
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      <span>
                        {item.bitWidth === 'bytes'
                          ? formatBytesMetric(item.bytes.length)
                          : `${item.bitWidth}b`}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{item.category}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          item.streaming
                            ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                            : ''
                        }
                      >
                        {item.streaming ? 'Ao vivo' : 'Manual'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {item.pattern !== 'manual' && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleStream(item.id);
                        }}
                        title={
                          item.streaming
                            ? `Pausar (${PATTERN_LABELS[item.pattern]})`
                            : `Retomar (${PATTERN_LABELS[item.pattern]})`
                        }
                        aria-label={
                          item.streaming
                            ? `Pausar fluxo de ${item.name}`
                            : `Iniciar fluxo de ${item.name}`
                        }
                        className="p-1.5 rounded hover:bg-slate-200/80 dark:hover:bg-slate-700/70 text-slate-600 dark:text-slate-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                      >
                        {item.streaming ? (
                          <Pause className="w-3.5 h-3.5" />
                        ) : (
                          <Play className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}

                    {variables.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDelete(item.id);
                        }}
                        title="Remover variável"
                        aria-label={`Remover ${item.name}`}
                        className="p-1.5 rounded opacity-0 group-hover:opacity-100 focus:opacity-100 hover:bg-rose-100 dark:hover:bg-rose-950/60 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition-opacity focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
                  <span className="text-slate-700 dark:text-slate-200 font-medium truncate">
                    0x{hexPreview}
                    {item.bytes.length > 4 ? '…' : ''}
                  </span>
                  <span className="text-slate-500 dark:text-slate-400 truncate max-w-[90px] text-right">
                    {uintPreview}
                  </span>
                </div>
                <div className="mt-0.5 text-[10px] font-mono tabular-nums text-slate-400 dark:text-slate-500 tracking-wider">
                  {binTail.slice(0, 4)} {binTail.slice(4)}
                </div>
              </div>
            );
          })
        )}
      </div>

      <div className="p-3 border-t border-slate-200 dark:border-slate-800/90">
        <input
          ref={fileInputRef}
          type="file"
          onChange={handleFileChange}
          className="hidden"
          aria-label="Selecionar arquivo binário"
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#141B29] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          <Upload className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Importar Arquivo Binário</span>
        </button>
        {fileError && (
          <p className="mt-1.5 text-[11px] text-rose-600 dark:text-rose-400">
            {fileError}
          </p>
        )}
      </div>
    </aside>
  );
};
