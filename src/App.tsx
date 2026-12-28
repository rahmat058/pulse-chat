import { useCallback, useEffect, useRef, useState } from 'react'
import {
  askQuestion,
  getDocumentContent,
  listDocuments,
  uploadDocument,
  type Doc,
  type Source,
} from './api'
import { ChatPanel } from './components/ChatPanel'
import { Header } from './components/Header'
import { PreviewDrawer } from './components/PreviewDrawer'
import { Sidebar } from './components/Sidebar'
import type { Message } from './types'

type PreviewData = {
  title: string
  chunks: number | null
  content: string
  loading: boolean
  error: string
}

type PreviewTarget = {
  title: string
  documentId?: number
  content?: string
  chunks?: number
}

function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message
  if (typeof err === 'string') return err
  if (err && typeof err === 'object' && 'message' in err) return String((err as { message: unknown }).message)
  return String(err)
}

export default function App() {
  const [docs, setDocs] = useState<Doc[]>([])
  const [loadingDocs, setLoadingDocs] = useState(true)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [uploadStatus, setUploadStatus] = useState('')
  const [error, setError] = useState('')

  const [activeDocId, setActiveDocId] = useState<number | null>(null)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [preview, setPreview] = useState<PreviewData>({
    title: '',
    chunks: null,
    content: '',
    loading: false,
    error: '',
  })

  const [messages, setMessages] = useState<Message[]>([])
  const [busy, setBusy] = useState(false)

  const nextId = useRef(1)
  const chatId = useRef(0)
  const previewRequest = useRef(0)
  const contentCache = useRef(new Map<number, string>())

  useEffect(() => {
    let active = true
    listDocuments().then(
      (rows) => {
        if (!active) return
        setDocs(rows)
        setLoadingDocs(false)
      },
      (err: unknown) => {
        if (!active) return
        setError(errorMessage(err))
        setLoadingDocs(false)
      },
    )
    return () => {
      active = false
    }
  }, [])

  async function reloadDocs() {
    try {
      setDocs(await listDocuments())
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  async function handleUpload(files: File[]) {
    setError('')
    try {
      for (const [index, file] of files.entries()) {
        setUploadStatus(`Uploading ${index + 1} of ${files.length}: ${file.name}…`)
        await uploadDocument(file)
        await reloadDocs()
      }
      setUploadStatus('')
    } catch (err) {
      setUploadStatus('')
      setError(errorMessage(err))
    }
  }

  const handleSend = useCallback(async (question: string) => {
    const userId = nextId.current++
    setMessages((current) => [...current, { id: userId, role: 'user', text: question }])
    setBusy(true)
    const generation = chatId.current
    try {
      const reply = await askQuestion(question)
      if (generation !== chatId.current) return
      const botId = nextId.current++
      setMessages((current) => [...current, { id: botId, role: 'bot', reply, question }])
    } catch (err) {
      if (generation !== chatId.current) return
      const errorId = nextId.current++
      setMessages((current) => [...current, { id: errorId, role: 'error', text: errorMessage(err) }])
    } finally {
      if (generation === chatId.current) setBusy(false)
    }
  }, [])

  function handleNewChat() {
    chatId.current += 1
    setMessages([])
    setBusy(false)
  }

  async function openPreview(target: PreviewTarget) {
    const doc = docs.find(
      (item) => (target.documentId !== undefined && item.id === target.documentId) || item.title === target.title,
    )
    const documentId = target.documentId ?? doc?.id
    const chunks = doc?.chunks ?? target.chunks ?? null
    const cached = documentId !== undefined ? contentCache.current.get(documentId) : undefined
    const needsFetch = documentId !== undefined && cached === undefined
    const request = ++previewRequest.current

    setActiveDocId(documentId ?? null)
    setPreview({
      title: target.title,
      chunks,
      content: cached ?? target.content ?? '',
      loading: needsFetch,
      error: '',
    })
    setPreviewOpen(true)

    if (!needsFetch || documentId === undefined) return

    try {
      const text = await getDocumentContent(documentId)
      contentCache.current.set(documentId, text)
      if (request === previewRequest.current) {
        setPreview((current) => ({ ...current, content: text, loading: false }))
      }
    } catch (err) {
      if (request === previewRequest.current) {
        setPreview((current) => ({ ...current, loading: false, error: errorMessage(err) }))
      }
    }
  }

  function handleOpenDoc(doc: Doc) {
    void openPreview({ title: doc.title, documentId: doc.id, chunks: doc.chunks })
  }

  function handleOpenSource(source: Source) {
    void openPreview({
      title: source.title,
      documentId: source.document_id,
      content: source.content,
      chunks: docs.find((doc) => doc.title === source.title)?.chunks,
    })
  }

  const totalChunks = docs.reduce((sum, doc) => sum + doc.chunks, 0)

  return (
    <div className="h-screen flex flex-col overflow-hidden bg-slate-50 text-slate-900 font-sans antialiased">
      <Header
        fileCount={docs.length}
        chunkCount={totalChunks}
        onToggleSidebar={() => setSidebarOpen((open) => !open)}
        onNewChat={handleNewChat}
      />
      <div className="flex-1 flex overflow-hidden relative">
        <Sidebar
          docs={docs}
          loading={loadingDocs}
          activeDocId={activeDocId}
          open={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
          onOpenDoc={handleOpenDoc}
          onUpload={(files) => void handleUpload(files)}
          uploadStatus={uploadStatus}
          error={error}
          onDismissError={() => setError('')}
        />
        <ChatPanel
          messages={messages}
          busy={busy}
          docCount={docs.length}
          onSend={(question) => void handleSend(question)}
          onOpenSource={handleOpenSource}
        />
        <PreviewDrawer
          open={previewOpen}
          title={preview.title}
          chunks={preview.chunks}
          content={preview.content}
          loading={preview.loading}
          error={preview.error}
          onClose={() => setPreviewOpen(false)}
        />
      </div>
    </div>
  )
}
