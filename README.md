# BitScope — Inspetor Binário e Analisador Lógico em Tempo Real

**BitScope** é uma estação de trabalho web de tela única projetada para visualizar, manipular e decodificar variáveis binárias, registradores de hardware e buffers de memória bruta (de **8 bits** até **32 MiB / ~268,44 Mbits**) em tempo real, combinando inspeção bit a bit, analisador lógico, calculadora bitwise e assistente técnico com pesquisa na web.

---

## 1. Escopo do Projeto

### Objetivos Principais
- **Inspeção Universal em Tela Única:** Concentrar em um único viewport a lista de canais/variáveis monitoradas, entradas sincronizadas multi-base, matriz interativa de bits ou setores hexadecimais, osciloscópio/analisador lógico e painel completo de interpretações simultâneas.
- **Manipulação Direta e Fluxo em Tempo Real:** Permitir alternância individual de bits (clique e arrasto), edição sincronizada entre bases numéricas, operações lógicas (`NOT`, `SHL`, `SHR`, `ROL`, `ROR`, `Swap Endian`, `A op B`) e simulação contínua de sinais (`1 Hz` a `20 Hz`).
- **Suporte a Buffers de Alta Capacidade (Megabytes / Megabits):** Armazenamento tipado em `Uint8Array` com suporte a alocação dinâmica e importação de arquivos binários (via seletor ou *drag-and-drop*) de até **32 MiB** (`33.554.432 bytes` / `268,44 Mbits`), com paginação por setores de `1 KiB` e salto direto por offset hexadecimal/decimal.
- **Assistência Técnica Contextualizada:** Drawer lateral integrado ao estado vivo da variável selecionada, com suporte a streaming SSE e pesquisa técnica na web via **Google Search Grounding** e **URL Context**.

### Limites e Restrições de Escopo
| Parâmetro | Especificação Atual |
| :--- | :--- |
| **Larguras Fixas** | `8`, `16`, `32` e `64` bits (`1`, `2`, `4` e `8` bytes) |
| **Modo Buffer Livre (`bytes`)** | `1 B` até **32 MiB** (`33.554.432 bytes` ≈ `268,44 Mbits`) |
| **Janela de Setor** | `1 KiB` (`1.024 bytes`) por setor, com grade de `16 bytes/linha` |
| **Pré-visualização de Interpretações** | Primeiros `256 bytes` para strings Bin/Hex/UTF-8/Base64; `64 bytes` para aritmética `BigInt`; estatísticas `popcount` calculadas sobre **100% do buffer** |
| **Persistência** | Estado mantido em memória na sessão do navegador (sem banco de dados externo) |
| **Segurança de Credenciais** | Todas as chamadas à API Gemini ocorrem exclusivamente no backend (`server.ts`) |

---

## 2. Arquitetura do Sistema

O projeto segue uma arquitetura **Full-Stack Monolítica Desacoplada**, onde um servidor Node.js/Express serve tanto os endpoints REST/SSE da camada de IA quanto o bundler Vite em desenvolvimento (via *middleware mode* acoplado ao `http.Server` para suporte completo a WebSocket) ou os ativos estáticos compilados (`dist/`) em produção.

```text
+-----------------------------------------------------------------------------------+
|                                Navegador (Cliente)                                |
|                                                                                   |
|  +------------------+   +-------------------------------+   +------------------+  |
|  | WatchlistSidebar |   |       Área Central Viva       |   | Interpretations  |  |
|  | - Filtro/Canais  |   | - LiveInputsBar (0b/0x/10/f)  |   |   Panel          |  |
|  | - Import (32MiB) |   | - BitMatrix (Bits/Setor 1KiB) |   | - Popcount/Dens. |  |
|  +--------+---------+   | - LiveOscilloscope (SVG 8ch)  |   | - IEEE754/Endian |  |
|           |             +---------------+---------------+   +--------+---------+  |
|           +-----------------------------+----------------------------+            |
|                                         |                                         |
|                          Estado React + TypedArrays (Uint8Array)                  |
|                                         |                                         |
|                        +----------------+----------------+                        |
|                        |      Motor binaryCodec.ts       |                        |
|                        | BigInt · DataView · POPCOUNT_256|                        |
|                        +----------------+----------------+                        |
|                                         | fetch / SSE                             |
|                        +----------------+----------------+                        |
|                        |          ChatbotDrawer          |                        |
|                        | Chat Context + Google Search Tab|                        |
|                        +----------------+----------------+                        |
+-----------------------------------------|-----------------------------------------+
                                          | HTTP / SSE / WS (:3000)
+-----------------------------------------v-----------------------------------------+
|                         Servidor Express + HTTP (server.ts)                       |
|                                                                                   |
|  +-------------------------------+   +-----------------------------------------+  |
|  | Vite Dev Middleware & WS/HMR  |   | Endpoints de API (/api/*)               |  |
|  | ou Express Static (dist/)     |   | - GET  /api/health                      |  |
|  +-------------------------------+   | - GET  /api/search-status               |  |
|                                      | - POST /api/google-search               |  |
|                                      | - POST /api/chat (SSE + Fallback/Retry) |  |
|                                      +--------------------+--------------------+  |
|                                                           | @google/genai SDK     |
+-----------------------------------------------------------|-----------------------+
                                                            v
                                             +------------------------------+
                                             | Gemini API + Google Search   |
                                             | Grounding & URL Context      |
                                             +------------------------------+
```

