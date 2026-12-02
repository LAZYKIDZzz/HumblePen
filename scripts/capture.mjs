import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import {
  dayFormatter,
  dayFromTimestamp,
  extractTextContent,
  mergeSnapshots,
  pairConversationMessages,
  readInboxSnapshot,
  resolveTargetDate,
  writeInboxSnapshot,
} from './collectors/core.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))

export function parseMarkdownQA(markdown, defaultAskedAt) {
  const entries = []
  const text = markdown.replace(/\r\n/g, '\n').trim()
  if (!text) return entries

  const qaPattern = /^(?:\*{0,2}(?:Q|Question|问|问题)\s*[:：]\*{0,2})\s*(.+)$/gim
  const answerPattern = /^(?:\*{0,2}(?:A|Answer|答|答案)\s*[:：]\*{0,2})\s*(.*)$/i

  const lines = text.split('\n')
  let current = null
  let mode = null

  const flush = () => {
    if (!current) return
    const question = current.question.join('\n').trim()
    const answer = current.answer.join('\n').trim()
    if (question) {
      entries.push({
        askedAt: defaultAskedAt,
        question,
        answer: answer || null,
      })
    }
    current = null
    mode = null
  }

  for (const line of lines) {
    qaPattern.lastIndex = 0
    const qMatch = qaPattern.exec(line)
    if (qMatch) {
      flush()
      current = { question: [qMatch[1]], answer: [] }
      mode = 'question'
      continue
    }
    const aMatch = answerPattern.exec(line)
    if (aMatch && current) {
      mode = 'answer'
      if (aMatch[1]) current.answer.push(aMatch[1])
      continue
    }
    if (current && mode) {
      current[mode].push(line)
    }
  }
  flush()
  return entries
}

function parseChatGptExport(conversations, { formatter, date }) {
  const entries = []
  let incomplete = false
  for (const conv of conversations) {
    if (!conv || typeof conv.mapping !== 'object') continue
    const nodes = Object.values(conv.mapping)
      .filter(node => node?.message?.author?.role && node.message.content)
      .sort((a, b) => (a.message.create_time || 0) - (b.message.create_time || 0))
    const messages = []
    for (const node of nodes) {
      const role = node.message.author.role
      if (role !== 'user' && role !== 'assistant') continue
      const parts = node.message.content?.parts
      const text = Array.isArray(parts)
        ? parts.filter(part => typeof part === 'string').join('\n').trim()
        : extractTextContent(node.message.content)
      if (!text) continue
      const ts = node.message.create_time ?? conv.create_time ?? conv.update_time
      messages.push({ role, text, timestamp: ts })
    }
    const paired = pairConversationMessages(messages, { formatter, date })
    if (paired.incomplete) incomplete = true
    entries.push(...paired.entries)
  }
  return { entries, status: incomplete ? 'partial' : 'complete' }
}

export function importQAFile(filePath, { date, timeZone, now = new Date() }) {
  if (!existsSync(filePath)) {
    throw new Error('导入文件不存在：' + filePath)
  }
  const raw = readFileSync(filePath, 'utf8')
  const formatter = dayFormatter(timeZone)
  const fallbackAskedAt = now.toISOString()

  if (filePath.endsWith('.md') || filePath.endsWith('.markdown') || filePath.endsWith('.txt')) {
    const entries = parseMarkdownQA(raw, fallbackAskedAt)
    return { date, timeZone, status: 'complete', entries }
  }

  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch {
    throw new Error('导入文件不是有效的 JSON 或 Markdown。')
  }

  if (Array.isArray(parsed) && parsed.some(item => item && typeof item.mapping === 'object')) {
    const result = parseChatGptExport(parsed, { formatter, date })
    return { date, timeZone, ...result }
  }

  const list = Array.isArray(parsed)
    ? parsed
    : (Array.isArray(parsed?.entries) ? parsed.entries : null)
  if (!list) {
    throw new Error('不支持的 JSON 导入结构。请提供包含 entries 的对象、问答数组或 ChatGPT conversations.json。')
  }

  const entries = []
  let incomplete = parsed?.status === 'partial'
  for (const item of list) {
    if (!item || typeof item.question !== 'string' || !item.question.trim()) continue
    const askedAt = item.askedAt ? (dayFromTimestamp(formatter, item.askedAt)?.iso ?? fallbackAskedAt) : fallbackAskedAt
    const answer = typeof item.answer === 'string' && item.answer.trim() ? item.answer.trim() : null
    if (!answer) incomplete = true
    entries.push({ askedAt, question: item.question.trim(), answer })
  }
  return { date, timeZone, status: incomplete ? 'partial' : 'complete', entries }
}

export function captureEntries(targetRoot, { date, timeZone, entries, sourceName = 'manual-capture', status = 'complete' }) {
  const existing = readInboxSnapshot(targetRoot, date)
  const inputs = []
  if (existing) {
    inputs.push({
      status: existing.status || 'complete',
      entries: existing.entries,
    })
  }
  inputs.push({
    status,
    entries,
    source: { name: sourceName, type: 'capture' },
  })
  const merged = mergeSnapshots(inputs, { date, timeZone })
  const output = writeInboxSnapshot(targetRoot, merged)
  return { snapshot: merged, output }
}

function defaultTimeZone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
}

function main() {
  const { values } = parseArgs({
    options: {
      question: { type: 'string', short: 'q' },
      answer: { type: 'string', short: 'a' },
      from: { type: 'string' },
      date: { type: 'string' },
      timezone: { type: 'string' },
      'dry-run': { type: 'boolean', default: false },
      help: { type: 'boolean', default: false },
    },
  })

  if (values.help) {
    console.log([
      'Usage / 用法:',
      '  npm run capture -- -q "问题内容" -a "答案内容" [--date YYYY-MM-DD] [--timezone Asia/Shanghai]',
      '  npm run capture -- --from /path/to/qa.md|qa.json|conversations.json [--date YYYY-MM-DD] [--timezone Asia/Shanghai]',
    ].join('\n'))
    return
  }

  const timeZone = values.timezone || defaultTimeZone()
  const now = new Date()
  const { date } = resolveTargetDate({
    date: values.date ?? dayFormatter(timeZone).format(now),
    timeZone,
    allowToday: true,
    now,
  })

  let imported
  if (values.from) {
    imported = importQAFile(resolve(values.from), { date, timeZone, now })
  } else if (values.question?.trim()) {
    imported = {
      date,
      timeZone,
      status: values.answer?.trim() ? 'complete' : 'partial',
      entries: [{
        askedAt: now.toISOString(),
        question: values.question.trim(),
        answer: values.answer?.trim() || null,
      }],
    }
  } else {
    throw new Error('请通过 --question/-q 提供问题，或通过 --from 指定要导入的 Markdown/JSON 文件。')
  }

  if (values['dry-run']) {
    console.log(`Capture dry-run / 试跑: status=${imported.status}, entries=${imported.entries.length}, date=${date}`)
    return
  }

  const { snapshot } = captureEntries(root, {
    date,
    timeZone,
    entries: imported.entries,
    status: imported.status,
    sourceName: values.from ? 'import' : 'capture',
  })
  console.log(`Captured / 已写入: status=${snapshot.status}, total entries / 总问答=${snapshot.entries.length}, .private/inbox/${date}.json`)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main()
  } catch (error) {
    console.error('Capture failed / 记录失败: ' + error.message)
    process.exitCode = 1
  }
}
