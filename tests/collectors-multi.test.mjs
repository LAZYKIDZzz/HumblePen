import test from 'node:test'
import assert from 'node:assert/strict'
import { chmodSync, mkdtempSync, mkdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  encodePiSessionDir,
  encodeSlugPath,
  hashProjectPath,
  loadSourcesConfig,
  mergeSnapshots,
} from '../scripts/collectors/core.mjs'
import { collectClaudeCode } from '../scripts/collectors/claude-code.mjs'
import { collectAntigravity } from '../scripts/collectors/antigravity.mjs'
import { collectGemini } from '../scripts/collectors/gemini.mjs'
import { collectPi } from '../scripts/collectors/pi.mjs'
import { collectWorkBuddy } from '../scripts/collectors/workbuddy.mjs'
import { collectDeepSeekHarness } from '../scripts/collectors/deepseek-harness.mjs'
import { collectCommand, collectGenericJsonl } from '../scripts/collectors/generic.mjs'
import { runCollectors } from '../scripts/collect.mjs'

const date = '2026-01-02'
const timeZone = 'Asia/Shanghai'

function makeFixture(t) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'humblepen-collectors-')))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const project = join(root, 'workspace-a')
  const otherProject = join(root, 'workspace-b')
  mkdirSync(project, { recursive: true })
  mkdirSync(otherProject, { recursive: true })
  return { root, project, otherProject }
}

test('claude-code collector reads authorized project JSONL, skips tool_result turns and rejects unauthorized cwd', async t => {
  const { root, project, otherProject } = makeFixture(t)
  const dataDir = join(root, 'claude-projects')
  const slugDir = join(dataDir, encodeSlugPath(project))
  mkdirSync(slugDir, { recursive: true })
  const lines = [
    { type: 'user', timestamp: '2026-01-01T15:30:00Z', cwd: project, message: { role: 'user', content: 'Previous day question' } },
    { type: 'assistant', timestamp: '2026-01-01T15:31:00Z', cwd: project, message: { role: 'assistant', content: [{ type: 'text', text: 'Previous day answer' }] } },
    { type: 'user', timestamp: '2026-01-02T01:00:00Z', cwd: project, isMeta: true, message: { role: 'user', content: 'Internal meta prompt' } },
    { type: 'user', timestamp: '2026-01-02T02:00:00Z', cwd: project, message: { role: 'user', content: 'How to inspect open ports?' } },
    { type: 'assistant', timestamp: '2026-01-02T02:00:05Z', cwd: project, message: { role: 'assistant', content: [{ type: 'thinking', thinking: 'hmm' }, { type: 'tool_use', id: 't1', name: 'Bash', input: {} }] } },
    { type: 'user', timestamp: '2026-01-02T02:00:06Z', cwd: project, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: 'ok' }] } },
    { type: 'assistant', timestamp: '2026-01-02T02:00:10Z', cwd: project, message: { role: 'assistant', content: [{ type: 'text', text: 'Use `ss -tulpn` on Linux.' }] } },
  ]
  writeFileSync(join(slugDir, 'session-1.jsonl'), lines.map(item => JSON.stringify(item)).join('\n') + '\n')

  const result = await collectClaudeCode({ projects: [project], date, timeZone, dataDir })
  assert.equal(result.status, 'complete')
  assert.deepEqual(result.entries, [{
    askedAt: '2026-01-02T02:00:00.000Z',
    question: 'How to inspect open ports?',
    answer: 'Use `ss -tulpn` on Linux.',
  }])

  writeFileSync(join(slugDir, 'rogue.jsonl'), JSON.stringify({
    type: 'user', timestamp: '2026-01-02T03:00:00Z', cwd: otherProject, message: { role: 'user', content: 'Unauthorized' },
  }) + '\n')
  await assert.rejects(() => collectClaudeCode({ projects: [project], date, timeZone, dataDir }), /未授权/)
})

