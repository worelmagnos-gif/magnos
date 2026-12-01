import React, { useMemo, useState } from 'react';
import { Check, Copy, FileDown } from 'lucide-react';
import { BinaryVariable, DecodedData } from '../types/binary';
import { formatBitsMetric, formatBytesMetric } from '../utils/binaryCodec';
import {
  buildNaturalLanguageTranslation,
  exportTranslationGuidePdf,
  exportVariableReportPdf,
} from '../utils/pdfExport';

interface InterpretationsPanelProps {
  variable: BinaryVariable;
  decoded: DecodedData;
  compact?: boolean;
}

interface DataRowProps {
  label: string;
  value: string;
  subValue?: string;
  copiedKey: string | null;
  rowKey: string;
  onCopy: (key: string, text: string) => void;
}

const DataRow: React.FC<DataRowProps> = ({
  label,
  value,
  subValue,
  copiedKey,
  rowKey,
  onCopy,
}) => {
  const isCopied = copiedKey === rowKey;
  return (
    <div className="group flex items-start justify-between gap-3 py-2 px-4 hover:bg-slate-50 dark:hover:bg-slate-800/35 transition-colors">
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {label}
          </span>
          {subValue && (
            <span className="text-[10px] font-mono text-slate-400 dark:text-slate-500 truncate">
              {subValue}
            </span>
          )}
        </div>
        <div className="mt-0.5 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 break-all select-all">
          {value}
        </div>
      </div>

      <button
        type="button"
        onClick={() => onCopy(rowKey, value)}
        title={`Copiar ${label}`}
        aria-label={`Copiar ${label}`}
        className="mt-0.5 p-1.5 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-700/70 transition-colors shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
      >
        {isCopied ? (
          <Check className="w-3.5 h-3.5 text-emerald-500" />
        ) : (
          <Copy className="w-3.5 h-3.5" />
        )}
      </button>
    </div>
  );
};

