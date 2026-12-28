# RAG & Vector Databases with Postgres (Full Notes)

RAG এবং vector database tutorial-এর সম্পূর্ণ written notes: embeddings, pgvector দিয়ে cosine distance, chunking, semantic search, citations ও hybrid search সহ chat-with-your-docs app, সাথে multi-tenant RLS, HNSW indexes, auto-updating embeddings এবং agentic RAG — সবকিছু Supabase-এর free tier ও Gemini দিয়ে।

> এগুলো video-এর সাথে follow along করার জন্য লেখা full notes, অথবা পরে reference হিসেবে দেখার জন্য।
>
> **Note:** এটি Postgres tutorial notes-এর উপর তৈরি। Tables, EXPLAIN ANALYZE এবং Row Level Security এখানে use করা হয়েছে কিন্তু সেগুলো পুনরায় শেখানো হয়নি, তাই এগুলোর কোনটা নতুন লাগলে সেগুলো আগে skim করে নাও।
>
> Sections-গুলোর number video ও interactive lab-এর chapter-এর মতোই। Video-তে আছে 01–09 এবং 16। Sections 10–15 video-তে নেই; এগুলো collapsed, দরকার হলে খুলে নিও।

---

## 01 — What we're building: chat with your docs

আমরা একটা "chat with your company docs" app বানাচ্ছি: document upload করো, প্রশ্ন করো, আর উত্তর পাবে শুধু তোমার document থেকেই — citations সহ। এটা এখন সবচেয়ে বেশি চাওয়া AI freelance project-গুলোর একটা, তাই শেষে তোমার হাতে একটা সত্যিকারের portfolio piece থাকবে।

সবকিছু free tier-এ চলবে: database ও backend-এর জন্য একটা free Supabase project, আর embeddings ও উত্তর-এর জন্য Google-এর Gemini API free tier। কোনোটাতেই card লাগবে না।

### Environment setup

pgvector সহ Postgres database পাওয়ার দুইটা উপায়। এই notes-এ এখান থেকে Supabase ব্যবহার করা হয়েছে, তাই প্রতিটা step follow করতে চাইলে Option A-ই নিও।

**Option A, Supabase (hosted).** Local install লাগে না, আর এটা পুরো app-ই চালায়। Supabase-এ sign up করো, New project ক্লিক করো, নাম দাও `rag-tutorial`, একটা database password দাও (কোথাও save করে রাখো), তোমার সবচেয়ে কাছের region বেছে নাও, আর চালু হওয়ার জন্য এক মিনিট অপেক্ষা করো। তারপর SQL Editor খুলে pgvector চালু করো:

```sql
create extension if not exists vector with schema extensions;
```

Database → Extensions-এ গিয়ে `vector` search করেও এটা on করতে পারো।

**Option B, local Postgres via Docker.** `pgvector/pgvector` image হলো plain Postgres, যার মধ্যে pgvector আগেই install করা থাকে:

```bash
docker run --name learn-vectors \
  -e POSTGRES_PASSWORD=postgres \
  -p 5432:5432 \
  -d pgvector/pgvector:pg17

docker exec -it learn-vectors psql -U postgres
```

তারপর psql-এর ভেতরে pgvector চালু করো:

```sql
create extension if not exists vector;
```

> **Watch out:** Local Postgres দিয়ে শুধু database-টাই পাবে। App-এর দরকার Supabase-এর Edge Functions আর Table Editor, তাই এর পরের প্রতিটা step ধরে নেওয়া হয়েছে তোমার একটা Supabase project আছে।

---

## 02 — What is RAG?

তোমার data নিয়ে প্রশ্ন করলে Large language model-গুলোর তিনটা সমস্যা হয়:

- এগুলো training cutoff-এ frozen থাকে।
- এগুলো কখনো তোমার company-র handbook, contract বা docs দেখেনি।
- না জানলে এরা প্রায়ই আত্মবিশ্বাসের সাথে বানিয়ে উত্তর দিয়ে দেয়।

সহজ (naive) সমাধান হলো সব document prompt-এ paste করে দেওয়া। কিন্তু এটা দ্রুত ভেঙে পড়ে: প্রতিটা প্রশ্নে প্রতিটা token-এর জন্য খরচ করতে হয়, context limit-এ পৌঁছে যাও, আর model অনেক অপ্রাসঙ্গিক লেখার নিচে চাপা পড়লে আরও খারাপ উত্তর দেয়।

RAG (Retrieval-Augmented Generation) এটা তিনটা step-এ ঠিক করে:

1. **Retrieve** — তোমার document-গুলোর মধ্যে যেগুলো প্রশ্নের সাথে সবচেয়ে প্রাসঙ্গিক, সেগুলোর কয়েকটা অংশ বের করো।
2. **Augment** — prompt-এ শুধু সেই অংশগুলো যোগ করো।
3. **Generate** — সেগুলো থেকেই উত্তর তৈরি করো।

এটাকে open-book exam ভাবো। LLM হলো একটা brilliant student, যে কখনো তোমার handbook পড়েনি। RAG ছাড়া সে অনুমান করে। RAG-সহ, প্রতিটা প্রশ্নের আগে তুমি ঠিক 3টা page তার desk-এ এগিয়ে দাও। উত্তর সে নিজেই লেখে, কিন্তু এখন সেই page গুলো থেকে।

**Closed book (plain LLM):** Question "Can I fly business?" → এখানে তোমার company নিয়ে কিছু নেই → LLM কখনো তোমার docs পড়েনি → Confident guess (✗ হয়তো বানানো)।

**Open book (RAG):** Question "Can I fly business?" → 1. Retrieve (তোমার docs search) → 2. Augment (top 3 chunks → prompt) → 3. Generate (LLM page গুলো পড়ে) → Grounded answer (✓ "No, economy [1]")।

একই model, একই প্রশ্ন। শুধু পার্থক্য হলো: উত্তর দেওয়ার আগে তুমি তার হাতে তোমার docs-এর সঠিক page গুলো ধরিয়ে দিচ্ছ।

> **Note:** RAG vs fine-tuning — এটা একটা common interview question: fine-tuning বদলায় model *কীভাবে লেখে* (tone, format, style)। RAG বদলায় model *এই মুহূর্তে কী জানে*। যে company document প্রতি সপ্তাহে বদলায়, সেগুলোর জন্য তোমার দরকার RAG।

---

## 03 — Embeddings: turning text into numbers

