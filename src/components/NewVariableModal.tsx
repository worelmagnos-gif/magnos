import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { BinaryVariable, BitWidth, Endianness, StreamPattern } from '../types/binary';
import { PATTERN_LABELS } from '../data/presets';
import {
  bigIntToBytes,
  parseBinaryInput,
  parseDecimalInput,
  parseFloatInput,
  parseHexInput,
  parseUtf8Input,
} from '../utils/binaryCodec';

interface NewVariableModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (variable: BinaryVariable) => void;
}

export const NewVariableModal: React.FC<NewVariableModalProps> = ({
  open,
  onClose,
  onCreate,
}) => {
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Personalizada');
  const [bitWidth, setBitWidth] = useState<BitWidth>(16);
  const [endianness, setEndianness] = useState<Endianness>('big');
  const [pattern, setPattern] = useState<StreamPattern>('manual');
  const [inputMode, setInputMode] = useState<'hex' | 'bin' | 'dec' | 'utf8' | 'float'>('hex');
  const [initialValue, setInitialValue] = useState('0xA5F0');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedName = name.trim() || `Variável ${Math.floor(Math.random() * 900 + 100)}`;
    let bytes: Uint8Array | undefined;

    if (inputMode === 'hex') {
      const res = parseHexInput(initialValue, bitWidth, endianness);
      if (!res.ok) return setError(res.error ?? 'Valor hexadecimal inválido.');
      bytes = res.bytes;
    } else if (inputMode === 'bin') {
      const res = parseBinaryInput(initialValue, bitWidth, endianness);
      if (!res.ok) return setError(res.error ?? 'Valor binário inválido.');
      bytes = res.bytes;
    } else if (inputMode === 'dec') {
      const res = parseDecimalInput(initialValue, bitWidth, endianness, 4);
      if (!res.ok) return setError(res.error ?? 'Valor decimal inválido.');
      bytes = res.bytes;
    } else if (inputMode === 'utf8') {
      const res = parseUtf8Input(initialValue, bitWidth);
      if (!res.ok) return setError(res.error ?? 'Texto inválido.');
      bytes = res.bytes;
    } else {
      const res = parseFloatInput(
        initialValue,
        bitWidth === 64 ? 64 : 32,
        endianness
      );
      if (!res.ok) return setError(res.error ?? 'Float inválido.');
      bytes = res.bytes;
    }

    const finalBytes = bytes ?? bigIntToBytes(0n, bitWidth === 'bytes' ? 4 : bitWidth / 8, endianness);
    const now = Date.now();
    const lsb = endianness === 'little' ? finalBytes[0] : finalBytes[finalBytes.length - 1];

    onCreate({
      id: `var-${now}`,
      name: trimmedName,
      category: category.trim() || 'Personalizada',
      bitWidth,
      bytes: finalBytes,
      endianness,
      pattern,
      streaming: pattern !== 'manual',
      updatedAt: now,
      history: [{ ts: now, numeric: lsb ?? 0, byte0: lsb ?? 0 }],
    });

    setName('');
    setError(null);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-new-var-title"
    >
      <div className="w-full max-w-lg rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111724] shadow-xl">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <h2
            id="modal-new-var-title"
            className="text-sm font-semibold text-slate-900 dark:text-slate-100"
          >
            Criar Nova Variável Binária
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela"
            className="p-1.5 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Nome da Variável
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex: Sensor Pressão, Flag Rede"
                autoFocus
                className="w-full px-3 py-2 text-xs rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Categoria
              </label>
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Telemetria, Protocolo..."
                className="w-full px-3 py-2 text-xs rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Largura em Bits
              </label>
              <select
                value={String(bitWidth)}
                onChange={(e) => {
                  const val = e.target.value;
                  setBitWidth(val === 'bytes' ? 'bytes' : (Number(val) as BitWidth));
                }}
                className="w-full px-3 py-2 text-xs rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                <option value="8">8 bits (1 byte)</option>
                <option value="16">16 bits (2 bytes)</option>
                <option value="32">32 bits (4 bytes)</option>
                <option value="64">64 bits (8 bytes)</option>
                <option value="bytes">Livre (Buffer de Bytes)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Ordem de Bytes (Endianness)
              </label>
              <select
                value={endianness}
                onChange={(e) => setEndianness(e.target.value as Endianness)}
                className="w-full px-3 py-2 text-xs rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                <option value="big">Big-Endian (MSB primeiro)</option>
                <option value="little">Little-Endian (LSB primeiro)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Valor Inicial
            </label>
            <div className="flex items-center">
              <select
                value={inputMode}
                onChange={(e) => {
                  const next = e.target.value as 'hex' | 'bin' | 'dec' | 'utf8' | 'float';
                  setInputMode(next);
                  if (next === 'hex') setInitialValue('0xA5F0');
                  else if (next === 'bin') setInitialValue('1010010111110000');
                  else if (next === 'dec') setInitialValue('42480');
                  else if (next === 'utf8') setInitialValue('OK');
                  else setInitialValue('3.14159');
                }}
                className="px-2.5 py-2 text-xs font-mono rounded-l border border-r-0 border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#161F30] text-slate-700 dark:text-slate-200 focus:outline-none"
              >
                <option value="hex">HEX</option>
                <option value="bin">BIN</option>
                <option value="dec">DEC</option>
                <option value="float">FLOAT</option>
                <option value="utf8">UTF-8</option>
              </select>
              <input
                type="text"
                value={initialValue}
                onChange={(e) => setInitialValue(e.target.value)}
                className="flex-1 px-3 py-2 text-xs font-mono rounded-r border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Comportamento em Tempo Real
            </label>
            <select
              value={pattern}
              onChange={(e) => setPattern(e.target.value as StreamPattern)}
              className="w-full px-3 py-2 text-xs rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              {Object.entries(PATTERN_LABELS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          {error && (
            <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium rounded border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium rounded bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap"
            >
              Criar Variável
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
