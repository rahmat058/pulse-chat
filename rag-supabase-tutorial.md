# RAG & Vector Databases with Postgres (Full Notes)

Complete written notes for the RAG and vector database tutorial: embeddings, cosine distance with pgvector, chunking, semantic search, a chat-with-your-docs app with citations and hybrid search, plus multi-tenant RLS, HNSW indexes, auto-updating embeddings and agentic RAG, all on Supabase's free tier with Gemini.

> Full written notes to follow along with the video, or come back to as a reference later.
>
> **Note:** This builds on the Postgres tutorial notes. Tables, EXPLAIN ANALYZE and Row Level Security are used here without being re-taught, so skim that first if any of them are new.
>
> The sections are numbered the same as the chapters in the video and the interactive lab. The video covers 01–09 and 16. Sections 10–15 aren't in the video; they're collapsed, so open them when you need them.

---

## 01 — What we're building: chat with your docs

We build a "chat with your company docs" app: upload documents, ask questions, and get answers that come only from your documents, with citations. It's also one of the most requested AI freelance projects right now, so by the end you'll have a real portfolio piece.

Everything runs on free tiers: a free Supabase project for the database and backend, and Google's Gemini API free tier for embeddings and answers. No card needed for either.

### Environment setup

Two ways to get a Postgres database with pgvector. These notes use Supabase from here on, so Option A is the one to pick if you want to follow every step.

**Option A, Supabase (hosted).** No local install, and it runs the whole app. Sign up for Supabase, click New project, name it `rag-tutorial`, set a database password (save it somewhere), pick the region closest to you, and wait a minute for it to start. Then open the SQL Editor and turn on pgvector:

```sql
create extension if not exists vector with schema extensions;
```

You can also switch it on under Database → Extensions (search `vector`).

**Option B, local Postgres via Docker.** The `pgvector/pgvector` image is plain Postgres with pgvector already installed:

```bash
docker run --name learn-vectors \
  -e POSTGRES_PASSWORD=postgres \
  -p 5432:5432 \
  -d pgvector/pgvector:pg17

docker exec -it learn-vectors psql -U postgres
```

Then turn on pgvector inside psql:

```sql
create extension if not exists vector;
```

> **Watch out:** Local Postgres only gets you the database. The app also needs Supabase's Edge Functions and Table Editor, so every step after this assumes a Supabase project.

---

## 02 — What is RAG?

Large language models have three problems when you ask them about your data:

- They're frozen at a training cutoff.
- They've never seen your company's handbook, contracts or docs.
- When they don't know, they often answer confidently anyway.

The naive fix is pasting every document into the prompt. That breaks quickly: you pay for every token on every question, you hit context limits, and the model gets worse when buried in irrelevant text.

RAG (Retrieval-Augmented Generation) fixes this in three steps:

1. **Retrieve** the few pieces of your documents most relevant to the question.
2. **Augment** the prompt with just those pieces.
3. **Generate** the answer from them.

Think of it as an open-book exam. The LLM is a brilliant student who never read your handbook. Without RAG, they guess. With RAG, before each question you slide the 3 right pages onto their desk. They still write the answer themselves, but now from the pages.

**Closed book (plain LLM):** Question "Can I fly business?" → nothing about your company in here → LLM never read your docs → Confident guess (✗ maybe made up).

**Open book (RAG):** Question "Can I fly business?" → 1. Retrieve (search your docs) → 2. Augment (top 3 chunks → prompt) → 3. Generate (LLM reads the pages) → Grounded answer (✓ "No, economy [1]").

Same model, same question. The only change is handing it the right pages from your docs before it answers.

> **Note:** RAG vs fine-tuning, a common interview question: fine-tuning changes *how* a model writes (tone, format, style). RAG changes *what it knows right now*. For company documents that change every week, you want RAG.

---

## 03 — Embeddings: turning text into numbers

To "retrieve the relevant pages", we need a way to measure how similar a question is to each piece of a document by meaning, not by matching words. That's what an embedding does.

An embedding model turns any text into a fixed-length list of numbers, a vector. Think of it as GPS coordinates for meaning. Cities close together on a map have similar coordinates; sentences close together in meaning get similar vectors. "Puppy" and "dog" live in the same neighborhood. "Invoice" lives in a different town.

An embedding is a coordinate on a map of meaning. Nearby points = similar meaning, even when the words share nothing.

Two facts to remember:

- **Dimensions are fixed per model.** We use Google's `gemini-embedding-2`, asking it for 768 numbers per text.
- **Documents and questions must use the same model.** Vectors from different models live on different maps and can't be compared.

> **Go deeper — King − man + woman, and why 768 instead of the default 3,072:** (see video/collapsed section)

---

## 04 — Cosine distance: measuring similarity

Open the SQL Editor in your Supabase project. Real embeddings have 768 numbers, which is unreadable. So we start with 3-number vectors where you can see why things are close. Imagine the three numbers mean `[fruitiness, sweetness, techiness]`:

```sql
create table items (
  id bigserial primary key,
  name text not null,
  embedding vector(3)   -- the new column type pgvector adds
);

insert into items (name, embedding) values
  ('apple',  '[1, 0.9, 0]'),
  ('banana', '[0.9, 1, 0.1]'),
  ('laptop', '[0, 0.1, 1]');
```

Output:

```
CREATE TABLE
INSERT 0 3
```

Our query vector is "something fruity and sweet", `[1, 1, 0]`. The `<=>` operator measures the cosine distance between two vectors: small means similar, large means different.

```sql
select name, embedding <=> '[1, 1, 0]' as distance
from items order by embedding <=> '[1, 1, 0]';
```

Output (values rounded):

| name | distance |
|------|----------|
| apple | 0.001 |
| banana | 0.004 |
| laptop | 0.930 |

The fruit comes first and the laptop last. Picture each vector as an arrow from the origin. Cosine asks "are the arrows pointing the same way?" and ignores how long they are. A one-line tweet and a three-page essay about refunds point the same direction, so cosine calls them similar, which is exactly what we want for text.

