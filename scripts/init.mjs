import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { ensurePrivateDirectory } from './collectors/core.mjs'
import { syncSkillIndexes } from './sync-index.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))

const sampleFiles = {
  root: [
    'docs/skills/SK-001.md',
    'docs/skills/SK-002.md',
    'docs/skills/SK-003.md',
    'docs/skills/SK-004.md',
    'daily/2026-01-01.md',
    'daily/2026-11-11.md',
  ],
  en: [
    'en/docs/skills/SK-001.md',
    'en/docs/skills/SK-002.md',
    'en/docs/skills/SK-003.md',
    'en/docs/skills/SK-004.md',
    'en/daily/2026-01-01.md',
    'en/daily/2026-11-11.md',
  ],
}

export function initLibrary(targetRoot, options = {}) {
  const {
    lang = 'both',
    clearExamples = false,
    setupPrivate = false,
    timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai',
    dryRun = false,
  } = options

  if (!['both', 'zh', 'en'].includes(lang)) {
    throw new Error('Unsupported `--lang` value. Use `both`, `zh`, or `en`.')
  }

  const actions = []
  const removePath = (relPath, recursive = false) => {
    const full = resolve(targetRoot, relPath)
    if (!existsSync(full)) return
    actions.push({ type: 'remove', path: relPath })
    if (!dryRun) rmSync(full, { recursive, force: true })
  }

  if (lang === 'zh') {
    removePath('en', true)
  }

  if (clearExamples) {
    for (const file of sampleFiles.root) removePath(file)
    if (lang !== 'zh') {
      for (const file of sampleFiles.en) removePath(file)
    }
  } else if (lang === 'en') {
    // Keep the root navigation shell intact while clearing Chinese sample notes.
    for (const file of sampleFiles.root) removePath(file)
  }

  if (!dryRun) {
    const localesToSync = lang === 'zh' ? ['root'] : ['root', 'en']
    const synced = syncSkillIndexes(targetRoot, { locales: localesToSync })
    for (const file of synced.updated) {
      actions.push({ type: 'sync-index', path: file })
    }
  } else {
    actions.push({ type: 'sync-index', path: lang === 'zh' ? 'docs/个人技能记录清单.md' : 'docs/个人技能记录清单.md, en/docs/skill-index.md' })
  }

  if (setupPrivate) {
    const privateDir = resolve(targetRoot, '.private')
    const inboxDir = resolve(privateDir, 'inbox')
    const sourcesDest = resolve(privateDir, 'sources.json')
    const redactDest = resolve(privateDir, 'redact-rules.json')

    if (!existsSync(sourcesDest)) {
      actions.push({ type: 'create-private', path: '.private/sources.json' })
      if (!dryRun) {
        ensurePrivateDirectory(privateDir)
        ensurePrivateDirectory(inboxDir)
        const examplePath = resolve(targetRoot, 'examples/sources.example.json')
        const template = existsSync(examplePath)
          ? JSON.parse(readFileSync(examplePath, 'utf8'))
          : { timeZone, sources: [] }
        template.timeZone = timeZone
        writeFileSync(sourcesDest, JSON.stringify(template, null, 2) + '\n', { mode: 0o600 })
      }
    }

    if (!existsSync(redactDest)) {
      actions.push({ type: 'create-private', path: '.private/redact-rules.json' })
      if (!dryRun) {
        ensurePrivateDirectory(privateDir)
        ensurePrivateDirectory(inboxDir)
        const examplePath = resolve(targetRoot, 'examples/redact-rules.example.json')
        const content = existsSync(examplePath)
          ? readFileSync(examplePath, 'utf8')
          : JSON.stringify({ forbiddenLiterals: [], forbiddenPatterns: [], allowedPaths: [] }, null, 2) + '\n'
        writeFileSync(redactDest, content, { mode: 0o600 })
      }
    }
  }

  return { lang, clearExamples, setupPrivate, timeZone, dryRun, actions }
}

async function promptOptions() {
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  try {
    const langAnswer = (await rl.question('Language mode / 语言模式 [both/zh/en] (default: both): ')).trim().toLowerCase() || 'both'
    const clearAnswer = (await rl.question('Remove starter sample notes? / 清理自带示例笔记吗？[y/N]: ')).trim().toLowerCase()
    const privateAnswer = (await rl.question('Create .private/sources.json and redact-rules.json templates? / 初始化本地 .private 配置模板吗？[Y/n]: ')).trim().toLowerCase()
    const defaultTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai'
    const tzAnswer = (await rl.question(`Time zone / 时区 (default: ${defaultTz}): `)).trim() || defaultTz
    return {
      lang: ['both', 'zh', 'en'].includes(langAnswer) ? langAnswer : 'both',
      clearExamples: clearAnswer === 'y' || clearAnswer === 'yes',
      setupPrivate: privateAnswer !== 'n' && privateAnswer !== 'no',
      timeZone: tzAnswer,
      dryRun: false,
    }
  } finally {
    rl.close()
  }
}

async function main() {
  const { values } = parseArgs({
    options: {
      lang: { type: 'string' },
      'clear-examples': { type: 'boolean', default: false },
      'setup-private': { type: 'boolean', default: false },
      timezone: { type: 'string' },
      'dry-run': { type: 'boolean', default: false },
      yes: { type: 'boolean', default: false },
      help: { type: 'boolean', default: false },
    },
  })

  if (values.help) {
    console.log([
      'Usage / 用法:',
      '  npm run init',
      '  npm run init -- --lang both|zh|en [--clear-examples] [--setup-private] [--timezone Asia/Shanghai] [--dry-run]',
    ].join('\n'))
    return
  }

  const hasExplicitFlags = Boolean(values.lang || values['clear-examples'] || values['setup-private'] || values.timezone || values['dry-run'] || values.yes)
  const options = !hasExplicitFlags && process.stdin.isTTY
    ? await promptOptions()
    : {
        lang: values.lang || 'both',
        clearExamples: Boolean(values['clear-examples']),
        setupPrivate: Boolean(values['setup-private']),
        timeZone: values.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai',
        dryRun: Boolean(values['dry-run']),
      }

  const result = initLibrary(root, options)
  const modeLabel = result.dryRun ? 'Dry-run / 预览' : 'Initialized / 初始化完成'
  console.log(`${modeLabel}: lang=${result.lang}, actions=${result.actions.length}`)
  for (const action of result.actions) {
    console.log(`  - [${action.type}] ${action.path}`)
  }
  if (!result.dryRun) {
    console.log('\nNext steps / 接下来:')
    if (result.setupPrivate) {
      console.log('  1. Edit .private/sources.json and .private/redact-rules.json')
    }
    console.log('  2. Run `npm run check && npm run dev` to verify locally')
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error('Init failed / 初始化失败: ' + error.message)
    process.exitCode = 1
  })
}
