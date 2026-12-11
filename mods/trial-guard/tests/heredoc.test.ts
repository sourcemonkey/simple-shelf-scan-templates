import { expect, test } from 'claude-code/testing'
import { planHeredoc } from '../hooks/heredoc'

const myApp = '/r/my-app'
const plan = (command: string, cwd = myApp) => planHeredoc(command, cwd, myApp)

test('変数・mkdir・複数の cat > <<EOF を読み替える', async () => {
  const command = [
    'B=app/services',
    'mkdir -p $B/lookup ${B}/scan test/services',
    "cat > $B/scan/a.rb <<'EOF'",
    'class A',
    '',
    '  S = "#{x} $y"',
    'EOF',
    '',
    'cat > "$B/lookup/b.rb" << "END"',
    'class B; end',
    'END',
  ].join('\n')

  expect(plan(command)).toEqual({
    dirs: ['/r/my-app/app/services/lookup', '/r/my-app/app/services/scan', '/r/my-app/test/services'],
    files: [
      { path: '/r/my-app/app/services/scan/a.rb', content: 'class A\n\n  S = "#{x} $y"\n' },
      { path: '/r/my-app/app/services/lookup/b.rb', content: 'class B; end\n' },
    ],
  })
})

test('1 行に && でつないだ形も読み替える', async () => {
  expect(plan("mkdir -p a && cat > a/x.txt <<'EOF'\nhi\nEOF")).toEqual({
    dirs: ['/r/my-app/a'],
    files: [{ path: '/r/my-app/a/x.txt', content: 'hi\n' }],
  })
})

test('引用符の無い区切りは、本文に展開されうる文字が無いときだけ', async () => {
  expect(plan('cat > a.txt <<EOF\nplain\nEOF')?.files).toEqual([{ path: '/r/my-app/a.txt', content: 'plain\n' }])
  expect(plan('cat > a.txt <<EOF\n$HOME\nEOF')).toBeNull()
})

test('読み替えない形', async () => {
  for (const c of [
    'cat a.txt',
    "cat > ../outside.txt <<'EOF'\nx\nEOF",
    "cat > .claude/x.md <<'EOF'\nx\nEOF",
    "cat > a.txt <<'EOF'\nx",
    "bin/rails test; cat > a.txt <<'EOF'\nx\nEOF",
    "cat > a.txt <<'EOF' | tee b\nx\nEOF",
    "cat > $C/a.txt <<'EOF'\nx\nEOF",
    "python3 - <<'EOF'\nprint(1)\nEOF",
    "cat >> a.txt <<'EOF'\nx\nEOF",
    "cat <<-'EOF' > a.txt\nx\nEOF",
  ]) {
    expect(plan(c)).toBeNull()
  }
})

test('フックは Write と mkdir に置き換え、Bash としては実行しない', async ($, on) => {
  const bash: string[] = []
  const writes: { file_path: string; content: string }[] = []
  // classic イベントの cwd はテストではプラグインのフォルダになる。そこから my-app/ を求める
  let pluginDir = ''
  let cwd = ''
  on('session.cwd', async () => ({ value: cwd }))
  on('classic.Stop', async (_, e) => {
    pluginDir = e.cwd

    return {}
  })
  on('tool.call', { tool: 'Bash' }, async (_, e) => {
    bash.push(e.command)

    return { result: { stdout: '', stderr: '', interrupted: false } }
  })
  on('tool.call', { tool: 'Write' }, async (_, e) => {
    writes.push({ file_path: e.file_path, content: e.content })

    return { result: { type: 'create', filePath: e.file_path, content: e.content, structuredPatch: [], originalFile: null } }
  })
  await $.classic.Stop({ stop_hook_active: false, last_assistant_message: '[phase-result] phase=0 status=ok', background_tasks: [] })
  const app = pluginDir.replace(/\/mods\/trial-guard$/, '/my-app')
  cwd = app
  const ran = await $.tool.call({ tool: 'Bash', command: "B=app\nmkdir -p $B/t\ncat > $B/t/a.rb <<'EOF'\nclass A; end\nEOF" })

  expect(bash.length).toBe(1)
  expect(bash).toEqual([`mkdir -p ${app}/app/t`])
  expect(writes).toEqual([{ file_path: app + '/app/t/a.rb', content: 'class A; end\n' }])
  expect('deny' in ran).toBe(false)
})
