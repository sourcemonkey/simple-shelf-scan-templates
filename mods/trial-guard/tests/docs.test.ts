import { expect, test } from 'claude-code/testing'
import { answerDocsSection, docsFile, outline, section } from '../hooks/docs'

const DOC = [
  '# タイトル',
  '',
  '## パッケージ構成（`app/src/main/`）',
  '',
  '| a | b |',
  '',
  '## データ',
  '',
  '### `books`（1 行＝1 冊）',
  '',
  'books の説明',
  '',
  '```kotlin',
  '## コード内の見出しではない',
  '```',
  '',
  '### 入力の検査（`BookValidator`）',
  '',
  'validator の説明',
  '',
  '## 画面と遷移',
  '',
  '遷移の説明',
].join('\n')

test('ファイル名をそろえる', async () => {
  expect(docsFile('spec.md')).toBe('spec.md')
  expect(docsFile('docs/spec.md')).toBe('spec.md')
  expect(docsFile('my-app/docs/setup.md')).toBe('setup.md')
  expect(docsFile('features')).toBe('features.md')
  expect(docsFile('../CLAUDE.md')).toBeNull()
  expect(docsFile('/etc/passwd')).toBeNull()
})

test('## の節は下位の ### とコードブロックを含め、次の ## の手前まで', async () => {
  const s = section(DOC, 'データ')
  expect(s?.startsWith('## データ')).toBe(true)
  expect(s).toContain('books の説明')
  expect(s).toContain('## コード内の見出しではない')
  expect(s).toContain('validator の説明')
  expect(s).not.toContain('遷移の説明')
})

test('### の節は次の見出しの手前まで', async () => {
  expect(section(DOC, 'books')).toBe(
    '### `books`（1 行＝1 冊）\n\nbooks の説明\n\n```kotlin\n## コード内の見出しではない\n```',
  )
})

test('見出しの一部・「」・` 付きでも引ける', async () => {
  expect(section(DOC, '「パッケージ構成」')).toBe('## パッケージ構成（`app/src/main/`）\n\n| a | b |')
  expect(section(DOC, '## パッケージ構成（app/src/main/）')).toContain('| a | b |')
  expect(section(DOC, 'BookValidator')).toContain('validator の説明')
  expect(section(DOC, '無い見出し')).toBeNull()
  expect(section(DOC, '')).toBeNull()
})

test('一覧は ## 以下の見出しだけ', async () => {
  expect(outline(DOC)).toBe(
    '## パッケージ構成（`app/src/main/`）\n## データ\n### `books`（1 行＝1 冊）\n### 入力の検査（`BookValidator`）\n## 画面と遷移',
  )
})

test('見出しが無ければ一覧、ファイルが無ければエラー', async () => {
  const read = async (name: string) => (name === 'spec.md' ? DOC : null)
  const list = async () => ['spec.md', 'setup.md']
  expect((await answerDocsSection({ file: 'spec.md', heading: '画面' }, read, list)).text).toBe('## 画面と遷移\n\n遷移の説明')
  expect((await answerDocsSection({ file: 'spec.md' }, read, list)).text).toContain('docs/spec.md の見出し:\n## パッケージ構成')
  expect((await answerDocsSection({ file: 'spec.md', heading: 'X' }, read, list)).text).toContain('見出し「X」は無い')
  expect(await answerDocsSection({ file: 'nope.md' }, read, list)).toEqual({
    text: 'my-app/docs/ に nope.md は無い。あるのは: spec.md, setup.md',
    isError: true,
  })
})

test('ツールは my-app/docs/ のファイルを読んで節を返す', async ($, on) => {
  const paths: string[] = []
  on('fs.read', async (_, e) => {
    paths.push(e.path)

    return { value: DOC }
  })
  const r = await $.tool.call({ tool: 'mcp__trial-guard__docs_section', file: 'docs/spec.md', heading: 'パッケージ構成' })

  expect(r).toMatchObject({ result: '## パッケージ構成（`app/src/main/`）\n\n| a | b |' })
  expect(paths.length).toBe(1)
  expect(paths[0]?.endsWith('/my-app/docs/spec.md')).toBe(true)
  expect(paths[0]).not.toContain('..')
})