### Fluxo de Dados em Tempo Real
1. **Mutação de Estado:** Um clique de bit na `BitMatrix`, uma edição na `LiveInputsBar`, um arquivo importado via `WatchlistSidebar` ou um tick do temporizador (`1–20 Hz`) gera um novo `Uint8Array` imutável.
2. **Decodificação Síncrona (`binaryCodec.ts`):** `decodeAllInterpretations` processa o buffer via `memo` (`useMemo`), extraindo simultaneamente inteiros com/sem sinal (`BigInt`), IEEE-754 `Float32`/`Float64` (`DataView`), ASCII/UTF-8 (`TextDecoder`), Base64, IPv4, RGBA e estatísticas de densidade/paridade em tempo $O(n)$ com tabela `POPCOUNT_256` desenrolada (*loop unrolling* 4x).
3. **Atualização Gráfica:** Os três painéis e o osciloscópio SVG (`LiveOscilloscope`) re-renderizam sincronizadamente preservando a última janela de 40 amostras temporais.
4. **Assistência Contextual:** Ao abrir o `ChatbotDrawer`, um snapshot compacto da variável ativa (`BinaryContextSnapshot`) é enviado junto ao prompt para o backend Express, que injeta o contexto na `systemInstruction` do modelo Gemini.

---

## 3. Stack Tecnológica

| Camada | Tecnologia | Versão / Papel |
| :--- | :--- | :--- |
| **Interface (UI)** | React + TypeScript | `react ^19.0.1`, `typescript ^7.0.2` |
| **Estilização** | Tailwind CSS v4 | `tailwindcss ^4.3.3`, `@tailwindcss/vite ^4.3.3` |
| **Ícones** | Lucide React | `lucide-react ^0.546.0` |
| **Bundler / Dev Server** | Vite | `vite ^8.3.0`, `tsx ^4.21.0` |
| **Backend Proxy** | Express + Node HTTP | `express ^4.21.2`, `node:http` |
| **SDK de IA & Busca** | Google GenAI SDK | `@google/genai ^3.6.1` |
| **Variáveis de Ambiente** | Dotenv | `dotenv ^17.2.3` |

---

## 4. Estrutura de Diretórios

```text
.
├── index.html                  # Entrada HTML, fontes (DM Sans, JetBrains Mono, Plus Jakarta Sans) e metadados
├── metadata.json               # Manifesto e capacidades declaradas do aplicativo
├── package.json                # Dependências e scripts de execução/compilação
├── server.ts                   # Servidor Express + Vite middleware + proxy Gemini/Google Search
├── vite.config.ts              # Configuração Vite, Tailwind CSS v4 e cópia de ativos estáticos
└── src/
    ├── App.tsx                 # Orquestração da bancada em 3 colunas, engine real-time e modos de resolução
    ├── index.css               # Diretivas Tailwind v4, dark mode, scrollbar e tabular-nums
    ├── main.tsx                # Montagem da árvore React
    ├── types/
    │   └── binary.ts           # Contratos TypeScript (BinaryVariable, DecodedData, FloatBreakdown, etc.)
    ├── data/
    │   └── presets.ts          # 8 variáveis pré-configuradas (ADC, PLC, IEEE-754, LFSR, CAN, RGBA, BCD, UTF-8)
    ├── utils/
    │   └── binaryCodec.ts      # Codecs Uint8Array/BigInt/IEEE-754, parsers, geradores de fluxo e métricas
    └── components/
        ├── WatchlistSidebar.tsx      # Lista monitorada, filtros, play/pause individual e importador até 32 MiB
        ├── LiveInputsBar.tsx         # Entradas sincronizadas (Binário, Hex, Decimal, Float, UTF-8)
        ├── BitMatrix.tsx             # Matriz de bits 8–64b, inspetor de setores 1 KiB (até 32 MiB) e lab A op B
        ├── LiveOscilloscope.tsx      # Gráfico de tendência numérica e analisador lógico digital de 8 canais (b7–b0)
        ├── InterpretationsPanel.tsx  # Painel lateral com todas as decodificações e cópia rápida
        ├── NewVariableModal.tsx      # Modal para criação de variáveis customizadas
        └── ChatbotDrawer.tsx         # Assistente técnico IA (SSE) e aba dedicada de Pesquisa Google
```

