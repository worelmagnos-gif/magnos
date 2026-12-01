import { jsPDF } from 'jspdf';
import { BinaryVariable, DecodedData } from '../types/binary';
import { bytesToBigInt, formatBitsMetric, formatBytesMetric } from './binaryCodec';

/**
 * Sanitizes Unicode text to Latin-1 / WinAnsi-safe characters so built-in PDF fonts
 * render Portuguese accents cleanly without garbled glyphs.
 */
export function sanitizePdfText(input: string): string {
  return input
    .replace(/\u2192/g, '->')
    .replace(/\u2194/g, '<->')
    .replace(/\u2014/g, '-')
    .replace(/\u2013/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u0394/g, 'Delta ')
    .replace(/\u00b7/g, '.')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[^\x09\x0a\x0d\x20-\xff]/g, '?');
}

export interface NaturalLanguageTranslation {
  headline: string;
  paragraphs: { title: string; body: string }[];
  mappedFields: { label: string; range: string; binary: string; value: string; meaning: string }[];
}

export function buildNaturalLanguageTranslation(
  variable: BinaryVariable,
  decoded: DecodedData
): NaturalLanguageTranslation {
  const byteSizeLabel = formatBytesMetric(decoded.byteCount);
  const bitSizeLabel = formatBitsMetric(decoded.bitCount);
  const endianLabel =
    variable.endianness === 'big'
      ? 'Big-Endian (byte mais significativo no menor endereco de memoria)'
      : 'Little-Endian (byte menos significativo no menor endereco de memoria)';

  const headline = `${variable.name}: ${byteSizeLabel} (${bitSizeLabel}) em ${
    variable.endianness === 'big' ? 'Big-Endian' : 'Little-Endian'
  }`;

  const paragraphs: { title: string; body: string }[] = [];

  // 1. Identidade e Estrutura Física
  paragraphs.push({
    title: '1. Estrutura Fisica e Organizacao na Memoria',
    body:
      `Esta variavel pertence a categoria "${variable.category}" e ocupa exatamente ${decoded.byteCount.toLocaleString('pt-BR')} ` +
      `${decoded.byteCount === 1 ? 'byte' : 'bytes'} (${decoded.bitCount.toLocaleString('pt-BR')} bits = ${bitSizeLabel}). ` +
      `Os dados estao organizados em ${endianLabel}. O bit mais significativo (MSB) vale ${decoded.stats.msb} e o bit menos significativo (LSB) vale ${decoded.stats.lsb}.`,
  });

  // 2. Significado Numerico
  const signedNote =
    decoded.stats.msb === 1
      ? `Como o bit de sinal (MSB) esta em 1, em representacao com sinal (Complemento de 2) o valor representa um numero negativo (${decoded.signedStr}).`
      : `Como o bit de sinal (MSB) esta em 0, o numero positivo em Complemento de 2 coincide com o valor sem sinal (${decoded.signedStr}).`;

  let floatNote = '';
  if (decoded.float32) {
    const f = decoded.float32;
    floatNote =
      ` Interpretado como ponto flutuante IEEE-754 de 32 bits (Float32), equivale a ${f.formatted} ` +
      `(bit de sinal ${f.sign === 1 ? 'negativo [1]' : 'positivo [0]'}, expoente ${f.exponentDecimal} com vies -127 = ${f.exponentUnbiased >= 0 ? `+${f.exponentUnbiased}` : f.exponentUnbiased}).`;
  }
  if (decoded.float64) {
    floatNote += ` Em precisao dupla de 64 bits (Float64), corresponde a ${decoded.float64.formatted}.`;
  }

  paragraphs.push({
    title: '2. Traducao Numerica (Inteiros e Ponto Flutuante)',
    body:
      `Lido como inteiro natural sem sinal, o padrao binario equivale ao numero decimal ${decoded.unsignedStr} ` +
      `(hexadecimal ${decoded.hexPrefixed}, octal ${decoded.octalPrefixed}). ${signedNote}${floatNote}`,
  });

  // 3. Traducao Textual (ASCII / UTF-8)
  const printableCount = decoded.asciiBytes.filter((b) => !b.isControl).length;
  const controlNames = Array.from(
    new Set(decoded.asciiBytes.filter((b) => b.controlName).map((b) => b.controlName!))
  );
  const cleanPreview = decoded.utf8Text.replace(/[\x00-\x1f\x7f]/g, '.').slice(0, 120);
  paragraphs.push({
    title: '3. Leitura como Texto (ASCII / UTF-8)',
    body:
      decoded.byteCount > 256
        ? `Por se tratar de um buffer estendido (${byteSizeLabel}), a leitura textual analisa os primeiros 256 bytes: "${cleanPreview}".`
        : printableCount > 0
          ? `Quando decodificados como texto UTF-8/ASCII, os bytes formam a sequencia "${cleanPreview || '(vazio)'}" ` +
            `(${printableCount} de ${Math.min(decoded.byteCount, 64)} bytes analisados sao caracteres imprimiveis${
              controlNames.length > 0 ? `; caracteres de controle presentes: ${controlNames.join(', ')}` : ''
            }).`
          : `Os bytes atuais nao formam texto imprimivel padrao (contem apenas bytes de controle ou dados binarios brutos${
              controlNames.length > 0 ? `: ${controlNames.join(', ')}` : ''
            }).`,
  });

  // 4. Contexto de Protocolo / Cores / Campos Mapeados
  const mappedFields: NaturalLanguageTranslation['mappedFields'] = [];
  if (variable.bitFields && variable.bitFields.length > 0 && variable.bitWidth !== 'bytes') {
    const fullVal = bytesToBigInt(variable.bytes, variable.endianness);
    for (const field of variable.bitFields) {
      const width = field.msb - field.lsb + 1;
      const mask = (1n << BigInt(width)) - 1n;
      const sliceVal = (fullVal >> BigInt(field.lsb)) & mask;
      const bin = sliceVal.toString(2).padStart(width, '0');
      const meaning =
        width === 1
          ? sliceVal === 1n
            ? `Flag "${field.label}" ATIVA (bit = 1)`
            : `Flag "${field.label}" INATIVA (bit = 0)`
          : `Campo "${field.label}" com valor decimal ${sliceVal.toString(10)} (0x${sliceVal.toString(16).toUpperCase()})`;
      mappedFields.push({
        label: field.label,
        range: field.msb === field.lsb ? `b${field.msb}` : `b${field.msb}..b${field.lsb}`,
        binary: `0b${bin}`,
        value: `${sliceVal.toString(10)} (0x${sliceVal.toString(16).toUpperCase()})`,
        meaning,
      });
    }
    paragraphs.push({
      title: '4. Decodificacao dos Campos de Bits (Registrador/Protocolo)',
      body: mappedFields.map((f) => `${f.range} -> ${f.meaning}`).join('; ') + '.',
    });
  } else if (decoded.ipv4 || decoded.colorHex) {
    const extra: string[] = [];
    if (decoded.ipv4) extra.push(`Endereco de rede IPv4 equivalente: ${decoded.ipv4}`);
    if (decoded.colorHex && decoded.colorCss) {
      extra.push(`Amostra cromatica RGB/RGBA: ${decoded.colorHex} (${decoded.colorCss})`);
    }
    paragraphs.push({
      title: '4. Interpretacao Contextual (Rede e Graficos)',
      body: extra.join('. ') + '.',
    });
  }

  // 5. Estatisticas e Endianness
  paragraphs.push({
    title: '5. Densidade de Bits, Paridade e Ordem de Bytes',
    body:
      `Em todo o conjunto de dados existem ${decoded.stats.onesCount.toLocaleString('pt-BR')} bits em nivel logico 1 ` +
      `(${decoded.stats.densityPct}% de densidade) e ${decoded.stats.zerosCount.toLocaleString('pt-BR')} bits em nivel 0, ` +
      `resultando em paridade ${decoded.stats.parity}. ` +
      (decoded.byteCount > 1
        ? `Se os mesmos bytes fossem lidos na ordem oposta, valeriam ${decoded.bigEndianHex} em Big-Endian (${decoded.bigEndianUint}) contra ${decoded.littleEndianHex} em Little-Endian (${decoded.littleEndianUint}).`
        : 'Por possuir apenas 1 byte, a leitura e identica em Big-Endian e Little-Endian.'),
  });

  return { headline, paragraphs, mappedFields };
}

