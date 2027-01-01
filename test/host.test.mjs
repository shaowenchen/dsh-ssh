import test from 'node:test'
import assert from 'node:assert/strict'
import { chmod, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import { apply, name, inject } from '../lib/index.js'

function assertLossless(value, path = '$') {
  if (Array.isArray(value)) {
    value.forEach((item, index) => assertLossless(item, `${path}[${index}]`))
    return
  }
  if (value && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) {
      assert.notEqual(item, undefined, `${path}.${key} must not be undefined`)
      assertLossless(item, `${path}.${key}`)
    }
    return
  }
  if (typeof value === 'number') {
    assert.ok(Number.isFinite(value), `${path} must be finite`)
  }
}

async function fakeSsh() {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-ssh-host-'))
  const file = join(dir, 'ssh')
  await writeFile(file, '#!/bin/sh\necho "ARGS:$*"\nexit 0\n', 'utf8')
  await chmod(file, 0o755)
  return file
}

function makeTerminalHandle() {
  const output = new PassThrough()
  let resolveDone
  const done = new Promise((resolve) => { resolveDone = resolve })
  const handle = {
    pid: 4242,
    output,
    done,
    writes: [],
    resizes: [],
    terminated: false,
    exits: false,
    async write(data) { this.writes.push(data) },
    async resize(cols, rows) { this.resizes.push([cols, rows]) },
    async terminate() {
      if (this.terminated) return
      this.terminated = true
      this.exit(0)
    },
    exit(code = 0, signal = null) {
      if (this.exits) return
      this.exits = true
      output.end()
      resolveDone({ exitCode: code, signal })
    },
    async inspectForeground() { return undefined },
    async inspectActivity() { return { state: 'unknown', revision: 0 } },
    async signalForeground() { return 0 },
  }
  return handle
}

async function setup(configOverride = {}, { omitConfig = false } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'dsh-ssh-host-'))
  const configFile = join(root, 'config')
  const recordsDir = join(root, 'records')
  await writeFile(configFile, [
    'Host web',
    '  HostName 10.0.0.1',
    '  User deploy',
    '  Port 2200',
    '',
    'Host bastion',
    '  HostName bastion.example',
    '',
  ].join('\n'), 'utf8')
  const sshBinary = await fakeSsh()
  const stored = new Map()
  const table = {
    get: (key) => stored.get(key),
    put: async (key, value) => { stored.set(key, JSON.parse(JSON.stringify(value))) },
    delete: async (key) => { stored.delete(key) },
  }
  const routes = new Map()
  let route
  let tool
  const spawnedSpecs = []
  const terminals = []
  const sessionPrompts = []
  const createdSessions = []
  const liveSessions = []
  const workspaceSessionIds = []
  const systemContexts = []
  const workspaces = [{
    sessionIds: workspaceSessionIds,
    async attachSession(sessionId) { workspaceSessionIds.push(sessionId) },
  }]
  const services = {
    subprocess: {
      async resolveExecutable(name) {
        return name.includes('/') ? name : `/usr/bin/${name}`
      },
      async spawnTerminal(spec) {
        spawnedSpecs.push(spec)
        const handle = makeTerminalHandle()
        terminals.push(handle)
        return handle
      },
    },
    storageDomain: {
      open: async () => ({
        table: () => table,
        close: async () => {},
      }),
    },
    connection: {
      fetch: {
        register: (spec) => {
          routes.set(spec.path, spec)
          if (spec.path === '/api/dsh.ssh') route = spec
          return () => {}
        },
      },
    },
    tools: {
      register: (definition) => { tool = definition; return () => {} },
    },
    systemPrompt: {
      context: (definition) => { systemContexts.push(definition); return () => {} },
      getContextOrder: () => 100,
    },
    sessionController: {
      async create({ cwd }) {
        const sessionId = `summary-${createdSessions.length + 1}`
        createdSessions.push({ sessionId, cwd })
        liveSessions.push(sessionId)
        return { sessionId }
      },
      async list() {
        return { items: liveSessions.map((sessionId) => ({ sessionId })) }
      },
      async rename({ sessionId }) {
        if (!liveSessions.includes(sessionId)) {
          const error = new Error('session/not-found')
          error.code = 'session/not-found'
          throw error
        }
      },
      async prompt(input) { sessionPrompts.push(input); return {} },
    },
    workspaceRegistry: {
      list: () => workspaces,
      environments: { mainDirectory: () => root },
    },
  }
  const disposers = []
  const ctx = {
    logger: { warn() {}, error() {}, info() {} },
    fiber: {},
    get(service) { return services[service] },
    ...services,
    inject(_deps, callback) { callback(ctx); return () => {} },
    effect(fn) {
      const disposer = fn()
      if (typeof disposer === 'function') disposers.push(disposer)
      return () => {}
    },
  }
  const envBackup = {}
  if (omitConfig) {
    for (const key of ['DSH_SSH_CONFIG', 'DSH_HOME']) envBackup[key] = process.env[key]
    process.env.DSH_SSH_CONFIG = configFile
    process.env.DSH_HOME = root
  }
  apply(ctx, omitConfig ? undefined : {
    configFile,
    recordDir: recordsDir,
    connectTimeoutSec: 2,
    execTimeoutSec: 2,
    maxOutputBytes: 4096,
    terminalBufferBytes: 8192,
    sshBinary,
    ...configOverride,
  })
  await new Promise((resolve) => setTimeout(resolve, 20))
  const requestFor = (method, body, query = '') => {
    const url = `http://localhost/api/dsh.ssh${query}`
    if (method === 'GET') return new Request(url)
    return new Request(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  }
  const call = async (method, body, query = '') => {
    const response = await route.fetch(requestFor(method, body, query))
    return { status: response.status, json: await response.json() }
  }
  const stream = async (id) => {
    const response = await route.fetch(requestFor('GET', null, `?stream=${encodeURIComponent(id)}`))
    assert.equal(response.status, 200)
    return response
  }
  return {
    root, configFile, recordsDir, call, stream, route, routes,
    getTool: () => tool,
    spawnedSpecs,
    terminals,
    sessionPrompts,
    createdSessions,
    liveSessions,
    workspaceSessionIds,
    systemContexts,
    stored,
    disposers,
    cleanup: async () => {
      for (const disposer of disposers) {
        try { await disposer() } catch { /* ignore */ }
      }
      for (const [key, value] of Object.entries(envBackup)) {
        if (value === undefined) delete process.env[key]
        else process.env[key] = value
      }
    },
  }
}