"প্রাসঙ্গিক page গুলো retrieve করা" -র জন্য আমাদের দরকার একটা উপায়, যেটা দিয়ে একটা প্রশ্ন আর একটা document-এর অংশ কতটা মিল তা মাপা যায় — শব্দ মিলিয়ে নয়, meaning ধরে। এটাই embedding করে।

একটা embedding model যেকোনো text-কে fixed-length সংখ্যার list-এ تبدیل করে — একটা vector। এটাকে meaning-এর GPS coordinate ভাবো। Map-এ কাছাকাছি শহরের coordinate কাছাকাছি হয়; meaning-এ কাছাকাছি বাক্যের vector-ও কাছাকাছি হয়। "Puppy" আর "dog" একই neighborhood-এ থাকে। "Invoice" থাকে অন্য এক town-এ।

একটা embedding হলো meaning-এর map-এ একটা coordinate। কাছাকাছি point = কাছাকাছি meaning, এমনকি শব্দের একটাও মিল না থাকলেও।

দুটো কথা মনে রাখো:

- **Dimensions model অনুযায়ী fixed।** আমরা Google-এর `gemini-embedding-2` ব্যবহার করি, প্রতিটা text-এর জন্য 768টা সংখ্যা চেয়ে নই।
- **Document আর প্রশ্ন একই model দিয়ে হতে হবে।** আলাদা model-এর vector আলাদা map-এ থাকে, তাই তুলনা করা যায় না।

> **Go deeper — King − man + woman, এবং কেন 3,072-এর বদলে 768:** (video/collapsed section দেখো)

---

## 04 — Cosine distance: measuring similarity

Supabase project-এর SQL Editor খোলো। আসল embedding-এ 768টা সংখ্যা থাকে, যেগুলো পড়া যায় না। তাই আমরা শুরু করি 3টা সংখ্যার vector দিয়ে, যেখানে কাছাকাছি মানে কী তা চোখে দেখা যায়। ধরো তিনটা সংখ্যা মানে `[fruitiness, sweetness, techiness]`:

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

আমাদের query vector হলো "something fruity and sweet", `[1, 1, 0]`। `<=>` operator দুইটা vector-এর মধ্যে cosine distance মাপে: ছোট মানে similar, বড় মানে different।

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

ফল আসে আগে, laptop শেষে। প্রতিটা vector-কে origin থেকে একটা তীর ভাবো। Cosine জিজ্ঞেস করে "তীরগুলো কি একই দিকে?" — এবং সেগুলো কত লম্বা তা গোনে না। এক লাইনের tweet আর refund নিয়ে তিন পাতার essay একই দিকে point করে, তাই cosine তাদের similar বলে — text-এর জন্য এটাই আমাদের দরকার।

- **tweet ↔ essay:** cosine ≈ 0 (একই দিক); euclidean: অনেক দূরে।
- **tweet ↔ recipe:** cosine: বড় (আলাদা বিষয়)।

Cosine distance শুধু direction দেখে, length নয় — তাই text-এর জন্য এটাই default।

একটা কাজের কথা: `similarity = 1 - cosine_distance`। অর্থাৎ 0.001 distance মানে 0.999 similarity, আর এটাই আমরা search result-এ score করতে ব্যবহার করব।

pgvector-এর আরও দুইটা operator আছে, `<->` (straight-line distance) আর `<#>` (inner product)। Text embedding-এর জন্য `<=>`-তেই থাকো; বাকি দুইটা operator শেষে covered।

> **Honesty checkpoint:** pgvector হলো একটা open-source Postgres extension, Supabase-এর product নয়। Supabase এটা pre-installed অবস্থায় দেয়, আর বেশিরভাগ managed Postgres hostও দেয়।

---

## 05 — Chunking: why it makes or breaks RAG

পুরো 40 পাতার handbook-কে একটা vector বানালে, সেই vector সবকিছুর average হয়ে যায় — এত blurry যে কোনো নির্দিষ্ট প্রশ্নের সাথে মেলেনা। একটু বইয়ের index-এর মতো ভাবো: ভালো index বলে "Refunds → page 42"। যেখানে একটা মাত্র entry, "Handbook → pages 1–300", সেটা technically সঠিক কিন্তু সম্পূর্ণ অকাজের। পুরো document embed করা মানে সেই এক-entry index। Chunking একটা সঠিক index লেখে — প্রতিটা topic-এর জন্য একটা entry।

প্রশ্ন: "Who approves travel over $2,000?" একটা blurry entry কোথাও ঠিকমতো point করতে পারে না; আর per-topic index সরাসরি उত্তরে পৌঁছে দেয়।

খুব ছোটও খারাপ: "It must be approved by your department head" — এটা একা রাখলে হারিয়ে যায় *কী* approve করতে হবে। Doc-এর জন্য একটা বাস্তব recipe:

1. Markdown heading ধরে split করো, যাতে প্রতিটা chunk একটাই topic হয়।
2. Chunk-এর দৈর্ঘ্য প্রায় 1,000 character-এ capped রাখো।
3. পাশের window গুলোকে প্রায় 150 character overlap দাও, যাতে boundary-তে কাটা বাক্য অন্তত একটা chunk-এ পুরোপুরি থাকে।

পরের section-এর `chunkMarkdown` function-ই এই recipe কোড আকারে।

---

## 06 — Knowledge base: from files to searchable rows

এখন আসল document-গুলোকে searchable chunk-এ পরিণত করার সময়। আমরা এক ধাপ করে বানাব, আর প্রতিটা ধাপ শেষে কাজ করতে দেখব:

1. App চালাও আর ভেতরে কী আছে দেখো।
2. App-কে Supabase-এর সাথে connect করো, যাতে database থেকে document list দেখায়।
3. প্রথম Edge Function, `embed`, লেখো আর একটা আসল embedding দেখো।
4. `ingest` function দিয়ে document upload করো, আর সেগুলো chunk-এ تبدیل হতে দেখো।

এখান থেকে কোড তিন জায়গায় যাবে। এই notes-এর প্রতিটা block-এ লেখা আছে কোথায় বসবে:

| কী | কোথায় বসবে |
|----|-------------|
| SQL (tables, grants, search functions) | Supabase dashboard → SQL Editor → paste → Run |
| Edge Functions (`embed`, `ingest`, `chat`) | Supabase dashboard → Edge Functions (তোমার computer-এ কোনো ফাইল নেই) |
| App (`.env`, `src/api.ts`, `try.js`) | তোমার computer-এর এই project folder |

### Step 1: App চালাও আর এর structure দেখো