class PdfCursor {
  doc: jsPDF;
  y: number;
  readonly pageW: number;
  readonly pageH: number;
  readonly marginX = 16;
  readonly contentW: number;

  constructor(doc: jsPDF) {
    this.doc = doc;
    this.pageW = doc.internal.pageSize.getWidth();
    this.pageH = doc.internal.pageSize.getHeight();
    this.contentW = this.pageW - this.marginX * 2;
    this.y = 20;
  }

  ensureSpace(neededMm: number) {
    if (this.y + neededMm > this.pageH - 18) {
      this.doc.addPage();
      this.y = 18;
    }
  }

  drawBanner(title: string, subtitle: string, metaRight: string) {
    this.doc.setFillColor(15, 23, 42); // slate-900
    this.doc.rect(0, 0, this.pageW, 30, 'F');
    this.doc.setFillColor(37, 99, 235); // blue-600 accent strip
    this.doc.rect(0, 30, this.pageW, 1.5, 'F');

    this.doc.setTextColor(255, 255, 255);
    this.doc.setFont('helvetica', 'bold');
    this.doc.setFontSize(15);
    this.doc.text(sanitizePdfText(title), this.marginX, 13);

    this.doc.setFont('helvetica', 'normal');
    this.doc.setFontSize(9.5);
    this.doc.setTextColor(191, 219, 254);
    this.doc.text(sanitizePdfText(subtitle), this.marginX, 21);

    this.doc.setFontSize(8);
    this.doc.setTextColor(148, 163, 184);
    this.doc.text(sanitizePdfText(metaRight), this.pageW - this.marginX, 13, {
      align: 'right',
    });

    this.y = 40;
  }