test('exports the expected plugin identity', () => {
  assert.equal(name, 'dsh-ssh')
  assert.deepEqual(inject, [])
})

test('registers route and tool, persists preferences, and lists config hosts', async () => {
  const fixture = await setup()
  try {
    const initial = await fixture.call('GET')
    assert.equal(initial.status, 200)
    assert.equal(initial.json.ok, true)
    assert.deepEqual(initial.json.hosts.map((host) => host.alias), ['bastion', 'web'])
    assert.deepEqual(initial.json.connections, [])
    assert.equal(initial.json.storage, 'persistent')
    const web = initial.json.hosts.find((host) => host.alias === 'web')
    assert.equal(web.hostname, '10.0.0.1')
    assert.equal(web.port, 2200)
    assert.equal(web.command, 'ssh web')

    const saved = await fixture.call('POST', { op: 'setPref', key: 'web', tags: ['prod', 'prod'], note: 'primary' })
    assert.equal(saved.status, 200)
    const updated = saved.json.snapshot.hosts.find((host) => host.alias === 'web')
    assert.deepEqual(updated.tags, ['prod'])
    assert.equal(updated.note, 'primary')

    const added = await fixture.call('POST', { op: 'addHost', name: 'manual', hostname: '203.0.113.4', user: 'root', port: 2222 })
    assert.equal(added.status, 200)
    assert.equal(added.json.key, 'manual')
    const manual = added.json.snapshot.hosts.find((host) => host.key === 'manual')
    assert.equal(manual.command, 'ssh manual')
    assert.equal(manual.hostname, '203.0.113.4')
    assert.equal(manual.user, 'root')
    assert.equal(manual.port, 2222)
    assert.equal(manual.source, 'config')
    let configText = await readFile(fixture.configFile, 'utf8')
    assert.match(configText, /Host manual\n  HostName 203\.0\.113\.4\n  Port 2222\n  User root/)

    const duplicate = await fixture.call('POST', { op: 'addHost', name: 'manual', hostname: '203.0.113.5' })
    assert.equal(duplicate.status, 400)
    assert.match(duplicate.json.error, /already exists/)

    const removed = await fixture.call('POST', { op: 'removeHost', key: added.json.key })
    assert.equal(removed.status, 200)
    assert.equal(removed.json.snapshot.hosts.some((host) => host.key === 'manual'), false)
    configText = await readFile(fixture.configFile, 'utf8')
    assert.doesNotMatch(configText, /Host manual/)

    const testResult = await fixture.call('POST', { op: 'test', key: 'web' })
    assert.equal(testResult.status, 200)
    assert.equal(testResult.json.result.reachable, true)
    assert.match(testResult.json.result.stdout, /ARGS:.*-- web echo DSH_SSH_OK/)

    const execResult = await fixture.call('POST', { op: 'exec', key: 'web', command: 'uptime', timeoutSec: 2 })
    assert.equal(execResult.status, 200)
    assert.equal(execResult.json.result.ok, true)
    assert.match(execResult.json.result.stdout, /ARGS:.*-- web uptime/)

    const openResult = await fixture.call('POST', { op: 'open', key: 'web', cols: 100, rows: 30 })
    assert.equal(openResult.status, 200)
    const connection = openResult.json.connection
    assert.ok(connection.id)
    assert.equal(connection.alias, 'web')
    assert.equal(connection.state, 'running')
    assert.equal(connection.cols, 100)
    assert.equal(connection.rows, 30)
    assert.equal(openResult.json.snapshot.connections.length, 1)
    assert.equal(openResult.json.snapshot.connections[0].id, connection.id)
    assert.equal(fixture.terminals.length, 1)
    const spec = fixture.spawnedSpecs[0]
    assert.ok(spec.argv.includes('--'))
    assert.equal(spec.argv.at(-1), 'web')
    assert.ok(spec.argv.includes('ConnectTimeout=2'))
    assert.equal(spec.terminalType, 'xterm-256color')
    assert.equal(spec.env.HOME !== undefined, true)
    assert.equal(spec.cwd, homedir())
    assert.equal(spec.cols, 100)
    assert.equal(spec.rows, 30)

    const resized = await fixture.call('POST', { op: 'connection.resize', id: connection.id, cols: 120, rows: 40 })
    assert.equal(resized.status, 200)
    assert.deepEqual(fixture.terminals[0].resizes.at(-1), [120, 40])

    const written = await fixture.call('POST', { op: 'connection.write', id: connection.id, data: 'ls\r' })
    assert.equal(written.status, 200)
    assert.deepEqual(fixture.terminals[0].writes, ['ls\r'])

    const streamResponse = await fixture.stream(connection.id)
    const textPromise = streamResponse.text()
    fixture.terminals[0].output.write('welcome\r\n')
    const closed = await fixture.call('POST', { op: 'connection.close', id: connection.id })
    assert.equal(closed.status, 200)
    assert.equal(closed.json.snapshot.connections.length, 0)
    assert.equal(fixture.terminals[0].terminated, true)
    const text = await textPromise
    assert.match(text, /"type":"snapshot"/)
    assert.match(text, /"type":"output","data":"welcome\\r\\n"/)
    assert.equal(openResult.json.snapshot.connections[0].id, connection.id)

    const unknown = await fixture.call('POST', { op: 'test', key: 'missing' })
    assert.equal(unknown.status, 400)
    assert.equal(unknown.json.ok, false)
    assert.match(unknown.json.error, /unknown SSH host/)
  } finally {
    await fixture.cleanup()
  }
})