Frontend হলো একটা React + Vite + Tailwind app: তোমার document-গুলো বাঁয়ের sidebar-এ থাকে, chat থাকে ডানে, আর একটা preview drawer পুরো document দেখায়। Sample document-গুলো `demo-docs/`-এ আছে। Backend থাকে Supabase-এ (Edge Functions + Postgres), তাই browser শুধু `src/api.ts` দিয়ে ওর সাথে কথা বলে।

```bash
npm install
npm run dev
```

http://localhost:5173 খোলো। Supabase এখনো connect না থাকলে sidebar-এ sync error দেখাবে। Project-টা কীভাবে সাজানো, দেখে নিই:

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

`App.tsx` শুধু একটা composition layer: তিনটা hook-কে layout component-এর সাথে wire করে।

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

Document state থাকে `src/hooks/useDocuments.ts`-এ, sidebar component-এ নয়। Page load হলে এটা `listDocuments()` থেকে `docs` ভরে নেয়। ফাইল বাছলে `upload()` সেগুলো `uploadDocument()`-এ একটার পর একটা পাঠায় আর প্রতিবার list আবার reload করে:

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

`Sidebar.tsx` শুধু UI সামলায়: upload dropzone, filter input, error alert, আর প্রতি document-এর জন্য একটা row — তার title আর chunk count সহ।

Chat state থাকে `src/hooks/useChat.ts`-এ। Send চাপলে `send()` তোমার প্রশ্ন append করে, `busy` set করে, `askQuestion()` ডাকে, তারপর reply বা error append করে। একটা generation counter **New chat**-এর পর পুরোনো late reply ignore করে:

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

`ChatPanel.tsx` conversation দেখায় `ChatMessage.tsx` দিয়ে: user bubble ডানে align হয়, assistant answer বাঁয়ে align হয়, আর `AnswerText` `[1]`-এর মতো marker-কে inline chip-এ বদলায় যেগুলো উত্তরের নিচে একটা `CitationCard` toggle করে। Card-এ ক্লিক করলে `PreviewDrawer` খোলে, যেটা `usePreview(docs)` দিয়ে চলে। এটা chat section-এ দেখব।

`api.ts`-ই একমাত্র জায়গা যেখানে frontend Supabase-এর সাথে কথা বলে। Component বা hook নিজেরা client বানায় না: এরা `api.ts`-এর function ডাকে। এই repo-তে functionগুলো আগেই wired:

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

নিচের প্রতিটা function যেখানে দরকার সেখানেই introduce করা হয়েছে:

| Function | কে ডাকে | কখন | কোথায় introduce |
|----------|---------|------|------------------|
| `listDocuments` | `useDocuments` | page load, আর প্রতিটা upload-এর পরে | Step 2 |
| `uploadDocument` | `useDocuments` | ফাইল বাছলে | Step 4 |
| `askQuestion` | `useChat` | Send চাপলে | Section 08 |
| `getDocumentContent` | `usePreview` | document বা reference card খুললে | Section 08 |

### Step 2: Connect the app to Supabase

প্রথম লক্ষ্য: Sidebar database থেকে row দেখাবে।

**অংশগুলো কীভাবে কথা বলে।** প্রতিটা Supabase project-এর সাথে একটা built-in API আসে: একটা web address যেখানে তোমার কোড request পাঠায়, আর Supabase সেটাকে database query-তে বদলে দেয়। Install বা run করার কিছু নেই; এটা project-এরই অংশ। দুইটা value দিয়ে код এই API ব্যবহার করে:

- **project URL**: request কোথায় পাঠাবে
- **publishable key**: একটা visitor badge-এর মতো, এটা বলে request কোন project-এর জন্য

এক মিনিটে এই দুইটা value project root-এর একটা `.env` ফাইলে যাবে। এগুলো database-তে আলাদা রাস্তা নয়; এরা এই API-র address আর badge। App এই way-তে database-এর সাথে কথা বলে, আর Step 3-এ আমরা যে Edge Function লিখব সেগুলোও। তাই এক মিনিটে tables-এ grant লাগবে: API badge-কে ততটুকুই করতে দেয় যতটুকু তুমি অনুমতি দিয়েছ।

**Create the tables.** দুইটা table: `documents`, আর প্রতিটা document যে searchable chunk-এ ভাগ হয় সেগুলোর table `document_chunks`। এই step-এ আমরা শুধু document list করি, কিন্তু `listDocuments` প্রতিটা document-এর chunk-ও গোনে, তাই দুইটা table-ই থাকতে হবে। SQL Editor-এ এটা run করো:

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

**এই tables কে ব্যবহার করতে পারবে?** Table বানালে app সেটার কাছে পৌঁছাতে পারে না। App (এবং পরে আমাদের Edge Function) Supabase-এর API দিয়ে পড়ে ও লেখে, আর প্রতিটা API request চলে একটা Postgres role হিসেবে: নির্দিষ্ট permission-সহ একটা named user। Publishable key দিয়ে করা request চলে `anon` নামের role-এ, anonymous-এর ছোট রূপ — মানে যে sign in করেনি। 2026 থেকে Supabase নতুন table আর automatic-ভাবে API-র জন্য খুলে দেয় না, তাই নতুন table `anon`-এর জন্য কিছুই দেয় না।

অফিস building-এর একটা নতুন room-এর মতো ভাবো: visitor-দের জন্য শুরুতে তালাবন্ধ। `grant` দেয় visitor badge-কে একটা চাবি, যা শুধু তুমি যেটা list করেছ সেটাই খোলে:

```sql
grant select, insert on documents, document_chunks to anon;
grant usage on sequence documents_id_seq, document_chunks_id_seq to anon;  -- for the auto-numbered ids
```

- `select` দেয় `anon`-কে row পড়ার অনুমতি: app document list করে, search chunk পড়ে।
- `insert` দেয় `anon`-কে row যোগ করার অনুমতি: `ingest` প্রতিটা document আর তার chunk save করে।
- `update` বা `delete` নেই: visitor কোনো কিছু বদলাতে বা মুছতে পারে না।
- দ্বিতীয় লাইনটা কভার করে Postgres-এর সেই counter, যা প্রতিটা auto-numbered id column-এর পেছনে থাকে (`<table>_id_seq` নামে) — যাতে নতুন row-এ পরের number বসে।

Grant বাদ দিলে app কিছুই দেখবে না: এক মিনিটের মধ্যে test row দেখাবে না, আর upload `permission denied for table documents` দিয়ে fail করবে।

