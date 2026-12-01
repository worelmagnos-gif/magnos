import {
  AsciiByteInfo,
  BinaryVariable,
  BitWidth,
  BitwiseOp,
  DecodedData,
  Endianness,
  FloatBreakdown,
} from '../types/binary';

const CONTROL_CHAR_NAMES: Record<number, string> = {
  0x00: 'NUL',
  0x01: 'SOH',
  0x02: 'STX',
  0x03: 'ETX',
  0x04: 'EOT',
  0x05: 'ENQ',
  0x06: 'ACK',
  0x07: 'BEL',
  0x08: 'BS',
  0x09: 'TAB',
  0x0a: 'LF',
  0x0b: 'VT',
  0x0c: 'FF',
  0x0d: 'CR',
  0x0e: 'SO',
  0x0f: 'SI',
  0x10: 'DLE',
  0x11: 'DC1',
  0x12: 'DC2',
  0x13: 'DC3',
  0x14: 'DC4',
  0x15: 'NAK',
  0x16: 'SYN',
  0x17: 'ETB',
  0x18: 'CAN',
  0x19: 'EM',
  0x1a: 'SUB',
  0x1b: 'ESC',
  0x1c: 'FS',
  0x1d: 'GS',
  0x1e: 'RS',
  0x1f: 'US',
  0x7f: 'DEL',
};

export function widthToByteCount(bitWidth: BitWidth, currentBytesLen = 4): number {
  if (bitWidth === 'bytes') return Math.max(1, currentBytesLen);
  return bitWidth / 8;
}

export function resizeBytes(
  bytes: number[],
  targetWidth: BitWidth,
  endianness: Endianness
): number[] {
  if (targetWidth === 'bytes') {
    return bytes.length > 0 ? [...bytes] : [0];
  }
  const targetLen = targetWidth / 8;
  if (bytes.length === targetLen) return [...bytes];

  // Preserve numeric value when resizing fixed integers
  const val = bytesToBigInt(bytes.slice(0, 8), endianness);
  return bigIntToBytes(val, targetLen, endianness);
}

/**
 * Converts memory-ordered bytes to unsigned BigInt respecting endianness.
 */
export function bytesToBigInt(bytes: number[], endianness: Endianness): bigint {
  if (bytes.length === 0) return 0n;
  const ordered = endianness === 'big' ? bytes : [...bytes].reverse();
  let acc = 0n;
  for (const b of ordered) {
    acc = (acc << 8n) | BigInt(b & 0xff);
  }
  return acc;
}

/**
 * Converts unsigned BigInt to memory-ordered bytes respecting endianness.
 */
export function bigIntToBytes(
  value: bigint,
  byteCount: number,
  endianness: Endianness
): number[] {
  const mask = (1n << BigInt(byteCount * 8)) - 1n;
  let v = value & mask;
  const msbFirst: number[] = new Array(byteCount).fill(0);
  for (let i = byteCount - 1; i >= 0; i--) {
    msbFirst[i] = Number(v & 0xffn);
    v >>= 8n;
  }
  return endianness === 'big' ? msbFirst : msbFirst.reverse();
}

export function toSignedBigInt(unsignedVal: bigint, bitCount: number): bigint {
  if (bitCount <= 0) return 0n;
  const signBit = 1n << BigInt(bitCount - 1);
  const fullRange = 1n << BigInt(bitCount);
  return unsignedVal >= signBit ? unsignedVal - fullRange : unsignedVal;
}

/**
 * Gets bit at logical bitIndex (0 = LSB, bitCount - 1 = MSB)
 */
export function getLogicalBit(
  bytes: number[],
  bitIndex: number,
  endianness: Endianness
): 0 | 1 {
  if (bytes.length === 0) return 0;
  const byteOffsetFromLsb = Math.floor(bitIndex / 8);
  const bitInByte = bitIndex % 8;
  const memIndex =
    endianness === 'little'
      ? byteOffsetFromLsb
      : bytes.length - 1 - byteOffsetFromLsb;
  if (memIndex < 0 || memIndex >= bytes.length) return 0;
  return ((bytes[memIndex] >> bitInByte) & 1) as 0 | 1;
}

