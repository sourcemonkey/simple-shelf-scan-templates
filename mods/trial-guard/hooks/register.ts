// トライアルの子セッション（bin/run-trial.sh が --plugin-dir で読み込む）だけで動く。
// ① ヘッドレスで拒否されるコマンドの形を、直せるものは書き換えて通し、直せないものは代わりの書き方を添えて止める。
// ② my-app/docs/*.md の節だけを返すツール docs_section を足す（ファイルを丸ごと読まずに済ませる）。
// ③ 報告の最終行 `[phase-result] ...` が無いままターンを終えようとしたら、書き足させる。
import type { Register } from 'claude-code'
import { answerDocsSection } from './docs'
import { planHeredoc } from './heredoc'
import { argv, expandBraces, normalize, parse, redirectTargets, resolve } from './shell'

const SAFE_WORD = /^[A-Za-z0-9_./@%+:-]*$/
const GLOB_OPTION = /^(--(?:include|exclude|exclude-dir)=)([^'"]*[*?][^'"]*)$/
const MARKER = /^\[phase-result\] phase=\d+ status=(?:ok|aborted reason=\S+)$/
const MAX_STOP_BLOCKS = 2
const DEV_NULL = ['/dev/null', '/dev/stdout', '/dev/stderr']
const INTERPRETERS: Record<string, string[]> = {
  bash: ['-c'], sh: ['-c'], zsh: ['-c'],
  python: ['-c'], python3: ['-c'], node: ['-e', '--eval'], ruby: ['-e'], perl: ['-e'],
}
// 末尾の `; echo "exit=$?"` など。終了コードはツール結果で分かるので外して実行し、注記で返す
const EXIT_ECHO = /\s*(?:;|&&|\|\|)\s*echo\s+(?:"[^"$]*\$\?[^"$]*"|[^\s'"$;&|]*\$\?[^\s'"$;&|]*)\s*$/

const DOCS_TOOL = {
  name: 'docs_section',
  description:
    'my-app/docs/*.md（setup.md・spec.md・features.md）から、見出し（## / ###）の節だけを返す。下位の見出しを含む。' +
    '手順書が「docs/spec.md「画面とルーティング」」のように節を指すときは、ファイルを Read せずにこれで読む。' +
    'heading は見出しの文字列か、その一部（「」や ` は不要）。省くか見つからなければ見出しの一覧を返す。',
  inputSchema: {
    type: 'object',
    properties: {
      file: { type: 'string', description: 'docs/ のファイル名（例: spec.md）' },
      heading: { type: 'string', description: '見出し（例: 画面とルーティング）。省くと見出しの一覧' },
    },
    required: ['file'],
  },
  isDeferred: false,
  isReadOnly: true,
  isConcurrencySafe: true,
} as const

export const register: Register = on => {
  let stopBlocks = 0

  on('session.start', async ($, e, next) => {
    await $.tool.register(DOCS_TOOL)

    return next(e)
  })

  on('tool.call', { tool: 'mcp__trial-guard__docs_section' }, async ($, e) => {
    const docs = normalize($.plugin.root + '/../..') + '/my-app/docs'
    const answer = await answerDocsSection(
      e as { file?: unknown; heading?: unknown },
      async name => $.fs.read(`${docs}/${name}`).catch(() => null),
      async () => (await $.fs.list(docs).catch(() => [])).filter(f => f.name.endsWith('.md')).map(f => f.name),
    )

    return { result: answer.text, ...(answer.isError ? { isError: true } : {}) }
  }).catch(() => ({ deny: 'trial-guard: docs_section が失敗した。my-app/docs/ のファイルを Read で読む' }))

  on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
    const root = normalize($.plugin.root + '/../..')
    const myApp = root + '/my-app'
    const cwd = await $.session.cwd()
    const plan = planHeredoc(e.command, cwd, myApp)
    if (plan) {
      const rel = (p: string) => p.slice(myApp.length + 1)
      const failed: string[] = []
      if (plan.dirs.length > 0) {
        // Bash はセッションの作業ディレクトリで動くので、絶対パスで渡す
        const made = await $.tool.call({ tool: 'Bash', command: 'mkdir -p ' + plan.dirs.join(' ') })
        if ('deny' in made || made.isError === true) failed.push('mkdir -p ' + plan.dirs.map(rel).join(' '))
      }
      const written: string[] = []
      for (const f of plan.files) {
        const w = await $.tool.call({ tool: 'Write', file_path: f.path, content: f.content })
        if ('deny' in w) failed.push(`${rel(f.path)}: ${w.deny}`)
        else if (w.isError === true) failed.push(`${rel(f.path)}: ${JSON.stringify(w.result).slice(0, 300)}`)
        else written.push(rel(f.path))
      }
      const summary = `trial-guard: ヒアドキュメントの代わりに Write で書いた（my-app/ から）: ${written.join(', ') || 'なし'}`
      if (failed.length > 0) return { deny: `${summary}。失敗: ${failed.join(' / ')}` }

      return { result: { stdout: '', stderr: '', interrupted: false }, context: [summary] }
    }
    const verdict = judgeBash(e.command, { cwd, root, myApp })
    if ('deny' in verdict) return { deny: `trial-guard: ${verdict.deny}` }
    if (verdict.command === e.command) return next(e)
    const ran = await next({ ...e, command: verdict.command })
    if ('deny' in ran) return ran
    const notes = [`trial-guard: 実行したのは \`${verdict.command}\`（${verdict.why}）`]
    if (verdict.reportsExit) {
      notes.push(ran.isError === true ? 'trial-guard: 終了コードは 0 以外（結果の Exit code を見る）' : 'trial-guard: 終了コード 0')
    }

    return { ...ran, context: [...(ran.context ?? []), ...notes] }
  }).catch(($, e, next) => next(e))

  on('tool.call', { tool: ['Read', 'Write', 'Edit', 'NotebookEdit'] }, async ($, e, next) => {
    const root = normalize($.plugin.root + '/../..')
    const cwd = await $.session.cwd()
    const raw = 'file_path' in e ? e.file_path : 'notebook_path' in e ? e.notebook_path : undefined
    if (typeof raw !== 'string') return next(e)
    const path = resolve(cwd, raw)
    if (isTmp(path)) return { deny: `trial-guard: ${TMP_MESSAGE}` }
    if (e.tool === 'Read') return next(e)
    const guarded = [root + '/.claude/', root + '/my-app/.claude/', root + '/mods/']
    if (guarded.some(g => path.startsWith(g))) {
      return { deny: `trial-guard: ${path} は書き換えない。変更点を patches/issue-phase<N>-<slug>.md に申し送る` }
    }

    return next(e)
  }).catch(($, e, next) => next(e))

  on('classic.Stop', async ($, e, next) => {
    if ((e.background_tasks ?? []).length > 0) return next(e)
    const lines = (e.last_assistant_message ?? '').trimEnd().split('\n')
    const last = (lines[lines.length - 1] ?? '').trim()
    if (MARKER.test(last) || stopBlocks >= MAX_STOP_BLOCKS) return next(e)
    stopBlocks += 1

    return {
      block:
        'まだ終えない。担当フェーズが未完了なら続きを実行する。完了・中断が決まっているなら、' +
        'prompts/trial-phase.md「報告」の項目を 1 つのメッセージにまとめ、最終行に ' +
        '`[phase-result] phase=<N> status=ok` か `[phase-result] phase=<N> status=aborted reason=<理由>` だけを置く',
    }
  }).catch(($, e, next) => next(e))
}

const TMP_MESSAGE = '/tmp は使えない。my-app/tmp/ を使う'

const isTmp = (path: string): boolean => /^\/(?:private\/)?tmp(?:\/|$)/.test(path)

type Paths = { cwd: string; root: string; myApp: string }

type Verdict = { deny: string } | { command: string; why: string; reportsExit?: true }

export const judgeBash = (command: string, paths: Paths): Verdict => {
  const exitEcho = EXIT_ECHO.exec(command)
  if (exitEcho && exitEcho.index > 0) {
    const inner = judgeBash(command.slice(0, exitEcho.index), paths)
    if ('deny' in inner) return inner
    const why = [inner.why, '末尾の `echo $?` を外した'].filter(w => w !== '').join('・')

    return { command: inner.command, why, reportsExit: true }
  }
  const parsed = parse(command)
  if (!parsed.isBalanced) return { command, why: '' }
  if (parsed.hasExpansion) {
    return {
      deny:
        '変数・コマンド置換（`$`）を含む形は拒否される。終了コードはツール結果の `Exit code N` で分かるので単独で実行する。' +
        '正規表現の `$` は単一引用符で囲む',
    }
  }
  if (parsed.hasBackground) {
    return { deny: '`&` で裏に回す形は拒否される。サーバーなど終わらないコマンドは `&` を付けず、Bash の `run_in_background` で実行する' }
  }
  const segments = parsed.segments

  for (const seg of segments) {
    const args = argv(seg)
    const name = args[0]?.text ?? ''
    const rest = args.slice(1).map(w => w.text)

    if (name === 'cd' || name === 'pushd') {
      if (segments.length > 1) return { deny: '`cd` は単独で実行し、次の呼び出しで `pwd` を打って確かめる' }
      const target = rest[0]
      if (target === undefined || target.startsWith('~') || resolve(paths.cwd, target) !== paths.myApp) {
        return { deny: '`cd` は my-app/ へだけ。他の場所は `cd` せず、my-app/ からの相対パスで書く（例: `ls app/src/main`）' }
      }
    }
    if (name === 'rm' || name === 'rmdir' || name === 'unlink') {
      return { deny: '`rm` は使えない。`git clean -fdxq <path>` を使う' }
    }
    if (name === 'git' && rest.includes('-C')) {
      return { deny: '`git -C` は使えない。my-app/ のまま相対パスで指定する（例: `git add ../patches/<file>`）' }
    }
    if (name === 'sed' && rest.some(a => a === '--in-place' || /^-[a-zA-Z]*i/.test(a))) {
      return { deny: 'Bash でファイルを書き換えない（`sed -i`）。Edit を使う' }
    }
    if (name === 'tee' && rest.some(a => !a.startsWith('-') && !DEV_NULL.includes(a))) {
      return { deny: 'Bash でファイルを書かない（`tee <file>`）。Write を使う' }
    }
    const codeFlags = INTERPRETERS[name.replace(/^.*\//, '')]
    if (codeFlags && rest.some(a => codeFlags.includes(a))) {
      return { deny: 'インタプリタへコードを直接渡す形（`bash -c` / `python3 -c` など）は使えない。ファイルに書いて実行するか、`grep` / `cat` で済ませる' }
    }
    for (const r of redirectTargets(seg)) {
      if (r.op === '<<' || r.op === '<<<') {
        return { deny: 'ヒアドキュメントは使えない。ファイルは Write で作り、それを実行する' }
      }
      if ((r.op === '>' || r.op === '>>' || r.op === '&>') && !DEV_NULL.includes(r.target)) {
        return { deny: '出力をファイルへリダイレクトしない（`> file`）。ファイルを作るなら Write。出力はツール結果で読み、長くかかるものは `run_in_background`' }
      }
    }
    if (seg.words.some(w => isTmp(w.text) || /=\/(?:private\/)?tmp(?:\/|$)/.test(w.text))) {
      return { deny: TMP_MESSAGE }
    }
  }

  // 意味を変えずに直せる形は書き換える。後ろから置き換えて位置をずらさない
  const edits: { start: number; end: number; text: string; why: string }[] = []
  for (const seg of segments) {
    for (const w of seg.words) {
      const glob = w.isQuoted ? null : GLOB_OPTION.exec(w.text)
      if (glob) {
        edits.push({ start: w.start, end: w.end, text: `${glob[1]}'${glob[2]}'`, why: 'glob を引用符で囲んだ' })
        continue
      }
      if (w.isQuoted) continue
      const expanded = expandBraces(w.text)
      if (expanded && expanded.every(x => SAFE_WORD.test(x))) {
        edits.push({ start: w.start, end: w.end, text: expanded.join(' '), why: '`{a,b}` を展開した' })
      }
    }
  }
  if (edits.length === 0) return { command, why: '' }
  let out = command
  for (const ed of [...edits].sort((a, b) => b.start - a.start)) {
    out = out.slice(0, ed.start) + ed.text + out.slice(ed.end)
  }

  return { command: out, why: [...new Set(edits.map(ed => ed.why))].join('・') }
}
