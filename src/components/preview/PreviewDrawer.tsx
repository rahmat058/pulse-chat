import { CloseIcon, FileIcon } from '../ui/icons'

type PreviewDrawerProps = {
  open: boolean
  title: string
  chunks: number | null
  content: string
  loading: boolean
  error: string
  onClose: () => void
}

export function PreviewDrawer({ open, title, chunks, content, loading, error, onClose }: PreviewDrawerProps) {
  return (
    <>
      {open && (
        <button
          type="button"
          aria-label="Close preview"
          onClick={onClose}
          className="absolute inset-0 bg-slate-900/20 z-20 lg:hidden"
        />
      )}
      <aside
        aria-hidden={!open}
        className={`absolute inset-y-0 right-0 w-full sm:w-80 bg-white border-l border-slate-200 z-30 flex flex-col shrink-0 overflow-hidden transition-all duration-200 ease-out lg:static lg:z-auto ${
          open
            ? 'translate-x-0 opacity-100 lg:w-80 xl:w-96'
            : 'translate-x-full opacity-0 pointer-events-none lg:translate-x-0 lg:w-0 xl:w-0 lg:opacity-0 lg:border-l-0'
        }`}
      >
        <div className="flex-1 flex flex-col min-h-0 w-full lg:w-80 xl:w-96">
          <div className="h-14 px-4 border-b border-slate-200 flex items-center justify-between shrink-0 bg-slate-50/70">
            <div className="flex items-center gap-2 min-w-0">
              <FileIcon active className="w-4 h-4 text-emerald-600 shrink-0" />
              <h3 className="text-xs font-mono font-semibold text-slate-900 truncate">{title}</h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 transition-colors cursor-pointer"
              title="Close preview"
              aria-label="Close preview"
            >
              <CloseIcon className="w-4 h-4" />
            </button>
          </div>
          <div className="px-4 py-2 border-b border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
            <span>{chunks !== null ? `${chunks} chunks indexed` : 'Source excerpt'}</span>
            <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 font-medium border border-emerald-200/70">
              Read-only
            </span>
          </div>
          <div className="flex-1 overflow-y-auto p-4">
            {content ? (
              <pre className="font-mono text-[11px] text-slate-700 whitespace-pre-wrap break-words leading-relaxed bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                {content}
              </pre>
            ) : loading ? (
              <p className="font-mono text-[11px] text-slate-400">Loading document…</p>
            ) : error ? (
              <p className="text-[11px] text-rose-700 leading-relaxed">{error}</p>
            ) : (
              <p className="font-mono text-[11px] text-slate-400">Nothing to preview.</p>
            )}
          </div>
        </div>
      </aside>
    </>
  )
}