এখনো কোনো user নেই: যে কেউ upload করতে পারে, সবাই সব দেখতে পারে। একজন learner-এর জন্য এটা ঠিক আছে; Multi-tenant RLS — শেষের extras-গুলোর একটা — owner আর sign-in যোগ করে। Embedding column ইচ্ছা করেই nullable; auto-updating embeddings সেটা ব্যবহার করে।

> **Watch out:** Supabase warning দেবে যে এই table-গুলোতে এখনো Row Level Security নেই: তোমার publishable key আছে এমন যে কেউ প্রতিটা document পড়তে পারবে। Learning-এর জন্য এটা ঠিক আছে, আর Multi-tenant RLS দেখায় এটা কী leak ঘটায় আর তার সমাধান কী। এই অবস্থায় কখনো আসল app deploy করো না।

Supabase client আগেই install করা আছে; নতুন copy-তে চালাও:

```bash
npm install @supabase/supabase-js
```

Project root-এ, `package.json`-এর পাশে `.env.example`-কে `.env` (বা `.env.local`) নামে copy করে value গুলো ভরো। Supabase dashboard-এর উপরে Connect ক্লিক করে project URL আর publishable key (যেটা `sb_publishable_` দিয়ে শুরু হয়) কপি করো:

```bash
# .env
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

`GEMINI_API_KEY`-ও `.env.example`-এ আছে, কিন্তু browser এটা কখনো ব্যবহার করে না — Edge Function-গুলোর জন্য এটা **Supabase → Edge Functions → Secrets**-এ যোগ করো (Step 3)। `VITE_` prefix-টাই Vite-কে বোঝায় যে এই value গুলো browser-এ ব্যবহার করা যাবে। `.env` gitignored, তাই কখনো commit হবে না। `npm run dev` বন্ধ করে আবার চালু করো: Vite env ফাইল পড়ে শুধু যখন start হয়।

**`src/api.ts`-এর `listDocuments`।** এটা Postgres থেকে document list আর chunk count পড়ে; এই repo-তে এটা আগেই wired:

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

- `createClient` তোমার project-এ connect করে, `.env`-এর দুইটা value দিয়ে। `api.ts`-এর প্রতিটা function এই একই `supabase` client ব্যবহার করে।
- Queryটা JavaScript-এ লেখা SQL: `from('documents')` table বেছে নেয়, আর `select(...)` প্রতিটা row-এর `id` ও `title` চায়, সাথে `document_chunks(count)` — তার কতগুলো chunk আছে। Count-টা `document_id` foreign key ধরে চলে, তাই এটা এক query, দুইটা নয়।
- শেষ লাইনটা প্রতিটা row-কে Sidebar আর `useDocuments` যেভাবে চায় সেভাবে সাজায়: `{ id, title, chunks }`।
- Publishable key browser-এ নিরাপদ: এটা শুধু ততটুকুই করতে পারে যতটুকু তুমি `anon`-কে grant করেছ। Secret key কখনো frontend-এ রাখো না।

**Try it.** List এখনো খালি, কারণ table-টা খালি। হাতে একটা row যোগ করো: Table Editor → documents খুলো, Insert → Insert row ক্লিক করো, title-এ `test.md` লেখো, তারপর save করো। App reload করো, বাঁয়ে `test.md · 0 chunks` দেখাবে: তোমার React app Postgres থেকে পড়ছে। (না দেখালে grant গুলো চালিয়েছ কিনা দেখো।) এগিয়ে যাওয়ার আগে Table Editor থেকে test row-টা মুছে দাও।

### Step 3: Your first Edge Function, `embed`

Document upload করা মানে তার text-কে embedding-এ বদলানো, আর তার মানে Gemini-কে একটা secret key দিয়ে ডাকা।

**Edge Function কী?** আমাদের কিছু কোড browser-এ চলতে পারে না। Gemini ডাকতে তোমার Gemini key লাগে, আর web page-এর ভেতরের যেকোনো কিছু যেই page খুলবে সে পড়তে পারে। তাই সেই কোড চলে Supabase-এর server-এ, Edge Function হিসেবে: ছোট TypeScript function, যেগুলো Supabase তোমার হয়ে host করে। প্রতিটার নিজের একটা web address থাকে, `https://<project-ref>.supabase.co/functions/v1/<name>`, আর app তার নাম ধরে ডাকে। "Edge" মানে শুধু এটা যে Supabase এগুলো চালায় তোমার user-দের কাছাকাছি server-এ।

একটা bank teller-এর window ভাবো। তুমি window দিয়ে request দাও, teller তার দিকে vault key ব্যবহার করে, আর ফল ফেরত দেয়। Key কখনো counter ছেড়ে যায় না। Edge Function হলো teller, আর Gemini key হলো vault key।

আমরা তিনটা লিখব:

| Function | তুমি পাঠাও | এটা করে |
|----------|------------|---------|
| `embed` | একটা text | সেটাকে 768টা সংখ্যায় বদলে ফেরত দেয় (Step 3) |
| `ingest` | একটা upload করা ফাইল | chunk-এ ভাগ করে, embed করে, database-এ save করে (Step 4) |
| `chat` | একটা প্রশ্ন | সেরা chunk-গুলো খুঁজে Gemini-কে সেগুলো থেকে উত্তর দিতে বলে (Section 08) |

**Gemini API key যোগ করো।** Google AI Studio-তে একটা free key বানাও (Get API key, card লাগবে না)। Supabase dashboard-এ Edge Functions → Secrets খোলো, `GEMINI_API_KEY` নামে একটা secret যোগ করো, value-তে তোমার key দাও, তারপর Save ক্লিক করো। আমাদের function গুলো এটা `Deno.env.get('GEMINI_API_KEY')` দিয়ে পড়ে, তাই key কখনো browser-এ পৌঁছায় না।

**আমরা কীভাবে লিখব।** সরাসরি dashboard-এ: Edge Functions → Deploy a new function → Via Editor, একটা নাম দাও, কোড paste করো, Deploy function ক্লিক করো।

আমাদের প্রতিটা function-এর একটা setting বদলাতে হবে। App-এ sign-in নেই, তাই এটা function ডাকে তোমার project-এর publishable key দিয়ে, user-এর login token দিয়ে নয় — আর Supabase-এর built-in JWT check শুধু login token মানে। তাই function deploy করার পরে তার Settings tab খুলে **Verify JWT with legacy secret** off করো আর Save changes ক্লিক করো। (Supabase এমনিতেই এটা off রাখার পরামর্শ দেয়।) Function গুলো নিজেরাই key চেক করে, `withSupabase` দিয়ে (এক মিনিটে দেখবে)।

