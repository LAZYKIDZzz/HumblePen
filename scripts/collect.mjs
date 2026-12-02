import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import {
  loadSourcesConfig,
  mergeSnapshots,
  resolveTargetDate,
  writeInboxSnapshot,
} from './collectors/core.mjs'
import { collectCodex } from './collectors/codex.mjs'
import { collectClaudeCode } from './collectors/claude-code.mjs'
import { collectAntigravity } from './collectors/antigravity.mjs'
import { collectGemini } from './collectors/gemini.mjs'
import { collectPi } from './collectors/pi.mjs'
import { collectWorkBuddy } from './collectors/workbuddy.mjs'
import { collectDeepSeekHarness } from './collectors/deepseek-harness.mjs'
import { collectCommand, collectGenericJsonl } from './collectors/generic.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))

export const adapters = {
  codex: collectCodex,
  'claude-code': collectClaudeCode,
  antigravity: collectAntigravity,
  gemini: collectGemini,
  pi: collectPi,
  workbuddy: collectWorkBuddy,
  'deepseek-harness': collectDeepSeekHarness,
  jsonl: collectGenericJsonl,
  command: collectCommand,
}

export async function runCollectors({ sources, date, timeZone, adapterMap = adapters }) {
  if (!Array.isArray(sources) || !sources.length) {
    throw new Error('没有启用的采集来源。')
  }
  const results = []
  for (const source of sources) {
    const adapter = adapterMap[source.type]
    if (!adapter) {
      throw new Error('不支持的采集来源类型：' + source.type)
    }
    const name = source.name || source.type
    const result = await adapter({ ...source, date, timeZone })
    results.push({
      ...result,
      source: { name, type: source.type },
    })
  }
  return mergeSnapshots(results, { date, timeZone })
}

async function main() {
  const { values } = parseArgs({
    options: {
      config: { type: 'string' },
      source: { type: 'string', multiple: true },
      type: { type: 'string' },
      project: { type: 'string', multiple: true },
      'data-dir': { type: 'string' },
      timezone: { type: 'string' },
      date: { type: 'string' },
      archived: { type: 'boolean', default: false },
      'allow-today': { type: 'boolean', default: false },
      'dry-run': { type: 'boolean', default: false },
      help: { type: 'boolean', default: false },
    },
  })

  if (values.help) {
    console.log([
      'Usage / 用法:',
      '  npm run collect [-- --date YYYY-MM-DD] [--source <name-or-type>] [--config .private/sources.json] [--dry-run]',
      '  npm run collect -- --type <adapter> --project <abs-path> --timezone <IANA-tz> [--date YYYY-MM-DD] [--data-dir <abs-path>]',
      '',
      'Supported adapters / 支持的适配器:',
      '  ' + Object.keys(adapters).join(', '),
    ].join('\n'))
    return
  }

  let timeZone = values.timezone
  let sources

  if (values.type) {
    if (!timeZone) throw new Error('使用 --type 模式时必须通过 --timezone 指定 IANA 时区。')
    sources = [{
      name: values.type,
      type: values.type,
      projects: values.project || [],
      ...(values['data-dir'] ? { dataDir: values['data-dir'] } : {}),
      ...(values.archived ? { archived: true } : {}),
    }]
  } else {
    const config = loadSourcesConfig(root, values.config ? resolve(values.config) : undefined)
    timeZone = timeZone || config.timeZone
    const filter = values.source?.length ? new Set(values.source) : null
    sources = config.sources.filter(item => {
      if (item.enabled === false) return false
      if (!filter) return true
      return filter.has(item.name) || filter.has(item.type)
    })
  }

  const { date } = resolveTargetDate({
    date: values.date,
    timeZone,
    allowToday: values['allow-today'],
  })

  const snapshot = await runCollectors({ sources, date, timeZone })
  if (!values['dry-run']) {
    writeInboxSnapshot(root, snapshot)
  }

  const perSource = (snapshot.sources || [])
    .map(item => `${item.name}(${item.status}:${item.count})`)
    .join(', ')
  const suffix = values['dry-run'] ? ' [dry-run]' : `, .private/inbox/${date}.json`
  console.log(
    `Collection status / 采集状态: ${snapshot.status}, entries / 问答: ${snapshot.entries.length}` +
    (perSource ? ` [${perSource}]` : '') + suffix,
  )
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error('Collection failed / 采集失败: ' + (error?.message || '请检查采集配置与授权目录。'))
    process.exitCode = 1
  })
}