test('connections are plugin-level, stream output, and survive without a session', async () => {
  const fixture = await setup()
  try {
    const opened = await fixture.call('POST', { op: 'open', key: 'bastion', cols: 80, rows: 24 })
    assert.equal(opened.status, 200)
    const id = opened.json.connection.id

    const snapshot = await fixture.call('GET')
    assert.equal(snapshot.json.connections.length, 1)
    assert.equal(snapshot.json.connections[0].id, id)
    assert.equal(snapshot.json.connections[0].state, 'running')

    const response = await fixture.stream(id)
    const reading = response.text()
    fixture.terminals[0].output.write('hello from remote\r\n')
    fixture.terminals[0].exit(0)
    const text = await reading
    assert.match(text, /"type":"snapshot"/)
    assert.match(text, /"type":"output","data":"hello from remote\\r\\n"/)
    assert.match(text, /"type":"exit"/)

    const afterExit = await fixture.call('GET')
    assert.equal(afterExit.json.connections[0].state, 'exited')
    const closed = await fixture.call('POST', { op: 'connection.close', id })
    assert.equal(closed.status, 200)
    assert.deepEqual(closed.json.snapshot.connections, [])
  } finally {
    await fixture.cleanup()
  }
})

test('total connections are bounded by maxConnections', async () => {
  const fixture = await setup({ maxConnections: 1 })
  try {
    const first = await fixture.call('POST', { op: 'open', key: 'web' })
    assert.equal(first.status, 200)
    const second = await fixture.call('POST', { op: 'open', key: 'bastion' })
    assert.equal(second.status, 400)
    assert.match(second.json.error, /connection limit/i)
  } finally {
    await fixture.cleanup()
  }
})

