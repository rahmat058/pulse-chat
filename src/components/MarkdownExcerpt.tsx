type Block =
  | { type: 'heading'; text: string }
  | { type: 'list'; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'table'; headers: string[]; rows: string[][] }

function splitRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim())
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim()
  return trimmed.includes('-') && /^[\s|:-]+$/.test(trimmed)
}

function parseMarkdown(content: string): Block[] {
  const lines = content.replace(/\r\n/g, '\n').split('\n')
  const blocks: Block[] = []
  let i = 0

  while (i < lines.length) {
    const trimmed = lines[i].trim()
    if (!trimmed) {
      i += 1
      continue
    }

    if (trimmed.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = splitRow(trimmed)
      const rows: string[][] = []
      i += 2
      while (i < lines.length && lines[i].includes('|')) {
        rows.push(splitRow(lines[i]))
        i += 1
      }
      blocks.push({ type: 'table', headers, rows })
      continue
    }

    if (/^#{1,6}\s+/.test(trimmed)) {
      blocks.push({ type: 'heading', text: trimmed })
    } else if (/^[-*]\s+/.test(trimmed)) {
      blocks.push({ type: 'list', text: trimmed })
    } else {
      blocks.push({ type: 'paragraph', text: trimmed })
    }
    i += 1
  }

  return blocks
}

function InlineText({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g)
  return (
    <>
      {parts.map((part, index) => {
        if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
          return (
            <strong key={index} className="font-semibold">
              {part.slice(2, -2)}
            </strong>
          )
        }
        if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
          return (
            <code key={index} className="font-mono text-[11px] bg-slate-100 px-1 py-0.5 rounded border border-slate-200">
              {part.slice(1, -1)}
            </code>
          )
        }
        return <span key={index}>{part}</span>
      })}
    </>
  )
}

type MarkdownExcerptProps = {
  content: string
  highlightTerms: string[]
}

export function MarkdownExcerpt({ content, highlightTerms }: MarkdownExcerptProps) {
  const blocks = parseMarkdown(content)
  const matches = (text: string) => {
    if (highlightTerms.length === 0) return false
    const lower = text.toLowerCase()
    return highlightTerms.some((term) => lower.includes(term))
  }

  return (
    <div className="text-[11px] text-slate-600 space-y-1.5 leading-relaxed">
      {blocks.map((block, index) => {
        if (block.type === 'heading') {
          return (
            <p key={index} className="font-mono font-semibold text-slate-700">
              <InlineText text={block.text} />
            </p>
          )
        }

        if (block.type === 'list') {
          const highlighted = matches(block.text)
          return (
            <p
              key={index}
              className={
                highlighted
                  ? 'font-mono bg-emerald-100/70 text-emerald-900 px-1.5 py-0.5 -mx-1.5 rounded font-medium'
                  : 'font-mono'
              }
            >
              <InlineText text={block.text} />
            </p>
          )
        }

        if (block.type === 'table') {
          return (
            <div key={index} className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
              <table className="w-full text-left border-collapse text-[11px]">
                <thead>
                  <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                    {block.headers.map((header, cellIndex) => (
                      <th key={cellIndex} className="py-1.5 px-2.5 font-semibold whitespace-nowrap">
                        {header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-600">
                  {block.rows.map((row, rowIndex) => {
                    const highlighted = matches(row.join(' '))
                    return (
                      <tr key={rowIndex} className={highlighted ? 'bg-emerald-50/70' : undefined}>
                        {row.map((cell, cellIndex) => (
                          <td
                            key={cellIndex}
                            className={
                              cellIndex === 0
                                ? `py-1.5 px-2.5 font-mono whitespace-nowrap ${
                                    highlighted ? 'font-semibold text-emerald-900' : 'text-slate-700'
                                  }`
                                : `py-1.5 px-2.5 ${highlighted ? 'text-emerald-900' : ''}`
                            }
                          >
                            <InlineText text={cell} />
                          </td>
                        ))}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )
        }

        return (
          <p key={index}>
            <InlineText text={block.text} />
          </p>
        )
      })}
    </div>
  )
}
