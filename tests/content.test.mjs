import test from 'node:test'
import assert from 'node:assert/strict'
import { chmodSync, existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import MiniSearch from 'minisearch'
import { parseSkill, readLibrary } from '../scripts/content.mjs'
import { checkContent, checkInternalLinks, checkPrivacy, loadPrivateRedactionRules } from '../scripts/check-content.mjs'
import { syncSkillIndexes } from '../scripts/sync-index.mjs'
import { searchNotes } from '../scripts/search-notes.mjs'
import { tokenize } from '../.vitepress/search.mjs'

const note = id => `# ${id}｜示例知识\n\n分类：Linux；关键词：文件。\n\n首次记录：2026-10-13；最近补充：2026-10-13；最近复习：2026-10-13。\n\n**问题：** 怎样恢复已删除文件？\n\n**答案：** 查看文件描述符。\n`

test('new Markdown notes enter the catalogue and daily history automatically', () => {
  const root = mkdtempSync(join(tmpdir(), 'humblepen-'))
  try {
    mkdirSync(join(root, 'docs/skills'), { recursive: true }); mkdirSync(join(root, 'daily'))
    writeFileSync(join(root, 'docs/skills/SK-027.md'), note('SK-027'))
    writeFileSync(join(root, 'daily/2026-10-13.md'), '# 每日记录\n新增 SK-027。部分记录。')
    const result = readLibrary(root)
    assert.equal(result.skills[0].id, 'SK-027')
    assert.equal(result.updates[0].skills[0].id, 'SK-027')
    assert.equal(result.updates[0].partial, true)
    assert.equal(result.skills[0].url, '/docs/skills/SK-027.html')
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('malformed metadata and mismatched IDs stop the build', () => {
  assert.throws(() => parseSkill('# 缺少元数据', 'SK-001.md'))
  assert.throws(() => parseSkill(note('SK-001'), 'SK-002.md'))
})

test('search reaches Chinese answer text and mixed English command queries', () => {
  const search = new MiniSearch({ fields: ['title', 'text'], tokenize })
  search.addAll([
    { id: 'mysql', title: '数据库认证', text: '远程仍能使用旧密码，查询 CURRENT_USER()。' },
    { id: 'linux', title: '文件恢复', text: '已删除文件通过文件描述符复制。' },
    { id: 'audio', title: '蓝牙', text: '输入选择内建麦克风。' },
  ])
  const options = { combineWith: 'AND', prefix: true, fuzzy: false }
  assert.equal(search.search('旧密码', options)[0].id, 'mysql')
  assert.equal(search.search('已删除', options)[0].id, 'linux')
  assert.equal(search.search('current_user 旧密码', options)[0].id, 'mysql')
  assert.equal(search.search('麦克风', options)[0].id, 'audio')
  assert.deepEqual(search.search('不存在的关键词', options), [])
})

test('privacy guard rejects credentials and private environments, accepts documentation examples', () => {
  const samples = [
    ['', 'home', 'example-user', 'file'].join('/'),
    ['', 'srv', 'example-directory', 'file'].join('/'),
    ['person', 'company.invalid'].join('@'), [10, 12, 13, 14].join('.'),
    ['https:', '', 'chatgpt.com', 'c', 'example'].join('/'), 'ghp_' + 'a'.repeat(30),
  ]
  for (const source of samples) {
    assert.throws(() => checkPrivacy(source, 'example.md'))
  }
  for (const source of ['`/path/to/file`', 'user@example.com', '192.0.2.10', '127.0.0.1', '[返回](../docs/skills/SK-001.md)', '[官方](https://docs.example.com/guide/)']) {
    assert.doesNotThrow(() => checkPrivacy(source, 'example.md'))
  }
})

test('translated notes share an ID and daily summaries require a note in their own language', t => {
  const root = mkdtempSync(join(tmpdir(), 'humblepen-locales-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  mkdirSync(join(root, 'docs/skills'), { recursive: true })
  mkdirSync(join(root, 'en/daily'), { recursive: true })
  mkdirSync(join(root, 'en/docs/skills'), { recursive: true })
  writeFileSync(join(root, 'docs/skills/SK-027.md'), note('SK-027'))
  writeFileSync(join(root, 'en/daily/2026-10-13.md'), '# Daily notes\n\n- [SK-027](../docs/skills/SK-027.md)\n')
  assert.throws(() => checkContent(root), /missing note SK-027 in this language/)
  writeFileSync(join(root, 'en/docs/skills/SK-027.md'), [
    '# SK-027 | Recover an example file',
    'Category: Linux | Keywords: files.',
    'First recorded: 2026-10-13 | Last updated: 2026-10-13 | Last reviewed: 2026-10-13',
  ].join('\n'))
  assert.equal(checkContent(root).notes, 2)
  assert.equal(readLibrary(root, 'en').updates[0].skills[0].url, '/en/docs/skills/SK-027.html')
})

test('syncSkillIndexes generates deterministic indexes and checkContent catches missing or orphan entries', t => {
  const root = mkdtempSync(join(tmpdir(), 'humblepen-sync-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  mkdirSync(join(root, 'docs/skills'), { recursive: true })
  writeFileSync(join(root, 'docs/skills/SK-002.md'), note('SK-002'))
  writeFileSync(join(root, 'docs/skills/SK-010.md'), note('SK-010'))

  const first = syncSkillIndexes(root)
  assert.deepEqual(first.updated, ['docs/个人技能记录清单.md'])
  assert.equal(existsSync(join(root, 'en/docs/skill-index.md')), false)
  const indexText = readFileSync(join(root, 'docs/个人技能记录清单.md'), 'utf8')
  assert.ok(indexText.indexOf('SK-002') < indexText.indexOf('SK-010'))
  assert.deepEqual(syncSkillIndexes(root, { checkOnly: true }).outOfSync, [])
  assert.equal(checkContent(root).notes, 2)

  writeFileSync(join(root, 'docs/个人技能记录清单.md'), '# 个人技能记录清单\n\n- [SK-002 示例知识](./skills/SK-002.md)\n')
  assert.throws(() => checkContent(root), /SK-010/)
  assert.deepEqual(syncSkillIndexes(root, { checkOnly: true }).outOfSync, ['docs/个人技能记录清单.md'])

  writeFileSync(join(root, 'docs/个人技能记录清单.md'), indexText + '- [SK-999 不存在](./skills/SK-999.md)\n')
  assert.throws(() => checkContent(root), /SK-999/)
})

test('searchNotes searches Chinese and English notes, supports filters, needs-review, and ID lookup', t => {
  const root = mkdtempSync(join(tmpdir(), 'humblepen-search-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  mkdirSync(join(root, 'docs/skills'), { recursive: true })
  mkdirSync(join(root, 'en/docs/skills'), { recursive: true })
  writeFileSync(join(root, 'docs/skills/SK-001.md'), note('SK-001'))
  writeFileSync(join(root, 'docs/skills/SK-002.md'), [
    '# SK-002｜排查磁盘句柄',
    '分类：排错；关键词：lsof、句柄。',
    '首次记录：2026-10-14；最近补充：2026-10-14；最近复习：2026-10-14',
    '**问题：** 为什么删除大文件后空间未释放？',
    '答案尚有细节 **待确认**。',
  ].join('\n\n') + '\n')
  writeFileSync(join(root, 'en/docs/skills/SK-002.md'), [
    '# SK-002 | Inspect open file descriptors',
    'Category: Troubleshooting | Keywords: lsof, disk.',
    'First recorded: 2026-10-14 | Last updated: 2026-10-14 | Last reviewed: 2026-10-14',
    '**Question:** Why is disk space still used after unlinking a large file?',
    'Exact container behavior: **Needs verification**.',
  ].join('\n\n') + '\n')

  const zhHits = searchNotes(root, { query: '文件描述符', lang: 'zh' })
  assert.equal(zhHits.length, 1)
  assert.equal(zhHits[0].id, 'SK-001')

  const reviewHits = searchNotes(root, { needsReview: true })
  assert.equal(reviewHits.length, 2)
  assert.ok(reviewHits.every(item => item.needsVerification))

  const idHits = searchNotes(root, { id: 'sk-002', lang: 'en' })
  assert.equal(idHits.length, 1)
  assert.match(idHits[0].content, /unlinking a large file/)

  const categoryHits = searchNotes(root, { category: '排错' })
  assert.deepEqual(categoryHits.map(item => item.id), ['SK-002'])
})

test('private redaction rules block custom terms without echoing secrets and enforce strict file permissions', t => {
  const root = mkdtempSync(join(tmpdir(), 'humblepen-redact-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const privateDir = join(root, '.private')
  mkdirSync(privateDir, { mode: 0o700 })
  const rulesFile = join(privateDir, 'redact-rules.json')
  writeFileSync(rulesFile, JSON.stringify({
    forbiddenLiterals: ['SecretCodename'],
    forbiddenPatterns: ['\\bINT-[0-9]{4}\\b'],
    allowedPaths: ['/dev/null'],
  }), { mode: 0o600 })

  const rules = loadPrivateRedactionRules(root)
  assert.doesNotThrow(() => checkPrivacy('将输出重定向到 `/dev/null`。', 'docs/skills/SK-001.md', rules))
  assert.throws(() => checkPrivacy('不要泄露 /Users/alice/work。', 'docs/skills/SK-001.md', rules), /真实用户目录/)
  assert.throws(() => checkPrivacy('不要泄露 /srv/app/data。', 'docs/skills/SK-001.md', rules), /绝对目录/)

  assert.throws(
    () => checkPrivacy('这里出现了 secretcodename。', 'docs/skills/SK-001.md', rules),
    error => /命中私有脱敏词表/.test(error.message) && !/secretcodename/i.test(error.message),
  )
  assert.throws(
    () => checkPrivacy('Ticket INT-9012 in notes.', 'en/docs/skills/SK-001.md', rules),
    error => /private redaction rule/.test(error.message) && !/INT-9012/.test(error.message),
  )

  chmodSync(rulesFile, 0o644)
  assert.throws(() => loadPrivateRedactionRules(root), /权限过宽/)

  chmodSync(rulesFile, 0o600)
  writeFileSync(rulesFile, JSON.stringify({ allowedPaths: ['/Users/alice'] }), { mode: 0o600 })
  assert.throws(() => loadPrivateRedactionRules(root), /受保护/)
})

test('internal link check catches dead links and excluded targets while allowing valid links and code examples', t => {
  const root = mkdtempSync(join(tmpdir(), 'humblepen-links-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  mkdirSync(join(root, 'docs/skills'), { recursive: true })
  mkdirSync(join(root, 'daily'), { recursive: true })
  writeFileSync(join(root, 'docs/skills/SK-001.md'), note('SK-001'))
  writeFileSync(join(root, 'docs/website.md'), '# 站点说明\n')
  syncSkillIndexes(root)

  const dailyPath = join(root, 'daily/2026-12-17.md')
  writeFileSync(dailyPath, [
    '# 2026-12-17 技能更新',
    '',
    '- 新增 [SK-001](../docs/skills/SK-001.md#适用条件)，以及 `[忽略代码块](../missing.md)`。',
    '- 参考 [外部文档](https://example.com/guide) 与 [页内锚点](#2026-12-17-技能更新)。',
    '',
    '```markdown',
    '[围栏示例](../not-a-real-link.md)',
    '```',
    '',
    '[返回技能清单](../docs/个人技能记录清单.md)',
  ].join('\n') + '\n')
  assert.equal(checkContent(root).notes, 1)

  writeFileSync(dailyPath, '# 2026-12-17 技能更新\n\n- 新增 [SK-001](../docs/skills/SK-001.md)\n\n[返回技能清单](../个人技能记录清单.md)\n')
  assert.throws(
    () => checkContent(root),
    /daily\/2026-12-17\.md:5:.*站内链接失效「\.\.\/个人技能记录清单\.md」/,
  )

  writeFileSync(dailyPath, '# 2026-12-17 技能更新\n\n- [维护文档](../docs/website.md)\n')
  assert.throws(() => checkContent(root), /站内链接失效「\.\.\/docs\/website\.md」/)

  const pages = new Set(['en/daily/2026-12-17.md', 'en/docs/skill-index.md'])
  assert.doesNotThrow(() => checkInternalLinks('[Index](../docs/skill-index.md)', 'en/daily/2026-12-17.md', pages))
  assert.throws(
    () => checkInternalLinks('[Broken](../skill-index.md)', 'en/daily/2026-12-17.md', pages),
    /en\/daily\/2026-12-17\.md:1:.*Dead internal link "\.\.\/skill-index\.md"/,
  )
  assert.throws(
    () => checkInternalLinks('[Escape](../../../outside.md)', 'en/daily/2026-12-17.md', pages),
    /Dead internal link/,
  )
})
