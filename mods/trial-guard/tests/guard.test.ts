import { expect, test } from 'claude-code/testing'
import { judgeBash } from '../hooks/register'

const paths = { cwd: '/r/my-app', root: '/r', myApp: '/r/my-app' }
const judge = (command: string, cwd = paths.cwd) => judgeBash(command, { ...paths, cwd })
const denied = (command: string, cwd?: string) => 'deny' in judge(command, cwd)
const rewritten = (command: string) => {
  const v = judge(command)

  return 'command' in v ? v.command : `DENY ${v.deny}`
}

test('そのまま通す形', async () => {
  for (const c of [
    'bin/ci',
    'bin/rails test 2>&1',
    'bin/rails routes &> /dev/null',
    "grep -rn 'foo$' app/src",
    'ls app/models | head -20',
    'bin/doctor.sh > /dev/null',
    'git add ../patches/issue-phase1-x.md',
    'cat config/routes.rb',
    "sed -n '1,20p' docs/spec.md",
  ]) {
    expect(judge(c)).toEqual({ command: c, why: '' })
  }
})

test('止める形', async () => {
  for (const c of [
    'ls $HOME',
    'echo ${PIPESTATUS[0]}',
    'cd app',
    'cd my-app && pwd',
    'rm -f app/x.rb',
    'git -C .. status',
    "sed -i '' 's/a/b/' x.rb",
    'echo x | tee out.txt',
    "python3 -c 'print(1)'",
    "bash -c 'ls'",
    "ruby -e 'puts 1'",
    "bin/rails runner -e 'puts 1' &",
    'bin/rails server -b 127.0.0.1 2>&1 | head -5 & sleep 1; echo started',
    'cd /r && git add patches/x.md',
    'cat <<EOF\nx\nEOF',
    'bin/rails routes > routes.txt',
    'ls /tmp/x',
    'cp a.txt /private/tmp/b.txt',
  ]) {
    expect(denied(c)).toBe(true)
  }
})

test('cd は my-app/ へ単独でだけ', async () => {
  expect(denied('cd my-app', '/r')).toBe(false)
  expect(denied('cd ../my-app', '/r/patches')).toBe(false)
  expect(denied('cd ..', '/r/my-app')).toBe(true)
  expect(denied('cd ~', '/r')).toBe(true)
})

test('直せる形は書き換える', async () => {
  expect(rewritten('grep -rn foo app --include=*.rb')).toBe("grep -rn foo app --include='*.rb'")
  expect(rewritten('mkdir -p app/views/{lookups,scanned_books}')).toBe('mkdir -p app/views/lookups app/views/scanned_books')
  expect(rewritten('ls a/{b,c} && ls d')).toBe('ls a/b a/c && ls d')
  expect(rewritten("echo '{a,b}'")).toBe("echo '{a,b}'")
})

test('末尾の echo $? は外して終了コードを注記する', async () => {
  expect(judge('bin/doctor.sh; echo "exit=$?"')).toEqual({ command: 'bin/doctor.sh', why: '末尾の `echo $?` を外した', reportsExit: true })
  expect(judge('bin/rails test && echo $?')).toEqual({ command: 'bin/rails test', why: '末尾の `echo $?` を外した', reportsExit: true })
  expect(rewritten('mkdir -p a/{b,c}; echo "rc: $?"')).toBe('mkdir -p a/b a/c')
  expect(denied('rm x; echo $?')).toBe(true)
  expect(denied('echo $?')).toBe(true)
  expect(denied('ls; echo "$HOME $?"')).toBe(true)
})

test('Bash の書き換えは実行されたコマンドに届く', async ($, on) => {
  const seen: string[] = []
  on('session.cwd', async () => ({ value: '/r/my-app' }))
  on('tool.call', { tool: 'Bash' }, async (_, e) => {
    seen.push(e.command)

    return { result: { stdout: '', stderr: '', interrupted: false } }
  })
  await $.tool.call({ tool: 'Bash', command: 'ls {a,b}' })
  const blocked = await $.tool.call({ tool: 'Bash', command: 'rm -rf build' })

  expect(seen).toEqual(['ls a b'])
  expect('deny' in blocked || blocked.isError === true).toBe(true)
})

test('結果マーカーが無ければ 2 回まで止める', async ($, on) => {
  on('classic.Stop', async () => ({}))
  const stop = (text: string) =>
    $.classic.Stop({ stop_hook_active: false, last_assistant_message: text, background_tasks: [] })

  expect(await stop('報告\n\n[phase-result] phase=1 status=ok')).not.toHaveProperty('block')
  expect(await stop('報告\n[phase-result] phase=2 status=aborted reason=doctor-ng')).not.toHaveProperty('block')
  expect(await stop('これから bin/ci を実行します。')).toHaveProperty('block')
  expect(await stop('[phase-result] phase=1 status=ok\n補足')).toHaveProperty('block')
  expect(await stop('まだ')).not.toHaveProperty('block')
})
