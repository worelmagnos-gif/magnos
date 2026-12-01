import React, { useEffect, useState } from 'react';
import { BinaryVariable, DecodedData } from '../types/binary';
import {
  parseBinaryInput,
  parseDecimalInput,
  parseFloatInput,
  parseHexInput,
  parseUtf8Input,
} from '../utils/binaryCodec';

interface LiveInputsBarProps {
  variable: BinaryVariable;
  decoded: DecodedData;
  onUpdateBytes: (nextBytes: Uint8Array) => void;
  compact?: boolean;
}

type FieldName = 'bin' | 'hex' | 'dec' | 'text' | 'float';

export const LiveInputsBar: React.FC<LiveInputsBarProps> = ({
  variable,
  decoded,
  onUpdateBytes,
  compact = false,
}) => {
  const isLargeBuffer = variable.bitWidth === 'bytes' && variable.bytes.length > 256;
  const [focusedField, setFocusedField] = useState<FieldName | null>(null);
  const [drafts, setDrafts] = useState<Record<FieldName, string>>({
    bin: decoded.binaryRaw,
    hex: decoded.hexRaw,
    dec: decoded.unsignedStr,
    text: decoded.utf8Text,
    float: decoded.float32?.formatted ?? '',
  });
  const [error, setError] = useState<string | null>(null);

  // Sync non-focused fields whenever the underlying variable bytes change in real time
  useEffect(() => {
    setDrafts((prev) => ({
      bin: focusedField === 'bin' ? prev.bin : decoded.binaryRaw,
      hex: focusedField === 'hex' ? prev.hex : decoded.hexRaw,
      dec: focusedField === 'dec' ? prev.dec : decoded.unsignedStr,
      text: focusedField === 'text' ? prev.text : decoded.utf8Text,
      float:
        focusedField === 'float'
          ? prev.float
          : decoded.float64?.formatted ?? decoded.float32?.formatted ?? '',
    }));
  }, [
    decoded.binaryRaw,
    decoded.hexRaw,
    decoded.unsignedStr,
    decoded.utf8Text,
    decoded.float32?.formatted,
    decoded.float64?.formatted,
    focusedField,
  ]);

  const handleChange = (field: FieldName, value: string) => {
    setDrafts((prev) => ({ ...prev, [field]: value }));
    setError(null);

    if (field === 'bin') {
      const res = parseBinaryInput(value, variable.bitWidth, variable.endianness);
      if (res.ok && res.bytes) onUpdateBytes(res.bytes);
      else if (value.trim()) setError(res.error ?? 'Binário inválido');
    } else if (field === 'hex') {
      const res = parseHexInput(value, variable.bitWidth, variable.endianness);
      if (res.ok && res.bytes) onUpdateBytes(res.bytes);
      else if (value.trim()) setError(res.error ?? 'Hexadecimal inválido');
    } else if (field === 'dec') {
      const res = parseDecimalInput(
        value,
        variable.bitWidth,
        variable.endianness,
        variable.bytes.length
      );
      if (res.ok && res.bytes) onUpdateBytes(res.bytes);
      else if (value.trim()) setError(res.error ?? 'Decimal inválido');
    } else if (field === 'text') {
      const res = parseUtf8Input(value, variable.bitWidth);
      if (res.ok && res.bytes) onUpdateBytes(res.bytes);
    } else if (field === 'float') {
      const res = parseFloatInput(value, variable.bitWidth, variable.endianness);
      if (res.ok && res.bytes) onUpdateBytes(res.bytes);
      else if (value.trim()) setError(res.error ?? 'Float inválido');
    }
  };

  const showFloatField = variable.bitWidth === 32 || variable.bitWidth === 64;

  return (
    <section
      aria-label="Entradas sincronizadas em tempo real"
      className={`${compact ? 'px-4 py-2' : 'px-5 py-3'} border-b border-slate-200 dark:border-slate-800/90 bg-slate-50/50 dark:bg-[#0D121C]`}
    >
      <div
        className={`grid grid-cols-1 sm:grid-cols-2 ${
          showFloatField ? 'lg:grid-cols-5' : 'lg:grid-cols-4'
        } gap-2`}
      >
        {/* Binary Input */}
        <div>
          <label
            htmlFor="input-bin"
            className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1"
          >
            Binário (0b)
          </label>
          <input
            id="input-bin"
            type="text"
            readOnly={isLargeBuffer}
            value={drafts.bin}
            onFocus={() => setFocusedField('bin')}
            onBlur={() => {
              setFocusedField(null);
              setError(null);
            }}
            onChange={(e) => !isLargeBuffer && handleChange('bin', e.target.value)}
            spellCheck={false}
            className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141B29] text-slate-900 dark:text-slate-100 read-only:opacity-75 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          />
        </div>

        {/* Hex Input */}
        <div>
          <label
            htmlFor="input-hex"
            className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1"
          >
            Hexadecimal (0x)
          </label>
          <input
            id="input-hex"
            type="text"
            readOnly={isLargeBuffer}
            value={drafts.hex}
            onFocus={() => setFocusedField('hex')}
            onBlur={() => {
              setFocusedField(null);
              setError(null);
            }}
            onChange={(e) => !isLargeBuffer && handleChange('hex', e.target.value)}
            spellCheck={false}
            className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141B29] text-slate-900 dark:text-slate-100 read-only:opacity-75 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          />
        </div>

        {/* Decimal Input */}
        <div>
          <label
            htmlFor="input-dec"
            className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1"
          >
            Decimal (Inteiro)
          </label>
          <input
            id="input-dec"
            type="text"
            readOnly={isLargeBuffer}
            value={drafts.dec}
            onFocus={() => setFocusedField('dec')}
            onBlur={() => {
              setFocusedField(null);
              setError(null);
            }}
            onChange={(e) => !isLargeBuffer && handleChange('dec', e.target.value)}
            spellCheck={false}
            className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141B29] text-slate-900 dark:text-slate-100 read-only:opacity-75 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          />
        </div>

        {/* IEEE 754 Float Input (when 32 or 64 bit) */}
        {showFloatField && (
          <div>
            <label
              htmlFor="input-float"
              className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1"
            >
              Float IEEE-754 ({variable.bitWidth === 64 ? '64b' : '32b'})
            </label>
            <input
              id="input-float"
              type="text"
              value={drafts.float}
              onFocus={() => setFocusedField('float')}
              onBlur={() => {
                setFocusedField(null);
                setError(null);
              }}
              onChange={(e) => handleChange('float', e.target.value)}
              spellCheck={false}
              className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141B29] text-slate-900 dark:text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            />
          </div>
        )}

        {/* UTF-8 Text Input */}
        <div>
          <label
            htmlFor="input-utf8"
            className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1"
          >
            Texto UTF-8 / ASCII
          </label>
          <input
            id="input-utf8"
            type="text"
            readOnly={isLargeBuffer}
            value={drafts.text}
            onFocus={() => setFocusedField('text')}
            onBlur={() => {
              setFocusedField(null);
              setError(null);
            }}
            onChange={(e) => !isLargeBuffer && handleChange('text', e.target.value)}
            spellCheck={false}
            className="w-full px-2.5 py-1.5 text-xs font-mono rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141B29] text-slate-900 dark:text-slate-100 read-only:opacity-75 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          />
        </div>
      </div>

      {isLargeBuffer && (
        <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
          Buffer estendido (exibindo prévia dos primeiros 256 bytes). Edite bytes ou bits diretamente no setor abaixo.
        </p>
      )}

      {error && (
        <p role="alert" className="mt-2 text-xs text-rose-600 dark:text-rose-400">
          {error}
        </p>
      )}
    </section>
  );
};
