import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, type GenerateContentResponse } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

interface ChatMessageInput {
  role: 'user' | 'model';
  text: string;
}

interface BinaryContextSnapshot {
  name: string;
  category: string;
  bitWidth: string | number;
  endianness: string;
  hexPrefixed: string;
  binaryGrouped: string;
  unsignedStr: string;
  signedStr: string;
  float32?: string | null;
  float64?: string | null;
  utf8Text: string;
  ipv4?: string | null;
  colorHex?: string | null;
  onesCount: number;
  totalBits: number;
  parity: string;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY não configurada no servidor.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractStatusCode(err: unknown): number {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) return 429;
  if (msg.includes('503') || msg.includes('UNAVAILABLE')) return 503;
  if (msg.includes('403') || msg.includes('PERMISSION_DENIED')) return 403;
  if (msg.includes('400') || msg.includes('API_KEY_INVALID')) return 400;
  if (msg.includes('404') || msg.includes('NOT_FOUND')) return 404;
  return 500;
}

function isTransientError(err: unknown): boolean {
  const code = extractStatusCode(err);
  return code === 503 || code === 429;
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (err) {
      if (attempt >= maxRetries || !isTransientError(err)) {
        throw err;
      }
      const delayMs = 600 * Math.pow(2, attempt);
      attempt += 1;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

function formatGeminiError(err: unknown): string {
  const rawMsg =
    err instanceof Error ? err.message : 'Falha ao consultar o modelo Gemini.';
  const code = extractStatusCode(err);
  if (code === 403 || code === 400) {
    return 'Erro de autenticação com a API Gemini. Verifique a chave configurada em Settings > Secrets.';
  }
  if (code === 429) {
    return 'Limite de requisições atingido (429). Aguarde alguns instantes ou selecione uma chave com faturamento habilitado em Settings > Secrets.';
  }
  if (code === 503) {
    return 'O serviço Gemini está temporariamente sobrecarregado (503). Tente novamente em alguns segundos.';
  }
  if (code === 404) {
    return 'Modelo solicitado não encontrado. Verifique a configuração do modelo.';
  }
  return rawMsg;
}

function buildSystemInstruction(context?: BinaryContextSnapshot): string {
  const base = [
    'Você é o assistente técnico do BitScope, especialista em representação binária, arquitetura de computadores, operações bit a bit, IEEE-754, endianness, protocolos e depuração de registradores.',
    'Quando a Pesquisa Google (googleSearch) estiver ativa, utilize fontes atualizadas da web para documentações técnicas, datasheets, RFCs e padrões.',
    'Responda sempre em português do Brasil de forma direta, precisa e concisa.',
    'Quando explicar bits, use notação clara (ex: 0x..., 0b..., b0 como LSB) e forneça passos práticos quando o usuário pedir máscaras ou conversões.',
  ];

  if (context) {
    base.push(
      '',
      'Contexto da variável binária atualmente selecionada na tela do usuário:',
      `- Nome: ${context.name} (${context.category})`,
      `- Largura: ${context.bitWidth === 'bytes' ? `${context.totalBits} bits (buffer)` : `${context.bitWidth} bits`}`,
      `- Ordem de bytes: ${context.endianness === 'big' ? 'Big-Endian' : 'Little-Endian'}`,
      `- Hexadecimal: ${context.hexPrefixed}`,
      `- Binário: ${context.binaryGrouped}`,
      `- Decimal sem sinal: ${context.unsignedStr} | Com sinal (C2): ${context.signedStr}`,
      context.float32 ? `- Float32 IEEE-754: ${context.float32}` : '',
      context.float64 ? `- Float64 IEEE-754: ${context.float64}` : '',
      `- UTF-8: ${context.utf8Text}`,
      context.ipv4 ? `- IPv4: ${context.ipv4}` : '',
      context.colorHex ? `- Cor: ${context.colorHex}` : '',
      `- Estatísticas: ${context.onesCount}/${context.totalBits} bits em 1 · Paridade ${context.parity}`
    );
  }

  return base.filter(Boolean).join('\n');
}

function containsUrl(text: string): boolean {
  return /https?:\/\/\S+/i.test(text);
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: Date.now() });
  });

  app.get('/api/search-status', (_req, res) => {
    res.json({
      connected: Boolean(process.env.GEMINI_API_KEY),
      tool: 'googleSearch',
      model: 'gemini-4-hydrogen',
    });
  });

  app.post('/api/google-search', async (req, res) => {
    const body = req.body as { query?: string; context?: BinaryContextSnapshot };
    const query = body?.query?.trim();
    if (!query) {
      res.status(400).json({ error: 'Digite um termo ou pergunta para pesquisar no Google.' });
      return;
    }

    let ai: GoogleGenAI;
    try {
      ai = getGeminiClient();
    } catch (err) {
      res.status(500).json({ error: formatGeminiError(err) });
      return;
    }

    const modelsToTry = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'];
    let lastErr: unknown = null;

    for (const model of modelsToTry) {
      try {
        const response = await withRetry(
          () =>
            ai.models.generateContent({
              model,
              contents: query,
              config: {
                systemInstruction: buildSystemInstruction(body.context),
                tools: [{ googleSearch: {} }],
              },
            }),
          1
        );

        const meta = response.candidates?.[0]?.groundingMetadata;
        const sourceMap = new Map<string, { title: string; uri: string }>();
        if (meta?.groundingChunks) {
          for (const gc of meta.groundingChunks) {
            const uri = gc.web?.uri;
            if (uri && !sourceMap.has(uri)) {
              sourceMap.set(uri, {
                uri,
                title: gc.web?.title || uri,
              });
            }
          }
        }

        res.json({
          answer: response.text ?? '',
          sources: Array.from(sourceMap.values()),
          queries: meta?.webSearchQueries ?? [],
          model,
        });
        return;
      } catch (err) {
        lastErr = err;
        if (!isTransientError(err)) break;
      }
    }

    const status = extractStatusCode(lastErr);
    res.status(status >= 400 && status < 600 ? status : 502).json({
      error: formatGeminiError(lastErr),
      code: status,
    });
  });

  app.post('/api/chat', async (req, res) => {
    const body = req.body as {
      messages?: ChatMessageInput[];
      context?: BinaryContextSnapshot;
      useWebSearch?: boolean;
    };

    const messages = Array.isArray(body?.messages) ? body.messages : [];
    const latest = messages[messages.length - 1];
    const useWebSearch = body?.useWebSearch !== false;

    if (!latest || latest.role !== 'user' || !latest.text?.trim()) {
      res.status(400).json({ error: 'Envie uma mensagem válida para o chat.' });
      return;
    }

    let ai: GoogleGenAI;
    try {
      ai = getGeminiClient();
    } catch (err) {
      res.status(500).json({ error: formatGeminiError(err) });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');

    const sendEvent = (payload: Record<string, unknown>) => {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    const history = messages.slice(0, -1).map((m) => ({
      role: m.role,
      parts: [{ text: m.text }],
    }));

    const buildTools = () => {
      if (!useWebSearch) return undefined;
      return containsUrl(latest.text)
        ? [{ googleSearch: {} }, { urlContext: {} }]
        : [{ googleSearch: {} }];
    };

    const runChatStream = async (model: string, withSearchTools: boolean) => {
      const tools = withSearchTools ? buildTools() : undefined;
      const chat = ai.chats.create({
        model,
        history,
        config: {
          systemInstruction: buildSystemInstruction(body.context),
          ...(tools ? { tools } : {}),
        },
      });
      return chat.sendMessageStream({
        message: latest.text.trim(),
      });
    };

    try {
      let stream: AsyncGenerator<GenerateContentResponse, unknown, unknown>;
      try {
        stream = await withRetry(
          () => runChatStream('gemini-4-hydrogen', useWebSearch),
          1
        );
      } catch (primaryErr) {
        if (useWebSearch && isTransientError(primaryErr)) {
          sendEvent({
            type: 'notice',
            text: 'Pesquisa Google atingiu limite temporário de cota (429). Respondendo diretamente com o modelo Gemini.',
          });
          try {
            stream = await withRetry(
              () => runChatStream('gemini-4-hydrogen', false),
              1
            );
          } catch (secondaryErr) {
            if (isTransientError(secondaryErr)) {
              stream = await withRetry(
                () => runChatStream('gemini-3.1-flash-lite', false),
                1
              );
            } else {
              throw secondaryErr;
            }
          }
        } else if (isTransientError(primaryErr)) {
          stream = await withRetry(
            () => runChatStream('gemini-3.1-flash-lite', false),
            1
          );
        } else {
          throw primaryErr;
        }
      }

      const sourceMap = new Map<string, { title: string; uri: string }>();
      const querySet = new Set<string>();

      for await (const chunk of stream) {
        const c = chunk as GenerateContentResponse;
        if (c.text) {
          sendEvent({ type: 'delta', text: c.text });
        }
        const meta = c.candidates?.[0]?.groundingMetadata;
        if (meta?.webSearchQueries) {
          for (const q of meta.webSearchQueries) {
            if (q) querySet.add(q);
          }
        }
        if (meta?.groundingChunks) {
          for (const gc of meta.groundingChunks) {
            const uri = gc.web?.uri;
            if (uri && !sourceMap.has(uri)) {
              sourceMap.set(uri, {
                uri,
                title: gc.web?.title || uri,
              });
            }
          }
        }
      }

      if (sourceMap.size > 0 || querySet.size > 0) {
        sendEvent({
          type: 'sources',
          sources: Array.from(sourceMap.values()),
          queries: Array.from(querySet),
        });
      }

      sendEvent({ type: 'done' });
      res.end();
    } catch (err) {
      sendEvent({ type: 'error', error: formatGeminiError(err) });
      res.end();
    }
  });

  const httpServer = http.createServer(app);

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: { server: httpServer },
        ws: { server: httpServer },
        hmr: hmrDisabled ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`BitScope server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
