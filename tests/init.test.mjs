import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { initLibrary } from '../scripts/init.mjs'
import { checkContent } from '../scripts/check-content.mjs'
import { syncSkillIndexes } from '../scripts/sync-index.mjs'

function makeTemplate(t) {
  const dir = mkdtempSync(join(tmpdir(), 'humblepen-init-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const put = (relPath, content) => {
    const full = join(dir, relPath)
    mkdirSync(dirname(full), { recursive: true })
    writeFileSync(full, content)
  }
  put('index.md', '---\nlayout: page\ntitle: 烂笔头\ntitleTemplate: false\n---\n\n<KnowledgeLibrary />\n')
  put('updates.md', '---\nlayout: page\ntitle: 每日更新\n---\n\n<UpdateLog />\n')
  put('daily/README.md', '# 每日更新\n')
  put('daily/2026-01-01.md', '# 2026-01-01\n\n- [SK-001 示例](../docs/skills/SK-001.md)\n')
  put('docs/skills/SK-001.md', '# SK-001｜示例知识\n\n分类：命令行；关键词：示例。\n\n首次记录：2026-01-01；最近补充：2026-01-01；最近复习：2026-01-01\n\n**问题：** 示例问题？\n')
  put('docs/个人技能记录清单.md', '# 个人技能记录清单\n\n## 命令行\n\n- [SK-001 示例知识](./skills/SK-001.md)\n')
  put('en/index.md', '---\nlayout: page\ntitle: HumblePen\ntitleTemplate: false\n---\n\n<KnowledgeLibrary />\n')
  put('en/updates.md', '---\nlayout: page\ntitle: Daily updates\n---\n\n<UpdateLog />\n')
  put('en/daily/README.md', '# Daily updates\n')
  put('en/daily/2026-01-01.md', '# 2026-01-01\n\n- [SK-001 Example](../docs/skills/SK-001.md)\n')
  put('en/docs/skills/SK-001.md', '# SK-001 | Example note\n\nCategory: Command line | Keywords: example.\n\nFirst recorded: 2026-01-01 | Last updated: 2026-01-01 | Last reviewed: 2026-01-01\n\n**Question:** Example question?\n')
  put('en/docs/skill-index.md', '# Skill index\n\n## Command line\n\n- [SK-001 Example note](./skills/SK-001.md)\n')
  put('examples/sources.example.json', JSON.stringify({ timeZone: 'UTC', sources: [] }, null, 2) + '\n')
  put('examples/redact-rules.example.json', JSON.stringify({ forbiddenLiterals: [], forbiddenPatterns: [], allowedPaths: [] }, null, 2) + '\n')
  return dir
}

test('initLibrary dry-run previews actions without modifying files', t => {
  const dir = makeTemplate(t)
  const result = initLibrary(dir, { lang: 'zh', clearExamples: true, setupPrivate: true, dryRun: true })
  assert.ok(result.actions.length > 0)
  assert.equal(existsSync(join(dir, 'en')), true)
  assert.equal(existsSync(join(dir, 'docs/skills/SK-001.md')), true)
  assert.equal(existsSync(join(dir, '.private')), false)
})

test('initLibrary initializes zh-only clean library with 600 private templates and passes content check', t => {
  const dir = makeTemplate(t)
  const result = initLibrary(dir, {
    lang: 'zh',
    clearExamples: true,
    setupPrivate: true,
    timeZone: 'Asia/Shanghai',
  })
  assert.equal(result.lang, 'zh')
  assert.equal(existsSync(join(dir, 'en')), false)
  assert.equal(existsSync(join(dir, 'docs/skills/SK-001.md')), false)
  assert.equal(existsSync(join(dir, '.private/sources.json')), true)
  assert.equal(lstatSync(join(dir, '.private/sources.json')).mode & 0o077, 0)
  assert.equal(JSON.parse(readFileSync(join(dir, '.private/sources.json'), 'utf8')).timeZone, 'Asia/Shanghai')
  assert.deepEqual(syncSkillIndexes(dir, { checkOnly: true, locales: ['root'] }).outOfSync, [])
  assert.equal(checkContent(dir).notes, 0)
})

test('initLibrary preserves bilingual structure and passes checkContent after clearing examples', t => {
  const dir = makeTemplate(t)
  initLibrary(dir, { lang: 'both', clearExamples: true, setupPrivate: false })
  assert.equal(existsSync(join(dir, 'en/index.md')), true)
  assert.equal(existsSync(join(dir, 'en/docs/skills/SK-001.md')), false)
  assert.deepEqual(syncSkillIndexes(dir, { checkOnly: true }).outOfSync, [])
  assert.equal(checkContent(dir).notes, 0)
})
