import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs'
import { posix, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { contentLocales, contentLocation, readLibrary } from './content.mjs'
import { extractMarkdownLinks } from './markdown-policy.mjs'
import { readSiteSources } from './site-policy.mjs'

const protectedPathPrefixes = ['/users', '/home', '/srv', '/root']

export function normalizeRedactionRules(raw = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('私有脱敏规则必须是 JSON 对象。')
  }
  const forbiddenLiterals = []
  if (raw.forbiddenLiterals !== undefined) {
    if (!Array.isArray(raw.forbiddenLiterals) || raw.forbiddenLiterals.some(item => typeof item !== 'string' || !item.trim())) {
      throw new Error('forbiddenLiterals 必须是非空字符串数组。')
    }
    forbiddenLiterals.push(...raw.forbiddenLiterals.map(item => item.trim()))
  }
  const forbiddenPatterns = []
  if (raw.forbiddenPatterns !== undefined) {
    if (!Array.isArray(raw.forbiddenPatterns) || raw.forbiddenPatterns.some(item => typeof item !== 'string' || !item.trim())) {
      throw new Error('forbiddenPatterns 必须是非空正则字符串数组。')
    }
    for (const pattern of raw.forbiddenPatterns) {
      try {
        forbiddenPatterns.push(new RegExp(pattern, 'iu'))
      } catch {
        throw new Error('私有脱敏规则包含无效的正则表达式。')
      }
    }
  }
  const allowedPaths = []
  if (raw.allowedPaths !== undefined) {
    if (!Array.isArray(raw.allowedPaths) || raw.allowedPaths.some(item => typeof item !== 'string' || !item.startsWith('/') || item === '/' || /\s/.test(item))) {
      throw new Error('allowedPaths 必须是以 / 开头且不含空白的具体路径数组。')
    }
    for (const prefix of raw.allowedPaths) {
      const lowered = prefix.toLowerCase()
      if (protectedPathPrefixes.some(blocked => lowered === blocked || lowered.startsWith(blocked + '/'))) {
        throw new Error('allowedPaths 不能放行受保护的系统或用户目录前缀。')
      }
      allowedPaths.push(prefix)
    }
  }
  return { forbiddenLiterals, forbiddenPatterns, allowedPaths }
}

export function loadPrivateRedactionRules(root = process.cwd()) {
  const rulesPath = resolve(root, '.private/redact-rules.json')
  if (!existsSync(rulesPath)) return normalizeRedactionRules()
  const info = lstatSync(rulesPath)
  if (!info.isFile()) {
    throw new Error('私有脱敏规则必须是普通文件。')
  }
  if (info.mode & 0o077) {
    throw new Error('私有脱敏规则文件权限过宽，请设为仅属主可读（chmod 600）。')
  }
  let parsed
  try {
    parsed = JSON.parse(readFileSync(rulesPath, 'utf8'))
  } catch {
    throw new Error('私有脱敏规则 JSON 格式错误。')
  }
  return normalizeRedactionRules(parsed)
}