export function setLogicalBit(
  bytes: number[],
  bitIndex: number,
  bitVal: 0 | 1,
  endianness: Endianness
): number[] {
  const next = [...bytes];
  const byteOffsetFromLsb = Math.floor(bitIndex / 8);
  const bitInByte = bitIndex % 8;
  const memIndex =
    endianness === 'little'
      ? byteOffsetFromLsb
      : next.length - 1 - byteOffsetFromLsb;
  if (memIndex < 0 || memIndex >= next.length) return next;
  if (bitVal === 1) {
    next[memIndex] = (next[memIndex] | (1 << bitInByte)) & 0xff;
  } else {
    next[memIndex] = (next[memIndex] & ~(1 << bitInByte)) & 0xff;
  }
  return next;
}

export function toggleLogicalBit(
  bytes: number[],
  bitIndex: number,
  endianness: Endianness
): number[] {
  const current = getLogicalBit(bytes, bitIndex, endianness);
  return setLogicalBit(bytes, bitIndex, current === 1 ? 0 : 1, endianness);
}

export function invertBytes(bytes: number[]): number[] {
  return bytes.map((b) => (~b) & 0xff);
}

export function swapEndianBytes(bytes: number[]): number[] {
  return [...bytes].reverse();
}

export function shiftBytes(
  bytes: number[],
  mode: 'shl' | 'shr' | 'rol' | 'ror',
  endianness: Endianness
): number[] {
  const bitCount = bytes.length * 8;
  if (bitCount === 0) return bytes;
  const val = bytesToBigInt(bytes, endianness);
  const mask = (1n << BigInt(bitCount)) - 1n;
  let nextVal = val;

  if (mode === 'shl') {
    nextVal = (val << 1n) & mask;
  } else if (mode === 'shr') {
    nextVal = val >> 1n;
  } else if (mode === 'rol') {
    const msb = (val >> BigInt(bitCount - 1)) & 1n;
    nextVal = ((val << 1n) & mask) | msb;
  } else if (mode === 'ror') {
    const lsb = val & 1n;
    nextVal = (val >> 1n) | (lsb << BigInt(bitCount - 1));
  }
  return bigIntToBytes(nextVal, bytes.length, endianness);
}

export function applyBitwiseOp(
  bytesA: number[],
  bytesB: number[],
  op: BitwiseOp,
  endianness: Endianness
): number[] {
  const len = bytesA.length;
  const valA = bytesToBigInt(bytesA, endianness);
  const valB = bytesToBigInt(bytesB, endianness);
  const mask = (1n << BigInt(len * 8)) - 1n;
  let res = 0n;

  switch (op) {
    case 'AND':
      res = valA & valB;
      break;
    case 'OR':
      res = valA | valB;
      break;
    case 'XOR':
      res = valA ^ valB;
      break;
    case 'ADD':
      res = (valA + valB) & mask;
      break;
    case 'SUB':
      res = (valA - valB) & mask;
      break;
  }
  return bigIntToBytes(res, len, endianness);
}

export function decodeFloat32(
  bytes: number[],
  endianness: Endianness
): FloatBreakdown | null {
  if (bytes.length < 4) return null;
  const buf = new ArrayBuffer(4);
  const view = new DataView(buf);
  for (let i = 0; i < 4; i++) {
    view.setUint8(i, bytes[i] & 0xff);
  }
  const little = endianness === 'little';
  const value = view.getFloat32(0, little);
  const rawUint = view.getUint32(0, little);
  const bin = rawUint.toString(2).padStart(32, '0');
  const sign = Number(bin[0]) as 0 | 1;
  const exponentBits = bin.slice(1, 9);
  const exponentDecimal = parseInt(exponentBits, 2);
  const mantissaBits = bin.slice(9);
  const isSpecial = exponentDecimal === 255;

  let formatted: string;
  if (Number.isNaN(value)) formatted = 'NaN';
  else if (!Number.isFinite(value)) formatted = value > 0 ? '+Infinity' : '-Infinity';
  else if (Object.is(value, -0)) formatted = '-0.0';
  else if (Math.abs(value) !== 0 && (Math.abs(value) < 1e-5 || Math.abs(value) >= 1e7)) {
    formatted = value.toExponential(6);
  } else {
    formatted = Number(value.toPrecision(7)).toString();
  }

  return {
    value,
    formatted,
    isSpecial,
    sign,
    exponentBits,
    exponentDecimal,
    exponentUnbiased: exponentDecimal - 127,
    mantissaBits,
  };
}

