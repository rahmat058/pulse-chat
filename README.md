# 💬 RAG Documents Chatbot

A small, production-shaped **chat with your documents** app built with React, Vite, Tailwind CSS, and Supabase.

Upload `.md` / `.txt` files, ask questions in plain English, and get answers grounded **only** in your documents — with clickable `[1]` citations, highlighted source excerpts, and a read-only document preview drawer.

> ⚛️ **React 19** · ⚡ **Vite 8** · 🟦 **TypeScript** · 🎨 **Tailwind CSS v4** · 🟢 **Supabase + pgvector**

---

## 🌐 Live Demo

🔗 **[Open the live app →](https://rag-documents-chatbot.netlify.app)**

Hosted on **Netlify** — upload documents, ask questions, and explore clickable citations right in the browser.

---

## ✨ Features

| | Feature |
|---|---|
| 📂 | **Document library** — upload, drag & drop, filter, and see chunk counts per file |
| 💬 | **Grounded chat** — answers come from retrieved document chunks, not model memory |
| 🔎 | **Clickable citations** — click `[1]` to reveal the matched excerpt below the answer with a smooth animation |
| 📎 | **Reference cards** — rendered headings, checklists, and markdown tables with relevant lines highlighted |
| 🗂️ | **Document preview** — click a document or reference card to open the full text in a side drawer |
| 🧠 | **Thinking state** — animated left-aligned indicator while the Edge Function runs |
| 🎨 | **Polished UI** — Tailwind v4 theme, micro-interactions, responsive sidebar, reduced-motion support |
| 🧩 | **Clean architecture** — feature-grouped components and reusable state hooks |

---

## 🔄 How it works

```mermaid
flowchart LR
  subgraph Browser["🖥️ Browser — React app"]
    Sidebar["📂 Sidebar"]
    Chat["💬 ChatPanel"]
    Cite["📎 CitationCard"]
    Preview["🗂️ PreviewDrawer"]
  end

  subgraph Supabase["☁️ Supabase"]
    DB[("🗄️ Postgres + pgvector")]
    Ingest["⚡ ingest Edge Function"]
    ChatFn["⚡ chat Edge Function"]
  end

  Sidebar -->|"upload .md / .txt"| Ingest
  Ingest -->|"chunk + embed (768 dims)"| DB
  Sidebar -->|"listDocuments()"| DB
  Chat -->|"askQuestion()"| ChatFn
  ChatFn -->|"embed question + match_chunks RPC"| DB
  ChatFn -->|"answer + sources"| Chat
  Chat -->|"click [n]"| Cite
  Cite -->|"open reference"| Preview
  Preview -->|"getDocumentContent()"| DB
```

### Two flows

**1. Ingest** — file → searchable knowledge

```text
📄 .md / .txt file
  → Sidebar.upload → api.uploadDocument()
  → ⚡ ingest Edge Function
      ├─ split text into chunks
      ├─ embed each chunk with gemini-embedding-2 (768 dims)
      └─ insert into `documents` + `document_chunks`
  → Sidebar.refresh → api.listDocuments() → document list + chunk counts
```

**2. Ask** — question → grounded answer

```text
❓ Question
  → ChatPanel → api.askQuestion()
  → ⚡ chat Edge Function
      ├─ embed the question
      ├─ rpc('match_chunks', threshold 0.6, top 5) on pgvector
      └─ prompt Gemini with numbered context → { answer, sources }
  → ChatMessage renders the answer + inline [n] chips
  → click [n] → animated CitationCard at the bottom of the answer
  → click the card → PreviewDrawer loads the full document text
```

---

## 🗂️ Project structure

```text
rag-documents-chatbot/
├── 📄 index.html                  # Entry HTML + Inter / JetBrains Mono fonts
├── 📦 package.json                # Scripts + dependencies
├── ⚙️ vite.config.ts              # React + Tailwind v4 Vite plugins
├── 🔐 .env.example                # Required environment variables
├── 🧪 try.js                      # CLI helper for calling Edge Functions
├── 🗂️ demo-docs/                 # Sample company handbooks (northwind, globex)
├── 📚 rag-supabase-tutorial.md    # Full RAG + Supabase tutorial notes (English)
├── 📚 rag-supabase-tutorial-bn.md # Full RAG + Supabase tutorial notes (Bangla)
└── src/
    ├── 🚀 main.tsx                # React entry point
    ├── 🧠 App.tsx                 # Layout shell — composes hooks + components
    ├── 🔌 api.ts                  # Supabase client + API boundary
    ├── 🎨 index.css               # Tailwind theme, fonts, animations, scrollbar
    ├── 🧩 components/
    │   ├── chat/
    │   │   ├── ChatPanel.tsx      # Scroll area, empty state, thinking state, composer
    │   │   ├── ChatMessage.tsx    # User / bot / error bubbles + citation toggle
    │   │   ├── CitationCard.tsx   # Clickable source excerpt card
    │   │   └── MarkdownExcerpt.tsx# Safe mini markdown renderer (lists, tables)
    │   ├── documents/
    │   │   └── Sidebar.tsx        # Upload dropzone, filter, document list, error alert
    │   ├── layout/
    │   │   └── Header.tsx         # Brand, stats pill, New Chat, mobile menu button
    │   ├── preview/
    │   │   └── PreviewDrawer.tsx  # Pushing desktop / modal mobile document preview
    │   └── ui/
    │       └── icons.tsx          # Shared inline SVG icon components
    ├── 🪝 hooks/
    │   ├── useDocuments.ts        # Document list, uploads, loading + error state
    │   ├── useChat.ts             # Messages, busy state, send + reset with stale guard
    │   └── usePreview.ts          # Preview open state, document cache, open/close
    ├── 🧰 lib/
    │   ├── errors.ts              # Normalizes unknown errors to readable strings
    │   └── text.ts                # Keyword extraction for citation highlighting
    └── 🏷️ types/
        ├── chat.ts                # Message union (user / bot / error)
        └── preview.ts             # Preview data + target types
```

### 🧩 Component tree

```text
App
├── Header
├── Sidebar
├── ChatPanel                 # messages + inline thinking indicator + composer
│   └── ChatMessage
│       ├── AnswerText        # inline [n] chips, code, bold
│       └── CitationCard
│           └── MarkdownExcerpt
└── PreviewDrawer
```

---

## 🪝 Hooks & state

All business state lives in three hooks; `App.tsx` only wires them to components and owns the mobile sidebar toggle.

| Hook | OWNS | CALLS |
|---|---|---|
| `useDocuments` | `docs`, `loading`, `uploadStatus`, `error`, `totalChunks` | `listDocuments()`, `uploadDocument()` |
| `useChat` | `messages`, `busy` | `askQuestion()` |
| `usePreview` | `open`, `activeDocId`, `preview`, per-document content cache | `getDocumentContent()` |

**Reuse details**

- `useChat` keeps a generation counter so a reply from a previous chat is ignored after **New Chat**.
- `useDocuments` uploads files sequentially, refreshing the list after each document.
- `usePreview` caches fetched document text by `document_id` and guards against out-of-order responses.
- `ChatMessage` parses `[n]` citations in answers and `MarkdownExcerpt` renders safe React elements — no `dangerouslySetInnerHTML`.

---

## ⚙️ Tech stack

| Layer | Technology |
|---|---|
| UI | React 19, TypeScript, Tailwind CSS v4 |
| Build | Vite 8, `tsc -b` |
| Lint | oxlint |
| Backend | Supabase Edge Functions (Deno) + Postgres + pgvector |
| Embeddings & answer | Google Gemini (`gemini-embedding-2`, `gemini-3.5-flash-lite`) |

---

## 🚀 Getting started

### 1. Install

```bash
npm install
```

### 2. Environment

Copy `.env.example` to `.env` (or `.env.local`) next to `package.json` and fill in the values:

```bash
GEMINI_API_KEY=<YOUR_GEMINI_API_KEY>
VITE_SUPABASE_URL=<YOUR_VITE_SUPABASE_URL>
VITE_SUPABASE_PUBLISHABLE_KEY=<YOUR_VITE_SUPABASE_PUBLISHABLE_KEY>
```

- `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` are read by Vite and sent to the browser Supabase client.
- `GEMINI_API_KEY` is listed in `.env.example` for reference — the browser never uses it. Also add it in **Supabase → Edge Functions → Secrets** as `GEMINI_API_KEY` so the `embed`, `ingest`, and `chat` functions can call Gemini.

### 3. Supabase backend

The backend lives in the Supabase project (follow [`rag-supabase-tutorial.md`](./rag-supabase-tutorial.md) for the full walkthrough):

1. Enable **pgvector** (`create extension if not exists vector`).
2. Create tables **`documents`** and **`document_chunks`** with `embedding vector(768)`.
3. Grant `select, insert` to `anon` (plus sequence usage).
4. Create the **`match_chunks`** SQL function and `grant execute ... to anon`.
5. Deploy Edge Functions **`embed`**, **`ingest`**, **`chat`** (code is in [`rag-supabase-tutorial.md`](./rag-supabase-tutorial.md)) and turn off *Verify JWT with legacy secret* in each function's settings.

### 4. Run

```bash
npm run dev
```

Open [http://localhost:5173](http://localhost:5173), or try the hosted version at [rag-documents-chatbot.netlify.app](https://rag-documents-chatbot.netlify.app).

### 5. Build & lint

```bash
npm run build
npm run lint
```

---

## 🧪 Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the Vite dev server |
| `npm run build` | Type-check with `tsc -b` and build production assets |
| `npm run lint` | Run oxlint |
| `npm run preview` | Preview the production build |

**Call Edge Functions from the terminal** (with `.env` loaded):

```bash
node --env-file=.env try.js embed "cheap flights"
node --env-file=.env try.js ingest demo-docs/northwind/travel-policy.md
node --env-file=.env try.js chat "Can I book a business class flight?"
```

---

## ☁️ Deployment

The app is deployed on **Netlify**: [rag-documents-chatbot.netlify.app](https://rag-documents-chatbot.netlify.app).

| Setting | Value |
|---|---|
| Build command | `npm run build` |
| Publish directory | `dist` |
| Environment variables | `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` |

`GEMINI_API_KEY` stays in **Supabase → Edge Functions → Secrets** and is never added to Netlify.

---

## 📁 Sample documents

- [`demo-docs/northwind/`](./demo-docs/northwind/) — a made-up company handbook (travel, IT helpdesk, leave, security, onboarding, and more). Try: *"cheap flights"*, *"Can I book a business class flight?"*, *"What does ERR_4021 mean?"*.
- [`demo-docs/globex/`](./demo-docs/globex/) — a second company used for the multi-tenant RLS extra in the tutorial.

---

## 🔐 Notes & security

- `.env` and `.env.local` are gitignored; only `VITE_*` variables reach the browser.
- The publishable key is safe for client use, but the current schema has **no RLS** — anyone with the publishable key can read/write documents. Add RLS + auth before using real data.
- Gemini's free tier may use submitted text for product improvement; fine for demos, use the paid tier or a local embedding model for sensitive client documents.

---

## 📚 Documentation

- [`rag-supabase-tutorial.md`](./rag-supabase-tutorial.md) — full written notes: embeddings, cosine distance, chunking, semantic search, hybrid search, multi-tenant RLS, HNSW indexes, auto-updating embeddings, agentic RAG.
- [`rag-supabase-tutorial-bn.md`](./rag-supabase-tutorial-bn.md) — Bangla version of the tutorial notes, with technical terms kept in English.
- [`try.js`](./try.js) — CLI helper for calling the `embed`, `ingest`, and `chat` Edge Functions from the terminal.
- [`demo-docs/`](./demo-docs/) — sample Northwind and Globex handbooks for testing uploads and questions.
- [`.env.example`](./.env.example) — required environment variable placeholders.
