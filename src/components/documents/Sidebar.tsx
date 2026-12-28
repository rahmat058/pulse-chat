import { useMemo, useState, type ChangeEvent, type DragEvent } from 'react'
import type { Doc } from '../../api'
import { AlertIcon, CloseIcon, FileIcon, SearchIcon, UploadIcon } from '../ui/icons'

type SidebarProps = {
  docs: Doc[]
  loading: boolean
  activeDocId: number | null
  open: boolean
  onClose: () => void
  onOpenDoc: (doc: Doc) => void
  onUpload: (files: File[]) => void
  uploadStatus: string
  error: string
  onDismissError: () => void
}

export function Sidebar({
  docs,
  loading,
  activeDocId,
  open,
  onClose,
  onOpenDoc,
  onUpload,
  uploadStatus,
  error,
  onDismissError,
}: SidebarProps) {
  const [filter, setFilter] = useState('')
  const [dragging, setDragging] = useState(false)

  const query = filter.trim().toLowerCase()
  const filtered = useMemo(
    () => (query ? docs.filter((doc) => doc.title.toLowerCase().includes(query)) : docs),
    [docs, query],
  )
  const docCountLabel = query ? `${filtered.length} of ${docs.length}` : `${docs.length} total`

  function handleFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])]
    event.target.value = ''
    if (files.length > 0) onUpload(files)
  }

  function handleDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault()
    setDragging(false)
    const files = [...(event.dataTransfer.files ?? [])]
    if (files.length > 0) onUpload(files)
  }

  return (
    <>
      {open && (
        <button
          type="button"
          aria-label="Close documents sidebar"
          onClick={onClose}
          className="absolute inset-0 bg-slate-900/20 z-[5] md:hidden"
        />
      )}

      <aside
        className={`w-80 bg-white border-r border-slate-200 flex flex-col shrink-0 z-10 absolute md:static inset-y-0 left-0 transform transition-transform duration-200 ${
          open ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
        <div className="p-4 border-b border-slate-100 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Documents</h2>
            <span className="text-[11px] font-medium text-slate-400">{docCountLabel}</span>
          </div>

          <label
            onDragOver={(event) => {
              event.preventDefault()
              setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            className={`group relative flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-4 cursor-pointer transition-all duration-200 ${
              dragging
                ? 'border-emerald-400 bg-emerald-50/50 scale-[1.01]'
                : 'border-slate-200 bg-slate-50/70 hover:bg-emerald-50/50 hover:border-emerald-400'
            }`}
          >
            <input type="file" accept=".md,.txt" multiple className="sr-only" onChange={handleFiles} />
            <div className="w-8 h-8 rounded-full bg-white border border-slate-200 flex items-center justify-center mb-2 group-hover:border-emerald-200 group-hover:text-emerald-600 text-slate-500 transition-all duration-200 group-hover:scale-105 group-hover:-translate-y-0.5">
              <UploadIcon className="w-4 h-4" />
            </div>
            <span className="text-xs font-medium text-slate-700">
              Upload <code className="font-mono text-[11px] bg-slate-200/70 px-1 py-0.5 rounded">.md</code> or{' '}
              <code className="font-mono text-[11px] bg-slate-200/70 px-1 py-0.5 rounded">.txt</code>
            </span>
            <span className="text-[11px] text-slate-400 mt-0.5">Drag &amp; drop or click to browse</span>
          </label>

          {uploadStatus && <p className="text-[11px] text-slate-500">{uploadStatus}</p>}

          {error && (
            <div className="flex items-start gap-2.5 p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-900 animate-message-in">
              <AlertIcon className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div className="text-[11px] leading-snug flex-1">
                <p className="font-semibold">Sync error</p>
                <p className="text-rose-700">{error}</p>
              </div>
              <button
                type="button"
                onClick={onDismissError}
                className="text-rose-400 hover:text-rose-700 p-0.5 cursor-pointer"
                title="Dismiss"
                aria-label="Dismiss error"
              >
                <CloseIcon className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div className="relative">
            <SearchIcon className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
              placeholder="Filter documents..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition-colors placeholder:text-slate-400"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
          {loading ? (
            <div className="text-center py-8 px-4 text-xs text-slate-400">Loading documents…</div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-8 px-4 text-xs text-slate-400">
              {docs.length === 0 ? 'No documents yet. Upload some to get started.' : `No documents match "${filter.trim()}"`}
            </div>
          ) : (
            filtered.map((doc) => {
              const isActive = doc.id === activeDocId
              return (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() => {
                    onOpenDoc(doc)
                    onClose()
                  }}
                  className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg cursor-pointer transition-all duration-150 group text-left active:scale-[0.99] ${
                    isActive
                      ? 'bg-emerald-50 border border-emerald-200 text-emerald-900'
                      : 'hover:bg-slate-50 border border-transparent text-slate-700'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <FileIcon
                      active={isActive}
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? 'text-emerald-600' : 'text-slate-400 group-hover:text-emerald-600'
                      }`}
                    />
                    <span className={`text-xs truncate ${isActive ? 'font-semibold text-emerald-900' : 'font-medium text-slate-700'}`}>
                      {doc.title}
                    </span>
                  </div>
                  <span className={`text-[11px] font-mono shrink-0 ml-2 ${isActive ? 'text-emerald-700' : 'text-slate-400'}`}>
                    {doc.chunks} chunks
                  </span>
                </button>
              )
            })
          )}
        </div>
      </aside>
    </>
  )
}
