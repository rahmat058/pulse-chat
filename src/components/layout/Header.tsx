import { BrandIcon, MenuIcon, PlusIcon } from '../ui/icons'

type HeaderProps = {
  fileCount: number
  chunkCount: number
  onToggleSidebar: () => void
  onNewChat: () => void
}

export function Header({ fileCount, chunkCount, onToggleSidebar, onNewChat }: HeaderProps) {
  return (
    <header className="h-14 bg-white border-b border-slate-200 px-4 sm:px-5 flex items-center justify-between shrink-0 z-20">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onToggleSidebar}
          className="md:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 active:scale-95 transition-all duration-150 cursor-pointer"
          aria-label="Toggle documents sidebar"
        >
          <MenuIcon className="w-5 h-5" />
        </button>
        <div className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
          <BrandIcon className="w-4 h-4" />
        </div>
        <div className="truncate">
          <h1 className="text-sm font-semibold text-slate-900 leading-tight truncate">RAG Documents Chatbot</h1>
          <p className="text-[11px] text-slate-500 leading-tight truncate">Knowledge Base Assistant</p>
        </div>
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-slate-100 text-slate-600 border border-slate-200">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
          {fileCount} files &middot; {chunkCount} chunks indexed
        </span>
        <button
          type="button"
          onClick={onNewChat}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 hover:border-slate-300 active:scale-95 transition-all duration-150 cursor-pointer"
        >
          <PlusIcon className="w-3.5 h-3.5" />
          <span className="hidden xs:inline">New Chat</span>
        </button>
      </div>
    </header>
  )
}