export const InterpretationsPanel: React.FC<InterpretationsPanelProps> = ({
  variable,
  decoded,
  compact = false,
}) => {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const translation = useMemo(
    () => buildNaturalLanguageTranslation(variable, decoded),
    [variable, decoded]
  );

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1400);
    } catch {
      // Clipboard fallback ignored cleanly
    }
  };

  return (
    <aside
      id="decodificador"
      className={`flex flex-col border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#0E131D] shrink-0 lg:min-h-0 ${
        compact
          ? 'lg:w-[330px] xl:w-[350px]'
          : 'lg:w-[340px] xl:w-[384px] 2xl:w-[424px]'
      }`}
    >
      <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800/90 flex items-center justify-between gap-2">
        <h2 className="text-xs font-semibold tracking-wide text-slate-800 dark:text-slate-100">
          Interpretações em Tempo Real
        </h2>
        <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
          {formatBytesMetric(decoded.byteCount)} · {formatBitsMetric(decoded.bitCount)}
        </span>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-slate-200/80 dark:divide-slate-800/75">
        {/* Live Natural Language Translation & PDF Export */}
        <div className="px-4 py-2.5 bg-blue-50/40 dark:bg-blue-950/15">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="text-[11px] font-semibold text-blue-700 dark:text-blue-300">
              Tradução em Linguagem Natural
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => exportVariableReportPdf(variable, decoded)}
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                <FileDown className="w-3 h-3" aria-hidden="true" />
                <span>Relatório PDF</span>
              </button>
              <button
                type="button"
                onClick={exportTranslationGuidePdf}
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#141B29] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                <span>Guia PDF</span>
              </button>
            </div>
          </div>
          <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
            {translation.paragraphs[1]?.body ?? translation.paragraphs[0]?.body}
          </p>
        </div>

        {/* Binary Statistics Strip */}
        <div className="px-4 py-2.5 bg-slate-50/70 dark:bg-[#111724]">
          <div className="grid grid-cols-4 gap-2 text-center font-mono tabular-nums">
            <div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">Bits 1</div>
              <div className="text-xs sm:text-sm font-semibold text-blue-600 dark:text-blue-400 truncate">
                {decoded.stats.onesCount.toLocaleString('pt-BR')}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">Bits 0</div>
              <div className="text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-300 truncate">
                {decoded.stats.zerosCount.toLocaleString('pt-BR')}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">Densidade</div>
              <div className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100">
                {decoded.stats.densityPct}%
              </div>
            </div>
            <div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">Paridade</div>
              <div className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100">
                {decoded.stats.parity}
              </div>
            </div>
          </div>
          <div className="mt-2 h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-blue-600 transition-all duration-150"
              style={{ width: `${decoded.stats.densityPct}%` }}
            />
          </div>
        </div>

        {/* Numeric Signed & Unsigned */}
        <div className="divide-y divide-slate-200/60 dark:divide-slate-800/60">
          <DataRow
            rowKey="uint"
            label={`Inteiro Sem Sinal (uint${Math.min(decoded.bitCount, 512)})`}
            value={decoded.unsignedStr}
            subValue={`MSB=${decoded.stats.msb} · LSB=${decoded.stats.lsb}`}
            copiedKey={copiedKey}
            onCopy={handleCopy}
          />
          <DataRow
            rowKey="int"
            label={`Complemento de 2 (int${Math.min(decoded.bitCount, 512)})`}
            value={decoded.signedStr}
            copiedKey={copiedKey}
            onCopy={handleCopy}
          />
          {decoded.byteCount > 1 && (
            <div className="grid grid-cols-2 divide-x divide-slate-200/60 dark:divide-slate-800/60 px-4 py-2 text-xs font-mono tabular-nums">
              <div className="pr-3">
                <div className="text-[10px] font-sans text-slate-500 dark:text-slate-400">
                  uint8 / int8 (LSB)
                </div>
                <div className="mt-0.5 text-slate-800 dark:text-slate-200">
                  {decoded.uint8} / {decoded.int8}
                </div>
              </div>
              <div className="pl-3">
                <div className="text-[10px] font-sans text-slate-500 dark:text-slate-400">
                  {decoded.uint32 !== null ? 'uint32 / int32' : 'uint16 / int16'}
                </div>
                <div className="mt-0.5 text-slate-800 dark:text-slate-200 truncate">
                  {decoded.uint32 !== null
                    ? `${decoded.uint32} / ${decoded.int32}`
                    : `${decoded.uint16} / ${decoded.int16}`}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* IEEE 754 Floating Point */}
        {(decoded.float32 || decoded.float64) && (
          <div className="px-4 py-2.5 space-y-2.5">
            {decoded.float32 && (
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Ponto Flutuante IEEE 754 (Float32)
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy('f32', decoded.float32!.formatted)}
                    className="text-[11px] font-mono text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    {copiedKey === 'f32' ? 'Copiado' : 'Copiar'}
                  </button>
                </div>
                <div className="mt-0.5 text-sm font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {decoded.float32.formatted}
                </div>
                <div className="mt-1.5 grid grid-cols-3 gap-1.5 text-[10px] font-mono tabular-nums">
                  <div className="px-1.5 py-1 rounded bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300">
                    S: {decoded.float32.sign} ({decoded.float32.sign === 1 ? '-' : '+'})
                  </div>
                  <div className="px-1.5 py-1 rounded bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300 truncate">
                    Exp: {decoded.float32.exponentDecimal} ({decoded.float32.exponentUnbiased >= 0 ? `+${decoded.float32.exponentUnbiased}` : decoded.float32.exponentUnbiased})
                  </div>
                  <div className="px-1.5 py-1 rounded bg-blue-50 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300 truncate">
                    Mant: {decoded.float32.mantissaBits.slice(0, 8)}…
                  </div>
                </div>
              </div>
            )}

            {decoded.float64 && (
              <div className="pt-2 border-t border-slate-200/60 dark:border-slate-800/60">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Ponto Flutuante IEEE 754 (Float64)
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy('f64', decoded.float64!.formatted)}
                    className="text-[11px] font-mono text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    {copiedKey === 'f64' ? 'Copiado' : 'Copiar'}
                  </button>
                </div>
                <div className="mt-0.5 text-xs font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {decoded.float64.formatted}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Encodings & Bases */}
        <div className="divide-y divide-slate-200/60 dark:divide-slate-800/60">
          <DataRow
            rowKey="bin"
            label="Binário Completo (Agrupado 4b)"
            value={
              decoded.binaryGrouped.length > 160
                ? `${decoded.binaryGrouped.slice(0, 160)}…`
                : decoded.binaryGrouped
            }
            copiedKey={copiedKey}
            onCopy={(_, __) => handleCopy('bin', decoded.binaryRaw)}
          />
          <DataRow
            rowKey="hex"
            label="Hexadecimal (Bytes em Memória)"
            value={decoded.hexSpaced}
            subValue={decoded.hexPrefixed}
            copiedKey={copiedKey}
            onCopy={handleCopy}
          />
          <DataRow
            rowKey="oct"
            label="Octal"
            value={decoded.octalPrefixed}
            copiedKey={copiedKey}
            onCopy={handleCopy}
          />
          <DataRow
            rowKey="b64"
            label="Base64"
            value={decoded.base64}
            copiedKey={copiedKey}
            onCopy={handleCopy}
          />
          <DataRow
            rowKey="utf8"
            label="Texto UTF-8 / ASCII"
            value={decoded.utf8Text || '(vazio)'}
            copiedKey={copiedKey}
            onCopy={handleCopy}
          />
        </div>

        {/* Endianness Comparison */}
        {decoded.byteCount > 1 && (
          <div className="px-4 py-2.5">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1.5">
              Comparação de Ordem de Bytes (Endianness)
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs font-mono tabular-nums">
              <div
                className={`p-2 rounded border ${
                  variable.endianness === 'big'
                    ? 'border-blue-500/60 bg-blue-50/50 dark:bg-blue-950/20'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="text-[10px] font-sans text-slate-500 dark:text-slate-400">
                  Big-Endian (Rede)
                </div>
                <div className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {decoded.bigEndianHex.slice(0, 18)}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {decoded.bigEndianUint}
                </div>
              </div>

              <div
                className={`p-2 rounded border ${
                  variable.endianness === 'little'
                    ? 'border-blue-500/60 bg-blue-50/50 dark:bg-blue-950/20'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="text-[10px] font-sans text-slate-500 dark:text-slate-400">
                  Little-Endian (x86/ARM)
                </div>
                <div className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {decoded.littleEndianHex.slice(0, 18)}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {decoded.littleEndianUint}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Contextual Decoders: IPv4 / RGBA Color / Per-Byte ASCII */}
        {(decoded.ipv4 || decoded.colorHex) && (
          <div className="px-4 py-2.5 space-y-2">
            {decoded.ipv4 && (
              <div className="flex items-center justify-between text-xs">
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Endereço IPv4
                </span>
                <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                  {decoded.ipv4}
                </span>
              </div>
            )}
            {decoded.colorHex && decoded.colorCss && (
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Amostra RGB/RGBA
                </span>
                <div className="flex items-center gap-2 font-mono tabular-nums">
                  <span
                    className="w-4 h-4 rounded border border-slate-300 dark:border-slate-600 shrink-0"
                    style={{ backgroundColor: decoded.colorCss }}
                    aria-hidden="true"
                  />
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {decoded.colorHex}
                  </span>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Byte-by-Byte Character Table */}
        <div className="px-4 py-2.5">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1.5">
            Tabela Byte a Byte ({Math.min(decoded.asciiBytes.length, 16)} de {decoded.byteCount})
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {decoded.asciiBytes.slice(0, 16).map((b) => (
              <div
                key={b.index}
                className="px-2 py-1 rounded border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#121926] text-[10px] font-mono tabular-nums"
              >
                <div className="flex items-center justify-between text-slate-400 dark:text-slate-500">
                  <span>[{b.index}]</span>
                  <span className="text-slate-700 dark:text-slate-200 font-semibold">
                    {b.controlName ? b.controlName : b.char}
                  </span>
                </div>
                <div className="text-slate-600 dark:text-slate-300 mt-0.5">
                  0x{b.hex} · {b.byte}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </aside>
  );
};
