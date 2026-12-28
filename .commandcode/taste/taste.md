# Taste

## Communication / Documentation

- When docs are translated into Bangla, keeps all technical terms and code blocks in English rather than translating them. Confidence: 0.6
- Expects README content to be verified against the actual repo files — env sections must mirror `.env.example` values, and file lists/references must use the real current filenames (renamed or deleted files must be purged everywhere, not just in one section). Confidence: 0.65
- Prefers file references in README/docs to be clickable relative markdown links (e.g. [`rag-tutorial.md`](./rag-tutorial.md), [`demo-docs/`](./demo-docs/)) rather than plain inline-code filenames. Confidence: 0.65
- Prefers READMEs that are visually structured with emoji icons, an architecture/flow diagram (e.g. Mermaid), folder tree, hooks/state table and setup steps rather than plain prose. Confidence: 0.7

## Code Organization (React)

- Prefers business/state logic extracted into reusable custom hooks (one per domain, e.g. useChat/useDocuments/usePreview) with the root component only composing them, and components grouped into feature folders (chat/, documents/, layout/, preview/, ui/) plus types/ and lib/ modules. Confidence: 0.7