test('antigravity collector unwraps USER_REQUEST, prefers full transcript and filters by workspace', async t => {
  const { root, project, otherProject } = makeFixture(t)
  const brainDir = join(root, 'brain')
  const convA = join(brainDir, 'conv-a/.system_generated/logs')
  const convB = join(brainDir, 'conv-b/.system_generated/logs')
  mkdirSync(convA, { recursive: true })
  mkdirSync(convB, { recursive: true })

  writeFileSync(join(convA, 'transcript_full.jsonl'), [
    {
      source: 'USER_EXPLICIT', type: 'USER_INPUT', created_at: '2026-01-02T04:00:00Z',
      content: '<USER_REQUEST>\n怎样在 git 中只暂存部分文件？\n</USER_REQUEST>\n<ADDITIONAL_METADATA>\nnow\n</ADDITIONAL_METADATA>',
    },
    {
      source: 'MODEL', type: 'PLANNER_RESPONSE', created_at: '2026-01-02T04:00:05Z',
      tool_calls: [{ name: 'read_file', args: { Path: join(project, 'README.md') } }],
    },
    {
      source: 'MODEL', type: 'PLANNER_RESPONSE', created_at: '2026-01-02T04:00:10Z',
      content: '使用 `git add -p` 交互式暂存代码块。',
    },
  ].map(item => JSON.stringify(item)).join('\n') + '\n')

  writeFileSync(join(convB, 'transcript.jsonl'), [
    { source: 'USER_EXPLICIT', type: 'USER_INPUT', created_at: '2026-01-02T05:00:00Z', content: `<USER_REQUEST>\nOther workspace ${otherProject}\n</USER_REQUEST>` },
    { source: 'MODEL', type: 'PLANNER_RESPONSE', created_at: '2026-01-02T05:00:05Z', content: 'Should be skipped' },
  ].map(item => JSON.stringify(item)).join('\n') + '\n')

  const result = await collectAntigravity({ projects: [project], date, timeZone, dataDir: brainDir })
  assert.equal(result.status, 'complete')
  assert.deepEqual(result.entries, [{
    askedAt: '2026-01-02T04:00:00.000Z',
    question: '怎样在 git 中只暂存部分文件？',
    answer: '使用 `git add -p` 交互式暂存代码块。',
  }])
})

test('gemini collector reads both legacy JSON and JSONL chats matched by project hash or .project_root', async t => {
  const { root, project, otherProject } = makeFixture(t)
  const dataDir = join(root, 'gemini-tmp')
  const hashedChats = join(dataDir, hashProjectPath(project), 'chats')
  const markerDir = join(dataDir, 'named-slot')
  const markerChats = join(markerDir, 'chats')
  mkdirSync(hashedChats, { recursive: true })
  mkdirSync(markerChats, { recursive: true })
  writeFileSync(join(markerDir, '.project_root'), otherProject + '\n')

  writeFileSync(join(hashedChats, 'session-1.json'), JSON.stringify({
    sessionId: 's1',
    messages: [
      { type: 'user', timestamp: '2026-01-02T01:00:00Z', message: 'What does set -euo pipefail do?' },
      { type: 'gemini', timestamp: '2026-01-02T01:00:05Z', message: 'It exits on error, unset variables, and pipeline failures.' },
    ],
  }))
  writeFileSync(join(hashedChats, 'session-2.jsonl'), [
    { type: 'session_metadata', sessionId: 's2' },
    { type: 'user', timestamp: '2026-01-02T02:00:00Z', content: 'How to verify TLS cert expiry?' },
    { type: 'gemini', timestamp: '2026-01-02T02:00:08Z', content: 'Use `openssl x509 -noout -dates`.' },
  ].map(item => JSON.stringify(item)).join('\n') + '\n')
  writeFileSync(join(markerChats, 'session-3.json'), JSON.stringify({
    messages: [{ type: 'user', timestamp: '2026-01-02T03:00:00Z', message: 'Other project' }],
  }))

  const result = await collectGemini({ projects: [project], date, timeZone, dataDir })
  assert.equal(result.status, 'complete')
  assert.equal(result.entries.length, 2)
  assert.equal(result.entries[0].question, 'What does set -euo pipefail do?')
  assert.equal(result.entries[1].answer, 'Use `openssl x509 -noout -dates`.')
})

