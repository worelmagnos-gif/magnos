import { BinaryVariable } from '../types/binary';
import { bigIntToBytes } from '../utils/binaryCodec';

const now = Date.now();

function buildInitialHistory(seedBytes: ArrayLike<number>): { ts: number; numeric: number; byte0: number }[] {
  const lastByte = seedBytes[seedBytes.length - 1] ?? 0;
  return Array.from({ length: 18 }, (_, i) => ({
    ts: now - (18 - i) * 250,
    numeric: ((lastByte + i * 7) % 255),
    byte0: (lastByte ^ (i * 3)) & 0xff,
  }));
}

export const INITIAL_VARIABLES: BinaryVariable[] = [
  {
    id: 'var-adc-temp',
    name: 'Sensor ADC Temperatura',
    category: 'Telemetria',
    bitWidth: 16,
    bytes: bigIntToBytes(0x18a4n, 2, 'big'),
    endianness: 'big',
    pattern: 'sine-adc',
    streaming: true,
    updatedAt: now,
    history: buildInitialHistory([0x18, 0xa4]),
    bitFields: [
      { msb: 15, lsb: 12, label: 'Canal Mux' },
      { msb: 11, lsb: 0, label: 'Amostra 12-bit' },
    ],
  },
  {
    id: 'var-plc-status',
    name: 'Registrador Status PLC',
    category: 'Controlador',
    bitWidth: 16,
    bytes: bigIntToBytes(0x200bn, 2, 'big'),
    endianness: 'big',
    pattern: 'manual',
    streaming: false,
    updatedAt: now,
    history: buildInitialHistory([0x20, 0x0b]),
    bitFields: [
      { msb: 15, lsb: 15, label: 'Falha' },
      { msb: 14, lsb: 14, label: 'Alerta' },
      { msb: 13, lsb: 12, label: 'Modo Op' },
      { msb: 3, lsb: 3, label: 'Bomba' },
      { msb: 2, lsb: 2, label: 'Válvula' },
      { msb: 1, lsb: 1, label: 'Aquecedor' },
      { msb: 0, lsb: 0, label: 'Pronto' },
    ],
  },
  {
    id: 'var-ieee-float',
    name: 'Ponto Flutuante IEEE 754',
    category: 'Numérico',
    bitWidth: 32,
    bytes: new Uint8Array([0x42, 0xf6, 0xe6, 0x66]), // 123.45f
    endianness: 'big',
    pattern: 'manual',
    streaming: false,
    updatedAt: now,
    history: buildInitialHistory([0x42, 0xf6, 0xe6, 0x66]),
    bitFields: [
      { msb: 31, lsb: 31, label: 'Sinal' },
      { msb: 30, lsb: 23, label: 'Expoente (8b)' },
      { msb: 22, lsb: 0, label: 'Mantissa (23b)' },
    ],
  },
  {
    id: 'var-lfsr-8',
    name: 'Gerador LFSR 8-bit',
    category: 'Criptografia',
    bitWidth: 8,
    bytes: new Uint8Array([0xb4]),
    endianness: 'big',
    pattern: 'lfsr-noise',
    streaming: true,
    updatedAt: now,
    history: buildInitialHistory([0xb4]),
  },
  {
    id: 'var-can-frame',
    name: 'Quadro Barramento CAN',
    category: 'Protocolo',
    bitWidth: 64,
    bytes: new Uint8Array([0x01, 0x4f, 0x80, 0x2c, 0x9a, 0x00, 0x3e, 0xd1]),
    endianness: 'big',
    pattern: 'bit-walk',
    streaming: true,
    updatedAt: now,
    history: buildInitialHistory([0x3e, 0xd1]),
  },
  {
    id: 'var-rgba-color',
    name: 'Pixel Cor RGBA',
    category: 'Gráfico',
    bitWidth: 32,
    bytes: new Uint8Array([0x25, 0x63, 0xeb, 0xff]),
    endianness: 'big',
    pattern: 'manual',
    streaming: false,
    updatedAt: now,
    history: buildInitialHistory([0x25, 0x63, 0xeb, 0xff]),
    bitFields: [
      { msb: 31, lsb: 24, label: 'Vermelho (R)' },
      { msb: 23, lsb: 16, label: 'Verde (G)' },
      { msb: 15, lsb: 8, label: 'Azul (B)' },
      { msb: 7, lsb: 0, label: 'Alfa (A)' },
    ],
  },
  {
    id: 'var-bcd-clock',
    name: 'Relógio Tempo Real BCD',
    category: 'Sistema',
    bitWidth: 32,
    bytes: new Uint8Array([0x00, 0x14, 0x25, 0x00]),
    endianness: 'big',
    pattern: 'clock-bcd',
    streaming: true,
    updatedAt: now,
    history: buildInitialHistory([0x14, 0x25, 0x00]),
  },
  {
    id: 'var-utf8-buffer',
    name: 'Buffer Texto UTF-8',
    category: 'Memória',
    bitWidth: 'bytes',
    bytes: new TextEncoder().encode('BitScope 2026'),
    endianness: 'big',
    pattern: 'manual',
    streaming: false,
    updatedAt: now,
    history: buildInitialHistory([0x32, 0x36]),
  },
];

export const PATTERN_LABELS: Record<string, string> = {
  manual: 'Estático (Manual)',
  counter: 'Contador +1',
  'sine-adc': 'Senoidal ADC',
  'lfsr-noise': 'Pseudo-aleatório LFSR',
  'bit-walk': 'Rotação de Bit',
  'clock-bcd': 'Relógio BCD ao Vivo',
  'pwm-wave': 'Modulação PWM',
};