> **Watch out:** Free-tier rate limit তোমার project-এর উপর নির্ভর করে। Build করার আগে AI Studio-তে তোমার limit দেখে নাও, বিশেষ করে agentic RAG করলে যেটা প্রতি প্রশ্নে কয়েকটা call করে।

**আরও একটা ছোট table।** এটাও SQL Editor-এ run করো। এটা প্রতিটা test প্রশ্ন embed করে রাখে, যাতে পরে SQL Editor থেকে সেগুলো দিয়ে search করা যায় (হাতে 768টা সংখ্যা টাইপ করা option নয়)। এতে `update`-ও আছে, কারণ একই প্রশ্ন দুবার embed করলে আগের row overwrite হয়:

```sql
create table demo_queries (q text primary key, embedding vector(768));
grant select, insert, update on demo_queries to anon;
```

আমাদের প্রথম Edge Function, `embed`, একটা ছোট কাজ করে: তুমি একটা text পাঠাও, এটা Gemini-র কাছে সেই text-এর 768টা সংখ্যা চায়, আর সেগুলো ফেরত পাঠায়। App নিজে এটা কখনো ডাকে না। এটা দিয়ে আমরা একটা আসল embedding দেখব, আর পরে SQL demo-র জন্য test প্রশ্নগুলোকে সংখ্যায় বদলাব। (`ingest` আর `chat` নিজেদের ভেতরে একই কোড দিয়ে embedding বানায়।)

`embed` নামে একটা নতুন function বানাও আর এটা paste করো:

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

- **দুইটা import লাইন।** Edge Function চলে Deno-তে, যা import থেকে সরাসরি npm package load করতে পারে, তাই install করার কিছু নেই। `npm:@google/genai` হলো Google-এর official Gemini library। `npm:@supabase/server@1` হলো Supabase-এর helper library Edge Function-এর জন্য; `@1` মানে "version 1", তাই ভবিষ্যতে version 2 এলেও এই কোড ভাঙবে না।
- **ভেতরের `embed()` helper** (function-এর নামের মতোই, তবে আলাদা জিনিস) text গুলো Gemini-র কাছে পাঠায় আর প্রতি text-এর জন্য 768টা সংখ্যার একটা list ফেরত পায়। যেকোনো function-এর embedding দরকার হলে এটা ব্যবহার করে। Dashboard editor প্রতিটা function আলাদা ফাইলে রাখে, তাই `ingest` আর `chat` প্রত্যেকে একটা কপি পায়।
- **`withSupabase`** আমাদের function-কে wrap করে আর তিনটা কাজ আমাদের হয়ে করে:
  - **Key চেক করে।** `auth: 'publishable'` মানে শুধু এই project-এর publishable key বহন করা request-ই ঢুকতে পারে।
  - **Browser-এর CORS check-এর উত্তর দেয়।** অন্য domain-এর server ডাকার আগে browser জিজ্ঞেস করে "এই website কি তোমাকে ডাকতে পারবে?"। উত্তর না পেলে browser request আটকে দেয়।
  - **আমাদের `ctx.supabase` দেয়**, একটা database client যা ইতিমধ্যেই project-এর URL আর key দিয়ে তৈরি, তাই function-কে কখনো নিজে এগুলো সামলাতে হয় না।
- `gemini-embedding-2` কম dimension চাইলে vector-গুলো automatic-ভাবে normalize করে, তাই cosine distance ব্যবহার করা নিরাপদ।

**Deploy function** ক্লিক করো, তারপর Settings tab-এ **Verify JWT with legacy secret** off করো।

**নিজের কোড থেকে ডাকো।** App কখনো `embed` ডাকে না, তাই আমরা নিজেরাই ডাকব। Project root-এ আগে থেকেই একটা `try.js` helper আছে, `.env`-এর পাশে। এটা একটা ছোট Node script, React app-এর অংশ নয়; প্রতিটা নতুন Edge Function এতে আরও একটা block যোগ করে:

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

Project root থেকে run করো:

```bash
node --env-file=.env try.js embed "budget airfare"
```

Output (তোমার সংখ্যা আলাদা হবে):

```
768 numbers: [-0.015586126, 0.008970454, -0.016507592, -0.033303257, -0.0000681844, ...]
```

এটাই একটা embedding: 768টা সংখ্যা, যেগুলোর অর্থ "budget airfare"।

- `--env-file=.env` Node-কে app যে দুইটা value ব্যবহার করে সেগুলোই পড়তে দেয়, তাই নতুন কিছু paste করতে হবে না।
- `createClient` হলো `api.ts`-এর মতোই client। `supabase.functions.invoke(name, { body })` body-টা `<project URL>/functions/v1/<name>`-এ পাঠায়, তোমার publishable key সহ। প্রতিটা Edge Function-এর এমনই নিজের address থাকে, আর app ঠিক একই ভাবে `ingest` আর `chat` ডাকবে।
- `process.argv` হলো তুমি যা লিখলে সব। `.slice(2)` `node` আর file name বাদ দেয়, রেখে দেয় command (`embed`) আর তার input ("budget airfare")।
- `embed` "budget airfare"-ও `demo_queries`-এ save করেছে। Semantic search-এ আমরা এই table দিয়ে search করব।

ক্লিক করতে চাও? Function-এর **Test** button (উপরে ডানে)-ও একটা request পাঠায়: body-তে `{"input": "budget airfare"}` বসিয়ে Send Request ক্লিক করো।

> **Watch out:** Gemini-র free tier-এ Google তোমার পাঠানো জিনিস নিজেদের product উন্নয়নে ব্যবহার করতে পারে, আর embedding-এর ক্ষেত্রে সেটা তোমার document-এর text। Tutorial আর demo data-র জন্য ঠিক আছে। Client-এর আসল document-এর জন্য paid tier নাও, অথবা Supabase-এর built-in `gte-small` model ব্যবহার করো, যেটা Edge Function-এর ভেতরেই চলে তাই text কখনো Supabase ছেড়ে যায় না (শুধু English, 384 dimensions)।

### Step 4: Upload documents with `ingest`

Text upload → chunk-এ ভাগ → সবগুলো এক batched call-এ embed → এক bulk insert। `ingest` নামে নতুন function বানাও:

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

**Deploy function** ক্লিক করো, আর `embed`-এর মতোই **Verify JWT with legacy secret** off করো।

**আগে `try.js` থেকে চেষ্টা করো।** `try.js`-এর উপরে দুইটা import যোগ করো:

