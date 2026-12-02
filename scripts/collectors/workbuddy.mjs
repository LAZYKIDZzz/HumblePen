import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { resolve } from 'node:path'
import {
  dayFormatter,
  encodeSlugPath,
  extractTextContent,
  listFilesSafe,
  matchesAuthorizedProject,
  normalizeProjectPaths,
  pairConversationMessages,
  readJsonlRecords,
} from './core.mjs'

export async function collectWorkBuddy(options) {
  const {
    projects,
    allowMissingProjects = false,
    date,
    timeZone,
    dataDir = resolve(homedir(), '.workbuddy/projects'),
  } = options

  const authorizedProjects = normalizeProjectPaths(projects, { allowMissing: allowMissingProjects })
  const formatter = dayFormatter(timeZone)
  const entries = []
  let incomplete = false
  const visitedFiles = new Set()

  for (const project of authorizedProjects) {
    const slug = encodeSlugPath(project)
    const candidates = [resolve(dataDir, slug)]
    if (slug.startsWith('-')) candidates.push(resolve(dataDir, slug.slice(1)))
    for (const dir of candidates) {
      if (!existsSync(dir)) continue
      for (const file of listFilesSafe(dir, name => name.endsWith('.jsonl'))) {
        if (visitedFiles.has(file)) continue
        visitedFiles.add(file)
        const { records, malformed } = readJsonlRecords(file)
        if (malformed > 0) incomplete = true
        const sessionCwd = records.find(record => typeof record.cwd === 'string' && record.cwd.trim())?.cwd
        if (sessionCwd && !matchesAuthorizedProject(sessionCwd, authorizedProjects)) {
          throw new Error('WorkBuddy 会话目录包含未授权项目的记录。')
        }
        const messages = []
        for (const record of records) {
          if (record.type === 'ai-title' || record.isMeta) continue
          const role = record.message?.role ?? record.role ?? (record.type === 'user' || record.type === 'assistant' ? record.type : null)
          if (role !== 'user' && role !== 'assistant') continue
          const rawContent = record.message?.content ?? record.content
          if (role === 'user' && Array.isArray(rawContent) && rawContent.length > 0 && rawContent.every(block => block?.type === 'tool_result')) {
            continue
          }
          const text = extractTextContent(rawContent, { stripContext: true })
          if (!text) continue
          messages.push({
            role,
            text,
            timestamp: record.timestamp ?? record.createdAt ?? record.message?.timestamp,
          })
        }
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
