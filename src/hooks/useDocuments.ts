import { useCallback, useEffect, useMemo, useState } from 'react'
import { listDocuments, uploadDocument, type Doc } from '../api'
import { getErrorMessage } from '../lib/errors'

export function useDocuments() {
  const [docs, setDocs] = useState<Doc[]>([])
  const [loading, setLoading] = useState(true)
  const [uploadStatus, setUploadStatus] = useState('')
  const [error, setError] = useState('')

  const refresh = useCallback(async () => {
    try {
      setDocs(await listDocuments())
    } catch (err) {
      setError(getErrorMessage(err))
    }
  }, [])

  useEffect(() => {
    let active = true
    listDocuments().then(
      (rows) => {
        if (!active) return
        setDocs(rows)
        setLoading(false)
      },
      (err: unknown) => {
        if (!active) return
        setError(getErrorMessage(err))
        setLoading(false)
      },
    )
    return () => {
      active = false
    }
  }, [])

  const upload = useCallback(
    async (files: File[]) => {
      if (files.length === 0) return
      setError('')
      try {
        for (const [index, file] of files.entries()) {
          setUploadStatus(`Uploading ${index + 1} of ${files.length}: ${file.name}…`)
          await uploadDocument(file)
          await refresh()
        }
        setUploadStatus('')
      } catch (err) {
        setUploadStatus('')
        setError(getErrorMessage(err))
      }
    },
    [refresh],
  )

  const dismissError = useCallback(() => setError(''), [])

  const totalChunks = useMemo(() => docs.reduce((sum, doc) => sum + doc.chunks, 0), [docs])

  return { docs, loading, uploadStatus, error, totalChunks, upload, dismissError }
}