```js
// try.js: add at the top
import { readFile } from 'node:fs/promises'
import { basename } from 'node:path'
```

আর নিচে এই block:

```js
// try.js: add at the bottom
// a file → chunks saved in the database
if (command === 'ingest') {
  const result = await call('ingest', { title: basename(arg), content: await readFile(arg, 'utf8') })
  console.log(result)
}
```

`readFile` disk থেকে ফাইল পড়ে, আর `basename` তার path-কে শুধু file name-এ নামিয়ে আনে, যেটা title হয়। একটা document পাঠাও:

```bash
node --env-file=.env try.js ingest demo-docs/northwind/travel-policy.md
```

Output (তোমার id আলাদা হতে পারে):

```
{ document_id: 2, chunks: 8 }
```

App reload করো: বাঁয়ে `travel-policy.md · 8 chunks`। Function কাজ করে; এখন শুধু app-কে এটা ডাকতে শেখাতে হবে।

এগিয়ে যাওয়ার আগে Table Editor → documents-এ `travel-policy.md` মুছে ফেলো। তার chunk-গুলোও চলে যাবে, `on delete cascade`-এর জন্য। এক মিনিটে তুমি app থেকে সব ফাইল upload করবে, আর এটা না মোছলে travel policy দুবার 저장 হবে, ফলে প্রতিটা search তার প্রতিটা chunk দুবার ফেরত দেবে।

**`src/api.ts`-এর `uploadDocument`।** এটা ফাইলটা `ingest` Edge Function-এ পাঠায়, আর এই repo-তে আগেই wired:

```ts
// src/api.ts
export async function uploadDocument(file: File): Promise<void> {
  const { error } = await supabase.functions.invoke('ingest', {
    body: { title: file.name, content: await file.text() },
  })
  if (error) throw error
}
```

- `supabase.functions.invoke('ingest', ...)` ঠিক সেই call-টাই যা `try.js` কে করেছে: এটা নাম ধরে Edge Function ডাকে আর তার ফাইলের নাম ও text পাঠায়। Client তোমার publishable key নিজেই যোগ করে।
- `if (error) throw error` কোনো ব্যর্থতা `useDocuments` hook-এ ফিরিয়ে দেয়, যেটা sidebar-এর upload error alert-এ দেখায়।
- এখানে loop লাগবে না: `useDocuments.upload()` এমনিতেই ফাইলগুলো একটার পর একটা পাঠায় আর প্রতিবার list refresh করে, যা তোমাকে Gemini-র free-tier rate limit-এর মধ্যে রাখে।

ফাইল save করো; page নিজেই reload হবে। কয়েকটা document upload করো। এই notes-এর example গুলো project-এর `demo-docs/northwind/` folder-এর sample handbook ব্যবহার করে — একটা বানানো কোম্পানি Northwind-এর জন্য — তাই তার সব ফাইল select করো। যেকোনো `.md` বা `.txt` ফাইলও কাজ করে। তারপর Table Editor → document_chunks খোলো: প্রতিটা row একটা searchable piece of knowledge, তার 768টা সংখ্যা `embedding` column-এ।

**Recap: প্রতিটা environment variable।** তোমার শুধু তিনটা set করতে হবে, দুই জায়গায়:

- `GEMINI_API_KEY`: dashboard-এ Edge Functions → Secrets-এর নিচে। এটা তুমি Step 3-এ যোগ করবে। Edge Function গুলো Gemini ডাকতে এটা ব্যবহার করে। `.env.example`-এ এটা reference হিসেবে আছে; browser এটা কখনো ব্যবহার করে না।
- `VITE_SUPABASE_URL` আর `VITE_SUPABASE_PUBLISHABLE_KEY`: project root-এর `.env` (বা `.env.local`) ফাইলে। App connect করার সময় এগুলো যোগ করবে। App আর `try.js` এগুলো দিয়ে তোমার project-এ পৌঁছায়।

Edge Function গুলো automatic-ভাবে তোমার project-এর URL আর key-ও পায় (`SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEYS` আরও কিছু)। এগুলো তুমি কখনো যোগ করো না; `withSupabase` তোমার হয়ে পড়ে নেয়।

> **Watch out:** কিছু কাজ না করলে প্রায় সবসময় এগুলোর একটা কারণ:
>
> - **সাদা পেজ, browser console-এ `supabaseUrl is required`:** `.env` নেই, নাম ভুল, বা `package.json`-এর পাশে নেই, অথবা `npm run dev` restart করোনি।
> - **Document list খালি থাকে, বা `permission denied for table documents`:** Step 2-এর grant লাইনগুলো run হয়নি।
> - **কোনো function থেকে 401 error:** তার Settings tab-এ Verify JWT with legacy secret এখনো on।
> - **API key নিয়ে error দিয়ে function fail:** secret-এর নাম হুবহু `GEMINI_API_KEY` নয়।
> - **Function-এর সমস্যা না app-এর?** `try.js` দিয়ে function ডাকো। কাজ করলে সমস্যা `src/api.ts`-এ।
> - **অন্য কিছু:** dashboard-এ function খুলে তার Logs tab দেখো; error সেখানেই আছে।

---

## 07 — Semantic search: finding text by meaning

সাধারণ search তুমি যা টাইপ করেছ হুবহু সেই শব্দ খোঁজে। Northwind handbook-এ "cheap flights" search করলে কিছুই পাবে না, কারণ তার travel policy-তে লেখা "budget airfare"।

Semantic search এমন text খোঁজে যার অর্থ একই, যদিও শব্দগুলো সম্পূর্ণ আলাদা।

এটা তিনটা step-এ কাজ করে, আগের embedding গুলো ব্যবহার করে:

1. প্রশ্নটাকে 768টা সংখ্যায় বদলাও, chunk-গুলো যেই model দিয়ে embed হয়েছে সেই একই model দিয়ে।
2. যাদের সংখ্যা সবচেয়ে কাছাকাছি সেই chunk-গুলো খোঁজো — কারণ কাছাকাছি সংখ্যা মানে একই অর্থের কাছাকাছি।
3. সেরা কয়েকটা ফেরত দাও। এগুলোই সেই context, যা থেকে AI উত্তর দেবে।

Step 1 ঘটে Edge Function-এ, যেখানে Gemini embedding বানায়। Step 2 আর 3 ঘটে Postgres-এর ভেতরে, একটা SQL function-এ, তাই chat function এক লাইনেই `ctx.supabase.rpc('match_chunks', ...)` দিয়ে ডাকে:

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

