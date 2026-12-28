import { useEffect, useRef, useState } from 'react'
import type { ChatReply, Source } from '../../api'
import type { Message } from '../../types/chat'
import { extractHighlightTerms } from '../../lib/text'
import { CitationCard } from './CitationCard'

const BOT_BUBBLE =
  'max-w-[92%] sm:max-w-[85%] xl:max-w-3xl bg-white border border-slate-200 rounded-2xl rounded-bl-md min-w-0'
const USER_BUBBLE =
  'max-w-[82%] sm:max-w-[70%] xl:max-w-xl bg-slate-900 text-white px-4 py-2.5 rounded-2xl rounded-br-md text-sm leading-relaxed whitespace-pre-wrap break-words shadow-sm'

type ChatMessageProps = {
  message: Message
  onOpenSource: (source: Source, question: string) => void
}

type AnswerTextProps = {
  answer: string
  sources: Source[]
  openIndex: number | null
  onSelectCitation: (n: number) => void
}

function AnswerText({ answer, sources, openIndex, onSelectCitation }: AnswerTextProps) {
  const parts = answer.split(/(\[\d+\]|`[^`]+`|\*\*[^*]+\*\*)/g)
  return (
    <>
      {parts.map((part, index) => {
        const citation = part.match(/^\[(\d+)\]$/)
        if (citation) {
          const n = Number(citation[1])
          const source = sources[n - 1]
          if (!source) return <span key={index}>{part}</span>
          const active = openIndex === n
          return (
            <button
              key={index}
              type="button"
              onClick={() => onSelectCitation(n)}
              aria-pressed={active}
              aria-label={active ? `Hide reference ${n}` : `Show reference ${n}`}
              title={active ? `Hide reference ${n}` : `Show reference ${n}`}
              className={`inline-flex items-center justify-center w-5 h-5 rounded-full text-[11px] font-semibold align-middle ml-0.5 transition-all duration-150 ease-out cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 active:scale-90 ${
                active
                  ? 'bg-emerald-600 text-white shadow-sm scale-110 hover:bg-emerald-700'
                  : 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200 hover:scale-110'
              }`}
            >
              {n}
            </button>
          )
        }
        if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
          return (
            <code
              key={index}
              className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded text-slate-900 border border-slate-200"
            >
              {part.slice(1, -1)}
            </code>
          )
        }
        if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
          return (
            <strong key={index} className="font-semibold text-slate-900">
              {part.slice(2, -2)}
            </strong>
          )
        }
        return <span key={index}>{part}</span>
      })}
    </>
  )
}

type BotMessageProps = {
  reply: ChatReply
  question: string
  onOpenSource: (source: Source) => void
}

function BotMessage({ reply, question, onOpenSource }: BotMessageProps) {
  const [openIndex, setOpenIndex] = useState<number | null>(null)
  const [displayIndex, setDisplayIndex] = useState<number | null>(null)
  const [openSeq, setOpenSeq] = useState(0)
  const referenceRef = useRef<HTMLDivElement>(null)

  const trimmed = reply.answer.trim()
  const isRefusal = reply.sources.length === 0 || /^i don'?t know\b/i.test(trimmed)
  const highlightTerms = extractHighlightTerms(question)
  const selectedSource = displayIndex !== null ? reply.sources[displayIndex - 1] : undefined
  const isOpen = openIndex !== null && selectedSource !== undefined

  useEffect(() => {
    if (openIndex === null) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const frame = window.requestAnimationFrame(() => {
      referenceRef.current?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'nearest' })
    })
    return () => window.cancelAnimationFrame(frame)
  }, [openIndex, openSeq])

  if (isRefusal) {
    return (
      <div className="flex justify-start w-full animate-message-in">
        <div className={`${BOT_BUBBLE} px-4 py-3`}>
          <p className="text-sm text-slate-500 italic whitespace-pre-line text-pretty break-words">{trimmed}</p>
        </div>
      </div>
    )
  }

  function selectCitation(n: number) {
    const next = openIndex === n ? null : n
    setOpenIndex(next)
    if (next !== null) {
      setDisplayIndex(next)
      setOpenSeq((seq) => seq + 1)
    }
  }

  return (
    <div className="flex justify-start w-full animate-message-in">
      <div className={`${BOT_BUBBLE} p-4`}>
        <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-line text-pretty break-words">
          <AnswerText
            answer={reply.answer}
            sources={reply.sources}
            openIndex={openIndex}
            onSelectCitation={selectCitation}
          />
        </p>

        <div
          ref={referenceRef}
          aria-hidden={!isOpen}
          inert={!isOpen}
          className={`grid transition-all duration-300 ease-out ${
            isOpen
              ? 'grid-rows-[1fr] opacity-100 mt-3'
              : 'grid-rows-[0fr] opacity-0 mt-0 pointer-events-none'
          }`}
        >
          <div className="overflow-hidden min-h-0">
            {selectedSource && displayIndex !== null && (
              <div key={`${displayIndex}-${openSeq}`} className="animate-ref-in">
                <CitationCard
                  index={displayIndex}
                  source={selectedSource}
                  highlightTerms={highlightTerms}
                  onOpen={() => onOpenSource(selectedSource)}
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

export function ChatMessage({ message, onOpenSource }: ChatMessageProps) {
  if (message.role === 'user') {
    return (
      <div className="flex justify-end w-full animate-message-in">
        <div className={USER_BUBBLE}>{message.text}</div>
      </div>
    )
  }

  if (message.role === 'error') {
    return (
      <div className="flex justify-start w-full animate-message-in">
        <div className="max-w-[92%] sm:max-w-[85%] xl:max-w-3xl rounded-2xl rounded-bl-md border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {message.text}
        </div>
      </div>
    )
  }

  return (
    <BotMessage
      reply={message.reply}
      question={message.question}
      onOpenSource={(source) => onOpenSource(source, message.question)}
    />
  )
}