test('closes every connection for one host without closing other hosts', async () => {
  const fixture = await setup()
  try {
    await fixture.call('POST', { op: 'open', key: 'web' })
    await fixture.call('POST', { op: 'open', key: 'web' })
    await fixture.call('POST', { op: 'open', key: 'bastion' })
    assert.equal(fixture.terminals.length, 3)
    const before = await fixture.call('GET')
    assert.equal(before.json.connections.length, 3)

    const closed = await fixture.call('POST', { op: 'connection.closeHost', key: 'web' })
    assert.equal(closed.status, 200)
    assert.equal(closed.json.closed, 2)
    assert.equal(closed.json.snapshot.connections.length, 1)
    assert.equal(closed.json.snapshot.connections[0].alias, 'bastion')
    assert.deepEqual(fixture.terminals.map((handle) => handle.terminated), [true, true, false])

    const missing = await fixture.call('POST', { op: 'connection.closeHost', key: 'web' })
    assert.equal(missing.status, 200)
    assert.equal(missing.json.closed, 0)
  } finally {
    await fixture.cleanup()
  }
})

test('closes an arbitrary set of connections', async () => {
  const fixture = await setup()
  try {
    await fixture.call('POST', { op: 'open', key: 'web' })
    await fixture.call('POST', { op: 'open', key: 'bastion' })
    await fixture.call('POST', { op: 'open', key: 'web' })
    const before = await fixture.call('GET')
    assert.equal(before.json.connections.length, 3)
    const ids = before.json.connections.slice(0, 2).map((connection) => connection.id)

    const closed = await fixture.call('POST', { op: 'connection.closeMany', ids })
    assert.equal(closed.status, 200)
    assert.equal(closed.json.closed, 2)
    assert.equal(closed.json.snapshot.connections.length, 1)
    assert.equal(fixture.terminals.filter((handle) => handle.terminated).length, 2)
    assert.equal(fixture.terminals.filter((handle) => !handle.terminated).length, 1)
  } finally {
    await fixture.cleanup()
  }
})

test('coalesces rapid output frames without losing or reordering terminal data', async () => {
  const fixture = await setup()
  try {
    const opened = await fixture.call('POST', { op: 'open', key: 'bastion', cols: 80, rows: 24 })
    assert.equal(opened.status, 200)
    const id = opened.json.connection.id
    const reading = (await fixture.stream(id)).text()
    let expected = ''
    for (let index = 0; index < 500; index += 1) {
      const chunk = `chunk-${String(index).padStart(3, '0')}\n`
      expected += chunk
      fixture.terminals[0].output.write(chunk)
    }
    fixture.terminals[0].exit(0)
    const text = await reading
    const outputEvents = text.trim().split('\n').filter(Boolean)
      .map((line) => JSON.parse(line))
      .filter((event) => event.type === 'output')
    const received = outputEvents.map((event) => event.data).join('')
    assert.equal(received, expected)
    assert.ok(outputEvents.length < 500, 'rapid output chunks should be coalesced')
  } finally {
    await fixture.cleanup()
  }
})

test('orders concurrent connection writes by session sequence', async () => {
  const fixture = await setup()
  try {
    const opened = await fixture.call('POST', { op: 'open', key: 'bastion', cols: 80, rows: 24 })
    assert.equal(opened.status, 200)
    const id = opened.json.connection.id
    const results = await Promise.all([2, 0, 1].map((seq) => fixture.call('POST', {
      op: 'connection.write',
      id,
      data: `part-${seq}`,
      session: 'session-a',
      sessionOrder: 1000,
      seq,
    })))
    assert.ok(results.every((result) => result.status === 200))
    assert.deepEqual(fixture.terminals[0].writes, ['part-0', 'part-1', 'part-2'])

    await fixture.call('POST', {
      op: 'connection.write',
      id,
      data: 'new',
      session: 'session-b',
      sessionOrder: 2000,
      seq: 0,
    })
    const stale = await fixture.call('POST', {
      op: 'connection.write',
      id,
      data: 'old',
      session: 'session-a',
      sessionOrder: 1000,
      seq: 3,
    })
    assert.equal(stale.status, 200)
    assert.deepEqual(fixture.terminals[0].writes, ['part-0', 'part-1', 'part-2', 'new'])
  } finally {
    await fixture.cleanup()
  }
})

