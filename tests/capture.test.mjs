import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { captureEntries, importQAFile, parseMarkdownQA } from '../scripts/capture.mjs'

test('parseMarkdownQA extracts Chinese and English Q&A pairs', () => {
  const md = [
    '问题：如何查看当前监听端口？',
    '答案：使用 `ss -tulpn`。',
    '',
    'Q: How to print JSON with jq?',
    'A: Run `jq . /path/to/file.json`.',
  ].join('\n')
  const entries = parseMarkdownQA(md, '2026-01-02T01:00:00.000Z')
  assert.equal(entries.length, 2)
  assert.equal(entries[0].question, '如何查看当前监听端口？')
  assert.equal(entries[0].answer, '使用 `ss -tulpn`。')
  assert.equal(entries[1].question, 'How to print JSON with jq?')
})

test('importQAFile handles ChatGPT conversations.json exports and filters by local date', t => {
  const root = mkdtempSync(join(tmpdir(), 'humblepen-capture-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const file = join(root, 'conversations.json')
  writeFileSync(file, JSON.stringify([{
    id: 'c1',
    create_time: Date.parse('2026-01-02T02:00:00Z') / 1000,
    mapping: {
      n1: { message: { author: { role: 'user' }, create_time: Date.parse('2026-01-02T02:00:00Z') / 1000, content: { parts: ['What does curl -fsSL do?'] } } },
      n2: { message: { author: { role: 'assistant' }, create_time: Date.parse('2026-01-02T02:00:05Z') / 1000, content: { parts: ['Fail on HTTP errors, stay silent, show errors, follow redirects.'] } } },
    },
  }]))
  const imported = importQAFile(file, { date: '2026-01-02', timeZone: 'Asia/Shanghai' })
  assert.equal(imported.status, 'complete')
  assert.equal(imported.entries.length, 1)
  assert.match(imported.entries[0].answer, /follow redirects/)
})

test('captureEntries appends and deduplicates into .private/inbox/YYYY-MM-DD.json', t => {
  const root = mkdtempSync(join(tmpdir(), 'humblepen-capture-inbox-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  captureEntries(root, {
    date: '2026-01-02',
    timeZone: 'Asia/Shanghai',
    entries: [{ askedAt: '2026-01-02T01:00:00.000Z', question: 'Q1', answer: 'A1' }],
  })
  const second = captureEntries(root, {
    date: '2026-01-02',
    timeZone: 'Asia/Shanghai',
    entries: [
      { askedAt: '2026-01-02T01:00:00.000Z', question: 'Q1', answer: 'A1' },
      { askedAt: '2026-01-02T02:00:00.000Z', question: 'Q2', answer: 'A2' },
    ],
  })
  assert.equal(second.snapshot.entries.length, 2)
  const saved = JSON.parse(readFileSync(second.output, 'utf8'))
  assert.equal(saved.entries.length, 2)
})
