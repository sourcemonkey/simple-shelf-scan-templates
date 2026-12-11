// Bash のコマンド文字列を、文（; && || | 改行）と単語に分ける最小限の字句解析。
// 完全な shell の文法ではない。判定に要る範囲（引用符・リダイレクト・ヒアドキュメント）だけを扱う。

export type Word = {
  text: string // 引用符を外した値
  start: number // command 内の位置（raw の先頭）
  end: number
  isQuoted: boolean // 一部でも引用符を含む
  unquoted: string // 引用符の外にある文字だけ
}

export type Token = { kind: 'word'; word: Word } | { kind: 'redirect'; op: string }

export type Segment = { tokens: Token[]; words: Word[] }

export type Parsed = { segments: Segment[]; hasExpansion: boolean; hasBackground: boolean; isBalanced: boolean }

const SEPARATORS = ['&&', '||', ';', '|', '&', '\n']
const REDIRECTS = ['<<<', '<<', '>>', '&>', '>&', '>', '<']

export const parse = (command: string): Parsed => {
  const segments: Segment[] = []
  let tokens: Token[] = []
  let hasExpansion = false
  let hasBackground = false
  let word: Word | null = null
  let quote: '' | "'" | '"' = ''

  const closeWord = () => {
    if (word) tokens.push({ kind: 'word', word })
    word = null
  }
  const closeSegment = () => {
    closeWord()
    if (tokens.length > 0) segments.push({ tokens, words: wordsOf(tokens) })
    tokens = []
  }
  const ensureWord = (i: number): Word => {
    if (!word) word = { text: '', start: i, end: i, isQuoted: false, unquoted: '' }

    return word
  }

  let i = 0
  while (i < command.length) {
    const c = command[i] ?? ''
    if (quote === "'") {
      if (c === "'") quote = ''
      else ensureWord(i).text += c
      i += 1
      ensureWord(i).end = i
      continue
    }
    if (quote === '"') {
      if (c === '"') quote = ''
      else if (c === '\\' && i + 1 < command.length) {
        ensureWord(i).text += command[i + 1]
        i += 1
      } else {
        if (c === '$') hasExpansion = true
        ensureWord(i).text += c
      }
      i += 1
      ensureWord(i).end = i
      continue
    }
    if (c === "'" || c === '"') {
      const w = ensureWord(i)
      w.isQuoted = true
      quote = c
      i += 1
      w.end = i
      continue
    }
    if (c === '\\' && i + 1 < command.length) {
      const w = ensureWord(i)
      w.text += command[i + 1]
      w.isQuoted = true
      i += 2
      w.end = i
      continue
    }
    if (c === ' ' || c === '\t') {
      closeWord()
      i += 1
      continue
    }
    const sep = SEPARATORS.find(s => command.startsWith(s, i))
    // `>&` `&>` は区切りではなくリダイレクト
    const redirect = REDIRECTS.find(r => command.startsWith(r, i))
    if (redirect && (!sep || redirect.length >= sep.length)) {
      // 直前の単語が fd 番号（`2>`）なら、それはリダイレクトの一部
      const fd: Word | null = word
      if (fd !== null && /^\d+$/.test((fd as Word).text) && !(fd as Word).isQuoted) word = null
      else closeWord()
      tokens.push({ kind: 'redirect', op: redirect })
      i += redirect.length
      continue
    }
    if (sep) {
      if (sep === '&') hasBackground = true
      closeSegment()
      i += sep.length
      continue
    }
    if (c === '$') hasExpansion = true
    const w = ensureWord(i)
    w.text += c
    w.unquoted += c
    i += 1
    w.end = i
  }
  closeSegment()

  return { segments, hasExpansion, hasBackground, isBalanced: quote === '' }
}

const wordsOf = (tokens: Token[]): Word[] => {
  const words: Word[] = []
  for (const t of tokens) if (t.kind === 'word') words.push(t.word)

  return words
}

// 先頭の `VAR=value` を飛ばした、コマンド名とその引数
export const argv = (segment: Segment): Word[] => {
  const words = segment.words
  let k = 0
  while (k < words.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(words[k]?.unquoted ?? '')) k += 1

  return words.slice(k)
}

// リダイレクトの行き先（op の直後の単語）
export const redirectTargets = (segment: Segment): { op: string; target: string }[] => {
  const out: { op: string; target: string }[] = []
  segment.tokens.forEach((t, k) => {
    if (t.kind !== 'redirect') return
    const next = segment.tokens[k + 1]
    out.push({ op: t.op, target: next && next.kind === 'word' ? next.word.text : '' })
  })

  return out
}

// `{a,b}` を含む単語の展開（入れ子は扱わない）。展開できなければ null
export const expandBraces = (raw: string): string[] | null => {
  const m = /^(.*?)\{([^{}]*,[^{}]*)\}(.*)$/.exec(raw)
  if (!m) return null
  const [, head = '', body = '', tail = ''] = m
  const out: string[] = []
  for (const part of body.split(',')) {
    const rest = expandBraces(tail) ?? [tail]
    for (const r of rest) out.push(head + part + r)
  }

  return out
}

// `/` 区切りのパスを正規化する（`.` と `..` を畳む）
export const normalize = (path: string): string => {
  const parts: string[] = []
  for (const p of path.split('/')) {
    if (p === '' || p === '.') continue
    if (p === '..') parts.pop()
    else parts.push(p)
  }

  return '/' + parts.join('/')
}

export const resolve = (cwd: string, path: string): string =>
  normalize(path.startsWith('/') ? path : cwd + '/' + path)
