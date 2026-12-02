import { existsSync, lstatSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { resolve } from 'node:path'
import {
  dayFormatter,
  normalizeProjectPaths,
  pairConversationMessages,
  readJsonlRecords,
  stripInjectedContext,
} from './core.mjs'

function conversationMatchesProjects(records, projects) {
  for (const record of records) {
    if (typeof record.cwd === 'string' && projects.some(project => record.cwd === project || record.cwd.startsWith(project + '/'))) {
      return true
    }
    if (typeof record.workspace === 'string' && projects.some(project => record.workspace === project || record.workspace.startsWith(project + '/'))) {
      return true
    }
    if (Array.isArray(record.tool_calls)) {
      const serialized = JSON.stringify(record.tool_calls)
      if (projects.some(project => serialized.includes(project))) return true
    }
    if (typeof record.content === 'string' && projects.some(project => record.content.includes(project))) {
      return true
    }
  }
  return false
}

export async function collectAntigravity(options) {
  const {
    projects = [],
    allowAllConversations = false,
    allowMissingProjects = false,
    date,
    timeZone,
    dataDir = resolve(homedir(), '.gemini/antigravity/brain'),
  } = options

  const authorizedProjects = projects.length
    ? normalizeProjectPaths(projects, { allowMissing: allowMissingProjects })
    : []
  if (!authorizedProjects.length && !allowAllConversations) {
    throw new Error('Antigravity 采集器需要指定授权的 projects，或显式设置 allowAllConversations: true。')
  }

  const formatter = dayFormatter(timeZone)
  const entries = []
  let incomplete = false

  if (existsSync(dataDir) && !lstatSync(dataDir).isSymbolicLink() && lstatSync(dataDir).isDirectory()) {
    for (const entry of readdirSync(dataDir, { withFileTypes: true })) {
      if (entry.isSymbolicLink() || !entry.isDirectory()) continue
      const logsDir = resolve(dataDir, entry.name, '.system_generated/logs')
      if (!existsSync(logsDir) || lstatSync(logsDir).isSymbolicLink()) continue
      const fullPath = resolve(logsDir, 'transcript_full.jsonl')
      const compactPath = resolve(logsDir, 'transcript.jsonl')
      const transcriptPath = existsSync(fullPath) ? fullPath : (existsSync(compactPath) ? compactPath : null)
      if (!transcriptPath || lstatSync(transcriptPath).isSymbolicLink()) continue

      const { records, malformed } = readJsonlRecords(transcriptPath)
      if (malformed > 0) incomplete = true
      if (authorizedProjects.length && !conversationMatchesProjects(records, authorizedProjects)) continue

      const messages = []
      for (const record of records) {
        if (record.source === 'USER_EXPLICIT' && record.type === 'USER_INPUT') {
          const text = stripInjectedContext(record.content || '')
          if (!text) continue
          messages.push({ role: 'user', text, timestamp: record.created_at })
        } else if (record.source === 'MODEL' && record.type === 'PLANNER_RESPONSE') {
          if (typeof record.content !== 'string' || !record.content.trim()) continue
          if (Array.isArray(record.truncated_fields) && record.truncated_fields.includes('content') && transcriptPath === compactPath) {
            incomplete = true
          }
          messages.push({ role: 'assistant', text: record.content.trim(), timestamp: record.created_at })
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
