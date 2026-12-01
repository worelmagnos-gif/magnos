import React, { useMemo, useState } from 'react';
import { Check, Code2, Copy, OctagonPause, Play, Target, X } from 'lucide-react';
import { BinaryVariable, DecodedData } from '../types/binary';

export type StopTermBase = 'next' | 'bin' | 'hex' | 'dec' | 'text';
export type StopMatchMode = 'equals' | 'contains';
export type BalloonLang = 'c' | 'ts' | 'py' | 'json';

export interface FrozenCodeSnapshot {
  id: string;
  variableName: string;
  bitWidth: BinaryVariable['bitWidth'];
  endianness: BinaryVariable['endianness'];
  binaryRaw: string;
  binaryGrouped: string;
  hexPrefixed: string;
  hexRaw: string;
  unsignedStr: string;
  signedStr: string;
  utf8Preview: string;
  bytesPreview: number[];
  byteCount: number;
  triggerReason: string;
  capturedAt: string;
}

interface DecodeStopBalloonProps {
  stopTerm: StopTermBase;
  stopMatchMode: StopMatchMode;
  stopValue: string;
  balloonText: string;
  decodedUtf8Text: string;
  armed: boolean;
  isStreamingActive: boolean;
  balloon: FrozenCodeSnapshot | null;
  compact?: boolean;
  onChangeStopTerm: (term: StopTermBase) => void;
  onChangeStopMatchMode: (mode: StopMatchMode) => void;
  onChangeStopValue: (val: string) => void;
  onChangeBalloonText: (val: string) => void;
  onToggleArm: () => void;
  onTriggerImmediateStop: () => void;
  onResumeStream: () => void;
  onCloseBalloon: () => void;
}