export function checkPrivacy(text, file, rulesOptions = {}) {
  const custom = rulesOptions.forbiddenPatterns?.every(item => item instanceof RegExp)
    ? { forbiddenLiterals: rulesOptions.forbiddenLiterals || [], forbiddenPatterns: rulesOptions.forbiddenPatterns || [], allowedPaths: rulesOptions.allowedPaths || [] }
    : normalizeRedactionRules(rulesOptions)
  const rules = [
    ['真实用户目录', 'Actual user directory', /\/(?:Users|home)\/[\w.-]+|(?<![a-z])[a-z]:[\\/]/i],
    ['私人聊天链接', 'Private chat link', /codex:\/\/|chatgpt\.com\/c\//i],
    ['疑似凭据', 'Potential credential', /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|\b(?:github_pat_|gh[pousr]_|sk-(?:proj-)?)\w{12,}/],
    ['内部主机', 'Internal hostname', /\b[\w.-]+\.(?:internal|corp|lan|local)\b/i],
    ['非示例邮箱', 'Email address outside the example domains', /\b[\w.+-]+@(?!example\.(?:com|org|net)\b)[\w.-]+\.[a-z]{2,}\b/i],
    ['真实 home 路径', 'Actual home directory path', /(?<!\w)~\/(?!example(?:\/|\b)|path\/to\/)/],
  ]
  const english = contentLocation(file).locale === 'en'
  for (const [name, label, pattern] of rules) {
    const match = pattern.exec(text)
    if (match) {
      const line = text.slice(0, match.index).split('\n').length
      const message = english ? label + '. Redact it before publishing.' : name + '，请脱敏后发布。'
      throw new Error(file + ':' + line + ': ' + message)
    }
  }
  for (const match of text.matchAll(/(?<![\w.])(?:\d{1,3}\.){3}\d{1,3}(?![\w.])/g)) {
    const octets = match[0].split('.').map(Number)
    if (octets.some(n => n > 255)) continue
    if (octets[0] === 127 || ['192.0.2', '198.51.100', '203.0.113'].includes(octets.slice(0, 3).join('.'))) continue
    throw new Error(file + ': ' + (english ? 'IP address outside the documentation ranges.' : '非文档示例 IP，请脱敏后发布。'))
  }
  for (const match of text.matchAll(/(?<![\w:/.*?])\/(?:[\w.<>-]+\/)*[\w.<>-]+/g)) {
    if (match[0].startsWith('/path/to/') || match[0].startsWith('/example/')) continue
    if (custom.allowedPaths.some(prefix => match[0] === prefix || (prefix.endsWith('/') && match[0].startsWith(prefix)))) continue
    const prefix = text.slice(Math.max(0, match.index - 100), match.index)
    if (/https?:\/\/[^\s]*$/.test(prefix)) continue
    throw new Error(file + ': ' + (english ? 'Replace the absolute path with an example path.' : '绝对目录应替换为示例路径。'))
  }
  if (custom.forbiddenLiterals.length) {
    const lowered = text.toLowerCase()
    for (const literal of custom.forbiddenLiterals) {
      const index = lowered.indexOf(literal.toLowerCase())
      if (index !== -1) {
        const line = text.slice(0, index).split('\n').length
        const message = english ? 'Matched a private redaction term. Redact it before publishing.' : '命中私有脱敏词表，请脱敏后发布。'
        throw new Error(file + ':' + line + ': ' + message)
      }
    }
  }
  for (const pattern of custom.forbiddenPatterns) {
    const match = pattern.exec(text)
    if (match) {
      const line = text.slice(0, match.index).split('\n').length
      const message = english ? 'Matched a private redaction rule. Redact it before publishing.' : '命中私有脱敏规则，请脱敏后发布。'
      throw new Error(file + ':' + line + ': ' + message)
    }
  }
}

function markdownFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const file = resolve(directory, entry.name)
    if (entry.isSymbolicLink()) throw new Error('内容目录不能包含符号链接。')
    return entry.isDirectory() ? markdownFiles(file) : entry.name.endsWith('.md') ? [file] : []
  })
}

function resolveInternalTargetCandidates(decoded, file) {
  let normalized
  if (decoded.startsWith('/')) {
    let depth = 0
    for (const segment of decoded.split('/')) {
      if (!segment || segment === '.') continue
      if (segment === '..') {
        depth -= 1
        if (depth < 0) return null
      } else {
        depth += 1
      }
    }
    normalized = posix.normalize(decoded).replace(/^\/+/, '')
  } else {
    const directory = posix.dirname(file)
    normalized = posix.normalize(directory === '.' ? decoded : `${directory}/${decoded}`)
    if (normalized === '..' || normalized.startsWith('../')) return null
  }
  if (!normalized || normalized === '.') return ['index.md', 'README.md']
  if (normalized.endsWith('/')) return [`${normalized}index.md`, `${normalized}README.md`]
  if (normalized.endsWith('.md')) return [normalized]
  if (normalized.endsWith('.html')) {
    const stem = normalized.slice(0, -'.html'.length)
    const candidates = [`${stem}.md`]
    if (stem === 'index' || stem.endsWith('/index')) {
      candidates.push(`${stem.slice(0, -'index'.length)}README.md`)
    }
    return candidates
  }
  return [`${normalized}.md`, `${normalized}/index.md`, `${normalized}/README.md`]
}

