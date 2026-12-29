/**
 * Plugin-level SSH terminal connections.
 *
 * Every connection owns one local PTY running the OpenSSH client. Connections
 * live in this plugin's Host process rather than in a Chat Session, so leaving
 * the SSH panel or switching Chat Sessions never closes them. Output is kept
 * in a bounded replay buffer for reconnecting browsers and streamed to
 * subscribers as newline-delimited JSON events.
 *
 * @module dsh-ssh/connections
 */

import { randomUUID } from 'node:crypto'
import { homedir } from 'node:os'
import { createSessionRecorder, stripTerminalAnsi } from './recorder.js'
import { buildSshArgv } from './ssh-core.js'

const MAX_INPUT_BYTES = 1024 * 1024
const MAX_SCRIPT_BYTES = 256 * 1024
const STREAM_QUEUE_BYTES = 2 * 1024 * 1024
const DEFAULT_BUFFER_BYTES = 512 * 1024
const DEFAULT_MAX_CONNECTIONS = 12
const MAX_COLS = 500
const MAX_ROWS = 200

function errorMessage(error) {
  return error instanceof Error ? error.message : String(error)
}

function clampInt(value, fallback, min, max) {
  const raw = Number(value)
  if (!Number.isFinite(raw)) return fallback
  return Math.min(max, Math.max(min, Math.trunc(raw)))
}

function terminalEnv() {
  const env = { HOME: homedir() }
  const names = [
    'USER', 'LOGNAME', 'LANG', 'LC_ALL', 'LC_CTYPE', 'DISPLAY',
    'SSH_AUTH_SOCK', 'SSH_AGENT_PID',
  ]
  for (const name of names) {
    const value = process.env[name]
    if (value !== undefined) env[name] = value
  }
  return env
}

function bufferText(connection) {
  return connection.bufferChunks.map((chunk) => chunk.text).join('')
}

function appendOutput(connection, text, maxBytes) {
  if (!text) return
  const bytes = Buffer.byteLength(text)
  connection.bufferChunks.push({ text, bytes })
  connection.bufferBytes += bytes
  while (connection.bufferBytes > maxBytes && connection.bufferChunks.length > 1) {
    const removed = connection.bufferChunks.shift()
    connection.bufferBytes -= removed.bytes
    connection.truncated = true
  }
  if (connection.bufferBytes > maxBytes && connection.bufferChunks.length === 1) {
    const buffer = Buffer.from(connection.bufferChunks[0].text)
    const tail = buffer.subarray(Math.max(0, buffer.length - maxBytes))
    const textTail = tail.toString('utf8')
    connection.bufferChunks = [{ text: textTail, bytes: Buffer.byteLength(textTail) }]
    connection.bufferBytes = Buffer.byteLength(textTail)
    connection.truncated = true
  }
}

function publicInfo(connection) {
  return {
    id: connection.id,
    hostKey: connection.hostKey,
    alias: connection.alias,
    hostname: connection.hostname,
    user: connection.user,
    port: connection.port,
    title: connection.title,
    command: connection.command,
    state: connection.state,
    exitCode: connection.exitCode,
    signal: connection.signal,
    error: connection.error,
    cols: connection.cols,
    rows: connection.rows,
    pid: connection.pid,
    createdAt: connection.createdAt,
    startedAt: connection.startedAt,
    endedAt: connection.endedAt,
    recordPath: connection.recorder?.path ?? null,
  }
}

/**
 * Create the connection manager for one plugin activation.
 *
 * @param {object} options
 * @param {object} options.ctx Host Cordis context.
 * @param {() => object} options.getConfig Current plugin configuration.
 * @param {(identifier: string) => object} options.resolveHost Resolve one host record.
 * @param {(host: object) => Promise<void> | void} [options.onOpened] Preference hook.
 * @param {object} [options.subprocess] Explicit subprocess service for tests.
 * @param {object} [options.logger] Logger override.
 */
