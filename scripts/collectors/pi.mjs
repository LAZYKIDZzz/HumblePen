import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { resolve } from 'node:path'
import {
  dayFormatter,
  encodePiSessionDir,
  extractTextContent,
  listFilesSafe,
  matchesAuthorizedProject,
  normalizeProjectPaths,
  pairConversationMessages,
  readJsonlRecords,
} from './core.mjs'

function resolveActiveBranch(records) {
  const byId = new Map()
  let lastId = null
  for (const record of records) {
    if (typeof record.id === 'string' && record.id) {
      byId.set(record.id, record)
      if (record.type === 'message') lastId = record.id
    }
  }
  if (!lastId) return records
  const branch = []
  const visited = new Set()
  let cursor = lastId
  while (cursor && byId.has(cursor) && !visited.has(cursor)) {
    visited.add(cursor)
    const node = byId.get(cursor)
    branch.push(node)
    cursor = typeof node.parentId === 'string' ? node.parentId : null
  }
  branch.reverse()
  return branch.length ? branch : records
}

export async function collectPi(options) {
  const {
    projects,
    allowMissingProjects = false,
    date,
    timeZone,
    dataDir = resolve(homedir(), '.pi/agent/sessions'),
  } = options

  const authorizedProjects = normalizeProjectPaths(projects, { allowMissing: allowMissingProjects })
  const formatter = dayFormatter(timeZone)
  const entries = []
  let incomplete = false
  const visitedFiles = new Set()

  for (const project of authorizedProjects) {
    const dir = resolve(dataDir, encodePiSessionDir(project))
    if (!existsSync(dir)) continue
    for (const file of listFilesSafe(dir, name => name.endsWith('.jsonl'))) {
      if (visitedFiles.has(file)) continue
      visitedFiles.add(file)
      const { records, malformed } = readJsonlRecords(file)
      if (malformed > 0) incomplete = true
      const header = records.find(record => record.type === 'session')
      if (header?.cwd && !matchesAuthorizedProject(header.cwd, authorizedProjects)) {
        throw new Error('Pi 会话目录包含未授权项目的记录。')
      }
      const activeRecords = resolveActiveBranch(records)
      const messages = []
      for (const record of activeRecords) {
        if (record.type !== 'message' || !record.message) continue
        const role = record.message.role
        if (role !== 'user' && role !== 'assistant') continue
        const text = extractTextContent(record.message.content)
        if (!text) continue
        messages.push({
          role,
          text,
          timestamp: record.message.timestamp ?? record.timestamp,
        })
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