test('records a connection per host and redacts password input', async () => {
  const fixture = await setup()
  try {
    const opened = await fixture.call('POST', { op: 'open', key: 'web' })
    const id = opened.json.connection.id
    const recordPath = opened.json.connection.recordPath
    assert.ok(recordPath)
    assert.equal(recordPath.startsWith(fixture.recordsDir), true)

    fixture.terminals[0].output.write('Password: ')
    await new Promise((resolve) => setTimeout(resolve, 25))
    await fixture.call('POST', { op: 'connection.write', id, data: 'supersecret\r' })
    await fixture.call('POST', { op: 'connection.write', id, data: 'echo hello\r' })
    fixture.terminals[0].output.write('\r\nhello\r\n')
    await new Promise((resolve) => setTimeout(resolve, 25))
    await fixture.call('POST', { op: 'connection.close', id })

    const text = await readFile(recordPath, 'utf8')
    assert.equal(text.includes('supersecret'), false)
    const events = text.trim().split('\n').filter(Boolean).map((line) => JSON.parse(line))
    assert.equal(events[0].type, 'session')
    assert.ok(events.some((event) => event.type === 'input' && event.redacted === true))
    assert.ok(events.some((event) => event.type === 'input' && event.data.includes('echo hello')))
    assert.ok(events.some((event) => event.type === 'output' && event.data.includes('hello')))
    assert.equal(events.at(-1).type, 'end')
  } finally {
    await fixture.cleanup()
  }
})

test('allows session recording to be disabled', async () => {
  const fixture = await setup({ recordSessions: false })
  try {
    const opened = await fixture.call('POST', { op: 'open', key: 'web' })
    assert.equal(opened.status, 200)
    assert.equal(opened.json.connection.recordPath, null)
  } finally {
    await fixture.cleanup()
  }
})

test('computes SSH statistics and creates and reuses a summary session', async () => {
  const fixture = await setup()
  try {
    const opened = await fixture.call('POST', { op: 'open', key: 'web' })
    const id = opened.json.connection.id
    await fixture.call('POST', { op: 'connection.write', id, data: 'echo hello\r' })
    fixture.terminals[0].output.write('\r\nhello\r\n')
    await new Promise((resolve) => setTimeout(resolve, 25))
    await fixture.call('POST', { op: 'connection.close', id })

    const stats = await fixture.call('GET', null, '?stats=today')
    assert.equal(stats.status, 200)
    assert.equal(stats.json.stats.hosts.total, 2)
    assert.equal(stats.json.stats.recording.sessions, 1)
    assert.ok(stats.json.stats.recording.bytes > 0)
    assert.equal(stats.json.stats.perHost[0].alias, 'web')
    assert.equal(stats.json.stats.perHost[0].inputLines, 1)
    assert.equal(stats.json.stats.recentSessions[0].commands, undefined)

    const summary = await fixture.call('POST', { op: 'summarizePeriods' })
    assert.equal(summary.status, 200)
    assert.equal(summary.json.sessionId, 'summary-1')
    assert.equal(summary.json.title, 'ssh-daily')
    assert.equal(fixture.createdSessions.length, 1)
    assert.equal(fixture.sessionPrompts.length, 3)
    assert.match(fixture.sessionPrompts[0].content[0].text, /SSH 操作记录摘要/)
    assert.match(fixture.sessionPrompts[0].content[0].text, /echo hello/)

    const again = await fixture.call('POST', { op: 'summarizePeriods' })
    assert.equal(again.status, 200)
    assert.equal(again.json.sessionId, 'summary-1')
    assert.equal(fixture.createdSessions.length, 1)
    assert.equal(fixture.workspaceSessionIds.length, 1)
    assert.equal(fixture.sessionPrompts.length, 6)

    const selected = await fixture.call('POST', { op: 'summarizePeriod', period: 'all' })
    assert.equal(selected.status, 200)
    assert.equal(selected.json.sessionId, 'summary-1')
    assert.equal(selected.json.period, 'all')
    assert.equal(fixture.sessionPrompts.length, 7)
    assert.match(fixture.sessionPrompts[6].content[0].text, /总结全部的远程操作情况/)
  } finally {
    await fixture.cleanup()
  }
})