---

## 5. Funcionalidades Técnicas Detalhadas

### A. Motor Binário (`src/utils/binaryCodec.ts`)
- **Representação Interna em `Uint8Array`:** Evita alocação de objetos JavaScript por byte, permitindo buffers de até `32 MiB` com preenchimento criptográfico em blocos de `64 KiB` (`crypto.getRandomValues`) e fatiamento zero-copy (`subarray`).
- **Aritmética de Precisão Arbitrária (`BigInt`):** Conversão bidirecional `bytesToBigInt` / `bigIntToBytes` respeitando `Big-Endian` e `Little-Endian`, além de complemento de 2 (`toSignedBigInt`).
- **Decomposição IEEE-754:** Extração de sinal ($S$), expoente polarizado/não-polarizado e mantissa para `Float32` e `Float64`, incluindo detecção de `NaN`, `+Infinity`, `-Infinity` e `-0.0`.
- **Contagem de Bits em Alta Velocidade:** `POPCOUNT_256` pré-computado com laço desenrolado em passos de 4 bytes para cálculo instantâneo de bits `1`, bits `0`, densidade percentual e paridade sobre dezenas de megabytes.

### B. Inspetor de Setores até 32 MiB (`src/components/BitMatrix.tsx`)
- **Alocação Incremental:** Botões rápidos `+1 B`, `+64 B`, `+1 KiB`, `+64 KiB` e `+1 MiB (8,39 Mbits)`.
- **Navegação por Setores:** Paginação em blocos de `1 KiB` (`Início`, `Anterior`, `Próximo`, `Fim`) com campo **Ir para Offset** aceitando endereços hexadecimais (`0x100000`), decimais (`1048576`) ou índices de setor (`s512`).
- **Editor de Byte Isolado:** Seleção de qualquer byte da grade (`16 bytes/linha`) para alternância individual de seus 8 bits (`b7`–`b0`) em tempo real.

### C. Resoluções e Densidade de Página (`src/App.tsx`)
O layout principal utiliza travamento adaptativo de viewport (`lg:h-dvh lg:overflow-hidden` com colunas `min-h-0 overflow-y-auto`) e seletor de **Resolução de Página**:
- **Padrão:** Bancada completa de 3 colunas com espaçamento confortável para monitores `1080p+`.
- **Compacta:** Reduz alturas de barra, preenchimentos e largura dos painéis laterais para maximizar a área útil em notebooks (`720p` / `1366×768`).
- **Foco Matriz:** Oculta as barras laterais esquerda e direita, expandindo a área central para edição intensiva de matrizes de 64 bits ou grandes setores hexadecimais.

### D. Camada de Backend, IA e Pesquisa Web (`server.ts`)
- **Endpoints Disponíveis:**
  - `GET /api/health` — Verificação de disponibilidade do servidor.
  - `GET /api/search-status` — Status da integração `googleSearch` e configuração de chave.
  - `POST /api/google-search` — Consulta direta fundamentada na web retornando resposta sintetizada, queries executadas e links de fontes (`groundingChunks`).
  - `POST /api/chat` — Streaming via *Server-Sent Events* (`text/event-stream`) com histórico conversacional, snapshot da variável atual, ferramenta `googleSearch` (e `urlContext` automático quando há URLs no prompt).
- **Resiliência a Falhas Transientes:** Implementa `withRetry` com *backoff* exponencial para códigos `429` e `503` e cadeia de fallback automático (`gemini-4-hydrogen` + Search → `gemini-4-hydrogen` direto → `gemini-3.1-flash-lite`), notificando o usuário na interface caso ocorra degradação temporária de cota.
- **Integração HTTP + WebSocket do Vite:** O servidor instancia `http.createServer(app)` e vincula explicitamente `middlewareMode` e `ws` ao `httpServer`, eliminando falhas de handshake WebSocket atrás de proxies reversos.

---

## 6. Configuração e Execução

### Pré-requisitos
- **Node.js** `>= 20` (testado em `v22.x`)
- **npm** `>= 10`
- Chave de API válida da Gemini (`GEMINI_API_KEY`) para habilitar o Assistente IA e a Pesquisa Google

### Variáveis de Ambiente
Crie um arquivo `.env` na raiz tomando `.env.example` como base:

```env
GEMINI_API_KEY="SUA_CHAVE_GEMINI_AQUI"
APP_URL="http://localhost:3000"
PORT=3000
```

### Comandos Principais

```bash
# 1. Instalar dependências
npm install

# 2. Executar em modo desenvolvimento (Express + Vite na porta 3000)
npm run dev

# 3. Verificar tipagem TypeScript
npm run lint

# 4. Gerar build de produção (dist/)
npm run build

# 5. Iniciar servidor em modo produção
NODE_ENV=production npm start
```

Após iniciar, acesse `http://localhost:3000` no navegador.