export function createConnectionManager(options) {
  const {
    ctx,
    getConfig,
    resolveHost,
    onOpened,
    subprocess: explicitSubprocess,
    logger = ctx?.logger,
  } = options
  const connections = new Map()
  let disposed = false

  function subprocess() {
    const service = explicitSubprocess
      ?? (typeof ctx?.get === 'function' ? ctx.get('subprocess') : undefined)
      ?? ctx?.subprocess
    if (!service || typeof service.spawnTerminal !== 'function') {
      throw new Error('The subprocess terminal service is unavailable in this profile.')
    }
    return service
  }

  function requireConnection(id) {
    const connection = connections.get(String(id))
    if (!connection) throw new Error(`unknown SSH connection: ${id}`)
    return connection
  }

  function failPendingWrites(connection, error) {
    const state = connection.inputOrder
    if (!state || state.pending.size === 0) return
    for (const item of state.pending.values()) item.reject(error)
    state.pending.clear()
  }

  function dropPendingWrites(state) {
    for (const item of state.pending.values()) item.resolve()
    state.pending.clear()
  }

  function drainOrderedWrites(connection) {
    const state = connection.inputOrder
    if (!state || state.draining) return
    state.draining = (async () => {
      while (true) {
        const item = state.pending.get(state.nextSeq)
        if (!item) return
        state.pending.delete(state.nextSeq)
        state.nextSeq += 1
        try {
          connection.recorder?.input(item.data)
          await connection.handle.write(item.data)
          item.resolve()
        } catch (error) {
          item.reject(error)
        }
      }
    })().finally(() => {
      state.draining = null
      if (state.pending.has(state.nextSeq)) drainOrderedWrites(connection)
    })
  }

  function writeOrdered(connection, session, sessionOrder, seq, data) {
    if (connection.closing || connection.state !== 'running') {
      return Promise.reject(new Error('SSH connection is not running'))
    }
    const state = connection.inputOrder
    if (state.session !== session) {
      if (state.stale.has(session) || sessionOrder <= state.order) return Promise.resolve()
      if (state.session) {
        state.stale.add(state.session)
        if (state.stale.size > 8) state.stale.delete(state.stale.values().next().value)
      }
      dropPendingWrites(state)
      state.session = session
      state.order = sessionOrder
      state.nextSeq = 0
    } else if (sessionOrder > state.order) {
      state.order = sessionOrder
    }
    if (seq < state.nextSeq || state.pending.has(seq)) return Promise.resolve()
    return new Promise((resolve, reject) => {
      state.pending.set(seq, { data, resolve, reject })
      drainOrderedWrites(connection)
    })
  }

  function emit(connection, event) {
    for (const subscriber of [...connection.subscribers]) {
      try {
        subscriber(event)
      } catch {
        connection.subscribers.delete(subscriber)
      }
    }
  }

  async function finishRecorder(connection) {
    if (!connection.recorder) return
    try {
      await connection.recorder.finish({
        state: connection.state,
        exitCode: connection.exitCode,
        signal: connection.signal,
        error: connection.error,
      })
    } catch (error) {
      logger?.warn?.(`dsh-ssh: failed to finish session record: ${errorMessage(error)}`)
    }
  }

  async function readOutput(connection, config) {
    const maxBytes = Math.max(4096, Number(config.terminalBufferBytes) || DEFAULT_BUFFER_BYTES)
    const decoder = new TextDecoder()
    let pendingText = ''
    let flushHandle = null
    let lastFlushAt = 0
    const flushOutput = () => {
      if (flushHandle !== null) {
        clearImmediate(flushHandle)
        flushHandle = null
      }
      if (!pendingText) return
      const text = pendingText
      pendingText = ''
      appendOutput(connection, text, maxBytes)
      connection.recorder?.output(text)
      emit(connection, { type: 'output', data: text })
      lastFlushAt = Date.now()
    }
    const queueOutput = (text) => {
      if (!text) return
      pendingText += text
      if (pendingText.length >= 64 * 1024 || Date.now() - lastFlushAt >= 4) {
        flushOutput()
      } else if (flushHandle === null) {
        flushHandle = setImmediate(() => {
          flushHandle = null
          flushOutput()
        })
      }
    }
    try {
      for await (const chunk of connection.handle.output) {
        const text = typeof chunk === 'string' ? chunk : decoder.decode(chunk, { stream: true })
        queueOutput(text)
      }
      const tail = decoder.decode()
      queueOutput(tail)
    } catch (error) {
      connection.error = connection.error ?? errorMessage(error)
    } finally {
      flushOutput()
    }
    let outcome = null
    try {
      outcome = await connection.handle.done
    } catch (error) {
      connection.error = connection.error ?? errorMessage(error)
    }
        if (connection.state === 'running') {
          connection.state = outcome ? 'exited' : 'failed'
          connection.exitCode = outcome && typeof outcome.exitCode === 'number' ? outcome.exitCode : null
          connection.signal = outcome?.signal ?? null
          connection.endedAt = Date.now()
          failPendingWrites(connection, new Error('SSH connection is not running'))
          emit(connection, {
        type: 'exit',
        state: connection.state,
        exitCode: connection.exitCode,
        signal: connection.signal,
        error: connection.error,
      })
    }
    if (!connection.closing) await finishRecorder(connection)
  }

  async function open(identifier, request = {}) {
    if (disposed) throw new Error('The SSH connection manager is disposed')
    const config = getConfig()
    const host = resolveHost(identifier)
    const limit = clampInt(config.maxConnections, DEFAULT_MAX_CONNECTIONS, 1, 100)
    if (connections.size >= limit) throw new Error(`SSH connection limit reached (${limit})`)
    const terminal = subprocess()
    const binary = config.sshBinary || 'ssh'
    let resolved
    try {
      resolved = await terminal.resolveExecutable(binary)
    } catch (error) {
      throw new Error(`Cannot resolve SSH executable "${binary}": ${errorMessage(error)}`)
    }
    const cols = clampInt(request.cols, 120, 2, MAX_COLS)
    const rows = clampInt(request.rows, 36, 1, MAX_ROWS)
    const argv = buildSshArgv(host, {
      binary: resolved,
      batch: false,
      timeoutSec: config.connectTimeoutSec,
    })
    let handle
    try {
      handle = await terminal.spawnTerminal({
        argv,
        cwd: homedir(),
        env: terminalEnv(),
        rows,
        cols,
        terminalType: 'xterm-256color',
        shellActivity: false,
        graceMs: 1000,
      })
    } catch (error) {
      throw new Error(`Cannot start SSH: ${errorMessage(error)}`)
    }
    const now = Date.now()
    const connection = {
      id: randomUUID(),
      hostKey: host.key,
      alias: host.alias,
      hostname: host.hostname,
      user: host.user,
      port: host.port,
      title: `SSH ${host.alias}`.slice(0, 120),
      command: host.command,
      state: 'running',
      exitCode: null,
      signal: null,
      error: null,
      cols,
      rows,
      pid: handle.pid,
      createdAt: now,
      startedAt: now,
      endedAt: null,
      handle,
      bufferChunks: [],
      bufferBytes: 0,
      truncated: false,
      subscribers: new Set(),
      inputOrder: { session: null, order: -1, nextSeq: 0, pending: new Map(), stale: new Set(), draining: null },
    }
    connections.set(connection.id, connection)
    if (config.recordSessions !== false) {
      try {
        connection.recorder = await createSessionRecorder({
          recordDir: config.recordDir,
          host,
          connectionId: connection.id,
          startedAt: now,
          logger,
        })
      } catch (error) {
        logger?.warn?.(`dsh-ssh: failed to start session record: ${errorMessage(error)}`)
      }
    }
    connection.reading = readOutput(connection, config)
    if (typeof onOpened === 'function') {
      try {
        await onOpened(host)
      } catch (error) {
        logger?.warn?.(`dsh-ssh: connection preference update failed: ${errorMessage(error)}`)
      }
    }
    return publicInfo(connection)
  }

  function list() {
    return [...connections.values()].map(publicInfo)
  }

  function getInfo(id) {
    return publicInfo(requireConnection(id))
  }

  async function write(id, data, meta = {}) {
    if (typeof data !== 'string') throw new Error('connection input must be a string')
    const size = Buffer.byteLength(data)
    if (size === 0) return
    if (size > MAX_INPUT_BYTES) throw new Error(`connection input exceeds ${MAX_INPUT_BYTES} bytes`)
    const connection = requireConnection(id)
    if (connection.state !== 'running') throw new Error('SSH connection is not running')
    const session = typeof meta?.session === 'string' && meta.session ? meta.session : null
    const seq = Number.isSafeInteger(meta?.seq) && meta.seq >= 0 ? meta.seq : null
    const sessionOrder = Number.isFinite(meta?.sessionOrder) && meta.sessionOrder >= 0
      ? Number(meta.sessionOrder)
      : null
    if (!session || seq === null || sessionOrder === null) {
      connection.recorder?.input(data)
      await connection.handle.write(data)
      return
    }
    await writeOrdered(connection, session, sessionOrder, seq, data)
  }

  async function resize(id, cols, rows) {
    const connection = requireConnection(id)
    if (connection.state !== 'running') throw new Error('SSH connection is not running')
    const nextCols = clampInt(cols, connection.cols, 2, MAX_COLS)
    const nextRows = clampInt(rows, connection.rows, 1, MAX_ROWS)
    if (nextCols === connection.cols && nextRows === connection.rows) return
    await connection.handle.resize(nextCols, nextRows)
    connection.cols = nextCols
    connection.rows = nextRows
  }

  /**
   * Run one command or script as terminal input on a live connection and
   * capture its output between private markers, as if it had been typed.
   */
  function exec(id, script, options = {}) {
    if (typeof script !== 'string' || !script.trim()) return Promise.reject(new Error('script is required'))
    if (Buffer.byteLength(script) > MAX_SCRIPT_BYTES) {
      return Promise.reject(new Error(`script exceeds ${MAX_SCRIPT_BYTES} bytes`))
    }
    let connection
    try {
      connection = requireConnection(id)
    } catch (error) {
      return Promise.reject(error)
    }
    if (connection.state !== 'running') return Promise.reject(new Error('SSH connection is not running'))
    const previous = connection.execQueue || Promise.resolve()
    const run = previous.catch(() => {}).then(() => execOnConnection(connection, script, options))
    connection.execQueue = run.catch(() => {})
    return run
  }

  async function execOnConnection(connection, script, options = {}) {
    if (connection.state !== 'running') throw new Error('SSH connection is not running')
    const timeoutSec = clampInt(options.timeoutSec, 30, 1, 300)
    const maxOutputBytes = clampInt(options.maxOutputBytes, 262144, 1024, 4 * 1024 * 1024)
    const token = randomUUID().replace(/-/g, '').slice(0, 16)
    const beginMarker = `__DSH_SSH_BEGIN_${token}__`
    const endPrefix = `__DSH_SSH_END_${token}__:`
    const encoded = Buffer.from(script, 'utf8').toString('base64')
    const line = `printf '\\n__DSH_SSH_BEGIN_%s__\\n' '${token}'; `
      + `__dsh_script=$(printf %s '${encoded}' | base64 -d 2>/dev/null || printf %s '${encoded}' | base64 -D 2>/dev/null); __dsh_dec=$?; `
      + `if [ "$__dsh_dec" -ne 0 ]; then printf 'dsh-ssh: base64 decode failed\\n'; __dsh_rc=127; else eval "$__dsh_script"; __dsh_rc=$?; fi; `
      + `printf '\\n__DSH_SSH_END_%s__:%s\\n' '${token}' "$__dsh_rc"\r`
    const started = Date.now()
    const signal = options.signal
    let raw = ''
    let settled = false
    let unsubscribe = () => {}
    let timer = null
    let resolveRun
    const done = new Promise((resolve) => { resolveRun = resolve })
    const extractOutput = () => {
      const beginAt = raw.indexOf(beginMarker)
      if (beginAt < 0) return { text: '', truncated: false }
      let start = beginAt + beginMarker.length
      if (raw.startsWith('\r\n', start)) start += 2
      else if (raw[start] === '\n') start += 1
      const endAt = raw.indexOf(endPrefix, start)
      const stop = endAt >= 0 ? endAt : raw.length
      let text = stripTerminalAnsi(raw.slice(start, stop)).replace(/\r\n/g, '\n')
      if (endAt >= 0) {
        if (text.endsWith('\n')) text = text.slice(0, -1)
      }
      let truncated = false
      const bytes = Buffer.byteLength(text)
      if (bytes > maxOutputBytes) {
        text = Buffer.from(text, 'utf8').subarray(0, maxOutputBytes).toString('utf8')
        truncated = true
      }
      return { text, truncated }
    }
    const finish = (result) => {
      if (settled) return
      settled = true
      if (timer !== null) clearTimeout(timer)
      if (signal) signal.removeEventListener('abort', onAbort)
      unsubscribe()
      resolveRun(result)
    }
    const abortCommand = () => {
      try { void connection.handle.write('\u0003') } catch { /* Interrupt is best effort. */ }
    }
    const onAbort = () => {
      if (settled) return
      abortCommand()
      const body = extractOutput()
      finish({
        ok: false,
        exitCode: null,
        output: body.text,
        truncated: body.truncated,
        timedOut: false,
        cancelled: true,
        durationMs: Date.now() - started,
        connectionId: connection.id,
        alias: connection.alias,
        hostname: connection.hostname,
        error: 'script cancelled',
      })
    }
    if (signal && signal.aborted) {
      onAbort()
      return done
    }
    if (signal) signal.addEventListener('abort', onAbort, { once: true })
    unsubscribe = subscribe(connection.id, (event) => {
      if (event.type !== 'output') {
        if (event.type === 'exit' || event.type === 'closed') {
          const body = extractOutput()
          finish({
            ok: false,
            exitCode: event.exitCode ?? null,
            output: body.text,
            truncated: body.truncated,
            timedOut: false,
            cancelled: false,
            durationMs: Date.now() - started,
            connectionId: connection.id,
            alias: connection.alias,
            hostname: connection.hostname,
            error: 'SSH connection exited before the script completed',
          })
        }
        return
      }
      raw += event.data
      const beginAt = raw.indexOf(beginMarker)
      if (beginAt < 0) return
      const endAt = raw.indexOf(endPrefix, beginAt + beginMarker.length)
      if (endAt < 0) return
      const codeEnd = raw.indexOf('\n', endAt + endPrefix.length)
      const codeText = raw.slice(endAt + endPrefix.length, codeEnd >= 0 ? codeEnd : undefined).trim()
      const code = Number.parseInt(codeText, 10)
      const body = extractOutput()
      finish({
        ok: code === 0,
        exitCode: Number.isFinite(code) ? code : null,
        output: body.text,
        truncated: body.truncated,
        timedOut: false,
        cancelled: false,
        durationMs: Date.now() - started,
        connectionId: connection.id,
        alias: connection.alias,
        hostname: connection.hostname,
      })
    })
    timer = setTimeout(() => {
      abortCommand()
      const body = extractOutput()
      finish({
        ok: false,
        exitCode: null,
        output: body.text,
        truncated: body.truncated,
        timedOut: true,
        cancelled: false,
        durationMs: Date.now() - started,
        connectionId: connection.id,
        alias: connection.alias,
        hostname: connection.hostname,
        error: `script timed out after ${timeoutSec}s`,
      })
    }, timeoutSec * 1000)
    if (typeof timer.unref === 'function') timer.unref()
    try {
      await write(connection.id, line)
    } catch (error) {
      const body = extractOutput()
      finish({
        ok: false,
        exitCode: null,
        output: body.text,
        truncated: body.truncated,
        timedOut: false,
        cancelled: false,
        durationMs: Date.now() - started,
        connectionId: connection.id,
        alias: connection.alias,
        hostname: connection.hostname,
        error: errorMessage(error),
      })
    }
    return done
  }

  /** Subscribe to one connection; returns an unsubscriber. */
  function subscribe(id, listener) {
    const connection = requireConnection(id)
    connection.subscribers.add(listener)
    listener({
      type: 'snapshot',
      info: publicInfo(connection),
      data: bufferText(connection),
      truncated: connection.truncated,
    })
    if (connection.state !== 'running') {
      listener({
        type: 'exit',
        state: connection.state,
        exitCode: connection.exitCode,
        signal: connection.signal,
        error: connection.error,
      })
    }
    return () => { connection.subscribers.delete(listener) }
  }

  /**
   * Stream one connection as newline-delimited JSON frames.
   * The first frame is always a `snapshot`; later frames are output and exit.
   */
  function stream(id, signal) {
    const connection = requireConnection(id)
    const encoder = new TextEncoder()
    const queue = []
    let queueBytes = 0
    let waiting = null
    let closed = false
    let ending = false
    let controllerRef = null
    let unsubscribe = () => {}
    const wake = () => {
      if (!waiting) return
      const resolve = waiting
      waiting = null
      resolve()
    }
    const closeStream = () => {
      if (closed) return
      closed = true
      unsubscribe()
      wake()
      if (signal) signal.removeEventListener('abort', closeStream)
      try {
        controllerRef?.close()
      } catch {
        /* Already closed or cancelled. */
      }
    }
    const push = (event) => {
      if (closed) return
      const line = `${JSON.stringify(event)}\n`
      queue.push(line)
      queueBytes += line.length
      if (event.type === 'exit' || event.type === 'closed' || event.type === 'overflow') ending = true
      if (queueBytes > STREAM_QUEUE_BYTES) {
        queue.length = 0
        queueBytes = 0
        const overflow = `${JSON.stringify({ type: 'overflow' })}\n`
        queue.push(overflow)
        queueBytes = overflow.length
        ending = true
      }
      wake()
    }
    const stream = new ReadableStream({
      start(controller) {
        controllerRef = controller
      },
      async pull(controller) {
        while (queue.length === 0 && !closed) {
          if (ending) {
            closeStream()
            return
          }
          await new Promise((resolve) => { waiting = resolve })
        }
        if (closed) return
        let chunk = ''
        let size = 0
        while (queue.length > 0 && size < 16384) {
          const line = queue.shift()
          queueBytes -= line.length
          chunk += line
          size += line.length
        }
        if (chunk) controller.enqueue(encoder.encode(chunk))
        if (ending && queue.length === 0) closeStream()
      },
      cancel() {
        closeStream()
      },
    })
    if (signal) {
      if (signal.aborted) {
        closeStream()
      } else {
        signal.addEventListener('abort', closeStream, { once: true })
      }
    }
    unsubscribe = subscribe(id, push)
    if (closed) {
      unsubscribe()
      return stream
    }
    if (connection.state !== 'running') ending = true
    return stream
  }

  async function close(id) {
    const connection = requireConnection(id)
    connection.closing = true
    failPendingWrites(connection, new Error('SSH connection is closing'))
    try {
      await connection.handle.terminate()
    } catch (error) {
      connection.error = connection.error ?? errorMessage(error)
    }
    try {
      await connection.reading
    } catch {
      /* Output draining is best-effort during an explicit close. */
    }
    connection.state = 'closed'
    connection.endedAt = Date.now()
    failPendingWrites(connection, new Error('SSH connection is not running'))
    connections.delete(connection.id)
    emit(connection, { type: 'closed', state: connection.state, error: connection.error })
    await finishRecorder(connection)
    connection.subscribers.clear()
  }

  async function closeHost(hostKey) {
    const targets = [...connections.values()].filter((connection) => connection.hostKey === hostKey)
    await Promise.allSettled(targets.map((connection) => close(connection.id)))
    return targets.length
  }

  async function closeMany(ids) {
    const unique = [...new Set((Array.isArray(ids) ? ids : []).map(String))].filter((id) => connections.has(id))
    await Promise.allSettled(unique.map((id) => close(id)))
    return unique.length
  }

  async function dispose() {
    if (disposed) return
    disposed = true
    const active = [...connections.values()]
    connections.clear()
    await Promise.allSettled(active.map(async (connection) => {
      connection.closing = true
      failPendingWrites(connection, new Error('SSH connection is closing'))
      emit(connection, { type: 'closed', state: 'closed' })
      try {
        await connection.handle.terminate()
      } catch {
        /* The provider may already have reaped it. */
      }
      await finishRecorder(connection)
      connection.subscribers.clear()
    }))
  }

  return {
    open,
    list,
    getInfo,
    write,
    exec,
    resize,
    subscribe,
    stream,
    close,
    closeHost,
    closeMany,
    dispose,
    has: (id) => connections.has(String(id)),
  }
}
