import { useCallback, useRef, useState } from 'react'
import { getDocumentContent, type Doc, type Source } from '../api'
import { getErrorMessage } from '../lib/errors'
import type { PreviewData, PreviewTarget } from '../types/preview'

const EMPTY_PREVIEW: PreviewData = {
  title: '',
  chunks: null,
  content: '',
  loading: false,
  error: '',
}

export function usePreview(docs: Doc[]) {
  const [open, setOpen] = useState(false)
  const [activeDocId, setActiveDocId] = useState<number | null>(null)
  const [preview, setPreview] = useState<PreviewData>(EMPTY_PREVIEW)
  const requestId = useRef(0)
  const contentCache = useRef(new Map<number, string>())

  const openPreview = useCallback(
    async (target: PreviewTarget) => {
      const doc = docs.find(
        (item) => (target.documentId !== undefined && item.id === target.documentId) || item.title === target.title,
      )
      const documentId = target.documentId ?? doc?.id
      const chunks = doc?.chunks ?? target.chunks ?? null
      const cached = documentId !== undefined ? contentCache.current.get(documentId) : undefined
      const needsFetch = documentId !== undefined && cached === undefined
      const request = ++requestId.current

      setActiveDocId(documentId ?? null)
      setPreview({
        title: target.title,
        chunks,
        content: cached ?? target.content ?? '',
        loading: needsFetch,
        error: '',
      })
      setOpen(true)

      if (!needsFetch || documentId === undefined) return

      try {
        const text = await getDocumentContent(documentId)
        contentCache.current.set(documentId, text)
        if (request === requestId.current) {
          setPreview((current) => ({ ...current, content: text, loading: false }))
        }
      } catch (err) {
        if (request === requestId.current) {
          setPreview((current) => ({ ...current, loading: false, error: getErrorMessage(err) }))
        }
      }
    },
    [docs],
  )

  const openDocument = useCallback(
    (doc: Doc) => {
      void openPreview({ title: doc.title, documentId: doc.id, chunks: doc.chunks })
    },
    [openPreview],
  )

  const openSource = useCallback(
    (source: Source) => {
      void openPreview({
        title: source.title,
        documentId: source.document_id,
        content: source.content,
      })
    },
    [openPreview],
  )

  const close = useCallback(() => setOpen(false), [])

  return { open, activeDocId, preview, openDocument, openSource, close }
}
