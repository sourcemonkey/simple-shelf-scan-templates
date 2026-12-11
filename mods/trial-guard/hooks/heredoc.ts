// `B=dir; mkdir -p $B/x && cat > $B/x/A.kt <<'EOF' ... EOF` のように、ヒアドキュメントで
// ファイルを作るだけのコマンドを、作るディレクトリとファイルの一覧に読み替える。
// 読み替えられない文（パイプ・他のコマンド・展開される本文など）が一つでもあれば null。
import { argv, parse, resolve } from './shell'

export type Plan = { dirs: string[]; files: { path: string; content: string }[] }

const SAFE_VALUE = /^[A-Za-z0-9_./@%+:-]+$/
const ASSIGN = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/

export const planHeredoc = (command: string, cwd: string, myApp: string): Plan | null => {
  if (!command.includes('<<')) return null
  const vars = new Map<string, string>()
  const plan: Plan = { dirs: [], files: [] }
  const inside = (p: string): string | null => {
    const abs = resolve(cwd, p)

    return abs.startsWith(myApp + '/') && !abs.startsWith(myApp + '/.claude/') ? abs : null
  }
  const lines = command.split('\n')
  let i = 0
  while (i < lines.length) {
    const raw = lines[i] ?? ''
    i += 1
    if (raw.trim() === '' || raw.trim().startsWith('#')) continue
    const line = substitute(raw, vars)
    if (line === null) return null
    // パイプ・バックグラウンド・|| は意味が変わるので扱わない
    if (/\||(^|[^&])&([^&]|$)/.test(stripQuoted(line))) return null
    const parsed = parse(line)
    if (!parsed.isBalanced || parsed.hasExpansion) return null
    const segs = parsed.segments
    for (let s = 0; s < segs.length; s += 1) {
      const seg = segs[s]
      if (!seg) return null
      const args = argv(seg)
      const head = args[0]?.text
      if (args.length === 0) {
        for (const w of seg.words) {
          const m = ASSIGN.exec(w.text)
          if (!m || !m[1] || !SAFE_VALUE.test(m[2] ?? '')) return null
          vars.set(m[1], m[2] ?? '')
        }
        continue
      }
      if (seg.words.length !== args.length) return null
      if (head === 'mkdir') {
        if (seg.tokens.some(t => t.kind === 'redirect')) return null
        for (const a of args.slice(1)) {
          if (a.text === '-p') continue
          if (a.text.startsWith('-')) return null
          const dir = inside(a.text)
          if (!dir) return null
          plan.dirs.push(dir)
        }
        continue
      }
      if (head !== 'cat' || s !== segs.length - 1) return null
      // cat > path <<'DELIM'（順序は問わない）
      let target: string | null = null
      let delim: { text: string; isQuoted: boolean } | null = null
      const tokens = seg.tokens
      for (let k = 1; k < tokens.length; k += 1) {
        const t = tokens[k]
        const nx = tokens[k + 1]
        if (!t || t.kind !== 'redirect' || !nx || nx.kind !== 'word') return null
        if (t.op === '>') target = nx.word.text
        else if (t.op === '<<') delim = nx.word
        else return null
        k += 1
      }
      if (!target || !delim || delim.text === '' || delim.text.startsWith('-')) return null
      const path = inside(target)
      if (!path) return null
      const body: string[] = []
      let closed = false
      while (i < lines.length) {
        const b = lines[i] ?? ''
        i += 1
        if (b === delim.text) {
          closed = true
          break
        }
        body.push(b)
      }
      if (!closed) return null
      const content = body.length === 0 ? '' : body.join('\n') + '\n'
      // 引用符の無い区切りは本文が展開される。展開されうる文字が無いときだけ受ける
      if (!delim.isQuoted && /[$`\\]/.test(content)) return null
      plan.files.push({ path, content })
    }
  }

  return plan.files.length > 0 ? plan : null
}

// 単一引用符の外の `$NAME` / `${NAME}` を、定義済みの値で置き換える。未定義の展開が残れば null
const substitute = (line: string, vars: Map<string, string>): string | null => {
  let out = ''
  let quote = ''
  for (let k = 0; k < line.length; k += 1) {
    const c = line[k] ?? ''
    if (quote === "'") {
      if (c === "'") quote = ''
      out += c
      continue
    }
    if (c === "'" && quote === '') quote = "'"
    else if (c === '"') quote = quote === '"' ? '' : '"'
    if (c !== '$') {
      out += c
      continue
    }
    const m = /^\$(?:\{([A-Za-z_][A-Za-z0-9_]*)\}|([A-Za-z_][A-Za-z0-9_]*))/.exec(line.slice(k))
    const name = m?.[1] ?? m?.[2]
    if (!m || !name || !vars.has(name)) return null
    out += vars.get(name)
    k += m[0].length - 1
  }

  return out
}

const stripQuoted = (line: string): string => line.replace(/'[^']*'|"[^"]*"/g, '')