export function decodeFloat64(
  bytes: number[],
  endianness: Endianness
): FloatBreakdown | null {
  if (bytes.length < 8) return null;
  const buf = new ArrayBuffer(8);
  const view = new DataView(buf);
  for (let i = 0; i < 8; i++) {
    view.setUint8(i, bytes[i] & 0xff);
  }
  const little = endianness === 'little';
  const value = view.getFloat64(0, little);
  const rawBig = view.getBigUint64(0, little);
  const bin = rawBig.toString(2).padStart(64, '0');
  const sign = Number(bin[0]) as 0 | 1;
  const exponentBits = bin.slice(1, 12);
  const exponentDecimal = parseInt(exponentBits, 2);
  const mantissaBits = bin.slice(12);
  const isSpecial = exponentDecimal === 2047;

  let formatted: string;
  if (Number.isNaN(value)) formatted = 'NaN';
  else if (!Number.isFinite(value)) formatted = value > 0 ? '+Infinity' : '-Infinity';
  else if (Object.is(value, -0)) formatted = '-0.0';
  else if (Math.abs(value) !== 0 && (Math.abs(value) < 1e-6 || Math.abs(value) >= 1e9)) {
    formatted = value.toExponential(8);
  } else {
    formatted = Number(value.toPrecision(12)).toString();
  }

  return {
    value,
    formatted,
    isSpecial,
    sign,
    exponentBits,
    exponentDecimal,
    exponentUnbiased: exponentDecimal - 1023,
    mantissaBits,
  };
}

export function bytesToBase64(bytes: number[]): string {
  if (bytes.length === 0) return '';
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i] & 0xff);
  }
  try {
    return btoa(binary);
  } catch {
    return '';
  }
}

