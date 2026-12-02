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

function isPureToolResult(content) {
  return Array.isArray(content) && content.length > 0 && content.every(block => block?.type === 'tool_result')
}

export async function collectClaudeCode(options) {
  const {
    projects,
    date,
    timeZone,
    dataDir = resolve(homedir(), '.claude/projects'),
    allowMissingProjects = false,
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
          throw new Error('Claude Code 会话目录包含未授权项目的记录。')
        }
        const messages = []
        for (const record of records) {
          if (record.isMeta) continue
          const role = record.type === 'user' || record.message?.role === 'user'
            ? 'user'
            : (record.type === 'assistant' || record.message?.role === 'assistant' ? 'assistant' : null)
          if (!role) continue
          const rawContent = record.message?.content ?? record.content
          if (role === 'user' && isPureToolResult(rawContent)) continue
          const text = extractTextContent(rawContent)
          if (!text) continue
          messages.push({ role, text, timestamp: record.timestamp ?? record.message?.timestamp })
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
