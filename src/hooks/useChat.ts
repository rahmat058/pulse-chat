import { useCallback, useRef, useState } from 'react'
import { askQuestion } from '../api'
import { getErrorMessage } from '../lib/errors'
import type { Message } from '../types/chat'

export function useChat() {
  const [messages, setMessages] = useState<Message[]>([])
  const [busy, setBusy] = useState(false)
  const nextId = useRef(1)
  const generation = useRef(0)

  const send = useCallback(async (question: string) => {
    const userId = nextId.current++
    setMessages((current) => [...current, { id: userId, role: 'user', text: question }])
    setBusy(true)
    const currentGeneration = generation.current
    try {
      const reply = await askQuestion(question)
      if (currentGeneration !== generation.current) return
      const botId = nextId.current++
      setMessages((current) => [...current, { id: botId, role: 'bot', reply, question }])
    } catch (err) {
      if (currentGeneration !== generation.current) return
      const errorId = nextId.current++
      setMessages((current) => [...current, { id: errorId, role: 'error', text: getErrorMessage(err) }])
    } finally {
      if (currentGeneration === generation.current) setBusy(false)
    }
  }, [])

  const reset = useCallback(() => {
    generation.current += 1
    setMessages([])
    setBusy(false)
  }, [])

  return { messages, busy, send, reset }
}
