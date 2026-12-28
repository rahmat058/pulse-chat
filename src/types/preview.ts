export type PreviewData = {
  title: string
  chunks: number | null
  content: string
  loading: boolean
  error: string
}

export type PreviewTarget = {
  title: string
  documentId?: number
  content?: string
  chunks?: number
}