export function decodeAllInterpretations(
  bytes: number[],
  _bitWidth: BitWidth,
  endianness: Endianness
): DecodedData {
  const safeBytes = bytes.length > 0 ? bytes : [0];
  const byteCount = safeBytes.length;
  const bitCount = byteCount * 8;

  // Logical MSB-first bytes (for numeric binary/hex display)
  const logicalBytes = endianness === 'big' ? safeBytes : [...safeBytes].reverse();
  const binaryRaw = logicalBytes.map((b) => (b & 0xff).toString(2).padStart(8, '0')).join('');
  const binaryGrouped =
    binaryRaw.match(/.{1,4}/g)?.join(' ') ?? binaryRaw;

  const hexRaw = logicalBytes
    .map((b) => (b & 0xff).toString(16).toUpperCase().padStart(2, '0'))
    .join('');
  const hexPrefixed = `0x${hexRaw}`;
  const hexSpaced = safeBytes
    .map((b) => (b & 0xff).toString(16).toUpperCase().padStart(2, '0'))
    .join(' ');

  // BigInt numeric (cap unsigned/signed string up to 64 bytes cleanly)
  const numericSlice = safeBytes.slice(0, 64);
  const unsignedBig = bytesToBigInt(numericSlice, endianness);
  const signedBig = toSignedBigInt(unsignedBig, numericSlice.length * 8);

  const octalPrefixed = `0o${unsignedBig.toString(8)}`;

  // Standard fixed-width slices from memory bytes
  const lsbByte = endianness === 'little' ? safeBytes[0] : safeBytes[safeBytes.length - 1];
  const uint8 = lsbByte & 0xff;
  const int8 = uint8 >= 128 ? uint8 - 256 : uint8;

  let uint16: number | null = null;
  let int16: number | null = null;
  if (safeBytes.length >= 2) {
    const u16 = Number(bytesToBigInt(safeBytes.slice(0, 2), endianness));
    uint16 = u16;
    int16 = u16 >= 32768 ? u16 - 65536 : u16;
  }

  let uint32: number | null = null;
  let int32: number | null = null;
  if (safeBytes.length >= 4) {
    const u32 = Number(bytesToBigInt(safeBytes.slice(0, 4), endianness));
    uint32 = u32;
    int32 = u32 >= 2147483648 ? u32 - 4294967296 : u32;
  }

  // ASCII / UTF-8
  const asciiBytes: AsciiByteInfo[] = safeBytes.map((b, idx) => {
    const val = b & 0xff;
    const hex = val.toString(16).toUpperCase().padStart(2, '0');
    const binary = val.toString(2).padStart(8, '0');
    const controlName = CONTROL_CHAR_NAMES[val] ?? null;
    const isPrintable = val >= 0x20 && val <= 0x7e;
    return {
      index: idx,
      byte: val,
      hex,
      binary,
      char: isPrintable ? String.fromCharCode(val) : '·',
      isControl: !isPrintable,
      controlName,
    };
  });

  let utf8Text = '';
  try {
    const decoder = new TextDecoder('utf-8', { fatal: false });
    utf8Text = decoder.decode(new Uint8Array(safeBytes));
  } catch {
    utf8Text = asciiBytes.map((a) => a.char).join('');
  }

  // Endianness comparisons (same memory bytes interpreted both ways)
  const bigEndianUint = bytesToBigInt(numericSlice, 'big');
  const littleEndianUint = bytesToBigInt(numericSlice, 'little');
  const bigEndianHex =
    '0x' +
    safeBytes.map((b) => (b & 0xff).toString(16).toUpperCase().padStart(2, '0')).join('');
  const littleEndianHex =
    '0x' +
    [...safeBytes]
      .reverse()
      .map((b) => (b & 0xff).toString(16).toUpperCase().padStart(2, '0'))
      .join('');

  // IPv4 & Color for 3/4-byte variables
  const ipv4 =
    safeBytes.length === 4
      ? safeBytes.map((b) => b & 0xff).join('.')
      : null;

  let colorHex: string | null = null;
  let colorCss: string | null = null;
  if (safeBytes.length === 3) {
    const [r, g, b] = safeBytes;
    colorHex = `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`.toUpperCase();
    colorCss = `rgb(${r}, ${g}, ${b})`;
  } else if (safeBytes.length === 4) {
    const [r, g, b, a] = safeBytes;
    colorHex = `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}${a.toString(16).padStart(2, '0')}`.toUpperCase();
    colorCss = `rgba(${r}, ${g}, ${b}, ${(a / 255).toFixed(2)})`;
  }

  // Binary statistics
  let onesCount = 0;
  for (const ch of binaryRaw) {
    if (ch === '1') onesCount++;
  }
  const zerosCount = bitCount - onesCount;
  const densityPct = bitCount > 0 ? Math.round((onesCount / bitCount) * 1000) / 10 : 0;
  const parity: 'Par' | 'Ímpar' = onesCount % 2 === 0 ? 'Par' : 'Ímpar';
  const msb = (binaryRaw[0] === '1' ? 1 : 0) as 0 | 1;
  const lsb = (binaryRaw[binaryRaw.length - 1] === '1' ? 1 : 0) as 0 | 1;

  return {
    byteCount,
    bitCount,
    unsignedStr: unsignedBig.toString(10),
    signedStr: signedBig.toString(10),
    uint8,
    int8,
    uint16,
    int16,
    uint32,
    int32,
    binaryRaw,
    binaryGrouped,
    hexRaw,
    hexPrefixed,
    hexSpaced,
    octalPrefixed,
    base64: bytesToBase64(safeBytes),
    utf8Text,
    asciiBytes,
    float32: decodeFloat32(safeBytes, endianness),
    float64: decodeFloat64(safeBytes, endianness),
    bigEndianHex,
    bigEndianUint: bigEndianUint.toString(10),
    littleEndianHex,
    littleEndianUint: littleEndianUint.toString(10),
    ipv4,
    colorHex,
    colorCss,
    stats: {
      totalBits: bitCount,
      onesCount,
      zerosCount,
      densityPct,
      parity,
      msb,
      lsb,
    },
  };
}

export interface ParseResult {
  ok: boolean;
  bytes?: number[];
  error?: string;
}

