// docs_section ツールの中身: my-app/docs/*.md から見出し（`##`・`###`）の節だけを切り出す。

export type Heading = { level: number; text: string; line: number }

const FILE = /^[A-Za-z0-9_-]+\.md$/

/** `docs/spec.md`・`my-app/docs/spec.md`・`spec` を `spec.md` にそろえる。docs/ の外は null */
export const docsFile = (raw: string): string | null => {
  const name = raw.trim().replace(/^(?:\.\/)?(?:my-app\/)?(?:docs\/)?/, '')
  const withExt = name.endsWith('.md') ? name : name + '.md'

  return FILE.test(withExt) ? withExt : null
}

const norm = (s: string): string => s.replace(/^#+\s*/, '').replace(/[`「」]/g, '').replace(/\s+/g, ' ').trim()

export const headings = (text: string): Heading[] => {
  const out: Heading[] = []
  let fence = false
  text.split('\n').forEach((l, i) => {
    if (/^\s*(```|~~~)/.test(l)) fence = !fence
    if (fence) return
    const m = /^(#{1,6})\s+(.*\S)\s*$/.exec(l)
    if (m?.[1] !== undefined && m[2] !== undefined) out.push({ level: m[1].length, text: m[2], line: i })
  })

  return out
}

/** 見出しの節（下位の見出しを含む）を返す。完全一致が無ければ部分一致のすべて。無ければ null */
export const section = (text: string, query: string): string | null => {
  const lines = text.split('\n')
  const hs = headings(text).filter(h => h.level >= 2)
  const q = norm(query)
  if (q === '') return null
  const exact = hs.filter(h => norm(h.text) === q)
  const hits = exact.length > 0 ? exact : hs.filter(h => norm(h.text).includes(q))
  if (hits.length === 0) return null
  const all = headings(text)

  return hits
    .map(h => {
      const end = all.find(x => x.line > h.line && x.level <= h.level)?.line ?? lines.length
      return lines.slice(h.line, end).join('\n').trimEnd()
    })
    .join('\n\n')
}

export const outline = (text: string): string =>
  headings(text)
    .filter(h => h.level >= 2)
    .map(h => '#'.repeat(h.level) + ' ' + h.text)
    .join('\n')

/** ツールの応答の本文。read はファイル名から中身を返す（無ければ null） */
export const answerDocsSection = async (
  input: { file?: unknown; heading?: unknown },
  read: (name: string) => Promise<string | null>,
  available: () => Promise<string[]>,
): Promise<{ text: string; isError?: true }> => {
  const file = typeof input.file === 'string' ? docsFile(input.file) : null
  const text = file === null ? null : await read(file)
  if (file === null || text === null) {
    return { text: `my-app/docs/ に ${String(input.file)} は無い。あるのは: ${(await available()).join(', ')}`, isError: true }
  }
  const heading = typeof input.heading === 'string' ? input.heading : ''
  const body = heading.trim() === '' ? null : section(text, heading)
  if (body !== null) return { text: body }
  const head = heading.trim() === '' ? `docs/${file} の見出し:` : `docs/${file} に見出し「${heading}」は無い。見出し:`

  return { text: `${head}\n${outline(text)}` }
}
