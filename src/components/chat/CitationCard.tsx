import type { Source } from '../../api'
import { MarkdownExcerpt } from './MarkdownExcerpt'

type CitationCardProps = {
  index: number
  source: Source
  highlightTerms: string[]
  onOpen: () => void
}

export function CitationCard({ index, source, highlightTerms, onOpen }: CitationCardProps) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onOpen()
        }
      }}
      title={`Open ${source.title} in the preview panel`}
      className="group rounded-xl bg-slate-50 border border-slate-200 border-l-4 border-l-emerald-600 p-3.5 text-xs cursor-pointer transition-all duration-200 ease-out hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-[0_4px_14px_rgba(15,23,42,0.07)] active:translate-y-0 active:shadow-none focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/30"
    >
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-1.5 font-semibold text-slate-800 font-mono min-w-0">
          <span className="text-emerald-700 shrink-0">[{index}]</span>
          <span className="truncate">{source.title}</span>
        </div>
        <span className="text-[10px] uppercase tracking-wider font-medium text-slate-400 shrink-0 ml-2 transition-colors group-hover:text-slate-500">
          Excerpt
        </span>
      </div>
      <MarkdownExcerpt content={source.content} highlightTerms={highlightTerms} />
    </div>
  )
}