test('pi collector follows active tree branch and ignores abandoned branch and toolResult messages', async t => {
  const { root, project } = makeFixture(t)
  const dataDir = join(root, 'pi-sessions')
  const projectDir = join(dataDir, encodePiSessionDir(project))
  mkdirSync(projectDir, { recursive: true })

  const records = [
    { type: 'session', version: 3, id: 'h0', cwd: project, timestamp: '2026-01-02T00:00:00Z' },
    { type: 'message', id: 'm1', parentId: 'h0', message: { role: 'user', content: 'Root question', timestamp: Date.parse('2026-01-02T01:00:00Z') } },
    { type: 'message', id: 'm2-old', parentId: 'm1', message: { role: 'assistant', content: [{ type: 'text', text: 'Abandoned branch reply' }], timestamp: Date.parse('2026-01-02T01:00:05Z') } },
    { type: 'message', id: 'm2-new', parentId: 'm1', message: { role: 'assistant', content: [{ type: 'text', text: 'Checking files...' }, { type: 'tool_call', id: 'c1' }], timestamp: Date.parse('2026-01-02T01:00:10Z') } },
    { type: 'message', id: 'm3', parentId: 'm2-new', message: { role: 'toolResult', content: 'raw output', timestamp: Date.parse('2026-01-02T01:00:11Z') } },
    { type: 'message', id: 'm4', parentId: 'm3', message: { role: 'assistant', content: [{ type: 'text', text: 'Active branch final answer' }], timestamp: Date.parse('2026-01-02T01:00:15Z') } },
  ]
  writeFileSync(join(projectDir, '2026-01-02_demo.jsonl'), records.map(item => JSON.stringify(item)).join('\n') + '\n')

  const result = await collectPi({ projects: [project], date, timeZone, dataDir })
  assert.equal(result.status, 'complete')
  assert.deepEqual(result.entries, [{
    askedAt: '2026-01-02T01:00:00.000Z',
    question: 'Root question',
    answer: 'Active branch final answer',
  }])
})

test('workbuddy collector strips injected system-reminder tags and reads message turns', async t => {
  const { root, project } = makeFixture(t)
  const dataDir = join(root, 'workbuddy')
  const projectDir = join(dataDir, encodeSlugPath(project))
  mkdirSync(projectDir, { recursive: true })
  const records = [
    { type: 'ai-title', title: 'Docker cache' },
    {
      type: 'message', cwd: project, timestamp: '2026-01-02T06:00:00Z',
      message: { role: 'user', content: '<system-reminder data-role="user-context">env noise</system-reminder>\nHow to prune unused Docker build cache?' },
    },
    {
      type: 'message', cwd: project, timestamp: '2026-01-02T06:00:08Z',
      message: { role: 'assistant', content: [{ type: 'text', text: 'Run `docker builder prune`.' }] },
    },
  ]
  writeFileSync(join(projectDir, 'session.jsonl'), records.map(item => JSON.stringify(item)).join('\n') + '\n')

  const result = await collectWorkBuddy({ projects: [project], date, timeZone, dataDir })
  assert.equal(result.status, 'complete')
  assert.deepEqual(result.entries, [{
    askedAt: '2026-01-02T06:00:00.000Z',
    question: 'How to prune unused Docker build cache?',
    answer: 'Run `docker builder prune`.',
  }])
})

test('deepseek-harness collector reconstructs streamed text deltas and flags compressed-only sessions as partial', async t => {
  const { root, project } = makeFixture(t)
  const dataDir = join(root, 'dsh-sessions')
  const s1 = join(dataDir, 'sess-1')
  const s2 = join(dataDir, 'sess-2')
  mkdirSync(s1, { recursive: true })
  mkdirSync(s2, { recursive: true })

  const events = [
    { seq: 0, type: 'request/header', cwd: project, timestamp: '2026-01-02T07:00:00Z' },
    { seq: 1, type: 'user/message', content: 'Explain jq -r', timestamp: '2026-01-02T07:00:01Z' },
    { seq: 2, type: 'thinking', text: 'internal reasoning', timestamp: '2026-01-02T07:00:02Z' },
    { seq: 3, type: 'text/delta', delta: 'The `-r` flag ', timestamp: '2026-01-02T07:00:03Z' },
    { seq: 4, type: 'text/delta', delta: 'outputs raw strings.', timestamp: '2026-01-02T07:00:04Z' },
    { seq: 5, type: 'turn/end', timestamp: '2026-01-02T07:00:05Z' },
  ]
  writeFileSync(join(s1, 'session.jsonl'), events.map(item => JSON.stringify(item)).join('\n') + '\n')
  const clean = await collectDeepSeekHarness({ projects: [project], date, timeZone, dataDir })
  assert.equal(clean.status, 'complete')
  assert.deepEqual(clean.entries, [{
    askedAt: '2026-01-02T07:00:01.000Z',
    question: 'Explain jq -r',
    answer: 'The `-r` flag outputs raw strings.',
  }])

  writeFileSync(join(s2, 'session.jsonl.zstd'), 'binary-placeholder')
  const withCompressed = await collectDeepSeekHarness({ projects: [project], date, timeZone, dataDir })
  assert.equal(withCompressed.status, 'partial')
})