test('creates and reuses one ask session per host', async () => {
  const fixture = await setup()
  try {
    const opened = await fixture.call('POST', { op: 'open', key: 'web' })
    assert.equal(opened.status, 200)
    const first = await fixture.call('POST', { op: 'ensureAsk', key: 'web' })
    assert.equal(first.status, 200)
    assert.equal(first.json.sessionId, 'summary-1')
    assert.equal(first.json.title, 'ssh-web')
    assert.equal(first.json.created, true)
    assert.deepEqual(fixture.workspaceSessionIds, ['summary-1'])

    const reused = await fixture.call('POST', { op: 'ensureAsk', key: 'web' })
    assert.equal(reused.status, 200)
    assert.equal(reused.json.sessionId, 'summary-1')
    assert.equal(reused.json.created, false)
    assert.equal(fixture.createdSessions.length, 1)

    const other = await fixture.call('POST', { op: 'ensureAsk', key: 'bastion' })
    assert.equal(other.status, 200)
    assert.equal(other.json.sessionId, 'summary-2')
    assert.equal(other.json.title, 'ssh-bastion')
    assert.equal(fixture.createdSessions.length, 2)

    const fresh = await fixture.call('POST', { op: 'ensureAsk', key: 'web', fresh: true })
    assert.equal(fresh.status, 200)
    assert.equal(fresh.json.sessionId, 'summary-3')
    assert.equal(fresh.json.created, true)
    assert.equal(fixture.createdSessions.length, 3)
    assert.deepEqual(fixture.workspaceSessionIds, ['summary-1', 'summary-2', 'summary-3'])
  } finally {
    await fixture.cleanup()
  }
})

test('recreates an ask session whose stored conversation was deleted', async () => {
  const fixture = await setup()
  try {
    const first = await fixture.call('POST', { op: 'ensureAsk', key: 'web' })
    assert.equal(first.status, 200)
    assert.equal(first.json.sessionId, 'summary-1')
    assert.equal(first.json.created, true)

    fixture.liveSessions.splice(fixture.liveSessions.indexOf('summary-1'), 1)
    const recreated = await fixture.call('POST', { op: 'ensureAsk', key: 'web' })
    assert.equal(recreated.status, 200)
    assert.equal(recreated.json.sessionId, 'summary-2')
    assert.equal(recreated.json.created, true)
    assert.equal(fixture.createdSessions.length, 2)
    assert.equal(fixture.workspaceSessionIds.includes('summary-2'), true)
  } finally {
    await fixture.cleanup()
  }
})

test('binds Ask sessions to their host for ssh_manage and prompt context', async () => {
  const fixture = await setup()
  try {
    const opened = await fixture.call('POST', { op: 'ensureAsk', key: 'web' })
    assert.equal(opened.status, 200)
    const sessionId = opened.json.sessionId
    const tool = fixture.getTool()
    const hostContext = fixture.systemContexts.find((context) => context.name === 'dsh-ssh:host')
    assert.ok(hostContext)
    const askText = hostContext.text({ session: { id: sessionId } })
    assert.match(askText, /"web"/)
    assert.match(askText, /deploy@10\.0\.0\.1:2200/)
    assert.match(askText, /action "exec"/)
    assert.match(askText, /omit host/)
    assert.equal(hostContext.text({ session: { id: 'not-an-ask-session' } }), '')
    assert.equal(hostContext.text({}), '')

    const executed = await tool.execute(
      { action: 'exec', command: 'whoami' },
      { signal: new AbortController().signal, agent: { id: sessionId } },
    )
    assert.equal(executed.ok, true)
    assert.equal(executed.hostKey, 'web')
    assert.equal(executed.alias, 'web')
    assertLossless(executed)

    const otherAsk = await fixture.call('POST', { op: 'ensureAsk', key: 'bastion' })
    const otherResult = await tool.execute(
      { action: 'exec', command: 'hostname' },
      { signal: new AbortController().signal, agent: { session: { id: otherAsk.json.sessionId } } },
    )
    assert.equal(otherResult.alias, 'bastion')
    assertLossless(otherResult)

    await assert.rejects(
      () => tool.execute(
        { action: 'exec', command: 'hostname' },
        { signal: new AbortController().signal, agent: { id: 'not-an-ask-session' } },
      ),
      /host is required/,
    )
  } finally {
    await fixture.cleanup()
  }
})