export function parseBinaryInput(
  input: string,
  bitWidth: BitWidth,
  endianness: Endianness
): ParseResult {
  const cleaned = input.replace(/^0b/i, '').replace(/[\s_]/g, '');
  if (!cleaned) return { ok: false, error: 'Digite ao menos um bit (0 ou 1).' };
  if (!/^[01]+$/.test(cleaned)) {
    return { ok: false, error: 'Binário aceita apenas dígitos 0 e 1.' };
  }
  if (bitWidth === 'bytes') {
    const paddedLen = Math.ceil(cleaned.length / 8) * 8;
    const padded = cleaned.padStart(paddedLen, '0');
    const out: number[] = [];
    for (let i = 0; i < padded.length; i += 8) {
      out.push(parseInt(padded.slice(i, i + 8), 2));
    }
    return { ok: true, bytes: endianness === 'big' ? out : out.reverse() };
  }
  const val = BigInt('0b' + cleaned);
  return { ok: true, bytes: bigIntToBytes(val, bitWidth / 8, endianness) };
}

export function parseHexInput(
  input: string,
  bitWidth: BitWidth,
  endianness: Endianness
): ParseResult {
  const cleaned = input.replace(/^0x/i, '').replace(/[\s_:.-]/g, '');
  if (!cleaned) return { ok: false, error: 'Digite dígitos hexadecimais (0-9, A-F).' };
  if (!/^[0-9a-fA-F]+$/.test(cleaned)) {
    return { ok: false, error: 'Hexadecimal inválido. Use apenas 0-9 e A-F.' };
  }
  if (bitWidth === 'bytes') {
    const padded = cleaned.length % 2 === 1 ? '0' + cleaned : cleaned;
    const out: number[] = [];
    for (let i = 0; i < padded.length; i += 2) {
      out.push(parseInt(padded.slice(i, i + 2), 16));
    }
    return { ok: true, bytes: endianness === 'big' ? out : out.reverse() };
  }
  const val = BigInt('0x' + cleaned);
  return { ok: true, bytes: bigIntToBytes(val, bitWidth / 8, endianness) };
}

export function parseDecimalInput(
  input: string,
  bitWidth: BitWidth,
  endianness: Endianness,
  currentBytesLen = 4
): ParseResult {
  const cleaned = input.trim().replace(/[\s_]/g, '');
  if (!cleaned) return { ok: false, error: 'Digite um número inteiro.' };
  if (!/^-?\d+$/.test(cleaned)) {
    return { ok: false, error: 'Decimal inválido. Use apenas dígitos e sinal "-".' };
  }
  try {
    let val = BigInt(cleaned);
    const byteCount = widthToByteCount(bitWidth, currentBytesLen);
    if (val < 0n) {
      const range = 1n << BigInt(byteCount * 8);
      val = ((val % range) + range) % range;
    }
    return { ok: true, bytes: bigIntToBytes(val, byteCount, endianness) };
  } catch {
    return { ok: false, error: 'Número fora do formato suportado.' };
  }
}

export function parseUtf8Input(
  input: string,
  bitWidth: BitWidth
): ParseResult {
  const encoder = new TextEncoder();
  const encoded = Array.from(encoder.encode(input));
  if (bitWidth === 'bytes') {
    return { ok: true, bytes: encoded.length > 0 ? encoded : [0] };
  }
  const targetLen = bitWidth / 8;
  const out = new Array(targetLen).fill(0);
  for (let i = 0; i < Math.min(encoded.length, targetLen); i++) {
    out[i] = encoded[i];
  }
  return { ok: true, bytes: out };
}

export function parseFloatInput(
  input: string,
  bitWidth: BitWidth,
  endianness: Endianness
): ParseResult {
  const num = Number(input.trim().replace(',', '.'));
  if (Number.isNaN(num) && input.trim().toLowerCase() !== 'nan') {
    return { ok: false, error: 'Número real (IEEE-754) inválido.' };
  }
  if (bitWidth === 64) {
    const buf = new ArrayBuffer(8);
    const view = new DataView(buf);
    view.setFloat64(0, num, endianness === 'little');
    return { ok: true, bytes: Array.from(new Uint8Array(buf)) };
  }
  const buf = new ArrayBuffer(4);
  const view = new DataView(buf);
  view.setFloat32(0, num, endianness === 'little');
  return { ok: true, bytes: Array.from(new Uint8Array(buf)) };
}

/**
 * Generates next real-time state for a streaming variable.
 */
