import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { Source } from '../../api'
import type { Message } from '../../types/chat'
import { ChatMessage } from './ChatMessage'
import { MessageIcon, SendIcon } from '../ui/icons'

type ChatPanelProps = {
  messages: Message[]
  busy: boolean
  docCount: number
  onSend: (question: string) => void
  onOpenSource: (source: Source, question: string) => void
}

export function ChatPanel({ messages, busy, docCount, onSend, onOpenSource }: ChatPanelProps) {
  const [input, setInput] = useState('')
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollTo({ top: el.scrollHeight, behavior: reduced ? 'auto' : 'smooth' })
  }, [messages, busy])

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const question = input.trim()
    if (!question || busy) return
    setInput('')
    onSend(question)
  }

  return (
    <main className="flex-1 flex flex-col bg-slate-50 min-w-0 relative">
      <div ref={scrollRef} className="flex-1 min-w-0 overflow-y-auto overflow-x-hidden px-4 sm:px-6 py-6">
        <div
          className={
            messages.length === 0 && !busy
              ? 'min-h-full flex flex-col items-center justify-center gap-3 text-center'
              : 'w-full min-w-0 space-y-6'
          }
        >
          {messages.length === 0 && !busy ? (
            <div className="flex flex-col items-center gap-3 text-center animate-message-in">
              <div className="w-12 h-12 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center">
                <MessageIcon className="w-6 h-6" />
              </div>
              <h3 className="text-lg sm:text-xl font-semibold text-slate-800 tracking-tight">Start a new conversation</h3>
              <p className="text-sm sm:text-base text-slate-500 max-w-sm leading-relaxed">
                {docCount === 0
                  ? 'Upload a document on the left to start asking questions.'
                  : `Ask any question about your ${docCount} indexed ${docCount === 1 ? 'document' : 'documents'}. Every answer includes verifiable source citations.`}
              </p>
            </div>
          ) : (
            <>
              {messages.map((message) => (
                <ChatMessage key={message.id} message={message} onOpenSource={onOpenSource} />
              ))}
              {busy && (
                <div className="flex justify-start w-full animate-message-in" aria-live="polite" aria-label="Thinking">
                  <div className="max-w-[92%] sm:max-w-[85%] xl:max-w-3xl bg-white border border-slate-200 rounded-2xl rounded-bl-md px-4 py-3 flex items-center gap-2">
                    <span className="text-sm text-slate-500">Thinking</span>
                    <span className="flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-bounce [animation-delay:-0.3s] motion-reduce:animate-none" />
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-bounce [animation-delay:-0.15s] motion-reduce:animate-none" />
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-bounce motion-reduce:animate-none" />
                    </span>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      <div className="bg-white border-t border-slate-200 px-4 sm:px-6 py-4 shrink-0">
        <div className="w-full">
          <form
            onSubmit={handleSubmit}
            className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl p-1.5 focus-within:bg-white focus-within:ring-2 focus-within:ring-emerald-500/20 focus-within:border-emerald-600 transition-all"
          >
            <input
              type="text"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="Ask a question about your uploaded documents..."
              autoComplete="off"
              className="flex-1 min-w-0 w-full bg-transparent px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium transition-all duration-150 cursor-pointer shrink-0 active:scale-[0.97] disabled:opacity-60 disabled:cursor-not-allowed"
            >
              Send
              {busy ? (
                <span
                  className="w-3.5 h-3.5 rounded-full border-2 border-white/40 border-t-white animate-spin motion-reduce:animate-none"
                  aria-hidden="true"
                />
              ) : (
                <SendIcon className="w-3.5 h-3.5" />
              )}
            </button>
          </form>
          <p className="text-[11px] text-slate-400 text-center mt-2">
            Answers are grounded strictly in your indexed documents. Always verify citations.
          </p>
        </div>
      </div>
    </main>
  )
}