SQL Editor থেকে চেষ্টা করতে প্রশ্নটা vector হিসেবে লাগবে। `demo_queries` সেটার জন্যই। Project root-এ প্রশ্নটা embed করো:

```bash
node --env-file=.env try.js embed "cheap flights"
```

`embed` এটাকে তার 768টা সংখ্যা সহ save করেছে, search করার জন্য তৈরি।

এখন একই প্রশ্নে keyword search আর semantic search তুলনা করো। Handbook-এ লেখা "budget airfare"; প্রশ্নে "cheap flights":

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

Output (তোমার score একটু আলাদা হতে পারে):

| title | preview | similarity |
|-------|---------|------------|
| travel-policy.md | ## 2. Booking - Book through the Northwind travel portal at | 0.664 |
| travel-policy.md | ## 5. Changes and cancellations - Cancel unused bookings in | 0.634 |
| approval-matrix.md | ## 2. Trips - All travel over $2,000 must be approved by you | 0.627 |

একটাও শব্দ মেলে না, তবু booking rules উপরে আসে। এটাই vector-এর পুরো মজা। Score গুলো খেয়াল করো: `gemini-embedding-2`-এ একটা ভালো match 0.6–0.75-এর দিকে আসে, 1-এর কাছে নয়। তাই `match_threshold` প্রতিটা embedding model-এর জন্য আলাদা করে টিউন করতে হয়।

কয়েকশো chunk-এ এই search তাৎক্ষণিক। Table প্রায় 10,000 row ছাড়িয়ে গেলে একটা vector index যোগ করো; Vector indexes দেখো।

---

## 08 — Chat with citations: the full RAG loop

এখন তিনটা RAG step কোড হয়ে যায়। `chat` Edge Function প্রশ্নটা embed করে, কাছাকাছি chunk-গুলো retrieve করে, সেগুলো number করে, আর Gemini-কে সেগুলো থেকে উত্তর দিতে বলে। `chat` নামে নতুন function বানাও:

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

**Deploy function** ক্লিক করো আর **Verify JWT with legacy secret** off করো। তারপর `try.js`-এর নিচে `chat` যোগ করো:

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

এটা উত্তরটা print করে, `[1]`-এর মতো marker সহ, তারপর function যে chunk গুলো ব্যবহার করেছিল প্রতিটার জন্য একটা number দেওয়া লাইন, কোন document থেকে এসেছে দেখিয়ে। উত্তরে `[1]` মানে প্রথম chunk।

কিছু জিনিস খেয়াল করার মতো:

- তিনটা comment উপরের diagram-এর সাথে হুবহু মেলে। LLM call-ই একমাত্র বদলানো যায় এমন অংশ; Claude, OpenAI বা local model শুধু step 3 বদলাবে।
- `ctx.supabase` caller হিসেবে চলে। আজ সেটা anonymous `anon` role। Sign-in যোগ করলে (Multi-tenant RLS), `'publishable'`-কে `'user'` বানালে search সেই user হিসেবে চলে — এটাই RLS কাজ করায়।
- আমরা Gemini-র Interactions API ব্যবহার করি, যেটা Google নতুন project-এর জন্য recommend করে। পুরোনো `generateContent` API-ও কাজ করে।

### The prompt that stops hallucinations

System prompt হলো open-book exam-এর নিয়ম: শুধু যে page গুলো দেওয়া হয়েছে সেগুলো থেকেই উত্তর দাও, প্রতিটা উত্তরের পাশে page number লেখো, আর page-এ না থাকলে বলো "not in the book"। এই নিয়ম থাকা student ফাঁকি দিতে পারে না। Citation user-কে প্রতিটা দাবি যাচাই করতে দেয়, আর client-রা আসলে এটার জন্যই টাকা দেয়।

দুই ধরনের প্রশ্ন করো:

- "Can I book a business class flight?" — travel policy থেকে উত্তর, `[1]` citation সহ।
- "Who won the 2022 World Cup?" — "I don't know based on your documents." এই refusal-ই সবচেয়ে গুরুত্বপূর্ণ feature; বানিয়ে উত্তর দেওয়া support bot দায়।

### The app: the chat panel

`askQuestion` হলো `src/api.ts`-এর শেষ function:

```ts
// src/api.ts
export async function askQuestion(question: string): Promise<ChatReply> {
  const { data, error } = await supabase.functions.invoke<ChatReply>('chat', { body: { question } })
  if (error) throw error
  return data!
}
```

এটাই browser-এর দিক থেকে পুরো RAG loop: `try.js` যে call করে সেই একই call, আর ফেরত আসে `{ answer, sources }`। Save করো, তারপর উপরের দুইটা প্রশ্ন app-এর chat panel-এ করো। উত্তরের `[1]` chip-এ ক্লিক করলে উত্তরের নিচে তার reference card খুলবে; card-এ ক্লিক করলে preview drawer-এ পুরো document খুলবে।

Chat state থাকে `src/hooks/useChat.ts`-এ: `send()` user message append করে, `busy` set করে, `askQuestion()` ডাকে, তারপর bot reply বা error append করে। একটা generation counter **New chat**-এর পর পুরোনো late reply ignore করে।

Rendering থাকে `src/components/chat/ChatMessage.tsx`-এ। `AnswerText` `reply.answer`-কে `[1]`, `[2]`-এর মতো marker ধরে ভাগ করে, আর প্রতিটা একটা button হয়ে উত্তরের নিচের animated area-তে একটা `CitationCard` toggle করে:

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

`CitationCard` source excerpt দেখায় `MarkdownExcerpt` দিয়ে (headings, lists, checklists, tables, question keyword highlight সহ)। Card-এ ক্লিক করলে `usePreview.openSource()` ডাকে, যেটা `getDocumentContent()` দিয়ে পুরো text লোড করে `PreviewDrawer`-এ দেখায়:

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

> **Honesty checkpoint:** এখন পর্যন্ত সবকিছু (pgvector, `<=>`, `match_chunks`) হলো stock Postgres + একটা open-source extension, যেকোনো Postgres host-এ portable। RAG loop নিজে প্রায় 40 লাইন TypeScript।

> **Watch out:** App-এ document-এর একটাই shared গাদা, তাই প্রতিটা user সব দেখে। একাধিক কোম্পানি app শেয়ার করলে vector search-এর *ভেতরে* owner দিয়ে filter করো, পরে নয়। Multi-tenant RLS দেখায় কীভাবে।

---

## 09 — Hybrid search: when vectors aren't enough