export function stepVariableStream(
  variable: BinaryVariable,
  tick: number
): BinaryVariable {
  if (!variable.streaming || variable.pattern === 'manual') {
    return variable;
  }

  const byteCount = variable.bytes.length;
  const bitCount = byteCount * 8;
  const mask = (1n << BigInt(bitCount)) - 1n;
  let current = bytesToBigInt(variable.bytes, variable.endianness);
  let nextVal = current;

  switch (variable.pattern) {
    case 'counter': {
      nextVal = (current + 1n) & mask;
      break;
    }
    case 'sine-adc': {
      // 12-bit or full-width smooth sine oscillation + channel mux bits if 16-bit
      const phase = tick * 0.22;
      if (bitCount === 16) {
        const mux = (Math.floor(tick / 20) % 4) & 0x0f;
        const adc = Math.round(2047.5 + 1850 * Math.sin(phase) + (Math.random() - 0.5) * 28);
        const clamped = Math.max(0, Math.min(4095, adc));
        nextVal = BigInt((mux << 12) | clamped);
      } else {
        const maxVal = Math.min(Number(mask), 65535);
        const sample = Math.round((maxVal / 2) * (1 + Math.sin(phase)));
        nextVal = BigInt(sample) & mask;
      }
      break;
    }
    case 'lfsr-noise': {
      // 8/16/32/64-bit maximal-length LFSR style step
      const seed = current === 0n ? 0xACE1n : current;
      const bit0 = seed & 1n;
      const bit2 = (seed >> 2n) & 1n;
      const bit3 = (seed >> 3n) & 1n;
      const bit5 = (seed >> 5n) & 1n;
      const feedback = bit0 ^ bit2 ^ bit3 ^ bit5;
      nextVal = ((seed >> 1n) | (feedback << BigInt(bitCount - 1))) & mask;
      break;
    }
    case 'bit-walk': {
      if (current === 0n) {
        nextVal = 1n;
      } else {
        const msb = (current >> BigInt(bitCount - 1)) & 1n;
        nextVal = ((current << 1n) & mask) | msb;
      }
      break;
    }
    case 'clock-bcd': {
      const now = new Date();
      const h = now.getHours();
      const m = now.getMinutes();
      const s = now.getSeconds();
      const bcd = (n: number) => ((Math.floor(n / 10) << 4) | (n % 10)) & 0xff;
      if (byteCount >= 3) {
        const bytes = new Array(byteCount).fill(0);
        bytes[byteCount - 3] = bcd(h);
        bytes[byteCount - 2] = bcd(m);
        bytes[byteCount - 1] = bcd(s);
        nextVal = bytesToBigInt(bytes, 'big') & mask;
      } else {
        nextVal = BigInt(bcd(s)) & mask;
      }
      break;
    }
    case 'pwm-wave': {
      const dutyCycle = (tick % 16);
      let pattern = 0n;
      for (let i = 0; i < Math.min(bitCount, 32); i++) {
        if ((i % 16) < dutyCycle) {
          pattern |= 1n << BigInt(i);
        }
      }
      nextVal = pattern & mask;
      break;
    }
  }

  const nextBytes = bigIntToBytes(nextVal, byteCount, variable.endianness);
  const numericPreview = Number(nextVal & 0xffffffffn);
  const lsbByte =
    variable.endianness === 'little'
      ? nextBytes[0]
      : nextBytes[nextBytes.length - 1];

  const nextHistory = [
    ...variable.history.slice(-39),
    { ts: Date.now(), numeric: numericPreview, byte0: lsbByte ?? 0 },
  ];

  return {
    ...variable,
    bytes: nextBytes,
    updatedAt: Date.now(),
    history: nextHistory,
  };
}

export function appendHistorySample(variable: BinaryVariable): BinaryVariable {
  const val = bytesToBigInt(variable.bytes.slice(0, 8), variable.endianness);
  const numericPreview = Number(val & 0xffffffffn);
  const lsbByte =
    variable.endianness === 'little'
      ? variable.bytes[0]
      : variable.bytes[variable.bytes.length - 1];

  return {
    ...variable,
    updatedAt: Date.now(),
    history: [
      ...variable.history.slice(-39),
      { ts: Date.now(), numeric: numericPreview, byte0: lsbByte ?? 0 },
    ],
  };
}