- **tweet ↔ essay:** cosine ≈ 0 (same way); euclidean: far apart.
- **tweet ↔ recipe:** cosine: large (different topic).

Cosine distance only cares about direction, not length, which is why it's the default for text.

One handy fact: `similarity = 1 - cosine_distance`. So a distance of 0.001 is a similarity of 0.999, and we'll use that to score search results.

pgvector has two more operators, `<->` (straight-line distance) and `<#>` (inner product). For text embeddings, stick with `<=>`; the other two operators are covered at the end.

> **Honesty checkpoint:** pgvector is an open-source Postgres extension, not a Supabase product. Supabase ships it pre-installed, and so do most managed Postgres hosts.

---

## 05 — Chunking: why it makes or breaks RAG

If you embed a whole 40-page handbook as one vector, that vector is an average of everything in it, too blurry to match any specific question. Think of a book's index: a good one says "Refunds → page 42". An index with a single entry, "Handbook → pages 1–300", is technically correct and completely useless. Embedding a whole document is that one-entry index. Chunking writes a proper index, one entry per topic.

Question: "Who approves travel over $2,000?" One blurry entry can't point anywhere useful; a per-topic index points straight at the answer.

Too small is also bad: a single sentence like "It must be approved by your department head" has lost what must be approved. A practical recipe for docs:

1. Split on markdown headings, so each chunk is one topic.
2. Cap chunks at about 1,000 characters.
3. Overlap neighboring windows by about 150 characters so a sentence cut at a boundary still appears whole in one chunk.

The `chunkMarkdown` function in the next section is this recipe in code.

---

## 06 — Knowledge base: from files to searchable rows

Time to turn real documents into searchable chunks. We'll build it one step at a time, and every step ends with something you can see working:

1. Run the app and look at what's inside.
2. Connect the app to Supabase, so it lists documents from your database.
3. Write your first Edge Function, `embed`, and see a real embedding.
4. Upload documents with the `ingest` function, and watch them turn into chunks.

From here on, code goes in three places. Every block in these notes is labelled with where it belongs:

| What | Where you put it |
|------|------------------|
| SQL (tables, grants, search functions) | Supabase dashboard → SQL Editor → paste → Run |
| Edge Functions (`embed`, `ingest`, `chat`) | Supabase dashboard → Edge Functions (no files on your computer) |
| The app (`.env`, `src/api.ts`, `try.js`) | This project folder on your computer |

### Step 1: Run the app and look at its structure

The frontend is a React + Vite + Tailwind app: your documents sit in the left sidebar, the chat is on the right, and a preview drawer shows full documents. Sample documents live in `demo-docs/`. The backend lives in Supabase (Edge Functions + Postgres), so the browser only talks to it through `src/api.ts`.

```bash
npm install
npm run dev
```

Open http://localhost:5173. If Supabase is not connected yet, the sidebar shows a sync error. Here's how the project is put together:

```text
src/
  main.tsx                  starts React and shows <App />
  App.tsx                   layout shell: composes hooks + components
  api.ts                    Supabase client + every backend call
  index.css                 Tailwind theme, fonts, animations, scrollbar
  components/
    chat/
      ChatPanel.tsx         messages, thinking state, composer
      ChatMessage.tsx       user / bot / error bubbles + citation toggle
      CitationCard.tsx      clickable source excerpt card
      MarkdownExcerpt.tsx   safe mini markdown renderer (lists, tables)
    documents/
      Sidebar.tsx           upload dropzone, filter, document list, error alert
    layout/
      Header.tsx            brand, stats pill, New chat, mobile menu
    preview/
      PreviewDrawer.tsx     full document preview drawer
    ui/
      icons.tsx             shared SVG icon components
  hooks/
    useDocuments.ts         document list, uploads, loading + error state
    useChat.ts              messages, busy state, send + reset
    usePreview.ts           preview state, document cache, open/close
  lib/
    errors.ts               unknown error → readable string
    text.ts                 keyword extraction for citation highlighting
  types/
    chat.ts                 Message union (user / bot / error)
    preview.ts              preview data + target types
demo-docs/                  sample company handbooks to upload
```

`App.tsx` is just a composition layer: it wires the three hooks to the layout components.

```tsx
// src/App.tsx (simplified)
const { docs, loading, uploadStatus, error, totalChunks, upload, dismissError } = useDocuments()
const { messages, busy, send, reset } = useChat()
const preview = usePreview(docs)

<Header fileCount={docs.length} chunkCount={totalChunks} onNewChat={reset} ... />
<Sidebar docs={docs} loading={loading} onUpload={(files) => void upload(files)} ... />
<ChatPanel
  messages={messages}
  busy={busy}
  onSend={(question) => void send(question)}
  onOpenSource={preview.openSource}
/>
<PreviewDrawer open={preview.open} title={preview.preview.title} ... onClose={preview.close} />
```

The document state lives in `src/hooks/useDocuments.ts`, not in the sidebar component. When the page loads, it fills `docs` from `listDocuments()`. When you pick files, `upload()` sends them to `uploadDocument()` one at a time and reloads the list after each one:

```ts
// src/hooks/useDocuments.ts (simplified)
const refresh = useCallback(async () => {
  try {
    setDocs(await listDocuments())   // ask the backend for the list
  } catch (err) {
    setError(getErrorMessage(err))
  }
}, [])

useEffect(() => {
  let active = true
  listDocuments().then((rows) => {
    if (!active) return
    setDocs(rows)                    // runs once, when the page loads
    setLoading(false)
  }, ...)
  return () => { active = false }
}, [])

const upload = useCallback(async (files: File[]) => {
  for (const [index, file] of files.entries()) {
    setUploadStatus(`Uploading ${index + 1} of ${files.length}: ${file.name}…`)
    await uploadDocument(file)       // send one file
    await refresh()                  // then reload the list
  }
}, [refresh])
```

`Sidebar.tsx` only handles the UI: the upload dropzone, the filter input, the error alert, and one row per document with its title and chunk count.

The chat state lives in `src/hooks/useChat.ts`. When you press Send, `send()` appends your question, sets `busy`, calls `askQuestion()`, and appends the reply or an error. A generation counter ignores late replies after **New chat**:

```ts
// src/hooks/useChat.ts (simplified)
setMessages((current) => [...current, { id: userId, role: 'user', text: question }])
setBusy(true)
try {
  const reply = await askQuestion(question)   // ask the backend
  const botId = nextId.current++
  setMessages((current) => [...current, { id: botId, role: 'bot', reply, question }])
} catch (err) {
  const errorId = nextId.current++
  setMessages((current) => [...current, { id: errorId, role: 'error', text: getErrorMessage(err) }])
} finally {
  setBusy(false)
}
```

`ChatPanel.tsx` renders the conversation through `ChatMessage.tsx`: user bubbles align right, assistant answers align left, and `AnswerText` turns markers like `[1]` into inline chips that toggle a `CitationCard` at the bottom of the answer. Clicking the card opens `PreviewDrawer`, backed by `usePreview(docs)`. We'll look at it in the chat section.

`api.ts` is the only place the frontend talks to Supabase. Components and hooks never create their own clients: they call the functions in `api.ts`. In this repo the functions are already wired up:

```ts
// src/api.ts
import { createClient } from '@supabase/supabase-js'

const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
)

export type Doc = { id: number; title: string; chunks: number }
export type Source = {
  id?: number
  document_id?: number
  title: string
  content: string
  similarity: number
}
export type ChatReply = { answer: string; sources: Source[] }

export async function listDocuments(): Promise<Doc[]> { ... }
export async function getDocumentContent(documentId: number): Promise<string> { ... }
export async function uploadDocument(file: File): Promise<void> { ... }
export async function askQuestion(question: string): Promise<ChatReply> { ... }
```

Every function below is introduced where it belongs in the build:

| Function | Called by | When | Introduced in |
|----------|-----------|------|---------------|
| `listDocuments` | `useDocuments` | the page loads, and after each upload | Step 2 |
| `uploadDocument` | `useDocuments` | you pick files | Step 4 |
| `askQuestion` | `useChat` | you press Send | Section 08 |
| `getDocumentContent` | `usePreview` | you open a document or reference card | Section 08 |

### Step 2: Connect the app to Supabase

First goal: the Sidebar shows rows from your database.

**How the pieces talk to each other.** Every Supabase project comes with a built-in API: a web address your code sends requests to, which Supabase turns into database queries. There's nothing to install or run; it's already part of the project. Two values let code use it:

- the **project URL**: where to send requests
- the **publishable key**: like a visitor badge, it says which project the request is for

In a minute, these two values go into a `.env` file in the project root. They aren't a separate route to the database; they're the address and the badge for this API. The app talks to the database this way, and so will the Edge Functions we write in Step 3. That's also why the tables will need a grant in a minute: the API only lets the badge do what you've allowed.

**Create the tables.** Two tables: `documents`, and the searchable chunks each document is split into. We only list documents in this step, but `listDocuments` also counts each document's chunks, so both tables need to exist. Run this in the SQL Editor:

```sql
create table documents (
  id bigserial primary key,
  title text not null,
  created_at timestamptz default now()
);

create table document_chunks (
  id bigserial primary key,
  document_id bigint not null references documents on delete cascade,
  chunk_index int not null,
  content text not null,
  embedding vector(768)   -- must match the embedding model's output size
);
```

**Who may use these tables?** Creating a table doesn't let the app reach it yet. The app (and, later, our Edge Functions) read and write through Supabase's API, and every API request runs as a Postgres role: a named user with its own permissions. Requests made with the publishable key run as a role called `anon`, short for anonymous, meaning someone who hasn't signed in. Since 2026, Supabase no longer opens new tables to the API automatically, so a new table gives `anon` no access at all.

Think of a new room in an office building: it starts locked for visitors. `grant` gives the visitor badge a key that opens only what you list:

```sql
grant select, insert on documents, document_chunks to anon;
grant usage on sequence documents_id_seq, document_chunks_id_seq to anon;  -- for the auto-numbered ids
```

- `select` lets `anon` read rows: the app lists documents, and search reads chunks.
- `insert` lets `anon` add rows: `ingest` saves each document and its chunks.
- No `update` or `delete`: visitors can't change or remove anything.
- The second line covers the counter Postgres keeps behind every auto-numbered id column (named `<table>_id_seq`), so new rows can get their next number.

Skip the grants and the app sees nothing: the test row in a minute won't show up, and uploads fail with `permission denied for table documents`.

There are no users yet: anyone can upload and everyone sees everything. That's fine for one person learning; Multi-tenant RLS, one of the extras at the end, adds owners and sign-in. The embedding column is nullable on purpose; auto-updating embeddings uses that.

> **Watch out:** Supabase will warn that these tables have no Row Level Security yet: anyone with your publishable key can read every document. That's fine for learning, and Multi-tenant RLS shows the leak it causes and the fix. Never ship a real app in this state.

The Supabase client is already installed; on a fresh copy run:

```bash
npm install @supabase/supabase-js
```

Copy `.env.example` to `.env` (or `.env.local`) in the project root, next to `package.json`, and fill in the values. Click Connect at the top of the Supabase dashboard to copy the project URL and the publishable key (it starts with `sb_publishable_`):