  drawSectionTitle(title: string) {
    this.ensureSpace(14);
    this.doc.setFont('helvetica', 'bold');
    this.doc.setFontSize(11.5);
    this.doc.setTextColor(15, 23, 42);
    this.doc.text(sanitizePdfText(title), this.marginX, this.y);
    this.y += 2;
    this.doc.setDrawColor(203, 213, 225);
    this.doc.setLineWidth(0.3);
    this.doc.line(this.marginX, this.y, this.pageW - this.marginX, this.y);
    this.y += 5;
  }

  drawParagraph(title: string, body: string) {
    const cleanTitle = sanitizePdfText(title);
    const cleanBody = sanitizePdfText(body);
    this.doc.setFont('helvetica', 'normal');
    this.doc.setFontSize(9.5);
    const lines = this.doc.splitTextToSize(cleanBody, this.contentW - 4) as string[];
    const blockHeight = 6 + lines.length * 4.4 + 4;
    this.ensureSpace(blockHeight);

    this.doc.setFont('helvetica', 'bold');
    this.doc.setFontSize(9.5);
    this.doc.setTextColor(30, 64, 175);
    this.doc.text(cleanTitle, this.marginX, this.y);
    this.y += 4.8;

    this.doc.setFont('helvetica', 'normal');
    this.doc.setFontSize(9.2);
    this.doc.setTextColor(51, 65, 85);
    this.doc.text(lines, this.marginX + 2, this.y);
    this.y += lines.length * 4.4 + 3.5;
  }

  drawKeyValueTable(rows: { label: string; value: string; mono?: boolean }[]) {
    const labelW = 54;
    const valueW = this.contentW - labelW - 4;

    for (let idx = 0; idx < rows.length; idx++) {
      const row = rows[idx];
      const cleanLabel = sanitizePdfText(row.label);
      const cleanValue = sanitizePdfText(row.value || '-');

      this.doc.setFont(row.mono ? 'courier' : 'helvetica', 'normal');
      this.doc.setFontSize(8.5);
      const valLines = this.doc.splitTextToSize(cleanValue, valueW) as string[];
      const rowH = Math.max(6.5, valLines.length * 4 + 2.5);

      this.ensureSpace(rowH + 1);

      if (idx % 2 === 0) {
        this.doc.setFillColor(248, 250, 252);
        this.doc.rect(this.marginX, this.y - 4.2, this.contentW, rowH, 'F');
      }

      this.doc.setFont('helvetica', 'bold');
      this.doc.setFontSize(8.5);
      this.doc.setTextColor(71, 85, 105);
      this.doc.text(cleanLabel, this.marginX + 2, this.y);

      this.doc.setFont(row.mono ? 'courier' : 'helvetica', 'normal');
      this.doc.setFontSize(8.5);
      this.doc.setTextColor(15, 23, 42);
      this.doc.text(valLines, this.marginX + labelW, this.y);

      this.y += rowH;
    }
    this.y += 3;
  }

