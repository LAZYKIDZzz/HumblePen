import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { resolve } from 'node:path'
import {
  dayFormatter,
  extractTextContent,
  hashProjectPath,
  listFilesSafe,
  matchesAuthorizedProject,
  normalizeProjectPaths,
  pairConversationMessages,
  readJsonlRecords,
} from './core.mjs'

function extractGeminiMessages(records) {
  const messages = []
  for (const record of records) {
    const type = record.type ?? record.role
    if (type === 'user') {
      const text = extractTextContent(record.message ?? record.content ?? record.text)
      if (text) messages.push({ role: 'user', text, timestamp: record.timestamp ?? record.createdAt })
    } else if (type === 'gemini' || type === 'model' || type === 'assistant') {
      const text = extractTextContent(record.message ?? record.content ?? record.text)
      if (text) messages.push({ role: 'assistant', text, timestamp: record.timestamp ?? record.createdAt })
    }
  }
  return messages
}

function findAuthorizedGeminiProjectDirs(dataDir, authorizedProjects) {
  if (!existsSync(dataDir) || lstatSync(dataDir).isSymbolicLink() || !lstatSync(dataDir).isDirectory()) return []
  const expectedHashes = new Set(authorizedProjects.map(hashProjectPath))
  const matchedDirs = []

  for (const entry of readdirSync(dataDir, { withFileTypes: true })) {
    if (entry.isSymbolicLink() || !entry.isDirectory()) continue
    const projectDir = resolve(dataDir, entry.name)
    if (expectedHashes.has(entry.name)) {
      matchedDirs.push(projectDir)
      continue
    }
    const marker = resolve(projectDir, '.project_root')
    if (existsSync(marker) && !lstatSync(marker).isSymbolicLink() && lstatSync(marker).isFile()) {
      const rootPath = readFileSync(marker, 'utf8').trim()
      if (matchesAuthorizedProject(rootPath, authorizedProjects)) {
        matchedDirs.push(projectDir)
      }
    }
  }
  return matchedDirs.sort()
}

export async function collectGemini(options) {
  const {
    projects,
    allowMissingProjects = false,
    date,
    timeZone,
    dataDir = resolve(homedir(), '.gemini/tmp'),
  } = options

  const authorizedProjects = normalizeProjectPaths(projects, { allowMissing: allowMissingProjects })
  const formatter = dayFormatter(timeZone)
  const entries = []
  let incomplete = false

  for (const projectDir of findAuthorizedGeminiProjectDirs(dataDir, authorizedProjects)) {
    const chatsDir = resolve(projectDir, 'chats')
    for (const file of listFilesSafe(chatsDir, name => name.endsWith('.json') || name.endsWith('.jsonl'))) {
      let messages = []
      if (file.endsWith('.jsonl')) {
        const { records, malformed } = readJsonlRecords(file)
        if (malformed > 0) incomplete = true
        messages = extractGeminiMessages(records)
      } else {
        try {
          const parsed = JSON.parse(readFileSync(file, 'utf8'))
          if (Array.isArray(parsed?.messages)) {
            messages = extractGeminiMessages(parsed.messages)
          } else {
            incomplete = true
          }
        } catch {
          incomplete = true
        }
      }
      const paired = pairConversationMessages(messages, { formatter, date })
      if (paired.incomplete) incomplete = true
      entries.push(...paired.entries)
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
