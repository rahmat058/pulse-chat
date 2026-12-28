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

// read the documents, with how many chunks each one has, from the `documents` table
export async function listDocuments(): Promise<Doc[]> {
  const { data, error } = await supabase
    .from('documents')
    .select('id, title, document_chunks(count)')
    .order('id')
  if (error) throw error
  return (data ?? []).map((d) => ({ id: d.id, title: d.title, chunks: d.document_chunks[0]?.count ?? 0 }))
}

// rebuild a document's text from its stored chunks, for the preview drawer
export async function getDocumentContent(documentId: number): Promise<string> {
  const { data, error } = await supabase
    .from('document_chunks')
    .select('content')
    .eq('document_id', documentId)
    .order('chunk_index')
  if (error) throw error
  return (data ?? []).map((chunk) => chunk.content).join('\n\n')
}

// send the file's name and text to the `ingest` Edge Function
export async function uploadDocument(file: File): Promise<void> {
  const { error } = await supabase.functions.invoke('ingest', {
    body: { title: file.name, content: await file.text() },
  })
  if (error) throw error
}

// send the question to the `chat` Edge Function. It returns { answer, sources }.
export async function askQuestion(question: string): Promise<ChatReply> {
  const { data, error } = await supabase.functions.invoke<ChatReply>('chat', { body: { question } })
  if (error) throw error
  return data!
}
