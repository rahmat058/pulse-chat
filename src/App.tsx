import { useState } from 'react'
import { ChatPanel } from './components/chat/ChatPanel'
import { Sidebar } from './components/documents/Sidebar'
import { Header } from './components/layout/Header'
import { PreviewDrawer } from './components/preview/PreviewDrawer'
import { useChat } from './hooks/useChat'
import { useDocuments } from './hooks/useDocuments'
import { usePreview } from './hooks/usePreview'

export default function App() {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const { docs, loading, uploadStatus, error, totalChunks, upload, dismissError } = useDocuments()
  const { messages, busy, send, reset } = useChat()
  const preview = usePreview(docs)

  return (
    <div className="h-screen flex flex-col overflow-hidden bg-slate-50 text-slate-900 font-sans antialiased">
      <Header
        fileCount={docs.length}
        chunkCount={totalChunks}
        onToggleSidebar={() => setSidebarOpen((open) => !open)}
        onNewChat={reset}
      />
      <div className="flex-1 flex overflow-hidden relative">
        <Sidebar
          docs={docs}
          loading={loading}
          activeDocId={preview.activeDocId}
          open={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
          onOpenDoc={preview.openDocument}
          onUpload={(files) => void upload(files)}
          uploadStatus={uploadStatus}
          error={error}
          onDismissError={dismissError}
        />
        <ChatPanel
          messages={messages}
          busy={busy}
          docCount={docs.length}
          onSend={(question) => void send(question)}
          onOpenSource={preview.openSource}
        />
        <PreviewDrawer
          open={preview.open}
          title={preview.preview.title}
          chunks={preview.preview.chunks}
          content={preview.preview.content}
          loading={preview.preview.loading}
          error={preview.preview.error}
          onClose={preview.close}
        />
      </div>
    </div>
  )
}