```bash
# .env
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

`GEMINI_API_KEY` is listed in `.env.example` too, but the browser never uses it — add it in **Supabase → Edge Functions → Secrets** (Step 3) for the Edge Functions. The `VITE_` prefix is how Vite knows these values may be used in the browser. `.env` is gitignored, so it never gets committed. Stop `npm run dev` and start it again: Vite only reads env files when it starts.

**`listDocuments` in `src/api.ts`.** It reads the document list and chunk counts from Postgres; in this repo it is already wired up:

```ts
// src/api.ts (the Supabase client is already set up at the top of the file)
export async function listDocuments(): Promise<Doc[]> {
  const { data, error } = await supabase
    .from('documents')
    .select('id, title, document_chunks(count)')
    .order('id')
  if (error) throw error
  return (data ?? []).map((d) => ({ id: d.id, title: d.title, chunks: d.document_chunks[0]?.count ?? 0 }))
}
```

- `createClient` connects to your project, using the two values from `.env`. Every function in `api.ts` uses this one `supabase` client.
- The query is SQL written in JavaScript: `from('documents')` picks the table, and `select(...)` asks for each row's `id` and `title`, plus `document_chunks(count)`, how many chunks it has. The count follows the `document_id` foreign key, so it's one query, not two.
- The last line reshapes each row into what the Sidebar and `useDocuments` expect: `{ id, title, chunks }`.
- The publishable key is safe in the browser: it can only do what you granted to `anon`. Never put the secret key in a frontend.

**Try it.** The list is still empty, because the table is. Add a row by hand: open Table Editor → documents, click Insert → Insert row, type `test.md` as the title, and save. Reload the app, and `test.md · 0 chunks` appears on the left: your React app is reading from Postgres. (If it doesn't, check that the grants ran.) Delete the test row in the Table Editor before moving on.

### Step 3: Your first Edge Function, `embed`

Uploading a document means turning its text into embeddings, and that means calling Gemini with a secret key.

**What's an Edge Function?** Some of our code can't run in the browser. Calling Gemini needs your Gemini key, and anything inside a web page can be read by anyone who opens it. So that code runs on Supabase's servers instead, as Edge Functions: small TypeScript functions that Supabase hosts for you. Each one gets its own web address, `https://<project-ref>.supabase.co/functions/v1/<name>`, and the app calls it by name. "Edge" just means Supabase runs them on servers close to your users.

Think of a bank teller's window. You pass your request through the window, the teller uses the vault key on their side, and hands back the result. The key never leaves the counter. Edge Functions are the teller, and the Gemini key is the vault key.

We'll write three of them:

| Function | You send it | It does | Built in |
|----------|-------------|---------|----------|
| `embed` | a piece of text | turns it into 768 numbers and sends them back | Step 3 |
| `ingest` | an uploaded file | splits it into chunks, embeds them, saves them in the database | Step 4 |
| `chat` | a question | finds the best chunks, asks Gemini to answer from them | Section 08 |

**Add your Gemini API key.** Create a free key in Google AI Studio (Get API key, no card required). In the Supabase dashboard, open Edge Functions → Secrets, add a secret named `GEMINI_API_KEY` with your key as the value, and click Save. Our functions read it with `Deno.env.get('GEMINI_API_KEY')`, so the key never reaches the browser.

**How we'll write them.** Right in the dashboard: Edge Functions → Deploy a new function → Via Editor, give it a name, paste the code, and click Deploy function.

Each of our functions needs one setting changed. The app has no sign-in, so it calls functions with your project's publishable key instead of a user's login token, and Supabase's built-in JWT check only accepts login tokens. So after deploying a function, open its Settings tab, turn off **Verify JWT with legacy secret** and click Save changes. (Supabase recommends this setting off anyway.) The functions check the key themselves, with `withSupabase` (you'll see it in a minute).

> **Watch out:** Free-tier rate limits depend on your project. Check yours in AI Studio before building, especially if you try agentic RAG, which makes several calls per question.