IT helpdesk guide-এ একদল দেখতে প্রায় একই রকম error code আছে: VPN-এর `ERR_4012`, printing-এর `ERR_4021`, Wi-Fi-র `ERR_4102`, আরও কয়েকটা। Embedding model-এর কাছে এগুলো প্রায় একই দেখায়। Embedding অর্থ ধরে, আর একটা error code-এর অর্থ প্রায় নেই; এটা একটা exact token। একই কথা product SKU, invoice number, function name আর মানুষের নামের ক্ষেত্রেও।

নিজে দেখো। প্রশ্নটা embed করো:

```bash
node --env-file=.env try.js embed "What does ERR_4021 mean?"
```

তারপর এটা দিয়ে search করো:

```sql
select title, left(content, 60) as preview, round(similarity::numeric, 3) as similarity
from match_chunks((select embedding from demo_queries where q = 'What does ERR_4021 mean?'), 0, 3);
```

Output (তোমার score একটু আলাদা হতে পারে):

| title | preview | similarity |
|-------|---------|------------|
| it-helpdesk-guide.md | ## 2. VPN problems The company VPN is needed to reach intern | 0.729 |
| it-helpdesk-guide.md | ## 3. Passwords Passwords expire every 180 days. Reset yours | 0.721 |
| it-helpdesk-guide.md | ## 6. Printing and meeting-room screens Printers are on ever | 0.706 |

VPN section (`ERR_4012`) আত্মবিশ্বাসের সাথে উপরে আসে। সঠিক উত্তর, printing section, তৃতীয়। এই ছোট handbook-এ chat এখনো ঠিক পায়, কারণ এটা top 5 chunk পড়ে। 10,000 chunk-এ তৃতীয় জায়গা ত্রিশতম হয়ে যায়, আর সঠিক chunk কখনো model-এ পৌঁছায় না।

দুই ধরনের librarian ভাবো। প্রথমজন বোঝে তুমি কী বলতে চাও (vector search), কিন্তু দেখতে একরকম code গুলো গুলিয়ে ফেলে। দ্বিতীয়জন শুধু exact শব্দ মেলায় (keyword search): "ERR_4021" সঙ্গে সঙ্গে পায়, কিন্তু "cheap flights" মানে কী তা জানে না। Hybrid search দুইজনকেই জিজ্ঞেস করে।

Postgres-এ keyword search built-in। একটা full-text column যোগ করো, যেটা Postgres নিজেই sync রাখে, সাথে তার জন্য একটা index:

```sql
alter table document_chunks
add column fts tsvector generated always as (to_tsvector('english', content)) stored;

create index on document_chunks using gin (fts);
```

দুইটা list মেলাতে আমরা শুধু position দেখি, কারণ তাদের score তুলনা করা যায় না। প্রতিটা chunk প্রতিটা list-এ যেখানে আছে সেখান থেকে point পায় (`1 / (50 + position)`), আর point গুলো যোগ হয়। দুই librarian-এর কাছেই uploaded থাকা একজন librarian-এর কাছে প্রথম হওয়াকে হারায়। এটাকে **Reciprocal Rank Fusion (RRF)** বলে।

RRF: `score = 1/(k + rank)` প্রতিটা list থেকে, যোগ করা হয় (`k = 50`)। দুই list-এ ভালো থাকা একটায় দুর্দান্ত থাকার চেয়ে ভালো।

উদাহরণ: VPN setup guide: `1/(50+2) + 1/(50+2) = 0.0385` · Remote Work: `1/(50+1) + 0 = 0.0196`।

| chunk | keyword # | vector # | RRF score | final |
|-------|-----------|----------|-----------|-------|
| VPN setup guide | 2 | 2 | 0.0385 | #1 |
| IT Troubleshooting | 1 | 4 | 0.0381 | #2 |
| Remote Work | — | 1 | 0.0196 | #3 |
| Travel Policy | 3 | — | 0.0189 | #4 |

পুরো কাজটা একটা SQL function-এ। SQL Editor-এ paste করো:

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

Keyword অংশে একটা ব্যপার: `websearch_to_tsquery` সাধারণত প্রশ্নের প্রতিটা শব্দ থাকতে বলে। কারো handbook-এ "mean" শব্দটা নেই, তাই "What does ERR_4021 mean?" কিছুই পাবে না। তার `&` (and)-কে `|` (or) বানালে যেকোনো শব্দ মিললে হয়, আর যেসব chunk-এ প্রশ্নের বেশি শব্দ আছে সেগুলো তবুও উপরে থাকে।

একই প্রশ্ন চেষ্টা করো:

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

এখন printing section সবার উপরে, বাকি সবকিছুর প্রায় দ্বিগুণ score নিয়ে, কারণ এটাই একমাত্র chunk যেটা দুই librarian-ই বেছেছে। (ratings table তৃতীয় স্থানে চুপচাপ ঢুকে পড়ে কারণ তাতে "Meaning" আছে; দুই list মিলিয়ে rank করলে এরকম stray নিচে থাকে।)

এটা security invoker-ও, তাই পরে Multi-tenant RLS যোগ করলে এটাও সেই search-কে filter করে। Dashboard-এ `chat` function খুলে `// 1. RETRIEVE`-এর নিচের `ctx.supabase.rpc('match_chunks', …)` call-টার জায়গায় এটা বসাও। এখানে আর `match_threshold` লাগবে না, কারণ hybrid search cut off না করে rank করে:

```ts
const { data: chunks } = await ctx.supabase.rpc('hybrid_search', {
  query_text: question, query_embedding, match_count: 5,
})
```

**Deploy updates** ক্লিক করো। App-এ কিছুই বদলায় না। App-এ "What does ERR_4021 mean?" জিজ্ঞেস করো, তখন `[1]` হলো printing section, আর "cheap flights" তবুও "budget airfare" খুঁজে পায়।

`hybrid_search`-এ কোনো similarity cutoff নেই, তাই এটা সবসময় 5টা chunk ফেরত দেয়, এমনকি "Who won the 2022 World Cup?"-এর জন্যও। এটা ঠিক আছে: system prompt-এর "say I don't know" নিয়মই অপ্রাসঙ্গিক প্রশ্ন ফিরিয়ে দেয়, আর সেটা এখনো কাজ করে।

> **Honesty checkpoint:** `tsvector`, GIN index আর `ts_rank_cd` Postgres-এ built-in। RRF একটা প্রকাশিত ranking algorithm; Supabase এই hybrid pattern documented করে কিন্তু তার মালিক নয়।
