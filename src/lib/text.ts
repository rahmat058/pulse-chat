const STOP_WORDS = new Set([
  'about', 'after', 'again', 'all', 'also', 'and', 'any', 'are', 'because', 'been', 'before',
  'being', 'book', 'but', 'can', 'company', 'could', 'did', 'does', 'doing', 'done', 'for',
  'from', 'had', 'has', 'have', 'her', 'here', 'him', 'his', 'how', 'into', 'its', 'just',
  'may', 'mean', 'might', 'more', 'most', 'must', 'not', 'now', 'our', 'out', 'over', 'own',
  'required', 'same', 'she', 'should', 'some', 'such', 'than', 'that', 'the', 'their', 'them',
  'then', 'there', 'these', 'they', 'this', 'those', 'too', 'under', 'very', 'was', 'were',
  'what', 'when', 'where', 'which', 'while', 'who', 'why', 'will', 'with', 'would', 'you',
  'your',
])

export function extractHighlightTerms(question: string): string[] {
  const words = question.toLowerCase().match(/[a-z0-9_]+/g) ?? []
  return [...new Set(words.filter((word) => word.length >= 3 && !STOP_WORDS.has(word)))]
}