**One more small table.** Run this in the SQL Editor too. It keeps every test question we embed, so we can search with them from the SQL Editor later (typing 768 numbers by hand isn't an option). It gets `update` too, because embedding the same question twice overwrites the saved row:

```sql
create table demo_queries (q text primary key, embedding vector(768));
grant select, insert, update on demo_queries to anon;
```

Our first Edge Function, `embed`, does one small job: you send it a piece of text, it asks Gemini for that text's 768 numbers, and sends them back. The app itself never calls it. It's how we see a real embedding, and later how we turn test questions into numbers for the SQL demos. (`ingest` and `chat` make their own embeddings inside, with the same code.)

Create a new function named `embed` and paste this:

```ts
// Edge Function: embed
import { withSupabase } from 'npm:@supabase/server@1'
import { GoogleGenAI } from 'npm:@google/genai'

const ai = new GoogleGenAI({ apiKey: Deno.env.get('GEMINI_API_KEY') })

// Turns texts into 768-number vectors. Many texts in one call = one API request,
// which matters on free-tier rate limits.
async function embed(texts: string[]): Promise<number[][]> {
  const res = await ai.models.embedContent({
    model: 'gemini-embedding-2',
    // one { parts } per text: a plain list of strings gets merged into a single vector
    contents: texts.map((text) => ({ parts: [{ text }] })),
    config: { outputDimensionality: 768 },  // must match vector(768) in the table
  })
  return res.embeddings!.map((e) => e.values!)
}

export default {
  fetch: withSupabase({ auth: 'publishable' }, async (req, ctx) => {
    const { input } = await req.json()
    const [embedding] = await embed([input])
    // keep it in demo_queries, so we can search with it from SQL later
    await ctx.supabase.from('demo_queries').upsert({ q: input, embedding })
    return Response.json({ embedding })
  }),
}
```

- **The two import lines.** Edge Functions run on Deno, which can load npm packages straight from the import, so there's nothing to install. `npm:@google/genai` is Google's official Gemini library. `npm:@supabase/server@1` is Supabase's helper library for Edge Functions; `@1` means "version 1", so a future version 2 can't break this code.
- **`embed()`, the helper inside** (same name as the function, different thing), sends texts to Gemini and gets back one list of 768 numbers per text. Every function that needs embeddings uses it. The dashboard editor keeps each function in its own file, so `ingest` and `chat` each get a copy.
- **`withSupabase` wraps our function** and does three jobs for us:
  - **Checks the key.** `auth: 'publishable'` means only requests carrying this project's publishable key get in.
  - **Answers the browser's CORS check.** Before calling a server on another domain, the browser first asks "may this website call you?". Without an answer, the browser blocks the request.
  - **Hands us `ctx.supabase`**, a database client that's already set up with the project's URL and key, so the function never handles them itself.
- `gemini-embedding-2` automatically normalizes vectors when you ask for fewer dimensions, which is why cosine distance is safe to use.

Click **Deploy function**, then turn off **Verify JWT with legacy secret** in its Settings tab.

**Call it from your own code.** The app never calls `embed`, so let's call it ourselves. The project root already has a `try.js` helper, next to `.env`. It's a small Node script, not part of the React app; each new Edge Function adds one more block to it:

```js
// try.js (in the project root): call our Edge Functions without the app
import { createClient } from '@supabase/supabase-js'

const supabase = createClient(process.env.VITE_SUPABASE_URL, process.env.VITE_SUPABASE_PUBLISHABLE_KEY)

// Calls an Edge Function by name, at <project URL>/functions/v1/<name>
async function call(name, body) {
  const { data, error } = await supabase.functions.invoke(name, { body })
  if (error) {
    // error.context is the function's HTTP response; its body says what went wrong
    const details = (await error.context?.text?.()) ?? error.message
    throw new Error(`${name} failed (${error.context?.status}): ${details}`)
  }
  return data
}

const [command, arg] = process.argv.slice(2)

// text → 768 numbers
if (command === 'embed') {
  const { embedding } = await call('embed', { input: arg })
  console.log(`${embedding.length} numbers: [${embedding.slice(0, 5).join(', ')}, ...]`)
}
```

Run it from the project root:

```bash
node --env-file=.env try.js embed "budget airfare"
```

Output (your numbers will differ):

```
768 numbers: [-0.015586126, 0.008970454, -0.016507592, -0.033303257, -0.0000681844, ...]
```

That's an embedding: 768 numbers that mean "budget airfare".

- `--env-file=.env` makes Node read the same two values the app uses, so there's nothing new to paste.
- `createClient` is the same client as in `api.ts`. `supabase.functions.invoke(name, { body })` sends the body to `<project URL>/functions/v1/<name>`, with your publishable key. Every Edge Function has its own address like this, and the app will call `ingest` and `chat` the very same way.
- `process.argv` is everything you typed. `.slice(2)` skips `node` and the file name, leaving the command (`embed`) and its input ("budget airfare").
- `embed` also saved "budget airfare" in `demo_queries`. We'll search with that table in Semantic search.

Prefer clicking? The function's **Test** button (top right) sends a request too: set the body to `{"input": "budget airfare"}` and click Send Request.

> **Watch out:** On Gemini's free tier, Google may use what you send to improve its products, and for embeddings that's your document text. Fine for tutorials and demo data. For a client's real documents, use the paid tier, or Supabase's built-in `gte-small` model, which runs inside the Edge Function so the text never leaves Supabase (English only, 384 dimensions).

### Step 4: Upload documents with `ingest`

Upload text → split into chunks → embed them all in one batched call → one bulk insert. Create a new function named `ingest`:

```ts
// Edge Function: ingest
import { withSupabase } from 'npm:@supabase/server@1'
import { GoogleGenAI } from 'npm:@google/genai'

const ai = new GoogleGenAI({ apiKey: Deno.env.get('GEMINI_API_KEY') })

// Turns texts into 768-number vectors. Many texts in one call = one API request,
// which matters on free-tier rate limits.
async function embed(texts: string[]): Promise<number[][]> {
  const res = await ai.models.embedContent({
    model: 'gemini-embedding-2',
    // one { parts } per text: a plain list of strings gets merged into a single vector
    contents: texts.map((text) => ({ parts: [{ text }] })),
    config: { outputDimensionality: 768 },  // must match vector(768) in the table
  })
  return res.embeddings!.map((e) => e.values!)
}

function chunkMarkdown(text: string, maxLen = 1000, overlap = 150): string[] {
  // 1. split on headings, keeping the heading with its section
  const sections = text.split(/\n(?=#{1,3} )/)
  const chunks: string[] = []
  for (const section of sections) {
    // 2. long sections get cut into overlapping windows
    for (let start = 0; start < section.length; start += maxLen - overlap) {
      chunks.push(section.slice(start, start + maxLen).trim())
      if (start + maxLen >= section.length) break
    }
  }
  return chunks.filter((c) => c.length > 0)
}

export default {
  // ctx.supabase is a database client that runs as the caller (here: anon)
  fetch: withSupabase({ auth: 'publishable' }, async (req, ctx) => {
    const { title, content } = await req.json()

    const { data: doc, error } = await ctx.supabase
      .from('documents').insert({ title }).select().single()
    if (error) return Response.json({ error }, { status: 400 })

    const chunks = chunkMarkdown(content)
    const embeddings = await embed(chunks)  // one batched API call for the whole document
    const rows = chunks.map((chunk, i) => ({
      document_id: doc.id, chunk_index: i, content: chunk, embedding: embeddings[i],
    }))
    const { error: chunkError } = await ctx.supabase.from('document_chunks').insert(rows)
    if (chunkError) return Response.json({ error: chunkError }, { status: 400 })

    return Response.json({ document_id: doc.id, chunks: rows.length })
  }),
}
```

Click **Deploy function**, and turn off **Verify JWT with legacy secret**, like you did for `embed`.

**Try it from `try.js` first.** Add two imports at the top of `try.js`:

```js
// try.js: add at the top
import { readFile } from 'node:fs/promises'
import { basename } from 'node:path'
```

And this block at the bottom:

```js
// try.js: add at the bottom
// a file → chunks saved in the database
if (command === 'ingest') {
  const result = await call('ingest', { title: basename(arg), content: await readFile(arg, 'utf8') })
  console.log(result)
}
```

`readFile` reads the file from disk, and `basename` turns its path into just the file name, which becomes the title. Send one document:

```bash
node --env-file=.env try.js ingest demo-docs/northwind/travel-policy.md
```

Output (your id may differ):

```
{ document_id: 2, chunks: 8 }
```

Reload the app: `travel-policy.md · 8 chunks` is on the left. The function works; now the app just has to call it.

Before moving on, delete `travel-policy.md` in Table Editor → documents. Its chunks go with it, thanks to `on delete cascade`. In a moment you'll upload every file from the app, and without this the travel policy would be stored twice, so every search would return each of its chunks twice.

**`uploadDocument` in `src/api.ts`.** It sends the file to the `ingest` Edge Function and is already wired up in this repo:

```ts
// src/api.ts
export async function uploadDocument(file: File): Promise<void> {
  const { error } = await supabase.functions.invoke('ingest', {
    body: { title: file.name, content: await file.text() },
  })
  if (error) throw error
}
```

- `supabase.functions.invoke('ingest', ...)` is the same call `try.js` just made: it calls the Edge Function by name and sends it the file's name and text. The client adds your publishable key for you.
- `if (error) throw error` passes any failure back to the `useDocuments` hook, which shows it in the sidebar's upload error alert.
- You don't need a loop here: `useDocuments.upload()` already sends files one at a time and refreshes the list after each, which also keeps you inside Gemini's free-tier rate limits.

Save the file; the page reloads by itself. Upload a few documents. The examples in these notes use the sample handbook in the project's `demo-docs/northwind/` folder, for a made-up company called Northwind, so select all of its files. Any `.md` or `.txt` files work too. Then open Table Editor → document_chunks: every row is one searchable piece of knowledge, with its 768 numbers in the `embedding` column.

**Recap: every environment variable.** Only three are yours to set, in two places:

- `GEMINI_API_KEY`: in the dashboard under Edge Functions → Secrets. You add it in Step 3. The Edge Functions use it to call Gemini. It is also listed in `.env.example` for reference; the browser never uses it.
- `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`: in `.env` (or `.env.local`) in the project root. You add them when connecting the app. The app and `try.js` use them to reach your project.

Edge Functions also get your project's URL and keys automatically (`SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEYS` and a few more). You never add those; `withSupabase` reads them for you.

> **Watch out:** If something doesn't work, it's almost always one of these:
>
> - **Blank page, `supabaseUrl is required` in the browser console:** `.env` is missing, misnamed, or not next to `package.json`, or you didn't restart `npm run dev`.
> - **The document list stays empty, or `permission denied for table documents`:** the grant lines from Step 2 didn't run.
> - **A 401 error from a function:** Verify JWT with legacy secret is still on in that function's Settings tab.
> - **A function fails with an error about the API key:** the secret isn't named exactly `GEMINI_API_KEY`.
> - **Not sure if it's the function or the app?** Call the function with `try.js`. If that works, the problem is in `src/api.ts`.
> - **Anything else:** open the function in the dashboard and check its Logs tab; the error is there.

---

## 07 — Semantic search: finding text by meaning

Normal search looks for the exact words you typed. Search the Northwind handbook for "cheap flights" and you get nothing, because its travel policy says "budget airfare" instead. Semantic search looks for text that means the same thing, even when the words are completely different.

It works in three steps, using the embeddings from earlier:

1. Turn the question into 768 numbers, with the same model used for the chunks.
2. Find the chunks whose numbers are closest, because closest numbers means most similar meaning.
3. Return the best few. These become the context the AI answers from.

Step 1 happens in the Edge Function, where Gemini creates the embedding. Steps 2 and 3 happen inside Postgres, in one SQL function, so the chat function calls it in a single line with `ctx.supabase.rpc('match_chunks', ...)`:

```sql
create or replace function match_chunks(
  query_embedding vector(768),
  match_threshold float default 0.6,  -- tune for your data; every embedding model scores differently
  match_count int default 5
)
returns table (id bigint, document_id bigint, title text, content text, similarity float)
language sql stable
as $$
  select c.id, c.document_id, d.title, c.content,
         1 - (c.embedding <=> query_embedding) as similarity
  from document_chunks c
  join documents d on d.id = c.document_id
  where 1 - (c.embedding <=> query_embedding) > match_threshold
  order by c.embedding <=> query_embedding   -- order by the raw operator so an index can be used
  limit match_count;
$$;

grant execute on function match_chunks to anon;  -- same rule as tables: say who may call it
```

To try it from the SQL Editor you need the question as a vector. That's what `demo_queries` is for. In the project root, embed the question:

```bash
node --env-file=.env try.js embed "cheap flights"
```

`embed` saved it with its 768 numbers, ready to search with.

Now compare keyword search with semantic search on the same question. The handbook says "budget airfare"; the question says "cheap flights":

```sql
-- Keyword search: the words "cheap flights" appear nowhere in the handbook
select content from document_chunks where content ilike '%cheap flights%';
```

Output:

```
 content
---------
(0 rows)
```

```sql
-- Semantic search: same question, matched by meaning
select title, left(content, 60) as preview, round(similarity::numeric, 3) as similarity
from match_chunks((select embedding from demo_queries where q = 'cheap flights'), 0.5, 3);
```

Output (your scores may differ slightly):

| title | preview | similarity |
|-------|---------|------------|
| travel-policy.md | ## 2. Booking - Book through the Northwind travel portal at | 0.664 |
| travel-policy.md | ## 5. Changes and cancellations - Cancel unused bookings in | 0.634 |
| approval-matrix.md | ## 2. Trips - All travel over $2,000 must be approved by you | 0.627 |

Zero shared words, and the booking rules come out on top. That's the whole point of vectors. Notice the scores: with `gemini-embedding-2`, a good match lands around 0.6–0.75, not near 1. That's why `match_threshold` needs tuning for each embedding model.

With a few hundred chunks this search is instant. Once a table grows past roughly 10,000 rows, add a vector index; see Vector indexes.

---

## 08 — Chat with citations: the full RAG loop

Now the three RAG steps become code. The `chat` Edge Function embeds the question, retrieves the closest chunks, numbers them, and asks Gemini to answer from them. Create a new function named `chat`:

```ts
// Edge Function: chat
import { withSupabase } from 'npm:@supabase/server@1'
import { GoogleGenAI } from 'npm:@google/genai'

const ai = new GoogleGenAI({ apiKey: Deno.env.get('GEMINI_API_KEY') })

// Turns texts into 768-number vectors. Many texts in one call = one API request,
// which matters on free-tier rate limits.
async function embed(texts: string[]): Promise<number[][]> {
  const res = await ai.models.embedContent({
    model: 'gemini-embedding-2',
    // one { parts } per text: a plain list of strings gets merged into a single vector
    contents: texts.map((text) => ({ parts: [{ text }] })),
    config: { outputDimensionality: 768 },  // must match vector(768) in the table
  })
  return res.embeddings!.map((e) => e.values!)
}

const SYSTEM_PROMPT = `You answer questions about the user's documents.
Use ONLY the numbered context below. Cite sources inline like [1] or [2].
If the answer is not in the context, say "I don't know based on your documents." Never guess.`

export default {
  fetch: withSupabase({ auth: 'publishable' }, async (req, ctx) => {
    const { question } = await req.json()

    // 1. RETRIEVE — embed the question, find the closest chunks
    const [query_embedding] = await embed([question])
    const { data: chunks } = await ctx.supabase.rpc('match_chunks', {
      query_embedding, match_threshold: 0.6, match_count: 5,
    })

    // 2. AUGMENT — number the chunks so the model can cite them
    const context = (chunks ?? [])
      .map((c, i) => `[${i + 1}] (${c.title})\n${c.content}`)
      .join('\n\n')

    // 3. GENERATE
    const interaction = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      system_instruction: SYSTEM_PROMPT,
      generation_config: { max_output_tokens: 1024 },
      input: `Context:\n${context}\n\nQuestion: ${question}`,
    })
    const answer = interaction.output_text

    return Response.json({ answer, sources: chunks })
  }),
}
```

Click **Deploy function** and turn off **Verify JWT with legacy secret**. Then add `chat` to the bottom of `try.js`:

```js
// try.js: add at the bottom
// a question → an answer, plus the chunks it used
if (command === 'chat') {
  const { answer, sources } = await call('chat', { question: arg })
  console.log(answer)
  sources.forEach((s, i) => console.log(`[${i + 1}] ${s.title}`))
}
```

```bash
node --env-file=.env try.js chat "Can I book a business class flight?"
```

It prints the answer, with markers like `[1]`, and then one numbered line per chunk the function used, showing which document it came from. `[1]` in the answer means the first chunk.

A few things worth noticing:

- The three comments map exactly onto the diagram at the top. The LLM call is the only swappable part; Claude, OpenAI or a local model would only change step 3.
- `ctx.supabase` runs as the caller. Today that's the anonymous `anon` role. If you add sign-in (Multi-tenant RLS), changing `'publishable'` to `'user'` makes the search run as that user, which is what makes RLS work.
- We use Gemini's Interactions API, which Google recommends for new projects. The older `generateContent` API still works too.

### The prompt that stops hallucinations

The system prompt is the rules of an open-book exam: answer only from the pages you were given, write the page number next to every answer, and if it isn't on the pages, say "not in the book". A student with those rules can't bluff. Citations also let the user verify each claim, which is what clients actually pay for.

Ask it two kinds of questions:

- "Can I book a business class flight?" Answered from the travel policy, with a `[1]` citation.
- "Who won the 2022 World Cup?" "I don't know based on your documents." This refusal is the most important feature; a support bot that invents answers is a liability.

### The app: the chat panel

`askQuestion` is the last function in `src/api.ts`:

```ts
// src/api.ts
export async function askQuestion(question: string): Promise<ChatReply> {
  const { data, error } = await supabase.functions.invoke<ChatReply>('chat', { body: { question } })
  if (error) throw error
  return data!
}
```

That's the whole RAG loop from the browser's side: the same call `try.js` makes, and back comes `{ answer, sources }`. Save, and ask the two questions above in the app's chat panel. Click the `[1]` chip in an answer to open its reference card at the bottom of the answer; click the card to open the full document in the preview drawer.

The chat state lives in `src/hooks/useChat.ts`: `send()` appends the user message, sets `busy`, calls `askQuestion()`, and appends either the bot reply or an error. A generation counter ignores late replies after **New chat**.

Rendering lives in `src/components/chat/ChatMessage.tsx`. `AnswerText` splits `reply.answer` around markers like `[1]` and `[2]`, and each one becomes a button that toggles a `CitationCard` in the animated area at the bottom of the message:

```tsx
// src/components/chat/ChatMessage.tsx (simplified)
const parts = answer.split(/(\[\d+\]|`[^`]+`|\*\*[^*]+\*\*)/g)
...
<button onClick={() => onSelectCitation(n)}>{n}</button>
...
<div className={`grid transition-all duration-300 ease-out ${isOpen ? 'grid-rows-[1fr] opacity-100 mt-3' : 'grid-rows-[0fr] opacity-0 mt-0'}`}>
  <div className="overflow-hidden min-h-0">
    <CitationCard
      index={displayIndex}
      source={selectedSource}
      highlightTerms={highlightTerms}
      onOpen={() => onOpenSource(selectedSource)}
    />
  </div>
