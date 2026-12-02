import { execFile } from 'node:child_process'
import { existsSync, lstatSync, readdirSync } from 'node:fs'
import { isAbsolute, resolve } from 'node:path'
import { promisify } from 'node:util'
import {
  dayFormatter,
  extractTextContent,
  matchesAuthorizedProject,
  normalizeProjectPaths,
  pairConversationMessages,
  readJsonlRecords,
} from './core.mjs'

const execFileAsync = promisify(execFile)

function getByPath(object, dottedPath) {
  if (!dottedPath || !object || typeof object !== 'object') return undefined
  let current = object
  for (const segment of dottedPath.split('.')) {
    if (current == null || typeof current !== 'object') return undefined
    current = current[segment]
  }
  return current
}

function walkJsonlFiles(dir, matcher, results = []) {
  if (!existsSync(dir)) return results
  const info = lstatSync(dir)
  if (info.isSymbolicLink() || !info.isDirectory()) return results
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) continue
    const full = resolve(dir, entry.name)
    if (entry.isDirectory()) walkJsonlFiles(full, matcher, results)
    else if (entry.isFile() && matcher(entry.name)) results.push(full)
  }
  return results.sort()
}

export async function collectGenericJsonl(options) {
  const {
    dataDir,
    projects = [],
    allowUnscoped = false,
    date,
    timeZone,
    fileSuffix = '.jsonl',
    cwdField = 'cwd',
    roleField = 'role',
    contentField = 'content',
    timestampField = 'timestamp',
    userRoles = ['user'],
    assistantRoles = ['assistant', 'model'],
  } = options

  if (!dataDir || !isAbsolute(dataDir)) {
    throw new Error('generic jsonl 采集器需要指定绝对路径 dataDir。')
  }
  const authorizedProjects = projects.length
    ? normalizeProjectPaths(projects, { allowMissing: Boolean(options.allowMissingProjects) })
    : []
  if (!authorizedProjects.length && !allowUnscoped) {
    throw new Error('请指定授权的 projects，或显式声明 allowUnscoped: true。')
  }

  const formatter = dayFormatter(timeZone)
  const files = walkJsonlFiles(dataDir, name => name.endsWith(fileSuffix))
  const entries = []
  let incomplete = false
  const userSet = new Set(userRoles)
  const assistantSet = new Set(assistantRoles)

  for (const file of files) {
    const { records, malformed } = readJsonlRecords(file)
    if (malformed > 0) incomplete = true
    const sessionCwd = records.map(record => getByPath(record, cwdField)).find(val => typeof val === 'string' && val.trim())
    if (authorizedProjects.length) {
      if (!sessionCwd || !matchesAuthorizedProject(sessionCwd, authorizedProjects)) continue
    }
    const messages = []
    for (const record of records) {
      const role = getByPath(record, roleField)
      const content = extractTextContent(getByPath(record, contentField))
      if (!content) continue
      if (userSet.has(role)) {
        messages.push({ role: 'user', text: content, timestamp: getByPath(record, timestampField) })
      } else if (assistantSet.has(role)) {
        messages.push({ role: 'assistant', text: content, timestamp: getByPath(record, timestampField) })
      }
    }
    const paired = pairConversationMessages(messages, { formatter, date })
    if (paired.incomplete) incomplete = true
    entries.push(...paired.entries)
  }

  entries.sort((a, b) => a.askedAt.localeCompare(b.askedAt))
  return {
    date,
    timeZone,
    status: incomplete ? 'partial' : 'complete',
    entries,
  }
}

export async function collectCommand(options) {
  const { command, args = [], date, timeZone, timeoutMs = 30_000 } = options
  if (typeof command !== 'string' || !command.trim() || !Array.isArray(args)) {
    throw new Error('command 采集器需要指定 command 字符串和 args 数组。')
  }
  const env = {
    ...process.env,
    HUMBLEPEN_DATE: date,
    HUMBLEPEN_TIMEZONE: timeZone,
  }
  const { stdout } = await execFileAsync(command, args, {
    env,
    timeout: timeoutMs,
    maxBuffer: 16 * 1024 * 1024,
  })
  let parsed
  try {
    parsed = JSON.parse(stdout)
  } catch {
    throw new Error('外部采集命令没有输出有效的 JSON。')
  }
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.entries)) {
    throw new Error('外部采集命令输出必须包含 entries 数组。')
  }
  const entries = parsed.entries.map(item => {
    if (!item || typeof item.askedAt !== 'string' || typeof item.question !== 'string') {
      throw new Error('外部采集命令输出的问答条目缺少 askedAt 或 question。')
    }
    return {
      askedAt: item.askedAt,
      question: item.question.trim(),
      answer: typeof item.answer === 'string' && item.answer.trim() ? item.answer.trim() : null,
    }
  }).filter(item => item.question)

  const status = parsed.status === 'complete' ? 'complete' : 'partial'
  return { date, timeZone, status, entries }
}
