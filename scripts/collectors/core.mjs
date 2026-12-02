import { createHash, randomUUID } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { isAbsolute, resolve } from 'node:path'

const utcDayFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'UTC',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

export function dayFormatter(timeZone) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
}

export function previousDay(day) {
  const date = new Date(day + 'T00:00:00Z')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(+date) || utcDayFormatter.format(date) !== day) {
    throw new Error('请使用有效的 YYYY-MM-DD 日期。')
  }
  date.setUTCDate(date.getUTCDate() - 1)
  return utcDayFormatter.format(date)
}

export function resolveTargetDate({ date, timeZone, allowToday = false, now = new Date() }) {
  if (!timeZone || typeof timeZone !== 'string') {
    throw new Error('请显式指定 IANA 时区（例如 Asia/Shanghai）。')
  }
  const formatter = dayFormatter(timeZone)
  const today = formatter.format(now)
  const target = date ?? previousDay(today)
  previousDay(target)
  if (!allowToday && target >= today) {
    throw new Error('采集日期必须已经结束。')
  }
  if (allowToday && target > today) {
    throw new Error('采集日期不能晚于当前日期。')
  }
  return { date: target, today, formatter }
}

export function parseTimestamp(value) {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
    const ms = value > 1e12 ? value : value * 1000
    const date = new Date(ms)
    return Number.isFinite(+date) ? date : null
  }
  if (typeof value === 'string' && value.trim()) {
    const numeric = Number(value)
    if (Number.isFinite(numeric) && /^\d+(\.\d+)?$/.test(value.trim())) {
      return parseTimestamp(numeric)
    }
    const date = new Date(value)
    return Number.isFinite(+date) ? date : null
  }
  return null
}

export function dayFromTimestamp(formatter, value) {
  const date = parseTimestamp(value)
  if (!date) return null
  return {
    day: formatter.format(date),
    iso: date.toISOString(),
  }
}

export function normalizeProjectPaths(projects, { allowMissing = false } = {}) {
  if (!Array.isArray(projects) || !projects.length) {
    throw new Error('请显式指定至少一个经过授权的项目绝对路径。')
  }
  const normalized = new Set()
  for (const rawPath of projects) {
    if (typeof rawPath !== 'string' || !isAbsolute(rawPath)) {
      throw new Error('项目路径必须是绝对路径。')
    }
    if (allowMissing) {
      normalized.add(resolve(rawPath))
      continue
    }
    const directory = realpathSync(rawPath)
    if (!lstatSync(directory).isDirectory()) {
      throw new Error('读取范围必须是项目目录。')
    }
    normalized.add(directory)
  }
  return [...normalized]
}

export function matchesAuthorizedProject(cwd, projects) {
  if (typeof cwd !== 'string' || !cwd.trim()) return false
  const cleaned = resolve(cwd.trim())
  for (const project of projects) {
    if (cleaned === project) return true
    try {
      if (realpathSync(cleaned) === project) return true
    } catch {
      // Directory may have been moved or removed after the session was recorded.
    }
  }
  return false
}

export function encodeSlugPath(path) {
  return path.replace(/[^a-zA-Z0-9]/g, '-')
}

export function encodePiSessionDir(path) {
  const stripped = path.replace(/^[/\\]+/, '')
  return `--${stripped.replace(/[/\\:]/g, '-')}--`
}

export function hashProjectPath(path) {
  return createHash('sha256').update(path).digest('hex')
}

export function ensurePrivateDirectory(path) {
  try {
    mkdirSync(path, { mode: 0o700 })
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
  }
  const info = lstatSync(path)
  if (!info.isDirectory() || (info.mode & 0o077)) {
    throw new Error('私有目录必须是普通目录，权限为 700。')
  }
}

export function writeInboxSnapshot(root, snapshot) {
  const local = resolve(root, '.private')
  const inbox = resolve(local, 'inbox')
  ensurePrivateDirectory(local)
  ensurePrivateDirectory(inbox)
  const output = resolve(inbox, snapshot.date + '.json')
  const temporary = resolve(inbox, randomUUID() + '.tmp')
  try {
    writeFileSync(temporary, JSON.stringify(snapshot, null, 2) + '\n', { flag: 'wx', mode: 0o600 })
    renameSync(temporary, output)
  } finally {
    rmSync(temporary, { force: true })
  }
  return output
}

export function readInboxSnapshot(root, date) {
  const file = resolve(root, '.private/inbox', date + '.json')
  if (!existsSync(file)) return null
  const info = lstatSync(file)
  if (!info.isFile() || (info.mode & 0o077)) {
    throw new Error('既有快照文件必须是普通文件且仅属主可读（chmod 600）。')
  }
  const parsed = JSON.parse(readFileSync(file, 'utf8'))
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.entries)) {
    throw new Error('既有快照 JSON 结构无效。')
  }
  return parsed
}