test('runs ssh_manage exec inside the selected live connection tab', async () => {
  const fixture = await setup()
  try {
    const ask = await fixture.call('POST', { op: 'ensureAsk', key: 'web' })
    assert.equal(ask.status, 200)
    const sessionId = ask.json.sessionId
    const opened = await fixture.call('POST', { op: 'open', key: 'web' })
    assert.equal(opened.status, 200)
    const connectionId = opened.json.connection.id

    const bound = await fixture.call('POST', { op: 'setAskConnection', key: 'web', connectionId })
    assert.equal(bound.status, 200)
    assert.equal(bound.json.connectionId, connectionId)
    const wrongHost = await fixture.call('POST', {
      op: 'setAskConnection',
      key: 'bastion',
      connectionId,
    })
    assert.equal(wrongHost.status, 400)

    const tool = fixture.getTool()
    const pending = tool.execute(
      { action: 'exec', command: 'echo hello' },
      { signal: new AbortController().signal, agent: { id: sessionId } },
    )
    const handle = fixture.terminals[0]
    for (let attempt = 0; attempt < 100 && handle.writes.length === 0; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 5))
    }
    assert.equal(handle.writes.length, 1)
    const written = handle.writes[0]
    assert.match(written, /__DSH_SSH_BEGIN_%s__/)
    assert.match(written, /__DSH_SSH_END_%s__:%s/)
    const token = /__DSH_SSH_BEGIN_%s__\\n' '([^']+)'/.exec(written)?.[1]
    assert.ok(token)
    const script = Buffer.from(
      /__dsh_script=\$\(printf %s '([^']+)'/.exec(written)?.[1] ?? '',
      'base64',
    ).toString('utf8')
    assert.equal(script, 'echo hello')

    // Simulate the terminal echo plus the shell's marker-framed output.
    handle.output.write(`user@host:~$ ${written}`)
    handle.output.write(`\r\n__DSH_SSH_BEGIN_${token}__\r\nhello\r\n__DSH_SSH_END_${token}__:0\r\n`)
    const result = await pending
    assert.equal(result.ok, true)
    assert.equal(result.exitCode, 0)
    assert.equal(result.output, 'hello')
    assert.equal(result.connectionId, connectionId)
    assert.equal(result.alias, 'web')
    assertLossless(result)
  } finally {
    await fixture.cleanup()
  }
})

test('collects statistics when plugin config is omitted', async () => {
  const fixture = await setup({}, { omitConfig: true })
  try {
    const stats = await fixture.call('GET', null, '?stats=today')
    assert.equal(stats.status, 200)
    assert.equal(stats.json.stats.period, 'today')
    assert.equal(stats.json.stats.hosts.total, 2)
  } finally {
    await fixture.cleanup()
  }
})

test('removing a configured host edits the config file and closes only its connections', async () => {
  const fixture = await setup()
  try {
    const opened = await fixture.call('POST', { op: 'open', key: 'web' })
    assert.equal(opened.status, 200)
    const webConnectionId = opened.json.connection.id
    const other = await fixture.call('POST', { op: 'open', key: 'bastion' })
    assert.equal(other.status, 200)

    const removed = await fixture.call('POST', { op: 'removeHost', key: 'web' })
    assert.equal(removed.status, 200)
    assert.equal(removed.json.closed, 1)
    assert.equal(removed.json.snapshot.connections.some((connection) => connection.id === webConnectionId), false)
    assert.equal(removed.json.snapshot.connections.length, 1)
    assert.equal(removed.json.snapshot.connections[0].alias, 'bastion')
    assert.equal(removed.json.snapshot.hosts.some((host) => host.alias === 'web'), false)
    const configText = await readFile(fixture.configFile, 'utf8')
    assert.doesNotMatch(configText, /Host web/)
    assert.match(configText, /Host bastion/)
    assert.deepEqual(fixture.terminals.map((handle) => handle.terminated), [true, false])
  } finally {
    await fixture.cleanup()
  }
})

test('updating a configured host edits its Host block and closes connections when the alias changes', async () => {
  const fixture = await setup()
  try {
    const opened = await fixture.call('POST', { op: 'open', key: 'web' })
    assert.equal(opened.status, 200)
    const updated = await fixture.call('POST', {
      op: 'updateHost',
      key: 'web',
      name: 'web2',
      hostname: '10.0.0.2',
      user: 'root',
      port: 2222,
    })
    assert.equal(updated.status, 200)
    assert.equal(updated.json.key, 'web2')
    assert.equal(updated.json.previousKey, 'web')
    assert.equal(updated.json.closed, 1)
    assert.equal(fixture.terminals[0].terminated, true)
    assert.equal(updated.json.snapshot.hosts.some((host) => host.alias === 'web'), false)
    const web2 = updated.json.snapshot.hosts.find((host) => host.alias === 'web2')
    assert.equal(web2.hostname, '10.0.0.2')
    assert.equal(web2.user, 'root')
    assert.equal(web2.port, 2222)
    const configText = await readFile(fixture.configFile, 'utf8')
    assert.match(configText, /Host web2\n  HostName 10\.0\.0\.2\n  Port 2222\n  User root/)
    assert.doesNotMatch(configText, /Host web\n/)
  } finally {
    await fixture.cleanup()
  }
})