export function checkInternalLinks(source, file, sitePages) {
  const pages = sitePages instanceof Set ? sitePages : new Set(sitePages)
  const english = contentLocation(file).locale === 'en'
  for (const { href, line } of extractMarkdownLinks(source)) {
    const trimmed = href.trim()
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('//') || /^[a-z][a-z0-9+.-]*:/i.test(trimmed)) {
      continue
    }
    const rawPath = trimmed.split('#')[0].split('?')[0]
    if (!rawPath) continue
    let decoded
    try {
      decoded = decodeURIComponent(rawPath)
    } catch {
      const location = line ? `${file}:${line}` : file
      const message = english
        ? `Invalid internal link "${rawPath}".`
        : `站内链接编码无效「${rawPath}」。`
      throw new Error(`${location}: ${message}`)
    }
    const candidates = resolveInternalTargetCandidates(decoded, file)
    if (!candidates || !candidates.some(candidate => pages.has(candidate))) {
      const location = line ? `${file}:${line}` : file
      const message = english
        ? `Dead internal link "${decoded}". Target page does not exist in site content.`
        : `站内链接失效「${decoded}」，目标页面不存在或未纳入站点构建。`
      throw new Error(`${location}: ${message}`)
    }
  }
}

export function checkContent(root) {
  const { pages } = readSiteSources(root)
  const sitePages = new Set(pages)
  const privateRules = loadPrivateRedactionRules(root)
  let notes = 0, documents = 0
  for (const [locale, { prefix, index }] of Object.entries(contentLocales)) {
    const library = readLibrary(root, locale)
    const known = new Set(library.skills.map(skill => skill.id))
    if (known.size !== library.skills.length) throw new Error('Duplicate skill IDs in ' + locale)
    notes += known.size
    const indexPath = resolve(root, prefix, index)
    if (existsSync(indexPath)) {
      const indexRel = relative(root, indexPath).split(sep).join('/')
      const indexed = new Set(readFileSync(indexPath, 'utf8').match(/SK-\d+/g) || [])
      const missing = [...known].filter(id => !indexed.has(id))
      if (missing.length) {
        const message = locale === 'en'
          ? `missing note(s) ${missing.join(', ')}. Run \`npm run sync:index\`.`
          : `缺少笔记登记 ${missing.join('、')}，请运行 \`npm run sync:index\` 同步清单。`
        throw new Error(indexRel + ': ' + message)
      }
      const extra = [...indexed].filter(id => !known.has(id))
      if (extra.length) {
        const message = locale === 'en'
          ? `unknown note(s) ${extra.join(', ')}. Run \`npm run sync:index\`.`
          : `包含不存在的笔记编号 ${extra.join('、')}，请运行 \`npm run sync:index\` 同步清单。`
        throw new Error(indexRel + ': ' + message)
      }
    }
    const directories = ['docs', 'daily'].map(directory => resolve(root, prefix, directory))
    for (const file of directories.filter(existsSync).flatMap(markdownFiles)) {
      const name = relative(root, file).split(sep).join('/')
      const source = readFileSync(file, 'utf8')
      checkPrivacy(source, name, privateRules)
      if (contentLocation(name).path.startsWith('daily/')) {
        for (const id of source.match(/SK-\d+/g) || []) {
          if (!known.has(id)) throw new Error(name + ': missing note ' + id + ' in this language.')
        }
      }
      if (sitePages.has(name)) checkInternalLinks(source, name, sitePages)
      documents += 1
    }
  }
  for (const page of pages) {
    const { path: localizedPath } = contentLocation(page)
    if (!localizedPath.startsWith('docs/') && !localizedPath.startsWith('daily/')) {
      checkInternalLinks(readFileSync(resolve(root, page), 'utf8'), page, sitePages)
    }
  }
  return { notes, documents }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = checkContent(process.cwd())
  console.log(`Content check passed / 内容检查通过: ${result.notes} notes / 笔记, ${result.documents} Markdown files. Review the content before publishing. / 发布前请审阅内容。`)
}
