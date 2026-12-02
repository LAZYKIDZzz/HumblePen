import { existsSync, lstatSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { resolve } from 'node:path'
import {
  dayFormatter,
  extractTextContent,
  listFilesSafe,
  matchesAuthorizedProject,
  normalizeProjectPaths,
  pairConversationMessages,
  readJsonlRecords,
} from './core.mjs'

function extractSessionCwd(records) {
  for (const record of records) {
    if (typeof record.cwd === 'string' && record.cwd.trim()) return record.cwd.trim()
    if (typeof record.header?.cwd === 'string' && record.header.cwd.trim()) return record.header.cwd.trim()
    if (typeof record.data?.cwd === 'string' && record.data.cwd.trim()) return record.data.cwd.trim()
  }
  return null
}

function parseDshEvents(records) {
  const messages = []
  let assistantBuffer = ''
  let assistantTimestamp = null

  const flushAssistant = () => {
    const text = assistantBuffer.trim()
    if (text) {
      messages.push({ role: 'assistant', text, timestamp: assistantTimestamp })
    }
    assistantBuffer = ''
    assistantTimestamp = null
  }

  for (const record of records) {
    const type = record.type ?? ''
    const role = record.role ?? record.message?.role ?? record.data?.role
    const timestamp = record.timestamp ?? record.createdAt ?? record.created_at ?? record.message?.timestamp

    if (type === 'user' || type === 'user/message' || type === 'input' || role === 'user') {
      flushAssistant()
      const text = extractTextContent(record.content ?? record.text ?? record.message?.content ?? record.data?.content)
      if (text) messages.push({ role: 'user', text, timestamp })
      continue
    }

    if (type === 'text' || type === 'text/delta') {
      const chunk = typeof record.text === 'string'
        ? record.text
        : (typeof record.delta === 'string' ? record.delta : extractTextContent(record.content ?? record.data?.text, { stripContext: false }))
      if (chunk) {
        assistantBuffer += chunk
        if (!assistantTimestamp) assistantTimestamp = timestamp
      }
      continue
    }

    if (type === 'assistant' || type === 'assistant/message' || role === 'assistant') {
      flushAssistant()
      const text = extractTextContent(record.content ?? record.text ?? record.message?.content ?? record.data?.content)
      if (text) messages.push({ role: 'assistant', text, timestamp })
      continue
    }

    if (type === 'tool/call' || type === 'tool/result' || type === 'turn/end') {
      flushAssistant()
    }
  }
  flushAssistant()
  return messages
}

export async function collectDeepSeekHarness(options) {
  const {
    projects = [],
    allowUnscoped = false,
    allowMissingProjects = false,
    date,
    timeZone,
    dataDir = resolve(homedir(), '.dsh/sessions'),
  } = options

  const authorizedProjects = projects.length
    ? normalizeProjectPaths(projects, { allowMissing: allowMissingProjects })
    : []
  if (!authorizedProjects.length && !allowUnscoped) {
    throw new Error('DeepSeek Harness 采集器需要指定授权的 projects，或显式设置 allowUnscoped: true。')
  }

  const formatter = dayFormatter(timeZone)
  const entries = []
  let incomplete = false

  if (existsSync(dataDir) && !lstatSync(dataDir).isSymbolicLink() && lstatSync(dataDir).isDirectory()) {
    const sessionDirs = []
    for (const entry of readdirSync(dataDir, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) continue
      const full = resolve(dataDir, entry.name)
      if (entry.isDirectory()) sessionDirs.push(full)
    }
    sessionDirs.push(dataDir)

    const visitedFiles = new Set()
    for (const dir of sessionDirs.sort()) {
      const jsonlFiles = listFilesSafe(dir, name => name.endsWith('.jsonl'))
      const zstdFiles = listFilesSafe(dir, name => name.endsWith('.jsonl.zstd'))
      if (zstdFiles.length > 0 && jsonlFiles.length === 0) {
        // Compressed archives require compression: 'none' or a command adapter using zstdcat.
        incomplete = true
      }
      for (const file of jsonlFiles) {
        if (visitedFiles.has(file)) continue
        visitedFiles.add(file)
        const { records, malformed } = readJsonlRecords(file)
        if (malformed > 0) incomplete = true
        const cwd = extractSessionCwd(records)
        if (authorizedProjects.length) {
          if (!cwd || !matchesAuthorizedProject(cwd, authorizedProjects)) continue
        }
        const messages = parseDshEvents(records)
        const paired = pairConversationMessages(messages, { formatter, date })
        if (paired.incomplete) incomplete = true
        entries.push(...paired.entries)
      }
    }
  }

  entries.sort((a, b) => a.askedAt.localeCompare(b.askedAt))
  return {
    date,
    timeZone,
    status: incomplete ? 'partial' : 'complete',
    entries,
  }
}