export function loadSourcesConfig(root, configPath = resolve(root, '.private/sources.json')) {
  if (!existsSync(configPath)) {
    throw new Error('未找到采集配置文件 .private/sources.json。请参考 examples/sources.example.json 创建，或使用 CLI 参数运行。')
  }
  const info = lstatSync(configPath)
  if (!info.isFile()) {
    throw new Error('采集配置文件必须是普通文件。')
  }
  if (info.mode & 0o077) {
    throw new Error('采集配置文件权限过宽，请设为仅属主可读（chmod 600）。')
  }
  let parsed
  try {
    parsed = JSON.parse(readFileSync(configPath, 'utf8'))
  } catch {
    throw new Error('采集配置文件 JSON 格式错误。')
  }
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.sources) || !parsed.sources.length) {
    throw new Error('采集配置文件必须包含非空的 sources 数组。')
  }
  return parsed
}

export function stripInjectedContext(text) {
  if (typeof text !== 'string') return ''
  let cleaned = text.replace(/<system-reminder\b[^>]*>[\s\S]*?<\/system-reminder>/gi, '')
  cleaned = cleaned.replace(/<ADDITIONAL_METADATA>[\s\S]*?<\/ADDITIONAL_METADATA>/gi, '')
  cleaned = cleaned.replace(/<USER_SETTINGS_CHANGE>[\s\S]*?<\/USER_SETTINGS_CHANGE>/gi, '')
  const userRequest = cleaned.match(/<USER_REQUEST>([\s\S]*?)<\/USER_REQUEST>/i)
  if (userRequest) cleaned = userRequest[1]
  return cleaned.trim()
}

export function extractTextContent(content, { stripContext = true } = {}) {
  let text = ''
  if (typeof content === 'string') {
    text = content
  } else if (Array.isArray(content)) {
    const parts = []
    for (const block of content) {
      if (typeof block === 'string') {
        parts.push(block)
      } else if (block && typeof block === 'object') {
        if (block.type === 'text' && typeof block.text === 'string') {
          parts.push(block.text)
        } else if (block.type === 'input_text' && typeof block.text === 'string') {
          parts.push(block.text)
        } else if (!block.type && typeof block.text === 'string') {
          parts.push(block.text)
        }
      }
    }
    text = parts.join('\n')
  } else if (content && typeof content === 'object' && typeof content.text === 'string') {
    text = content.text
  }
  return stripContext ? stripInjectedContext(text) : text.trim()
}

export function readJsonlRecords(filePath) {
  const source = readFileSync(filePath, 'utf8')
  const records = []
  let malformed = 0
  for (const rawLine of source.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line) continue
    try {
      const parsed = JSON.parse(line)
      if (parsed && typeof parsed === 'object') records.push(parsed)
      else malformed += 1
    } catch {
      malformed += 1
    }
  }
  return { records, malformed }
}

export function listFilesSafe(directory, predicate = () => true) {
  if (!existsSync(directory)) return []
  const info = lstatSync(directory)
  if (info.isSymbolicLink() || !info.isDirectory()) return []
  const files = []
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) continue
    const fullPath = resolve(directory, entry.name)
    if (entry.isFile() && predicate(entry.name, fullPath)) {
      files.push(fullPath)
    }
  }
  return files.sort()
}

export function pairConversationMessages(messages, { formatter, date }) {
  const entries = []
  let incomplete = false
  let pending = null

  const flushPending = () => {
    if (!pending) return
    if (pending.day === date) {
      if (!pending.answer) incomplete = true
      entries.push({
        askedAt: pending.askedAt,
        question: pending.question,
        answer: pending.answer || null,
      })
    }
    pending = null
  }

  for (const message of messages) {
    if (message.role === 'user') {
      flushPending()
      const text = (message.text || '').trim()
      if (!text) continue
      const stamp = dayFromTimestamp(formatter, message.timestamp)
      if (!stamp) {
        incomplete = true
        continue
      }
      pending = {
        day: stamp.day,
        askedAt: stamp.iso,
        question: text,
        answer: null,
      }
    } else if (message.role === 'assistant') {
      const text = (message.text || '').trim()
      if (!pending || !text) continue
      pending.answer = text
    }
  }
  flushPending()
  return { entries, incomplete }
}

export function mergeSnapshots(results, { date, timeZone }) {
  const deduped = new Map()
  let incomplete = false
  const sources = []

  for (const result of results) {
    if (result.status !== 'complete') incomplete = true
    if (result.source) {
      sources.push({
        name: result.source.name,
        type: result.source.type,
        status: result.status,
        count: result.entries.length,
      })
    }
    for (const entry of result.entries) {
      const key = `${entry.askedAt}\0${entry.question}\0${entry.answer ?? ''}`
      if (!deduped.has(key)) {
        deduped.set(key, {
          askedAt: entry.askedAt,
          question: entry.question,
          answer: entry.answer ?? null,
        })
      }
    }
  }

  const entries = [...deduped.values()].sort((a, b) => a.askedAt.localeCompare(b.askedAt))
  const snapshot = {
    date,
    timeZone,
    status: incomplete ? 'partial' : 'complete',
    entries,
  }
  if (sources.length) snapshot.sources = sources
  return snapshot
}
