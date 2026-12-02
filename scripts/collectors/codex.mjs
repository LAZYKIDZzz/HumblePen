import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { collect as collectCodexTurns } from '../collect-codex.mjs'
import { normalizeProjectPaths } from './core.mjs'

function connectCodexAppServer() {
  const server = spawn('codex', ['app-server'], { stdio: ['pipe', 'pipe', 'ignore'] })
  const lines = createInterface({ input: server.stdout })
  const incoming = lines[Symbol.asyncIterator]()
  const closed = new Promise((_, reject) => {
    server.on('error', reject)
    server.stdin.on('error', reject)
    server.on('exit', () => reject(new Error('Codex App Server 已退出。')))
  })
  closed.catch(() => {})
  const send = payload => server.stdin.write(JSON.stringify(payload) + '\n')
  let id = 0
  async function request(method, params) {
    const requestId = ++id
    send({ id: requestId, method, params })
    const read = async () => {
      for (;;) {
        const line = await incoming.next()
        if (line.done) throw new Error('会话读取中断。')
        const response = JSON.parse(line.value)
        if (response.id !== requestId) continue
        if (response.error || !response.result) throw new Error('Codex 会话接口请求失败。')
        return response.result
      }
    }
    let timer
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Codex 会话接口读取超时。')), 20_000)
    })
    try {
      return await Promise.race([read(), closed, timeout])
    } finally {
      clearTimeout(timer)
    }
  }
  return {
    request,
    initialized: () => send({ method: 'initialized' }),
    close() {
      lines.close()
      server.stdin.end()
      server.kill()
    },
  }
}

export async function collectCodex(options) {
  const projects = normalizeProjectPaths(options.projects)
  const server = connectCodexAppServer()
  try {
    await server.request('initialize', { clientInfo: { name: 'humblepen', version: '1.0.0' } })
    server.initialized()
    return await collectCodexTurns(server.request, {
      projects,
      date: options.date,
      timeZone: options.timeZone,
      archived: Boolean(options.archived),
    })
  } finally {
    server.close()
  }
}