test('generic jsonl/command adapters, multi-source merging and sources.json permission checks work together', async t => {
  const { root, project } = makeFixture(t)
  const genericDir = join(root, 'custom-harness')
  mkdirSync(genericDir, { recursive: true })
  writeFileSync(join(genericDir, 'chat.jsonl'), [
    { meta: { cwd: project }, kind: 'human', body: 'Custom harness Q', at: '2026-01-02T08:00:00Z' },
    { meta: { cwd: project }, kind: 'bot', body: 'Custom harness A', at: '2026-01-02T08:00:05Z' },
  ].map(item => JSON.stringify(item)).join('\n') + '\n')

  const jsonlResult = await collectGenericJsonl({
    dataDir: genericDir,
    projects: [project],
    date,
    timeZone,
    cwdField: 'meta.cwd',
    roleField: 'kind',
    contentField: 'body',
    timestampField: 'at',
    userRoles: ['human'],
    assistantRoles: ['bot'],
  })
  assert.equal(jsonlResult.status, 'complete')
  assert.equal(jsonlResult.entries.length, 1)

  const cmdResult = await collectCommand({
    command: process.execPath,
    args: ['-e', 'console.log(JSON.stringify({ status: "complete", entries: [{ askedAt: "2026-01-02T09:00:00.000Z", question: "From cmd", answer: "Cmd answer" }] }))'],
    date,
    timeZone,
  })
  assert.equal(cmdResult.entries[0].question, 'From cmd')

  const merged = await runCollectors({
    date,
    timeZone,
    sources: [
      { name: 'one', type: 'jsonl', dataDir: genericDir, projects: [project], cwdField: 'meta.cwd', roleField: 'kind', contentField: 'body', timestampField: 'at', userRoles: ['human'], assistantRoles: ['bot'] },
      { name: 'two', type: 'command', command: process.execPath, args: ['-e', 'console.log(JSON.stringify({ status: "partial", entries: [{ askedAt: "2026-01-02T08:00:00.000Z", question: "Custom harness Q", answer: "Custom harness A" }, { askedAt: "2026-01-02T09:00:00.000Z", question: "Second Q", answer: null }] }))'] },
    ],
  })
  assert.equal(merged.status, 'partial')
  assert.equal(merged.entries.length, 2)
  assert.equal(merged.sources.length, 2)

  const dupCheck = mergeSnapshots([
    { status: 'complete', entries: [{ askedAt: '2026-01-02T01:00:00.000Z', question: 'Q', answer: 'A' }] },
    { status: 'complete', entries: [{ askedAt: '2026-01-02T01:00:00.000Z', question: 'Q', answer: 'A' }] },
  ], { date, timeZone })
  assert.equal(dupCheck.entries.length, 1)

  const privateDir = join(root, '.private')
  mkdirSync(privateDir, { mode: 0o700 })
  const cfgPath = join(privateDir, 'sources.json')
  writeFileSync(cfgPath, JSON.stringify({ timeZone, sources: [{ type: 'codex', projects: [project] }] }), { mode: 0o644 })
  assert.throws(() => loadSourcesConfig(root, cfgPath), /权限过宽/)
  chmodSync(cfgPath, 0o600)
  assert.equal(loadSourcesConfig(root, cfgPath).sources.length, 1)
})
