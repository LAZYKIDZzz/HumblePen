import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { contentLocales, readLibrary } from './content.mjs'

const indexHeadings = {
  root: '# 个人技能记录清单',
  en: '# Skill index',
}

export function renderSkillIndex(library, locale = 'root') {
  const heading = indexHeadings[locale]
  if (!heading) throw new Error('Unsupported locale: ' + locale)
  const sections = [heading]
  for (const category of library.categories) {
    const items = library.skills
      .filter(skill => skill.category === category)
      .sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }))
      .map(skill => `- [${skill.id} ${skill.title}](./skills/${skill.id}.md)`)
    if (items.length) {
      sections.push(`## ${category}\n\n${items.join('\n')}`)
    }
  }
  return sections.join('\n\n') + '\n'
}

export function syncSkillIndexes(root = process.cwd(), { checkOnly = false, locales = Object.keys(contentLocales) } = {}) {
  const updated = []
  const unchanged = []
  const outOfSync = []
  for (const locale of locales) {
    const config = contentLocales[locale]
    if (!config) throw new Error('Unsupported locale: ' + locale)
    const target = resolve(root, config.prefix, config.index)
    const library = readLibrary(root, locale)
    const exists = existsSync(target)
    if (!exists && library.skills.length === 0) continue
    const expected = renderSkillIndex(library, locale)
    const current = exists ? readFileSync(target, 'utf8') : null
    const rel = relative(root, target).split(sep).join('/')
    if (current === expected) {
      unchanged.push(rel)
      continue
    }
    if (checkOnly) {
      outOfSync.push(rel)
    } else {
      mkdirSync(dirname(target), { recursive: true })
      writeFileSync(target, expected, 'utf8')
      updated.push(rel)
    }
  }
  return { updated, unchanged, outOfSync }
}

function normalizeLocale(value) {
  if (!value || value === 'all') return Object.keys(contentLocales)
  if (value === 'zh' || value === 'zh-CN' || value === 'root') return ['root']
  if (value === 'en') return ['en']
  throw new Error('Unsupported locale option: ' + value)
}

function main() {
  const { values } = parseArgs({
    options: {
      check: { type: 'boolean', default: false },
      locale: { type: 'string' },
      help: { type: 'boolean', default: false },
    },
  })
  if (values.help) {
    console.log('node scripts/sync-index.mjs [--check] [--locale all|zh|en]')
    return
  }
  const result = syncSkillIndexes(process.cwd(), {
    checkOnly: values.check,
    locales: normalizeLocale(values.locale),
  })
  if (values.check) {
    if (result.outOfSync.length) {
      console.error('Skill index is out of sync / 技能清单未同步: ' + result.outOfSync.join(', ') + '. Run `npm run sync:index`.')
      process.exitCode = 1
      return
    }
    console.log(`Skill index check passed / 技能清单已同步: ${result.unchanged.length} file(s).`)
    return
  }
  if (result.updated.length) {
    console.log('Updated skill index / 已更新技能清单: ' + result.updated.join(', '))
  } else {
    console.log(`Skill index already up to date / 技能清单无需更新: ${result.unchanged.length} file(s).`)
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main()
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