</div>
```

`CitationCard` renders the source excerpt through `MarkdownExcerpt` (headings, lists, checklists, tables, with question keywords highlighted). Clicking the card calls `usePreview.openSource()`, which loads the full text via `getDocumentContent()` and shows it in `PreviewDrawer`:

```ts
// src/hooks/usePreview.ts (simplified)
const openSource = useCallback((source: Source) => {
  void openPreview({
    title: source.title,
    documentId: source.document_id,
    content: source.content,
  })
}, [openPreview])
```

> **Honesty checkpoint:** Everything so far (pgvector, `<=>`, `match_chunks`) is stock Postgres plus an open-source extension, portable to any Postgres host. The RAG loop itself is about 40 lines of TypeScript.

> **Watch out:** The app has one shared pile of documents, so every user sees everything. If several companies share the app, filter by owner *inside* the vector search, not after it. Multi-tenant RLS shows how.

---

## 09 — Hybrid search: when vectors aren't enough

The IT helpdesk guide has a family of look-alike error codes: `ERR_4012` for the VPN, `ERR_4021` for printing, `ERR_4102` for Wi-Fi, and a few more. To an embedding model they look almost the same. Embeddings capture meaning, and an error code has almost none; it's an exact token. The same goes for product SKUs, invoice numbers, function names and people's names.

See it for yourself. Embed the question:

```bash
node --env-file=.env try.js embed "What does ERR_4021 mean?"
```

Then search with it:

```sql
select title, left(content, 60) as preview, round(similarity::numeric, 3) as similarity
from match_chunks((select embedding from demo_queries where q = 'What does ERR_4021 mean?'), 0, 3);
```

Output (your scores may differ slightly):

| title | preview | similarity |
|-------|---------|------------|
| it-helpdesk-guide.md | ## 2. VPN problems The company VPN is needed to reach intern | 0.729 |
| it-helpdesk-guide.md | ## 3. Passwords Passwords expire every 180 days. Reset yours | 0.721 |
| it-helpdesk-guide.md | ## 6. Printing and meeting-room screens Printers are on ever | 0.706 |

The VPN section (`ERR_4012`) comes first, confidently. The right answer, the printing section, is third. In this small handbook the chat still gets it right, because it reads the top 5 chunks. With 10,000 chunks, third place becomes thirtieth, and the right chunk never reaches the model.

Picture two kinds of librarian. The first understands what you mean (vector search), but mixes up codes that look alike. The second only matches exact words (keyword search): they find "ERR_4021" instantly but have no idea what "cheap flights" means. Hybrid search asks both.

Postgres has keyword search built in. Add a full-text column that Postgres keeps in sync automatically, plus an index for it:

```sql
alter table document_chunks
add column fts tsvector generated always as (to_tsvector('english', content)) stored;

