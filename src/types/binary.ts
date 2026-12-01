export type BitWidth = 8 | 16 | 32 | 64 | 'bytes';

export type Endianness = 'big' | 'little';

export type StreamPattern =
  | 'manual'
  | 'counter'
  | 'sine-adc'
  | 'lfsr-noise'
  | 'bit-walk'
  | 'clock-bcd'
  | 'pwm-wave';

export type BitwiseOp = 'AND' | 'OR' | 'XOR' | 'ADD' | 'SUB';

export interface BitFieldRule {
  msb: number; // inclusive, 0-indexed from LSB
  lsb: number; // inclusive
  label: string;
}

export interface HistorySample {
  ts: number;
  numeric: number;
  byte0: number; // LSB byte for 8-channel logic analyzer
}

export interface BinaryVariable {
  id: string;
  name: string;
  category: string;
  bitWidth: BitWidth;
  bytes: Uint8Array; // length 1, 2, 4, 8, or up to 32 MiB for 'bytes'
  endianness: Endianness;
  pattern: StreamPattern;
  streaming: boolean;
  updatedAt: number;
  history: HistorySample[];
  bitFields?: BitFieldRule[];
}

export interface FloatBreakdown {
  value: number;
  formatted: string;
  isSpecial: boolean;
  sign: 0 | 1;
  exponentBits: string;
  exponentDecimal: number;
  exponentUnbiased: number;
  mantissaBits: string;
}

export interface AsciiByteInfo {
  index: number;
  byte: number;
  hex: string;
  binary: string;
  char: string;
  isControl: boolean;
  controlName: string | null;
}

export interface DecodedData {
  byteCount: number;
  bitCount: number;
  unsignedStr: string;
  signedStr: string;
  uint8: number;
  int8: number;
  uint16: number | null;
  int16: number | null;
  uint32: number | null;
  int32: number | null;
  binaryRaw: string;
  binaryGrouped: string;
  hexRaw: string;
  hexPrefixed: string;
  hexSpaced: string;
  octalPrefixed: string;
  base64: string;
  utf8Text: string;
  asciiBytes: AsciiByteInfo[];
  float32: FloatBreakdown | null;
  float64: FloatBreakdown | null;
  bigEndianHex: string;
  bigEndianUint: string;
  littleEndianHex: string;
  littleEndianUint: string;
  ipv4: string | null;
  colorHex: string | null;
  colorCss: string | null;
  stats: {
    totalBits: number;
    onesCount: number;
    zerosCount: number;
    densityPct: number;
    parity: 'Par' | 'Ímpar';
    msb: 0 | 1;
    lsb: 0 | 1;
  };
}
