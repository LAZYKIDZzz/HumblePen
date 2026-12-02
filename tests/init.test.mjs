import test from 'node:test'
import assert from 'node:assert/strict'
import { cpSync, existsSync, lstatSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { initLibrary } from '../scripts/init.mjs'
import { checkContent } from '../scripts/check-content.mjs'
import { syncSkillIndexes } from '../scripts/sync-index.mjs'

const projectRoot = fileURLToPath(new URL('../', import.meta.url))

function cloneTemplate(t) {
  const dir = mkdtempSync(join(tmpdir(), 'humblepen-init-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  for (const item of ['index.md', 'updates.md', 'docs', 'daily', 'en', 'examples']) {
    cpSync(join(projectRoot, item), join(dir, item), { recursive: true })
  }
  return dir
}

test('initLibrary dry-run previews actions without modifying files', t => {
  const dir = cloneTemplate(t)
  const result = initLibrary(dir, { lang: 'zh', clearExamples: true, setupPrivate: true, dryRun: true })
  assert.ok(result.actions.length > 0)
  assert.equal(existsSync(join(dir, 'en')), true)
  assert.equal(existsSync(join(dir, 'docs/skills/SK-001.md')), true)
  assert.equal(existsSync(join(dir, '.private')), false)
})

test('initLibrary initializes zh-only clean library with 600 private templates and passes content check', t => {
  const dir = cloneTemplate(t)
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
  const dir = cloneTemplate(t)
  initLibrary(dir, { lang: 'both', clearExamples: true, setupPrivate: false })
  assert.equal(existsSync(join(dir, 'en/index.md')), true)
  assert.equal(existsSync(join(dir, 'en/docs/skills/SK-001.md')), false)
  assert.deepEqual(syncSkillIndexes(dir, { checkOnly: true }).outOfSync, [])
  assert.equal(checkContent(dir).notes, 0)
})