  drawTable(
    headers: string[],
    colWidths: number[],
    rows: string[][],
    monoCols: number[] = []
  ) {
    const headerH = 7;
    this.ensureSpace(headerH + 8);

    const drawHeader = () => {
      this.doc.setFillColor(226, 232, 240);
      this.doc.rect(this.marginX, this.y - 4.5, this.contentW, headerH, 'F');
      this.doc.setFont('helvetica', 'bold');
      this.doc.setFontSize(8.2);
      this.doc.setTextColor(15, 23, 42);
      let x = this.marginX + 2;
      headers.forEach((h, i) => {
        this.doc.text(sanitizePdfText(h), x, this.y);
        x += colWidths[i];
      });
      this.y += headerH - 1;
    };

    drawHeader();

    rows.forEach((r, rowIdx) => {
      const wrappedCells = r.map((cell, i) => {
        this.doc.setFont(monoCols.includes(i) ? 'courier' : 'helvetica', 'normal');
        this.doc.setFontSize(8);
        return this.doc.splitTextToSize(sanitizePdfText(cell), colWidths[i] - 3) as string[];
      });
      const maxLines = Math.max(...wrappedCells.map((c) => c.length));
      const rowH = Math.max(6, maxLines * 3.8 + 2.2);

      if (this.y + rowH > this.pageH - 18) {
        this.doc.addPage();
        this.y = 18;
        drawHeader();
      }

      if (rowIdx % 2 === 1) {
        this.doc.setFillColor(248, 250, 252);
        this.doc.rect(this.marginX, this.y - 4, this.contentW, rowH, 'F');
      }

      let x = this.marginX + 2;
      wrappedCells.forEach((lines, i) => {
        this.doc.setFont(monoCols.includes(i) ? 'courier' : 'helvetica', 'normal');
        this.doc.setFontSize(8);
        this.doc.setTextColor(30, 41, 59);
        this.doc.text(lines, x, this.y);
        x += colWidths[i];
      });

      this.y += rowH;
    });

    this.y += 4;
  }

  finalizeFooters(footerLabel: string) {
    const total = this.doc.getNumberOfPages();
    for (let i = 1; i <= total; i++) {
      this.doc.setPage(i);
      this.doc.setDrawColor(226, 232, 240);
      this.doc.setLineWidth(0.25);
      this.doc.line(this.marginX, this.pageH - 12, this.pageW - this.marginX, this.pageH - 12);
      this.doc.setFont('helvetica', 'normal');
      this.doc.setFontSize(8);
      this.doc.setTextColor(100, 116, 139);
      this.doc.text(sanitizePdfText(footerLabel), this.marginX, this.pageH - 7.5);
      this.doc.text(`Pagina ${i} de ${total}`, this.pageW - this.marginX, this.pageH - 7.5, {
        align: 'right',
      });
    }
  }
}

