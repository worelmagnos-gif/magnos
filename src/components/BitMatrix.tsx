import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  FlipHorizontal2,
  Plus,
  RotateCcw,
  RotateCw,
  Shuffle,
  Trash2,
} from 'lucide-react';
import { BinaryVariable, BitwiseOp } from '../types/binary';
import {
  applyBitwiseOp,
  bytesToBigInt,
  fillRandomBytes,
  formatBitsMetric,
  formatBytesMetric,
  getLogicalBit,
  invertBytes,
  MAX_BUFFER_BYTES,
  parseBinaryInput,
  parseDecimalInput,
  parseHexInput,
  setLogicalBit,
  shiftBytes,
  swapEndianBytes,
} from '../utils/binaryCodec';

interface BitMatrixProps {
  variable: BinaryVariable;
  onUpdateBytes: (nextBytes: Uint8Array) => void;
  compact?: boolean;
}

export const BitMatrix: React.FC<BitMatrixProps> = ({
  variable,
  onUpdateBytes,
  compact = false,
}) => {
  const [hoveredBit, setHoveredBit] = useState<number | null>(null);
  const [paintValue, setPaintValue] = useState<0 | 1 | null>(null);
  const [selectedByteIdx, setSelectedByteIdx] = useState<number>(0);
  const [sectorIndex, setSectorIndex] = useState<number>(0);
  const [jumpInput, setJumpInput] = useState<string>('');

  // Bitwise A op B live calculator
  const [op, setOp] = useState<BitwiseOp>('XOR');
  const [operandInput, setOperandInput] = useState<string>('0x00FF');
  const [operandFormat, setOperandFormat] = useState<'hex' | 'bin' | 'dec'>('hex');

  const SECTOR_BYTES = 1024;
  const BYTES_PER_ROW = 16;

  useEffect(() => {
    const handleMouseUp = () => setPaintValue(null);
    window.addEventListener('mouseup', handleMouseUp);
    return () => window.removeEventListener('mouseup', handleMouseUp);
  }, []);

  useEffect(() => {
    if (selectedByteIdx >= variable.bytes.length) {
      const clamped = Math.max(0, variable.bytes.length - 1);
      setSelectedByteIdx(clamped);
      setSectorIndex(Math.floor(clamped / SECTOR_BYTES));
    }
  }, [variable.bytes.length, selectedByteIdx]);

  useEffect(() => {
    setSectorIndex(0);
    setSelectedByteIdx(0);
  }, [variable.id]);

  const totalBits = variable.bytes.length * 8;
  const isArbitraryBytes = variable.bitWidth === 'bytes';
  const totalSectors = Math.max(1, Math.ceil(variable.bytes.length / SECTOR_BYTES));
  const safeSectorIndex = Math.min(sectorIndex, totalSectors - 1);
  const sectorStart = safeSectorIndex * SECTOR_BYTES;
  const sectorEnd = Math.min(variable.bytes.length, sectorStart + SECTOR_BYTES);
  const sectorBytes = isArbitraryBytes
    ? variable.bytes.subarray(sectorStart, sectorEnd)
    : variable.bytes;

  // Group logical bits from MSB (totalBits - 1) down to LSB (0) in chunks of 8 bits (1 byte)
  const byteGroups = useMemo(() => {
    if (isArbitraryBytes) return [];
    const groups: {
      byteLabel: string;
      memOffset: number;
      msb: number;
      lsb: number;
      bits: number[];
    }[] = [];
    const numBytes = variable.bytes.length;
    for (let g = numBytes - 1; g >= 0; g--) {
      const msb = g * 8 + 7;
      const lsb = g * 8;
      const bits: number[] = [];
      for (let b = msb; b >= lsb; b--) {
        bits.push(b);
      }
      const memOffset =
        variable.endianness === 'little' ? g : numBytes - 1 - g;
      groups.push({
        byteLabel: `Byte ${memOffset}`,
        memOffset,
        msb,
        lsb,
        bits,
      });
    }
    return groups;
  }, [variable.bytes.length, variable.endianness, isArbitraryBytes]);

  const findBitField = (bitIdx: number) =>
    variable.bitFields?.find((f) => bitIdx <= f.msb && bitIdx >= f.lsb) ?? null;

  const activeBitInfo = useMemo(() => {
    if (hoveredBit === null || isArbitraryBytes) return null;
    const weight = 1n << BigInt(hoveredBit);
    const maskHex = `0x${weight.toString(16).toUpperCase().padStart(variable.bytes.length * 2, '0')}`;
    const field = findBitField(hoveredBit);
    const current = getLogicalBit(variable.bytes, hoveredBit, variable.endianness);
    return {
      bit: hoveredBit,
      current,
      weightStr: weight <= 1000000000000n ? weight.toLocaleString('pt-BR') : `2^${hoveredBit}`,
      maskHex,
      fieldLabel: field?.label ?? null,
    };
  }, [hoveredBit, variable.bytes, variable.endianness, isArbitraryBytes, variable.bitFields]);

  // Bitwise preview calculation
  const operandParsed = useMemo(() => {
    if (isArbitraryBytes) return null;
    const w = variable.bitWidth;
    if (operandFormat === 'hex') return parseHexInput(operandInput, w, variable.endianness);
    if (operandFormat === 'bin') return parseBinaryInput(operandInput, w, variable.endianness);
    return parseDecimalInput(operandInput, w, variable.endianness, variable.bytes.length);
  }, [operandInput, operandFormat, variable.bitWidth, variable.endianness, variable.bytes.length, isArbitraryBytes]);

  const previewResultBytes = useMemo(() => {
    if (isArbitraryBytes || !operandParsed?.ok || !operandParsed.bytes) return null;
    return applyBitwiseOp(variable.bytes, operandParsed.bytes, op, variable.endianness);
  }, [variable.bytes, operandParsed, op, variable.endianness, isArbitraryBytes]);

  const previewHex = useMemo(() => {
    if (!previewResultBytes) return null;
    const val = bytesToBigInt(previewResultBytes, variable.endianness);
    return '0x' + val.toString(16).toUpperCase().padStart(variable.bytes.length * 2, '0');
  }, [previewResultBytes, variable.endianness, variable.bytes.length]);

  const previewBinTail = useMemo(() => {
    if (!previewResultBytes) return null;
    const val = bytesToBigInt(previewResultBytes, variable.endianness);
    const full = val.toString(2).padStart(Math.min(totalBits, 64), '0');
    return full.match(/.{1,4}/g)?.join(' ') ?? full;
  }, [previewResultBytes, variable.endianness, totalBits]);

  const handleBitMouseDown = (bitIdx: number) => {
    const current = getLogicalBit(variable.bytes, bitIdx, variable.endianness);
    const target: 0 | 1 = current === 1 ? 0 : 1;
    setPaintValue(target);
    onUpdateBytes(setLogicalBit(variable.bytes, bitIdx, target, variable.endianness));
  };

  const handleBitMouseEnter = (bitIdx: number) => {
    setHoveredBit(bitIdx);
    if (paintValue !== null) {
      onUpdateBytes(setLogicalBit(variable.bytes, bitIdx, paintValue, variable.endianness));
    }
  };

  const handleFillZero = () => {
    onUpdateBytes(new Uint8Array(variable.bytes.length));
  };

  const handleFillOnes = () => {
    const next = new Uint8Array(variable.bytes.length);
    next.fill(0xff);
    onUpdateBytes(next);
  };

  const handleRandom = () => {
    onUpdateBytes(fillRandomBytes(variable.bytes.length));
  };

  const handleInvert = () => {
    onUpdateBytes(invertBytes(variable.bytes));
  };

  const handleSwapEndian = () => {
    onUpdateBytes(swapEndianBytes(variable.bytes));
  };

  const handleShift = (mode: 'shl' | 'shr' | 'rol' | 'ror') => {
    onUpdateBytes(shiftBytes(variable.bytes, mode, variable.endianness));
  };

  const handleAppendBytes = (requestedCount: number) => {
    const room = MAX_BUFFER_BYTES - variable.bytes.length;
    const count = Math.min(requestedCount, room);
    if (count <= 0) return;
    const next = new Uint8Array(variable.bytes.length + count);
    next.set(variable.bytes, 0);
    onUpdateBytes(next);
    const tailIdx = next.length - 1;
    setSelectedByteIdx(tailIdx);
    setSectorIndex(Math.floor(tailIdx / SECTOR_BYTES));
  };

  const handleJumpOffset = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = jumpInput.trim();
    if (!raw) return;
    let targetOffset = -1;
    if (/^0x[0-9a-f]+$/i.test(raw)) {
      targetOffset = parseInt(raw, 16);
    } else if (/^\d+$/.test(raw)) {
      const n = parseInt(raw, 10);
      // If user enters sector number with 's' prefix? Plain digits treat as 1-based sector if <= totalSectors, or offset if prefixed
      targetOffset = n;
    } else if (/^s\d+$/i.test(raw)) {
      const sec = Math.max(1, parseInt(raw.slice(1), 10)) - 1;
      targetOffset = sec * SECTOR_BYTES;
    }
    if (Number.isFinite(targetOffset) && targetOffset >= 0) {
      const clamped = Math.min(variable.bytes.length - 1, targetOffset);
      setSelectedByteIdx(clamped);
      setSectorIndex(Math.floor(clamped / SECTOR_BYTES));
    }
  };

  // Arbitrary byte-level bit toggle
  const toggleByteBit = (byteIdx: number, bitInByte: number) => {
    const next = new Uint8Array(variable.bytes);
    next[byteIdx] = (next[byteIdx] ^ (1 << bitInByte)) & 0xff;
    onUpdateBytes(next);
  };

  const activeByte = variable.bytes[selectedByteIdx] ?? 0;
  const offsetHexWidth = Math.max(4, (variable.bytes.length - 1).toString(16).length);

  return (
    <section
      id="matriz-bits"
      className={`${compact ? 'px-4 py-3' : 'px-5 py-4'} bg-white dark:bg-[#0B0F17]`}
    >
      {/* Matrix Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
            {isArbitraryBytes
              ? `Setor de Dados (${formatBytesMetric(variable.bytes.length)} · ${variable.bytes.length.toLocaleString('pt-BR')} B · ${formatBitsMetric(totalBits)})`
              : `Matriz Interativa de Bits (${totalBits} bits)`}
          </h2>
          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
            ·
          </span>
          <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
            {activeBitInfo ? (
              <span className="font-mono tabular-nums text-blue-600 dark:text-blue-400">
                b{activeBitInfo.bit} = {activeBitInfo.current} · Peso {activeBitInfo.weightStr} · Máscara {activeBitInfo.maskHex}
                {activeBitInfo.fieldLabel ? ` · Campo: ${activeBitInfo.fieldLabel}` : ''}
              </span>
            ) : isArbitraryBytes ? (
              'Selecione um byte abaixo para editar seus 8 bits em tempo real'
            ) : (
              'Clique ou arraste sobre os bits para alternar 0 e 1'
            )}
          </span>
        </div>

        <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
          {variable.endianness === 'big'
            ? 'Ordem: MSB → LSB (Big-Endian)'
            : 'Ordem: MSB → LSB (Memória Little-Endian)'}
        </div>
      </div>

      {/* Interactive Bit Grid (Fixed Widths) */}
      {!isArbitraryBytes && (
        <div className="grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-4 gap-3">
          {byteGroups.map((group) => {
            const byteVal = variable.bytes[group.memOffset] ?? 0;
            const highNibble = group.bits.slice(0, 4);
            const lowNibble = group.bits.slice(4, 8);

            return (
              <div
                key={group.msb}
                className="border border-slate-200 dark:border-slate-800 rounded-md bg-slate-50/70 dark:bg-[#101622] p-2.5 select-none"
              >
                <div className="flex items-center justify-between text-[11px] mb-2 font-mono tabular-nums">
                  <span className="text-slate-500 dark:text-slate-400 font-medium">
                    {group.byteLabel} (b{group.msb}–b{group.lsb})
                  </span>
                  <span className="text-slate-700 dark:text-slate-200 font-semibold">
                    0x{byteVal.toString(16).toUpperCase().padStart(2, '0')}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  {[highNibble, lowNibble].map((nibble, nIdx) => (
                    <div key={nIdx} className="grid grid-cols-4 gap-1 flex-1">
                      {nibble.map((bitIdx) => {
                        const val = getLogicalBit(
                          variable.bytes,
                          bitIdx,
                          variable.endianness
                        );
                        const field = findBitField(bitIdx);
                        const isActive = val === 1;
                        return (
                          <button
                            key={bitIdx}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              handleBitMouseDown(bitIdx);
                            }}
                            onMouseEnter={() => handleBitMouseEnter(bitIdx)}
                            onMouseLeave={() => setHoveredBit(null)}
                            onKeyDown={(e) => {
                              if (e.key === ' ' || e.key === 'Enter') {
                                e.preventDefault();
                                handleBitMouseDown(bitIdx);
                              }
                            }}
                            aria-label={`Bit ${bitIdx}, valor atual ${val}${field ? `, campo ${field.label}` : ''}`}
                            aria-pressed={isActive}
                            className={`h-11 rounded flex flex-col items-center justify-center transition-colors duration-100 border focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                              isActive
                                ? 'bg-blue-600 border-blue-500 text-white shadow-xs'
                                : 'bg-white dark:bg-[#161F30] border-slate-200 dark:border-slate-700/80 text-slate-600 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-600'
                            }`}
                          >
                            <span className="text-sm font-mono font-bold leading-none tabular-nums">
                              {val}
                            </span>
                            <span
                              className={`text-[9px] font-mono leading-none mt-1 tabular-nums ${
                                isActive
                                  ? 'text-blue-100'
                                  : 'text-slate-400 dark:text-slate-500'
                              }`}
                            >
                              {bitIdx}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Arbitrary Byte Buffer Inspector + Bit Editor */}
      {isArbitraryBytes && (
        <div className="space-y-3">
          {/* Selected Byte 8-bit editor */}
          <div className="border border-slate-200 dark:border-slate-800 rounded-md bg-slate-50/70 dark:bg-[#101622] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <div className="text-xs font-medium text-slate-700 dark:text-slate-200 font-mono tabular-nums">
                Byte[{selectedByteIdx.toLocaleString('pt-BR')}] · Offset 0x
                {selectedByteIdx.toString(16).toUpperCase().padStart(offsetHexWidth, '0')} · Hex 0x
                {activeByte.toString(16).toUpperCase().padStart(2, '0')} · Dec {activeByte}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={variable.bytes.length >= MAX_BUFFER_BYTES}
                  onClick={() => handleAppendBytes(1)}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161F30] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-45 whitespace-nowrap"
                >
                  <Plus className="w-3 h-3" aria-hidden="true" />
                  <span>+1 B</span>
                </button>
                <button
                  type="button"
                  disabled={variable.bytes.length >= MAX_BUFFER_BYTES}
                  onClick={() => handleAppendBytes(64)}
                  className="px-2 py-1 text-[11px] font-mono font-medium rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161F30] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-45 whitespace-nowrap"
                >
                  +64 B
                </button>
                <button
                  type="button"
                  disabled={variable.bytes.length >= MAX_BUFFER_BYTES}
                  onClick={() => handleAppendBytes(1024)}
                  className="px-2 py-1 text-[11px] font-mono font-medium rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161F30] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-45 whitespace-nowrap"
                >
                  +1 KiB
                </button>
                <button
                  type="button"
                  disabled={variable.bytes.length >= MAX_BUFFER_BYTES}
                  onClick={() => handleAppendBytes(65536)}
                  className="px-2 py-1 text-[11px] font-mono font-medium rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161F30] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-45 whitespace-nowrap"
                >
                  +64 KiB
                </button>
                <button
                  type="button"
                  disabled={variable.bytes.length >= MAX_BUFFER_BYTES}
                  onClick={() => handleAppendBytes(1024 * 1024)}
                  className="px-2 py-1 text-[11px] font-mono font-medium rounded border border-blue-500/50 bg-blue-50/70 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/40 disabled:opacity-45 whitespace-nowrap"
                >
                  +1 MiB (8,39 Mbits)
                </button>
                {variable.bytes.length > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      const next = new Uint8Array(variable.bytes.length - 1);
                      next.set(variable.bytes.subarray(0, selectedByteIdx), 0);
                      next.set(variable.bytes.subarray(selectedByteIdx + 1), selectedByteIdx);
                      onUpdateBytes(next);
                      const nextIdx = Math.max(0, selectedByteIdx - 1);
                      setSelectedByteIdx(nextIdx);
                      setSectorIndex(Math.floor(nextIdx / SECTOR_BYTES));
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161F30] text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 whitespace-nowrap"
                  >
                    <Trash2 className="w-3 h-3" aria-hidden="true" />
                    <span>Remover</span>
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-8 gap-1.5 max-w-md">
              {[7, 6, 5, 4, 3, 2, 1, 0].map((bitInByte) => {
                const val = ((activeByte >> bitInByte) & 1) as 0 | 1;
                const isActive = val === 1;
                return (
                  <button
                    key={bitInByte}
                    type="button"
                    onClick={() => toggleByteBit(selectedByteIdx, bitInByte)}
                    aria-label={`Byte ${selectedByteIdx}, bit ${bitInByte}, valor ${val}`}
                    className={`h-10 rounded flex flex-col items-center justify-center border transition-colors ${
                      isActive
                        ? 'bg-blue-600 border-blue-500 text-white'
                        : 'bg-white dark:bg-[#161F30] border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <span className="text-sm font-mono font-bold leading-none tabular-nums">
                      {val}
                    </span>
                    <span
                      className={`text-[9px] font-mono mt-1 leading-none ${
                        isActive ? 'text-blue-100' : 'text-slate-400'
                      }`}
                    >
                      b{bitInByte}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Sector Pagination & Jump Bar (1 KiB per sector up to 32 MiB) */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#101622] text-xs font-mono tabular-nums">
            <span className="text-slate-600 dark:text-slate-300">
              Setor {(safeSectorIndex + 1).toLocaleString('pt-BR')}/
              {totalSectors.toLocaleString('pt-BR')} · 0x
              {sectorStart.toString(16).toUpperCase().padStart(offsetHexWidth, '0')}–0x
              {Math.max(0, sectorEnd - 1)
                .toString(16)
                .toUpperCase()
                .padStart(offsetHexWidth, '0')}{' '}
              ({formatBytesMetric(sectorBytes.length)} · {formatBitsMetric(sectorBytes.length * 8)})
            </span>
            {totalSectors > 1 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <form onSubmit={handleJumpOffset} className="flex items-center gap-1">
                  <input
                    type="text"
                    value={jumpInput}
                    onChange={(e) => setJumpInput(e.target.value)}
                    placeholder="0x100000"
                    aria-label="Ir para offset hexadecimal ou decimal"
                    className="w-24 px-2 py-1 text-[11px] rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161F30] text-slate-800 dark:text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                  />
                  <button
                    type="submit"
                    className="px-2 py-1 text-[11px] rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161F30] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    Ir
                  </button>
                </form>
                <button
                  type="button"
                  disabled={safeSectorIndex === 0}
                  onClick={() => {
                    setSectorIndex(0);
                    setSelectedByteIdx(0);
                  }}
                  className="px-2 py-1 text-[11px] rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161F30] text-slate-700 dark:text-slate-200 disabled:opacity-40 whitespace-nowrap"
                >
                  Início
                </button>
                <button
                  type="button"
                  disabled={safeSectorIndex === 0}
                  onClick={() => {
                    const prev = Math.max(0, safeSectorIndex - 1);
                    setSectorIndex(prev);
                    setSelectedByteIdx(prev * SECTOR_BYTES);
                  }}
                  className="px-2 py-1 text-[11px] rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161F30] text-slate-700 dark:text-slate-200 disabled:opacity-40 whitespace-nowrap"
                >
                  Anterior
                </button>
                <button
                  type="button"
                  disabled={safeSectorIndex >= totalSectors - 1}
                  onClick={() => {
                    const next = Math.min(totalSectors - 1, safeSectorIndex + 1);
                    setSectorIndex(next);
                    setSelectedByteIdx(next * SECTOR_BYTES);
                  }}
                  className="px-2 py-1 text-[11px] rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161F30] text-slate-700 dark:text-slate-200 disabled:opacity-40 whitespace-nowrap"
                >
                  Próximo
                </button>
                <button
                  type="button"
                  disabled={safeSectorIndex >= totalSectors - 1}
                  onClick={() => {
                    const last = totalSectors - 1;
                    setSectorIndex(last);
                    setSelectedByteIdx(last * SECTOR_BYTES);
                  }}
                  className="px-2 py-1 text-[11px] rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161F30] text-slate-700 dark:text-slate-200 disabled:opacity-40 whitespace-nowrap"
                >
                  Fim
                </button>
              </div>
            )}
          </div>

          {/* Synchronized Hex + ASCII Byte Grid (Active 1 KiB Sector, 16 bytes/row) */}
          <div className="border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden">
            <div className={`${compact ? 'max-h-[200px]' : 'max-h-[260px]'} overflow-y-auto divide-y divide-slate-200/70 dark:divide-slate-800/70`}>
              {Array.from(
                { length: Math.ceil(sectorBytes.length / BYTES_PER_ROW) },
                (_, rowIdx) => {
                  const offset = sectorStart + rowIdx * BYTES_PER_ROW;
                  const rowBytes = Array.from(
                    sectorBytes.subarray(
                      rowIdx * BYTES_PER_ROW,
                      rowIdx * BYTES_PER_ROW + BYTES_PER_ROW
                    )
                  );
                  return (
                    <div
                      key={offset}
                      className="flex flex-wrap items-center gap-2.5 px-3 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-[#0D121C]"
                    >
                      <span className="w-16 text-slate-400 dark:text-slate-500 shrink-0">
                        0x{offset.toString(16).toUpperCase().padStart(offsetHexWidth, '0')}
                      </span>
                      <div className="flex flex-wrap items-center gap-1 flex-1 min-w-[220px]">
                        {rowBytes.map((b, col) => {
                          const idx = offset + col;
                          const selected = idx === selectedByteIdx;
                          return (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => setSelectedByteIdx(idx)}
                              className={`px-1 py-0.5 rounded text-[11px] transition-colors ${
                                selected
                                  ? 'bg-blue-600 text-white font-semibold'
                                  : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200'
                              }`}
                            >
                              {b.toString(16).toUpperCase().padStart(2, '0')}
                            </button>
                          );
                        })}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 tracking-wider">
                        {rowBytes
                          .map((b) =>
                            b >= 0x20 && b <= 0x7e ? String.fromCharCode(b) : '·'
                          )
                          .join('')}
                      </div>
                    </div>
                  );
                }
              )}
            </div>
          </div>
        </div>
      )}

      {/* Bitfield Named Breakdown (if present on preset/variable) */}
      {variable.bitFields && variable.bitFields.length > 0 && !isArbitraryBytes && (
        <div className="mt-3 pt-3 border-t border-slate-200/80 dark:border-slate-800/80">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1.5">
            Campos de Bits Mapeados
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
            {variable.bitFields.map((field) => {
              const width = field.msb - field.lsb + 1;
              const fullVal = bytesToBigInt(variable.bytes, variable.endianness);
              const mask = (1n << BigInt(width)) - 1n;
              const sliceVal = (fullVal >> BigInt(field.lsb)) & mask;
              const binSlice = sliceVal.toString(2).padStart(width, '0');
              return (
                <div
                  key={`${field.msb}-${field.lsb}`}
                  className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300"
                >
                  <span className="font-medium">{field.label}</span>
                  <span className="text-[11px] text-slate-400 dark:text-slate-500 font-mono">
                    {field.msb === field.lsb
                      ? `[b${field.msb}]`
                      : `[b${field.msb}:b${field.lsb}]`}
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-blue-600 dark:text-blue-400">
                    {width <= 8 ? `0b${binSlice}` : `0x${sliceVal.toString(16).toUpperCase()}`}
                  </span>
                  <span className="text-[11px] text-slate-400 dark:text-slate-500 font-mono tabular-nums">
                    ({sliceVal.toString(10)})
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Quick Bit Operations Toolbar */}
      <div className="mt-3.5 pt-3 border-t border-slate-200/80 dark:border-slate-800/80 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={handleInvert}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#121926] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          <FlipHorizontal2 className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Inverter (~NOT)</span>
        </button>

        {!isArbitraryBytes && (
          <>
            <button
              type="button"
              onClick={() => handleShift('shl')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#121926] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>&lt;&lt; 1</span>
            </button>

            <button
              type="button"
              onClick={() => handleShift('shr')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#121926] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              <span>&gt;&gt; 1</span>
              <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => handleShift('rol')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#121926] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>ROL</span>
            </button>

            <button
              type="button"
              onClick={() => handleShift('ror')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#121926] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>ROR</span>
            </button>
          </>
        )}

        {variable.bytes.length > 1 && (
          <button
            type="button"
            onClick={handleSwapEndian}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#121926] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Trocar Bytes</span>
          </button>
        )}

        <button
          type="button"
          onClick={handleFillZero}
          className="px-2.5 py-1.5 text-xs font-medium rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#121926] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          Zerar (0)
        </button>

        <button
          type="button"
          onClick={handleFillOnes}
          className="px-2.5 py-1.5 text-xs font-medium rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#121926] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          Preencher (1)
        </button>

        <button
          type="button"
          onClick={handleRandom}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#121926] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          <Shuffle className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Aleatório</span>
        </button>
      </div>

      {/* Live Bitwise Mask & Operation Lab */}
      {!isArbitraryBytes && (
        <div
          id="calculadora-logica"
          className="mt-3.5 pt-3 border-t border-slate-200/80 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap">
              Operação Lógica (A op B):
            </span>
            <div className="inline-flex rounded border border-slate-200 dark:border-slate-800 bg-slate-100/80 dark:bg-[#101622] p-0.5">
              {(['AND', 'OR', 'XOR', 'ADD', 'SUB'] as BitwiseOp[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setOp(mode)}
                  className={`px-2 py-1 text-[11px] font-mono font-medium rounded transition-colors whitespace-nowrap ${
                    op === mode
                      ? 'bg-white dark:bg-[#1E293B] text-blue-600 dark:text-blue-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>

            <div className="flex items-center">
              <select
                value={operandFormat}
                onChange={(e) => setOperandFormat(e.target.value as 'hex' | 'bin' | 'dec')}
                aria-label="Formato do operando B"
                className="px-2 py-1 text-xs font-mono rounded-l border border-r-0 border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#121926] text-slate-700 dark:text-slate-200 focus:outline-none"
              >
                <option value="hex">HEX</option>
                <option value="bin">BIN</option>
                <option value="dec">DEC</option>
              </select>
              <input
                type="text"
                value={operandInput}
                onChange={(e) => setOperandInput(e.target.value)}
                aria-label="Valor do operando B"
                placeholder="Operando B"
                className="w-32 px-2.5 py-1 text-xs font-mono tabular-nums rounded-r border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141B29] text-slate-900 dark:text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {previewHex && previewResultBytes ? (
              <>
                <div className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                  Resultado:{' '}
                  <strong className="text-slate-900 dark:text-white">{previewHex}</strong>
                  <span className="hidden sm:inline text-slate-400 dark:text-slate-500 ml-2">
                    ({previewBinTail})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onUpdateBytes(previewResultBytes)}
                  className="px-3 py-1.5 text-xs font-medium rounded bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                >
                  Aplicar em A
                </button>
              </>
            ) : (
              <span className="text-xs text-rose-600 dark:text-rose-400">
                {operandParsed?.error ?? 'Operando inválido'}
              </span>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