test('cloning a host writes a new config block and copies its plugin metadata', async () => {
  const fixture = await setup()
  try {
    await fixture.call('POST', { op: 'setPref', key: 'web', tags: ['prod'], note: 'primary' })
    const cloned = await fixture.call('POST', {
      op: 'cloneHost',
      key: 'web',
      name: 'web-copy',
      hostname: '10.0.0.9',
      user: 'root',
      port: 2222,
    })
    assert.equal(cloned.status, 200)
    assert.equal(cloned.json.key, 'web-copy')
    const copy = cloned.json.snapshot.hosts.find((host) => host.alias === 'web-copy')
    assert.equal(copy.hostname, '10.0.0.9')
    assert.equal(copy.user, 'root')
    assert.equal(copy.port, 2222)
    assert.deepEqual(copy.tags, ['prod'])
    assert.equal(copy.note, 'primary')
    const configText = await readFile(fixture.configFile, 'utf8')
    assert.match(configText, /Host web-copy\n  HostName 10\.0\.0\.9\n  Port 2222\n  User root/)
    assert.match(configText, /Host web\n/)
  } finally {
    await fixture.cleanup()
  }
})

test('pins TOTP entries, copies their current codes and never returns the secret in snapshots', async () => {
  const fixture = await setup()
  try {
    const added = await fixture.call('POST', {
      op: 'addTotp',
      label: 'GitHub',
      secret: 'JBSWY3DPEHPK3PXP',
    })
    assert.equal(added.status, 200)
    assert.equal(added.json.totp.label, 'GitHub')
    assert.equal('secret' in added.json.totp, false)
    assert.equal(added.json.snapshot.totp.length, 1)
    assert.equal('secret' in added.json.snapshot.totp[0], false)

    const codes = await fixture.call('GET', null, '?totp=1')
    assert.equal(codes.status, 200)
    assert.equal(codes.json.totp.length, 1)
    assert.match(codes.json.totp[0].code, /^\d{6}$/)
    assert.equal('secret' in codes.json.totp[0], false)

    const removed = await fixture.call('POST', { op: 'removeTotp', id: added.json.totp.id })
    assert.equal(removed.status, 200)
    assert.equal(removed.json.snapshot.totp.length, 0)
  } finally {
    await fixture.cleanup()
  }
})

test('the ssh_manage tool shares list, get, test, exec and connect operations', async () => {
  const fixture = await setup()
  try {
    const tool = fixture.getTool()
    assert.equal(tool.name, 'ssh_manage')
    const listed = await tool.execute({ action: 'list', query: 'web' }, { signal: new AbortController().signal })
    assert.equal(listed.total, 1)
    assert.equal(listed.hosts[0].alias, 'web')
    assertLossless(listed)

    const got = await tool.execute({ action: 'get', host: 'web' }, { signal: new AbortController().signal })
    assert.equal(got.hostname, '10.0.0.1')
    assert.ok(got.options.some((option) => option.key === 'hostname'))
    assertLossless(got)

    const tested = await tool.execute({ action: 'test', host: 'web' }, { signal: new AbortController().signal })
    assert.equal(tested.reachable, true)
    assertLossless(tested)

    const executed = await tool.execute({ action: 'exec', host: 'web', command: 'whoami' }, { signal: new AbortController().signal })
    assert.equal(executed.ok, true)
    assertLossless(executed)

    const connected = await tool.execute({ action: 'connect', host: 'bastion' }, { signal: new AbortController().signal })
    assert.ok(connected.id)
    assert.equal(connected.alias, 'bastion')
    assertLossless(connected)
    assert.equal(fixture.terminals.length, 1)
    assert.equal(fixture.terminals[0].writes.length, 0)
    const snapshot = await fixture.call('GET')
    assert.equal(snapshot.json.connections.length, 1)
  } finally {
    await fixture.cleanup()
  }
})
