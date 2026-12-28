import type { ChatReply } from '../api'

export type Message =
  | { id: number; role: 'user'; text: string }
  | { id: number; role: 'bot'; reply: ChatReply; question: string }
  | { id: number; role: 'error'; text: string }