function buildCodeSnippet(
  snap: FrozenCodeSnapshot,
  balloonText: string,
  lang: BalloonLang
): string {
  const safeId =
    snap.variableName
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .toUpperCase() || 'VAR_BINARIA';

  const cleanText = balloonText.trim().replace(/"/g, '\\"');
  const binLiteral = snap.binaryRaw.slice(0, 64);
  const hexLiteral = snap.hexRaw.slice(0, 16);
  const byteArrayC = snap.bytesPreview
    .slice(0, 16)
    .map((b) => `0x${b.toString(16).toUpperCase().padStart(2, '0')}`)
    .join(', ');

  if (lang === 'c') {
    if (snap.bitWidth === 'bytes' && snap.byteCount > 8) {
      return [
        `/* BitScope - Parada pos-decodificacao (${snap.triggerReason}) */`,
        `const char* ${safeId}_TEXTO = "${cleanText}";`,
        `// BIN: 0b${binLiteral}${snap.byteCount > 8 ? '...' : ''}`,
        `// HEX: ${snap.hexPrefixed}`,
        `// DEC: ${snap.unsignedStr} (C2: ${snap.signedStr})`,
        `const uint8_t ${safeId}_BYTES[] = { ${byteArrayC}${snap.byteCount > 16 ? ', /* ... */' : ''} };`,
      ].join('\n');
    }
    const cType =
      snap.bitWidth === 8
        ? 'uint8_t'
        : snap.bitWidth === 16
          ? 'uint16_t'
          : snap.bitWidth === 32
            ? 'uint32_t'
            : 'uint64_t';
    return [
      `/* BitScope - Parada pos-decodificacao (${snap.triggerReason}) */`,
      `const char* ${safeId}_TEXTO = "${cleanText}";`,
      `const ${cType} ${safeId}_BIN = 0b${binLiteral};`,
      `const ${cType} ${safeId}_HEX = 0x${hexLiteral};`,
      `const ${cType} ${safeId}_DEC = ${snap.unsignedStr}ULL;`,
    ].join('\n');
  }

  if (lang === 'ts') {
    return [
      `// BitScope - Parada pos-decodificacao (${snap.triggerReason})`,
      `export const ${safeId}_DECODED = {`,
      `  textoBalao: "${cleanText}",`,
      `  bin: "0b${binLiteral}",`,
      `  hex: "${snap.hexPrefixed}",`,
      `  dec: ${snap.unsignedStr}n,`,
      `  decComSinal: ${snap.signedStr}n,`,
      `  endianness: "${snap.endianness}",`,
      `} as const;`,
    ].join('\n');
  }

  if (lang === 'py') {
    return [
      `# BitScope - Parada pos-decodificacao (${snap.triggerReason})`,
      `${safeId}_TEXTO = "${cleanText}"`,
      `${safeId}_BIN = 0b${binLiteral}`,
      `${safeId}_HEX = 0x${hexLiteral}`,
      `${safeId}_DEC = ${snap.unsignedStr}`,
      `${safeId}_DEC_SIGNED = ${snap.signedStr}`,
    ].join('\n');
  }

  return JSON.stringify(
    {
      variavel: snap.variableName,
      parada: snap.triggerReason,
      textoBalao: balloonText.trim(),
      binario: `0b${snap.binaryRaw}`,
      hexadecimal: snap.hexPrefixed,
      decimal: snap.unsignedStr,
      decimalComSinal: snap.signedStr,
      endianness: snap.endianness,
      capturadoEm: snap.capturedAt,
    },
    null,
    2
  );
}

export function createSnapshotFromDecoded(
  variable: BinaryVariable,
  decoded: DecodedData,
  triggerReason: string
): FrozenCodeSnapshot {
  return {
    id: `${variable.id}-${Date.now()}`,
    variableName: variable.name,
    bitWidth: variable.bitWidth,
    endianness: variable.endianness,
    binaryRaw: decoded.binaryRaw,
    binaryGrouped: decoded.binaryGrouped,
    hexPrefixed: decoded.hexPrefixed,
    hexRaw: decoded.hexRaw,
    unsignedStr: decoded.unsignedStr,
    signedStr: decoded.signedStr,
    utf8Preview: decoded.utf8Text.replace(/[\x00-\x1f\x7f]/g, '').trim(),
    bytesPreview: Array.from(variable.bytes.subarray(0, 16)),
    byteCount: decoded.byteCount,
    triggerReason,
    capturedAt: new Date().toLocaleTimeString('pt-BR'),
  };
}

export function matchesStopRule(
  decoded: DecodedData,
  term: StopTermBase,
  mode: StopMatchMode,
  rawQuery: string,
  balloonText: string
): boolean {
  if (term === 'next') return true;
  if (term === 'text') {
    const cleanUtf8 = decoded.utf8Text.replace(/[\x00-\x1f\x7f]/g, '').trim();
    return cleanUtf8.length > 0 || balloonText.trim().length > 0;
  }

  const q = rawQuery.trim();
  if (!q) return false;

  if (term === 'bin') {
    const clean = q.replace(/^0b/i, '').replace(/[\s_]/g, '');
    if (!clean || !/^[01]+$/.test(clean)) return false;
    return mode === 'equals'
      ? decoded.binaryRaw === clean
      : decoded.binaryRaw.includes(clean);
  }

  if (term === 'hex') {
    const clean = q.replace(/^0x/i, '').replace(/[\s_:.-]/g, '').toUpperCase();
    if (!clean || !/^[0-9A-F]+$/.test(clean)) return false;
    return mode === 'equals'
      ? decoded.hexRaw.toUpperCase() === clean
      : decoded.hexRaw.toUpperCase().includes(clean);
  }

  // dec
  const cleanDec = q.replace(/[\s_]/g, '');
  if (!/^-?\d+$/.test(cleanDec)) return false;
  if (mode === 'equals') {
    return decoded.unsignedStr === cleanDec || decoded.signedStr === cleanDec;
  }
  return decoded.unsignedStr.includes(cleanDec) || decoded.signedStr.includes(cleanDec);
}

export const DecodeStopBalloon: React.FC<DecodeStopBalloonProps> = ({
  stopTerm,
  stopMatchMode,
  stopValue,
  balloonText,
  decodedUtf8Text,
  armed,
  isStreamingActive,
  balloon,
  compact = false,
  onChangeStopTerm,
  onChangeStopMatchMode,
  onChangeStopValue,
  onChangeBalloonText,
  onToggleArm,
  onTriggerImmediateStop,
  onResumeStream,
  onCloseBalloon,
}) => {
  const [lang, setLang] = useState<BalloonLang>('c');
  const [copied, setCopied] = useState(false);

  const hasBalloonText = balloonText.trim().length > 0;
  const cleanDecodedUtf8 = decodedUtf8Text.replace(/[\x00-\x1f\x7f]/g, '').trim();

  const codeText = useMemo(
    () => (balloon && hasBalloonText ? buildCodeSnippet(balloon, balloonText, lang) : ''),
    [balloon, balloonText, hasBalloonText, lang]
  );

  const handleCopyCode = async () => {
    if (!codeText) return;
    try {
      await navigator.clipboard.writeText(codeText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Ignore clipboard failure
    }
  };

  const placeholderText =
    stopTerm === 'bin'
      ? 'Ex: 10100101'
      : stopTerm === 'hex'
        ? 'Ex: 0x18A4'
        : 'Ex: 6308';

  const requiresStopValue = stopTerm === 'bin' || stopTerm === 'hex' || stopTerm === 'dec';

  return (
    <section
      aria-label="Parada pós-decodificação e balão de código"
      className={`relative ${compact ? 'px-4 py-2' : 'px-5 py-2.5'} border-b border-slate-200 dark:border-slate-800/90 bg-slate-50/75 dark:bg-[#0E1420]`}
    >
      {/* Breakpoint / Stop-After-Decode Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap">
            <Target className="w-3.5 h-3.5 text-amber-500" aria-hidden="true" />
            <span>Parada Pós-Decodificação:</span>
          </div>

          <select
            value={stopTerm}
            onChange={(e) => onChangeStopTerm(e.target.value as StopTermBase)}
            aria-label="Critério de parada após decodificação"
            className="px-2 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#141B29] text-slate-800 dark:text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <option value="next">Próxima Decodificação</option>
            <option value="bin">Termo Binário (0b)</option>
            <option value="hex">Termo Hexadecimal (0x)</option>
            <option value="dec">Termo Decimal (DEC)</option>
            <option value="text">Texto Preenchido (UTF-8)</option>
          </select>

          {requiresStopValue && (
            <>
              <select
                value={stopMatchMode}
                onChange={(e) => onChangeStopMatchMode(e.target.value as StopMatchMode)}
                aria-label="Modo de correspondência da parada"
                className="px-2 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#141B29] text-slate-700 dark:text-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                <option value="contains">Contém</option>
                <option value="equals">Igual a</option>
              </select>

              <input
                type="text"
                value={stopValue}
                onChange={(e) => onChangeStopValue(e.target.value)}
                placeholder={placeholderText}
                aria-label="Valor do termo para acionar parada"
                className="w-28 sm:w-36 px-2.5 py-1 text-xs font-mono tabular-nums rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#141B29] text-slate-900 dark:text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              />
            </>
          )}

          {/* Balloon Text Field: required to generate the code block inside the balloon */}
          <div className="flex items-center gap-1">
            <input
              type="text"
              value={balloonText}
              onChange={(e) => onChangeBalloonText(e.target.value)}
              placeholder="Texto do balão (preencha para gerar código)..."
              aria-label="Texto do balão para geração de código"
              className="w-52 sm:w-64 px-2.5 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#141B29] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            />
            {cleanDecodedUtf8 && balloonText.trim() !== cleanDecodedUtf8 && (
              <button
                type="button"
                onClick={() => onChangeBalloonText(cleanDecodedUtf8)}
                title={`Preencher com texto decodificado: ${cleanDecodedUtf8}`}
                className="px-2 py-1 text-[11px] font-medium rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#141B29] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                Usar UTF-8
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onToggleArm}
            disabled={requiresStopValue && !stopValue.trim()}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap shrink-0 disabled:opacity-45 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
              armed
                ? 'border-amber-500 bg-amber-500 text-slate-950 font-semibold'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#141B29] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <OctagonPause className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{armed ? 'Parada Armada (Aguardando)' : 'Armar Parada Auto'}</span>
          </button>

          <button
            type="button"
            onClick={onTriggerImmediateStop}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Parar e Abrir Balão</span>
          </button>
        </div>
      </div>

      {/* Speech-Balloon Code Callout anchored below the decode-stop bar */}
      {balloon && (
        <div
          role="region"
          aria-label="Balão de código gerado após decodificação"
          className="relative mt-3 rounded-lg border-2 border-blue-500/80 bg-white dark:bg-[#101827] shadow-lg p-3.5"
        >
          {/* Balloon Pointer Triangle */}
          <div
            aria-hidden="true"
            className="absolute -top-2 right-10 w-3.5 h-3.5 rotate-45 border-l-2 border-t-2 border-blue-500/80 bg-white dark:bg-[#101827]"
          />

          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-200 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <span className="px-2 py-0.5 text-[11px] font-mono font-semibold rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700/60 whitespace-nowrap">
                PARADA APÓS DECODIFICAÇÃO
              </span>
              <span className="text-xs font-medium text-slate-700 dark:text-slate-200 truncate">
                {balloon.triggerReason} · {balloon.capturedAt}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              {hasBalloonText && (
                <>
                  <div
                    role="group"
                    aria-label="Linguagem do código no balão"
                    className="inline-flex rounded border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-[#161F30] p-0.5"
                  >
                    {(
                      [
                        { id: 'c', label: 'C / C++' },
                        { id: 'ts', label: 'TS' },
                        { id: 'py', label: 'Python' },
                        { id: 'json', label: 'JSON' },
                      ] as { id: BalloonLang; label: string }[]
                    ).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setLang(item.id)}
                        className={`px-2 py-0.5 text-[11px] font-mono font-medium rounded transition-colors whitespace-nowrap ${
                          lang === item.id
                            ? 'bg-white dark:bg-[#1E293B] text-blue-600 dark:text-blue-400 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#141B29] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                  >
                    {copied ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-500" aria-hidden="true" />
                        <span>Copiado</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" aria-hidden="true" />
                        <span>Copiar Código</span>
                      </>
                    )}
                  </button>
                </>
              )}

              {!isStreamingActive && (
                <button
                  type="button"
                  onClick={onResumeStream}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded bg-emerald-600 hover:bg-emerald-700 text-white transition-colors whitespace-nowrap"
                >
                  <Play className="w-3 h-3" aria-hidden="true" />
                  <span>Retomar</span>
                </button>
              )}

              <button
                type="button"
                onClick={onCloseBalloon}
                aria-label="Fechar balão de código"
                className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Decoded Terms Breakdown (BIN / HEX / DEC) */}
          <div className="mt-2.5 grid grid-cols-1 md:grid-cols-3 gap-2 text-xs font-mono tabular-nums">
            <div className="px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17] min-w-0">
              <div className="text-[10px] font-sans font-semibold text-blue-600 dark:text-blue-400">
                TERMO BINÁRIO (0b)
              </div>
              <div className="mt-0.5 text-slate-900 dark:text-slate-100 truncate">
                0b{balloon.binaryGrouped}
              </div>
            </div>

            <div className="px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17] min-w-0">
              <div className="text-[10px] font-sans font-semibold text-amber-600 dark:text-amber-400">
                TERMO HEXADECIMAL (0x)
              </div>
              <div className="mt-0.5 text-slate-900 dark:text-slate-100 truncate">
                {balloon.hexPrefixed}
              </div>
            </div>

            <div className="px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17] min-w-0">
              <div className="text-[10px] font-sans font-semibold text-emerald-600 dark:text-emerald-400">
                TERMO DECIMAL (DEC)
              </div>
              <div className="mt-0.5 text-slate-900 dark:text-slate-100 truncate">
                {balloon.unsignedStr} (C2: {balloon.signedStr})
              </div>
            </div>
          </div>

          {/* Code Block inside the Balloon (rendered only when balloonText is filled) */}
          {hasBalloonText ? (
            <div className="mt-2.5 space-y-2">
              <div className="px-2.5 py-1.5 rounded border border-blue-200 dark:border-blue-900/60 bg-blue-50/60 dark:bg-blue-950/25 text-xs text-slate-800 dark:text-slate-200">
                <span className="font-semibold text-blue-700 dark:text-blue-300">
                  Texto do Balão:{' '}
                </span>
                <span>{balloonText.trim()}</span>
              </div>
              <pre className="p-3 rounded border border-slate-200 dark:border-slate-800 bg-slate-950 text-slate-100 text-xs font-mono overflow-x-auto leading-relaxed">
                <code>{codeText}</code>
              </pre>
            </div>
          ) : (
            <div className="mt-2.5 p-3 rounded border border-dashed border-amber-400 dark:border-amber-700/70 bg-amber-50/60 dark:bg-amber-950/20 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200">
              <span>
                Preencha o <strong>Texto do Balão</strong> para gerar automaticamente o código com os termos BIN, HEX e DEC desta parada:
              </span>
              <div className="flex items-center gap-1.5 flex-1 min-w-[220px]">
                <input
                  type="text"
                  value={balloonText}
                  onChange={(e) => onChangeBalloonText(e.target.value)}
                  placeholder="Digite o texto para gerar o código no balão..."
                  autoFocus
                  className="flex-1 px-2.5 py-1 text-xs rounded border border-amber-300 dark:border-amber-700 bg-white dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                />
                {cleanDecodedUtf8 && (
                  <button
                    type="button"
                    onClick={() => onChangeBalloonText(cleanDecodedUtf8)}
                    className="px-2.5 py-1 text-[11px] font-medium rounded bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap"
                  >
                    Preencher com UTF-8
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