function appendTranslationReferenceGuide(c: PdfCursor) {
  c.drawSectionTitle('Guia de Traducao: Linguagem Binaria para Linguagem Natural');
  c.drawParagraph(
    'Principio Fundamental (Base 2 para Conceitos Humanos)',
    'Na computacao, toda informacao e armazenada como sequencias de bits (0 = nivel baixo/desligado, 1 = nivel alto/ligado). ' +
      'Agrupamentos de 8 bits formam 1 byte (256 combinacoes possiveis, de 0 a 255). A traducao para linguagem natural depende do tipo de dado atribuido aquele endereco de memoria.'
  );
  c.drawTable(
    ['Tipo de Dado', 'Como os Bits sao Lidos', 'Exemplo Binario', 'Traducao em Linguagem Natural'],
    [34, 52, 40, 52],
    [
      [
        'Inteiro Sem Sinal',
        'Soma dos pesos posicionais (2^0, 2^1, ..., 2^n)',
        '0010 1010 (8b)',
        'Numero natural 42 (32 + 8 + 2).',
      ],
      [
        'Com Sinal (C2)',
        'Bit mais alto (MSB) indica sinal negativo (-2^(n-1))',
        '1111 1111 (8b)',
        'Valor negativo -1 (-128 + 127).',
      ],
      [
        'Float IEEE-754',
        '1 bit Sinal + 8 bits Expoente + 23 bits Mantissa',
        '0x42F6E666',
        'Numero real positivo ~123,45.',
      ],
      [
        'Texto UTF-8/ASCII',
        'Cada byte mapeia um simbolo ou caractere de controle',
        '0100 1111 0100 1011',
        'Texto legivel "OK" (79 e 75).',
      ],
      [
        'Cor RGBA (32b)',
        '4 bytes: Vermelho, Verde, Azul e Opacidade Alfa',
        '0x2563EBFF',
        'Azul vibrante (#2563EB, 100% opaco).',
      ],
      [
        'Flags / Mascara',
        'Cada bit isolado liga ou desliga um estado logico',
        '0b00001001',
        'Dispositivo Pronto (b0=1) e Bomba Ligada (b3=1).',
      ],
    ],
    [2]
  );
}

/**
 * Generates and downloads a professional PDF translating the active binary variable
 * into clear natural Portuguese language, with decoded tables and bit/byte breakdowns.
 */
export function exportVariableReportPdf(
  variable: BinaryVariable,
  decoded: DecodedData
): void {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const c = new PdfCursor(doc);
  const nowStr = new Date().toLocaleString('pt-BR');
  const translation = buildNaturalLanguageTranslation(variable, decoded);

  c.drawBanner(
    'BitScope - Traducao Binaria para Linguagem Natural',
    translation.headline,
    `Gerado em ${nowStr}`
  );

  c.drawSectionTitle('1. Traducao Completa em Linguagem Natural');
  for (const p of translation.paragraphs) {
    c.drawParagraph(p.title, p.body);
  }

  c.drawSectionTitle('2. Quadro Tecnico de Interpretacoes Simultaneas');
  c.drawKeyValueTable([
    { label: 'Variavel / Categoria', value: `${variable.name} (${variable.category})` },
    {
      label: 'Dimensao Total',
      value: `${decoded.byteCount.toLocaleString('pt-BR')} bytes (${decoded.bitCount.toLocaleString('pt-BR')} bits = ${formatBitsMetric(decoded.bitCount)})`,
    },
    {
      label: 'Ordem de Bytes',
      value: variable.endianness === 'big' ? 'Big-Endian (MSB primeiro)' : 'Little-Endian (LSB primeiro)',
    },
    { label: 'Binario (4b)', value: decoded.binaryGrouped.slice(0, 220), mono: true },
    { label: 'Hexadecimal', value: decoded.hexPrefixed, mono: true },
    { label: 'Inteiro Sem Sinal', value: decoded.unsignedStr, mono: true },
    { label: 'Inteiro Com Sinal (C2)', value: decoded.signedStr, mono: true },
    { label: 'Octal / Base64', value: `${decoded.octalPrefixed} | ${decoded.base64.slice(0, 64)}`, mono: true },
    ...(decoded.float32
      ? [
          {
            label: 'IEEE-754 Float32',
            value: `${decoded.float32.formatted} (S=${decoded.float32.sign}, Exp=${decoded.float32.exponentUnbiased})`,
            mono: true,
          },
        ]
      : []),
    ...(decoded.float64
      ? [
          {
            label: 'IEEE-754 Float64',
            value: decoded.float64.formatted,
            mono: true,
          },
        ]
      : []),
    {
      label: 'Texto UTF-8 / ASCII',
      value: decoded.utf8Text.replace(/[\x00-\x1f\x7f]/g, '.').slice(0, 180) || '(vazio)',
      mono: true,
    },
    {
      label: 'Estatisticas de Bits',
      value: `Bits 1: ${decoded.stats.onesCount.toLocaleString('pt-BR')} | Bits 0: ${decoded.stats.zerosCount.toLocaleString('pt-BR')} | Densidade: ${decoded.stats.densityPct}% | Paridade: ${decoded.stats.parity}`,
    },
  ]);

  if (translation.mappedFields.length > 0) {
    c.drawSectionTitle('3. Campos Mapeados e Significado por Bit');
    c.drawTable(
      ['Campo', 'Bits', 'Binario', 'Valor', 'Traducao'],
      [34, 20, 30, 32, 62],
      translation.mappedFields.map((f) => [f.label, f.range, f.binary, f.value, f.meaning]),
      [1, 2, 3]
    );
  }

  c.drawSectionTitle(
    `${translation.mappedFields.length > 0 ? '4' : '3'}. Amostra Byte a Byte (Ate os primeiros 32 bytes)`
  );
  c.drawTable(
    ['Indice', 'Hex', 'Decimal', 'Binario (8b)', 'Caractere / Controle'],
    [22, 24, 24, 38, 70],
    decoded.asciiBytes.slice(0, 32).map((b) => [
      `[${b.index}]`,
      `0x${b.hex}`,
      String(b.byte),
      b.binary,
      b.controlName ? `Controle ${b.controlName}` : b.isControl ? 'Nao imprimivel' : `"${b.char}"`,
    ]),
    [0, 1, 2, 3]
  );

  appendTranslationReferenceGuide(c);

  c.finalizeFooters('BitScope - Relatorio Tecnico de Traducao Binaria para Linguagem Natural');

  const safeSlug = variable.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/gi, '_')
    .replace(/^_|_$/g, '') || 'variavel';
  doc.save(`BitScope_Traducao_${safeSlug}.pdf`);
}

