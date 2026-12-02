import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import MiniSearch from 'minisearch'
import { contentLocales, parseSkill, skillPage } from './content.mjs'
import { tokenize } from '../.vitepress/search.mjs'

function targetLocales(lang = 'all') {
  if (!lang || lang === 'all') return Object.keys(contentLocales)
  if (lang === 'zh' || lang === 'zh-CN' || lang === 'root') return ['root']
  if (lang === 'en') return ['en']
  throw new Error('Unsupported language filter: ' + lang)
}

export function loadNotes(root = process.cwd(), { lang = 'all' } = {}) {
  const notes = []
  for (const locale of targetLocales(lang)) {
    const { prefix, lang: localeLang } = contentLocales[locale]
    const notesDir = resolve(root, prefix, 'docs/skills')
    let entries
    try {
      entries = readdirSync(notesDir, { withFileTypes: true })
    } catch (error) {
      if (error.code === 'ENOENT') continue
      throw error
    }
    for (const entry of entries) {
      if (entry.isSymbolicLink() || !entry.isFile()) continue
      if (!skillPage.test('docs/skills/' + entry.name)) continue
      const content = readFileSync(resolve(notesDir, entry.name), 'utf8')
      const parsed = parseSkill(content, entry.name, locale)
      notes.push({
        ...parsed,
        locale,
        lang: localeLang,
        path: `${prefix}docs/skills/${entry.name}`,
        content,
      })
    }
  }
  return notes.sort((a, b) => b.updated.localeCompare(a.updated) || b.id.localeCompare(a.id, undefined, { numeric: true }))
}

function makeSnippet(note, query) {
  const metadataLine = /^(?:分类：|首次记录：|Category:|First recorded:|来源：|Source:)/i
  const lines = note.content
    .split('\n')
    .map(line => line.trim())
    .filter(line => line && !line.startsWith('#') && !line.startsWith('```') && !metadataLine.test(line))
  const terms = query ? [...new Set(tokenize(query))].filter(token => token.length >= 2 || /\p{Script=Han}/u.test(token)) : []
  if (terms.length) {
    const hit = lines.find(line => {
      const normalized = line.normalize('NFKC').toLowerCase()
      return terms.some(term => normalized.includes(term))
    })
    if (hit) return hit.length > 180 ? hit.slice(0, 177) + '...' : hit
  }
  const fallback = note.question || lines[0] || ''
  return fallback.length > 180 ? fallback.slice(0, 177) + '...' : fallback
}

export function searchNotes(root = process.cwd(), options = {}) {
  const {
    query = '',
    lang = 'all',
    category = '',
    needsReview = false,
    id = '',
    full = false,
    limit = 10,
  } = options

  const normalizedQuery = query.trim()
  const normalizedCategory = category.trim().toLowerCase()
  const normalizedId = id.trim().toUpperCase()
  const maxResults = Number.isInteger(limit) && limit > 0 ? limit : 10

  let pool = loadNotes(root, { lang })
  if (normalizedId) {
    pool = pool.filter(note => note.id.toUpperCase() === normalizedId)
  }
  if (normalizedCategory) {
    pool = pool.filter(note => note.category.toLowerCase() === normalizedCategory)
  }
  if (needsReview) {
    pool = pool.filter(note => note.needsVerification)
  }

  let matched
  if (normalizedQuery) {
    const index = new MiniSearch({
      fields: ['id', 'title', 'category', 'keywords', 'question', 'content'],
      idField: 'path',
      tokenize,
    })
    index.addAll(pool)
    const byPath = new Map(pool.map(note => [note.path, note]))
    const hits = index.search(normalizedQuery, {
      combineWith: 'AND',
      prefix: true,
      fuzzy: false,
      boost: { id: 6, title: 4, keywords: 3, question: 2, category: 2, content: 1 },
    })
    matched = hits.slice(0, maxResults).map(hit => ({
      note: byPath.get(hit.id),
      score: Number(hit.score.toFixed(2)),
    }))
  } else {
    matched = pool.slice(0, maxResults).map(note => ({ note, score: null }))
  }

  const includeContent = Boolean(full || normalizedId)
  return matched.map(({ note, score }) => {
    const item = {
      id: note.id,
      locale: note.locale,
      lang: note.lang,
      title: note.title,
      category: note.category,
      keywords: note.keywords,
      question: note.question,
      first: note.first,
      updated: note.updated,
      reviewed: note.reviewed,
      needsVerification: note.needsVerification,
      path: note.path,
      url: note.url,
      snippet: makeSnippet(note, normalizedQuery),
    }
    if (score !== null) item.score = score
    if (includeContent) item.content = note.content
    return item
  })
}

function formatHuman(results, query) {
  if (!results.length) {
    return query
      ? `No matching notes for "${query}". / 没有找到与「${query}」相关的笔记。`
      : 'No matching notes. / 没有符合条件的笔记。'
  }
  return results.map(item => {
    const badge = item.needsVerification ? ' [待确认/Needs verification]' : ''
    const header = `${item.id} | ${item.title}${badge}`
    const meta = `  ${item.category} · ${item.updated} · ${item.path}`
    if (item.content) return `${header}\n${meta}\n\n${item.content.trim()}`
    const body = item.snippet ? `\n  ${item.snippet}` : ''
    return `${header}\n${meta}${body}`
  }).join('\n\n')
}

function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      lang: { type: 'string', default: 'all' },
      category: { type: 'string', default: '' },
      id: { type: 'string', default: '' },
      'needs-review': { type: 'boolean', default: false },
      full: { type: 'boolean', default: false },
      json: { type: 'boolean', default: false },
      limit: { type: 'string', default: '10' },
      help: { type: 'boolean', default: false },
    },
  })
  if (values.help) {
    console.log([
      'Usage / 用法:',
      '  npm run search -- [query...] [--lang all|zh|en] [--category <name>] [--needs-review] [--id SK-NNN] [--full] [--limit N] [--json]',
    ].join('\n'))
    return
  }
  const limit = Number.parseInt(values.limit, 10)
  if (!Number.isInteger(limit) || limit <= 0) {
    throw new Error('`--limit` must be a positive integer.')
  }
  const query = positionals.join(' ').trim()
  const results = searchNotes(process.cwd(), {
    query,
    lang: values.lang,
    category: values.category,
    needsReview: values['needs-review'],
    id: values.id,
    full: values.full,
    limit,
  })
  if (values.json) {
    console.log(JSON.stringify({ query, count: results.length, results }, null, 2))
    return
  }
  console.log(formatHuman(results, query))
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main()
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