create index on document_chunks using gin (fts);
```

To merge the two lists, we only look at positions, because their scores can't be compared. Each chunk earns points from every list it appears in (`1 / (50 + position)`), and the points are added up. Ranked high by both librarians beats ranked first by one. This is called **Reciprocal Rank Fusion (RRF)**.

RRF: `score = 1/(k + rank)` from each list, summed (`k = 50`). Good in both lists beats great in one.

Example: VPN setup guide: `1/(50+2) + 1/(50+2) = 0.0385` · Remote Work: `1/(50+1) + 0 = 0.0196`.

| chunk | keyword # | vector # | RRF score | final |
|-------|-----------|----------|-----------|-------|
| VPN setup guide | 2 | 2 | 0.0385 | #1 |
| IT Troubleshooting | 1 | 4 | 0.0381 | #2 |
| Remote Work | — | 1 | 0.0196 | #3 |
| Travel Policy | 3 | — | 0.0189 | #4 |

The whole thing is one SQL function. Paste it into the SQL Editor:

```sql
create or replace function hybrid_search(
  query_text text,
  query_embedding vector(768),
  match_count int default 5,
  full_text_weight float default 1,
  semantic_weight float default 1,
  rrf_k int default 50
)
returns table (id bigint, document_id bigint, title text, content text, score float)
language sql stable
as $$
  with full_text as (           -- librarian 1: exact words, numbered 1, 2, 3…
    select id,
           row_number() over (order by ts_rank_cd(fts, keywords) desc) as rank_ix
    from document_chunks,
         -- any word of the question may match, not all ("what does … mean" isn't in the docs)
         to_tsquery(replace(websearch_to_tsquery(query_text)::text, ' & ', ' | ')) as keywords
    where fts @@ keywords
    order by rank_ix
    limit match_count * 2
  ),
  semantic as (                 -- librarian 2: meaning, numbered 1, 2, 3…
    select id,
           row_number() over (order by embedding <=> query_embedding) as rank_ix
    from document_chunks
    order by rank_ix
    limit match_count * 2
  )
  select c.id, c.document_id, d.title, c.content,
         coalesce(1.0 / (rrf_k + full_text.rank_ix), 0.0) * full_text_weight +
         coalesce(1.0 / (rrf_k + semantic.rank_ix), 0.0) * semantic_weight as score
  from full_text
  full outer join semantic on full_text.id = semantic.id   -- keep chunks found by either list
  join document_chunks c on c.id = coalesce(full_text.id, semantic.id)
  join documents d on d.id = c.document_id
  order by score desc
  limit match_count;
$$;

grant execute on function hybrid_search to anon;
```

One detail in the keyword part: `websearch_to_tsquery` normally requires every word of the question to appear. Nobody's handbook contains the word "mean", so "What does ERR_4021 mean?" would find nothing. Swapping its `&` (and) for `|` (or) lets any word match, and chunks with more of the words still rank higher.

Try the same question:

```sql
select title, left(content, 60) as preview, round(score::numeric, 4) as score
from hybrid_search('What does ERR_4021 mean?',
                   (select embedding from demo_queries where q = 'What does ERR_4021 mean?'), 3);
```

Output:

```
           title            |                           preview                            | score
----------------------------+--------------------------------------------------------------+--------
it-helpdesk-guide.md       | ## 6. Printing and meeting-room screens Printers are on ever | 0.0377
it-helpdesk-guide.md       | ## 2. VPN problems The company VPN is needed to reach intern | 0.0196
performance-review-guide.md| ## 3. Ratings | Rating | Meaning | |---|---| | 5 | Outstandi | 0.0196
(3 rows)
```

The printing section is now first, with about double the score of everything else, because it's the only chunk both librarians picked. (The ratings table sneaks in third because it contains "Meaning"; ranking by both lists keeps strays like that below the real match.)

It's security invoker too, so if you add Multi-tenant RLS later, it filters this search as well. Open the `chat` function in the dashboard and replace the `ctx.supabase.rpc('match_chunks', …)` call under `// 1. RETRIEVE` with this one. It no longer needs `match_threshold`, because hybrid search ranks instead of cutting off:

```ts
const { data: chunks } = await ctx.supabase.rpc('hybrid_search', {
  query_text: question, query_embedding, match_count: 5,
})
```

Click **Deploy updates**. The app doesn't change at all. Ask "What does ERR_4021 mean?" in the app and `[1]` is now the printing section, while "cheap flights" still finds "budget airfare".

`hybrid_search` has no similarity cutoff, so it always returns 5 chunks, even for "Who won the 2022 World Cup?". That's fine: the system prompt's "say I don't know" rule is what turns away off-topic questions, and it still does.

> **Honesty checkpoint:** `tsvector`, GIN indexes and `ts_rank_cd` are built into Postgres. RRF is a published ranking algorithm; Supabase documents this exact hybrid pattern but doesn't own it.