/**
 * Generates the comprehensive standalone professional PDF guide explaining how
 * binary language translates into natural Portuguese language across all formats.
 */
export function buildTranslationGuidePdfDoc(): jsPDF {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const c = new PdfCursor(doc);
  const nowStr = new Date().toLocaleDateString('pt-BR');

  c.drawBanner(
    'Guia Profissional: Linguagem Binaria -> Linguagem Natural',
    'Manual de Decodificacao de Bits, Numeros, Textos, Ponto Flutuante e Protocolos',
    `Edicao ${nowStr}`
  );

  c.drawSectionTitle('1. Fundamentos: Do Sinal Eletrico ao Significado Humano');
  c.drawParagraph(
    'O que e um Bit e por que ele precisa de Contexto',
    'Um bit (binary digit) representa apenas dois estados fisicos: 0 (falso/desligado) ou 1 (verdadeiro/ligado). ' +
      'Isoladamente, a sequencia 01000001 nao e numero nem letra; ela so ganha traducao em linguagem natural quando aplicamos um contrato de interpretacao: ' +
      'como inteiro sem sinal significa o numero 65; como caractere ASCII significa a letra "A"; como registrador de hardware pode indicar que os canais b6 e b0 estao ativos.'
  );
  c.drawParagraph(
    'Escalas de Armazenamento (Bytes vs Bits)',
    '1 Byte equivale a 8 bits (256 estados). Em engenharia de memoria e redes, utiliza-se KiB (1.024 bytes = 8,192 kbits) e MiB (1.048.576 bytes = 8,39 Mbits). ' +
      'Enquanto capacidades de memoria sao medidas em bytes (B, KiB, MiB), taxas de transmissao serial e barramentos sao expressas em bits (bits, kbits, Mbits).'
  );

  c.drawSectionTitle('2. Traducao de Numeros Inteiros (Sem Sinal vs Complemento de 2)');
  c.drawParagraph(
    'Inteiros Naturais (Unsigned)',
    'Cada posicao binaria da direita para a esquerda dobra de valor: 1, 2, 4, 8, 16, 32, 64, 128. ' +
      'Para traduzir 0b0101_1010 para linguagem natural, somam-se as posicoes ligadas (1): 64 + 16 + 8 + 2 = 90.'
  );
  c.drawParagraph(
    'Inteiros Negativos (Complemento de 2 / Signed)',
    'Para representar temperaturas negativas ou saldos, o bit mais a esquerda (MSB) passa a carregar peso negativo. ' +
      'Em 8 bits, o MSB vale -128. Assim, 0b1111_1010 significa -128 + 64 + 32 + 16 + 8 + 2 = -6. ' +
      'Regra pratica: se MSB = 0, o numero e positivo ou zero; se MSB = 1, o numero e negativo.'
  );

  c.drawSectionTitle('3. Traducao de Numeros Reais (Padrao IEEE-754 Float32 e Float64)');
  c.drawParagraph(
    'Como 32 bits representam fracoes decimais',
    'Diferente dos inteiros, o padrao IEEE-754 divide 32 bits em tres blocos: 1 bit de Sinal (S), 8 bits de Expoente com vies de 127 (E) e 23 bits de Mantissa fracionaria (M). ' +
      'Por exemplo, 0x42F6E666 (01000010 11110110 11100110 01100110) traduz-se naturalmente como: sinal positivo (S=0), expoente real +6 (133 - 127) e mantissa 1,9289..., resultando no numero real 123,45.'
  );

  c.drawSectionTitle('4. Traducao de Texto (ASCII e UTF-8)');
  c.drawParagraph(
    'Caracteres Imprimiveis e Bytes de Controle',
    'Na tabela ASCII padrao (bytes 0x20 a 0x7E), os bits formam letras, digitos e pontuacao: 0x42 = "B", 0x69 = "i", 0x74 = "t". ' +
      'Valores abaixo de 0x20 sao comandos invisiveis (ex: 0x00 = NUL fim de string, 0x0A = LF quebra de linha, 0x0D = CR retorno de carro). ' +
      'O padrao UTF-8 estende isso usando sequencias de 2 a 4 bytes para acentos do portugues (ex: "a" com til = 0xC3 0xA3) mantendo compatibilidade total com ASCII.'
  );

  c.drawSectionTitle('5. Ordem de Bytes (Big-Endian vs Little-Endian)');
  c.drawParagraph(
    'Por que a mesma memoria gera valores opostos',
    'Quando uma variavel ocupa mais de 1 byte, Big-Endian (usado em redes TCP/IP e protocolos industriais) grava o byte mais significativo primeiro, na leitura natural da esquerda para a direita. ' +
      'Little-Endian (usado por processadores x86 e ARM) grava o byte menos significativo no menor endereco. ' +
      'Exemplo: os bytes [0x12, 0x34] representam 4.660 em Big-Endian, mas 13.330 (0x3412) em Little-Endian.'
  );

  appendTranslationReferenceGuide(c);

  c.drawSectionTitle('6. Tabela Rapida Hexadecimal <-> Binario <-> Decimal');
  c.drawTable(
    ['Hex', 'Binario (4b)', 'Decimal', 'Hex', 'Binario (4b)', 'Decimal'],
    [22, 36, 31, 22, 36, 31],
    [
      ['0x0', '0000', '0', '0x8', '1000', '8'],
      ['0x1', '0001', '1', '0x9', '1001', '9'],
      ['0x2', '0010', '2', '0xA', '1010', '10'],
      ['0x3', '0011', '3', '0xB', '1011', '11'],
      ['0x4', '0100', '4', '0xC', '1100', '12'],
      ['0x5', '0101', '5', '0xD', '1101', '13'],
      ['0x6', '0110', '6', '0xE', '1110', '14'],
      ['0x7', '0111', '7', '0xF', '1111', '15'],
    ],
    [0, 1, 2, 3, 4, 5]
  );

  c.finalizeFooters('BitScope - Guia Profissional de Traducao Binaria para Linguagem Natural');
  return doc;
}

export function exportTranslationGuidePdf(): void {
  const doc = buildTranslationGuidePdfDoc();
  doc.save('BitScope_Guia_Binario_Linguagem_Natural.pdf');
}
