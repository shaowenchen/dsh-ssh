/**
 * SSH host helpers shared by the Host route, the model tool and the CLI.
 * Executes the local OpenSSH client; never implements password authentication
 * or host-key trust itself.
 *
 * @module dsh-ssh/ssh-core
 */

import { spawn as nodeSpawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { userInfo } from 'node:os'
import { normalizeBase32 } from './totp.js'

export const MAX_NOTE_LENGTH = 2000
export const MAX_TAGS = 20
export const MAX_TAG_LENGTH = 32
export const DEFAULT_CONNECT_TIMEOUT_SEC = 8
export const DEFAULT_EXEC_TIMEOUT_SEC = 30
export const MAX_EXEC_TIMEOUT_SEC = 300
export const DEFAULT_MAX_OUTPUT_BYTES = 65536

function localUser() {
  try {
    return userInfo().username
  } catch {
    return process.env.USER || process.env.USERNAME || 'root'
  }
}

/** Quote one argument for a POSIX shell command line shown in the UI. */
export function shellQuote(value) {
  const input = String(value ?? '')
  if (/^[A-Za-z0-9_@%+=:,./-]+$/u.test(input)) return input
  return `'${input.replaceAll("'", "'\\''")}'`
}

/** The interactive command used to open a host in a local shell. */
export function buildHostCommand(host) {
  if (host.source === 'adhoc') {
    const destination = host.user ? `${host.user}@${host.hostname}` : host.hostname
    const port = Number.isInteger(host.port) && host.port > 0 ? host.port : 22
    return `ssh -p ${port} ${shellQuote(destination)}`
  }
  return `ssh ${shellQuote(host.alias)}`
}

/** Build the argv for a non-interactive OpenSSH client invocation. */
export function buildSshArgv(host, options = {}) {
  const binary = options.binary || 'ssh'
  const args = []
  if (options.batch === true) {
    args.push('-o', 'BatchMode=yes', '-o', 'NumberOfPasswordPrompts=0')
  }
  const timeout = Number(options.timeoutSec)
  if (Number.isFinite(timeout) && timeout > 0) {
    args.push('-o', `ConnectTimeout=${Math.max(1, Math.trunc(timeout))}`)
  }
  if (host.source === 'adhoc') {
    args.push('-p', String(Number.isInteger(host.port) && host.port > 0 ? host.port : 22))
  }
  args.push('--')
  if (host.source === 'adhoc') {
    args.push(host.user ? `${host.user}@${host.hostname}` : host.hostname)
  } else {
    args.push(host.alias)
  }
  if (typeof options.command === 'string') args.push(options.command)
  return [binary, ...args]
}

function appendLimited(state, chunk, maxBytes) {
  if (!chunk || state.bytes >= maxBytes) {
    if (chunk && chunk.length > 0) state.truncated = true
    return
  }
  const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk))
  const remaining = maxBytes - state.bytes
  if (buffer.length > remaining) {
    state.chunks.push(buffer.subarray(0, remaining))
    state.bytes += remaining
    state.truncated = true
  } else {
    state.chunks.push(buffer)
    state.bytes += buffer.length
  }
}

function killTree(child, signal) {
  if (!child || child.exitCode !== null) return
  try {
    if (process.platform !== 'win32' && child.pid) {
      process.kill(-child.pid, signal)
      return
    }
  } catch {
    /* Fall back to the direct child. */
  }
  try {
    child.kill(signal)
  } catch {
    /* The process already ended. */
  }
}

/**
 * Run one non-interactive SSH operation through the local OpenSSH client.
 *
 * @param {object} host Resolved host record.
 * @param {object} options Run options.
 * @returns {Promise<{
 *   ok: boolean,
 *   exitCode: number | null,
 *   signal: string | null,
 *   timedOut: boolean,
 *   cancelled: boolean,
 *   durationMs: number,
 *   stdout: string,
 *   stderr: string,
 *   truncated: boolean,
 *   spawnError: string | null,
 * }>}
 */
export function runSsh(host, options = {}) {
  const maxOutputBytes = Number.isFinite(Number(options.maxOutputBytes))
    ? Math.max(1024, Math.trunc(Number(options.maxOutputBytes)))
    : DEFAULT_MAX_OUTPUT_BYTES
  const timeoutSec = Number.isFinite(Number(options.timeoutSec))
    ? Math.max(1, Math.trunc(Number(options.timeoutSec)))
    : DEFAULT_CONNECT_TIMEOUT_SEC
  const argv = buildSshArgv(host, {
    binary: options.binary || 'ssh',
    batch: options.batch !== false,
    timeoutSec,
    command: options.command,
  })
  const spawnImpl = options.spawn ?? nodeSpawn
  const started = Date.now()
  return new Promise((resolve) => {
    let child
    try {
      child = spawnImpl(argv[0], argv.slice(1), {
        stdio: ['ignore', 'pipe', 'pipe'],
        env: options.env ?? process.env,
        detached: process.platform !== 'win32',
        windowsHide: true,
      })
    } catch (error) {
      resolve({
        ok: false,
        exitCode: null,
        signal: null,
        timedOut: false,
        cancelled: false,
        durationMs: Date.now() - started,
        stdout: '',
        stderr: '',
        truncated: false,
        spawnError: error instanceof Error ? error.message : String(error),
      })
      return
    }

    const stdout = { chunks: [], bytes: 0, truncated: false }
    const stderr = { chunks: [], bytes: 0, truncated: false }
    let settled = false
    let timedOut = false
    let cancelled = false
    let spawnError = null
    let killTimer
    let timer
    const signal = options.signal

    const terminate = () => {
      killTree(child, 'SIGTERM')
      killTimer = setTimeout(() => killTree(child, 'SIGKILL'), 1500)
      if (typeof killTimer.unref === 'function') killTimer.unref()
    }
    const onAbort = () => {
      if (settled) return
      cancelled = true
      terminate()
    }
    if (signal) {
      if (signal.aborted) onAbort()
      else signal.addEventListener('abort', onAbort, { once: true })
    }
    timer = setTimeout(() => {
      if (settled) return
      timedOut = true
      terminate()
    }, timeoutSec * 1000)
    if (typeof timer.unref === 'function') timer.unref()

    child.stdout?.on('data', (chunk) => appendLimited(stdout, chunk, maxOutputBytes))
    child.stderr?.on('data', (chunk) => appendLimited(stderr, chunk, maxOutputBytes))
    child.on('error', (error) => {
      spawnError = error instanceof Error ? error.message : String(error)
    })
    child.on('close', (code, closeSignal) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (killTimer) clearTimeout(killTimer)
      if (signal) signal.removeEventListener('abort', onAbort)
      const exitCode = typeof code === 'number' ? code : null
      const ok = !spawnError && !timedOut && !cancelled && exitCode === 0
      resolve({
        ok,
        exitCode,
        signal: closeSignal ?? null,
        timedOut,
        cancelled,
        durationMs: Date.now() - started,
        stdout: Buffer.concat(stdout.chunks).toString('utf8'),
        stderr: Buffer.concat(stderr.chunks).toString('utf8'),
        truncated: stdout.truncated || stderr.truncated,
        spawnError,
      })
    })
  })
}

/** Clean a list of user tags: trimmed, unique, bounded. */
export function cleanTags(value) {
  if (!Array.isArray(value)) return []
  const seen = new Set()
  const result = []
  for (const item of value) {
    if (typeof item !== 'string') continue
    const tag = item.trim().slice(0, MAX_TAG_LENGTH)
    if (!tag || seen.has(tag)) continue
    seen.add(tag)
    result.push(tag)
    if (result.length >= MAX_TAGS) break
  }
  return result
}

export function emptyState() {
  return { version: 1, hosts: {}, adhoc: [], totp: [], summarySessionId: null, askSessions: {}, askSelected: {} }
}

function normalizeAdhoc(record, fallbackCreatedAt = Date.now()) {
  if (!record || typeof record !== 'object') return null
  const hostname = typeof record.hostname === 'string' ? record.hostname.trim() : ''
  if (!hostname) return null
  const portNumber = Number(record.port)
  const port = Number.isInteger(portNumber) && portNumber > 0 && portNumber < 65536 ? portNumber : 22
  return {
    id: typeof record.id === 'string' && record.id ? record.id : randomUUID(),
    name: typeof record.name === 'string' ? record.name.trim().slice(0, 120) : '',
    hostname: hostname.slice(0, 255),
    user: typeof record.user === 'string' ? record.user.trim().slice(0, 128) : '',
    port,
    createdAt: Number.isFinite(Number(record.createdAt)) ? Number(record.createdAt) : fallbackCreatedAt,
  }
}

function normalizeTotp(record, fallbackCreatedAt = Date.now()) {
  if (!record || typeof record !== 'object') return null
  let secret
  try {
    secret = normalizeBase32(record.secret)
  } catch {
    return null
  }
  const digits = Number(record.digits)
  const period = Number(record.period)
  const algorithm = typeof record.algorithm === 'string' ? record.algorithm.toLowerCase() : 'sha1'
  return {
    id: typeof record.id === 'string' && record.id ? record.id : randomUUID(),
    label: typeof record.label === 'string' && record.label.trim() ? record.label.trim().slice(0, 120) : 'TOTP',
    issuer: typeof record.issuer === 'string' ? record.issuer.trim().slice(0, 120) : '',
    secret,
    digits: Number.isInteger(digits) && digits >= 6 && digits <= 8 ? digits : 6,
    period: Number.isInteger(period) && period >= 10 && period <= 120 ? period : 30,
    algorithm: ['sha1', 'sha256', 'sha512'].includes(algorithm) ? algorithm : 'sha1',
    createdAt: Number.isFinite(Number(record.createdAt)) ? Number(record.createdAt) : fallbackCreatedAt,
  }
}

/** Validate and normalize a persisted state record. */
export function normalizeState(raw) {
  const state = emptyState()
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return state
  if (typeof raw.summarySessionId === 'string' && raw.summarySessionId) {
    state.summarySessionId = raw.summarySessionId
  }
  if (raw.askSessions && typeof raw.askSessions === 'object' && !Array.isArray(raw.askSessions)) {
    for (const [key, value] of Object.entries(raw.askSessions)) {
      if (!key || typeof value !== 'string' || !value) continue
      state.askSessions[key] = value
    }
  }
  if (raw.askSelected && typeof raw.askSelected === 'object' && !Array.isArray(raw.askSelected)) {
    for (const [key, value] of Object.entries(raw.askSelected)) {
      if (!key || value !== true || !state.askSessions[key]) continue
      state.askSelected[key] = true
    }
  }
  if (raw.hosts && typeof raw.hosts === 'object' && !Array.isArray(raw.hosts)) {
    for (const [key, value] of Object.entries(raw.hosts)) {
      if (!key || !value || typeof value !== 'object') continue
      state.hosts[key] = {
        tags: cleanTags(value.tags),
        note: typeof value.note === 'string' ? value.note.slice(0, MAX_NOTE_LENGTH) : '',
        lastConnectedAt: Number.isFinite(Number(value.lastConnectedAt)) ? Number(value.lastConnectedAt) : null,
      }
    }
  }
  if (Array.isArray(raw.adhoc)) {
    const seen = new Set()
    for (const entry of raw.adhoc) {
      const normalized = normalizeAdhoc(entry)
      if (!normalized || seen.has(normalized.id)) continue
      seen.add(normalized.id)
      state.adhoc.push(normalized)
    }
  }
  if (Array.isArray(raw.totp)) {
    const seen = new Set()
    for (const entry of raw.totp) {
      const normalized = normalizeTotp(entry)
      if (!normalized || seen.has(normalized.id)) continue
      seen.add(normalized.id)
      state.totp.push(normalized)
    }
  }
  return state
}

/** Validate an ad-hoc destination request. */
export function validateAdhoc(input, now = Date.now()) {
  const raw = input && typeof input === 'object' ? input : {}
  const hostname = typeof raw.hostname === 'string' ? raw.hostname.trim() : ''
  if (!hostname) throw new Error('hostname is required')
  if (/[\s\u0000-\u001f]/u.test(hostname)) throw new Error('hostname must not contain whitespace or control characters')
  if (hostname.length > 255) throw new Error('hostname is too long')
  const user = typeof raw.user === 'string' ? raw.user.trim() : ''
  if (user && /[\s\u0000-\u001f]/u.test(user)) throw new Error('user must not contain whitespace or control characters')
  if (user.length > 128) throw new Error('user is too long')
  const rawPort = raw.port === undefined || raw.port === null || raw.port === '' ? 22 : Number(raw.port)
  if (!Number.isInteger(rawPort) || rawPort < 1 || rawPort > 65535) throw new Error('port must be an integer between 1 and 65535')
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 120) : ''
  return { id: randomUUID(), name, hostname, user, port: rawPort, createdAt: now }
}

/** Build the UI host record for a stored ad-hoc destination. */
export function hostFromAdhoc(record) {
  const user = record.user || localUser()
  const destination = record.user ? `${record.user}@${record.hostname}` : record.hostname
  const alias = record.name || destination
  const host = {
    key: `adhoc:${record.id}`,
    source: 'adhoc',
    adhocId: record.id,
    alias,
    hostname: record.hostname,
    user,
    port: record.port,
    identityFiles: [],
    proxyJump: '',
    proxyCommand: '',
    forwardAgent: '',
    options: [
      { key: 'hostname', label: 'HostName', value: record.hostname },
      { key: 'user', label: 'User', value: user },
      { key: 'port', label: 'Port', value: String(record.port) },
    ],
    configFile: '',
    configLine: 0,
    createdAt: record.createdAt,
  }
  host.command = buildHostCommand(host)
  return host
}

function applyMeta(host, meta) {
  return {
    ...host,
    tags: meta?.tags ?? [],
    note: meta?.note ?? '',
    lastConnectedAt: meta?.lastConnectedAt ?? null,
  }
}

/**
 * Merge parsed config hosts, ad-hoc hosts and saved preferences.
 *
 * @param {{hosts: object[], warnings: string[], files: string[], configFile: string}} configResult
 * @param {ReturnType<typeof emptyState>} state
 * @param {object} [extra]
 */
export function mergeSnapshot(configResult, state, extra = {}) {
  const hosts = []
  for (const host of configResult.hosts ?? []) {
    const merged = applyMeta(host, state.hosts?.[host.key])
    merged.command = buildHostCommand(merged)
    hosts.push(merged)
  }
  for (const record of state.adhoc ?? []) {
    const host = hostFromAdhoc(record)
    hosts.push(applyMeta(host, state.hosts?.[host.key]))
  }
  hosts.sort((left, right) => {
    const leftRecent = left.lastConnectedAt ?? 0
    const rightRecent = right.lastConnectedAt ?? 0
    if (leftRecent !== rightRecent) return rightRecent - leftRecent
    return left.alias.localeCompare(right.alias, undefined, { numeric: true, sensitivity: 'base' })
  })
  return {
    ok: true,
    hosts,
    warnings: configResult.warnings ?? [],
    files: configResult.files ?? [],
    configFile: configResult.configFile ?? '',
    matchBlocks: configResult.matchBlocks ?? 0,
    generatedAt: Date.now(),
    ...extra,
  }
}

/** Find one host by key, alias or hostname. */
export function findHost(hosts, identifier) {
  const id = String(identifier ?? '')
  if (!id) return undefined
  return hosts.find((host) => host.key === id)
    ?? hosts.find((host) => host.alias === id)
    ?? hosts.find((host) => host.hostname === id)
}

/** Filter hosts by a case-insensitive search across the useful display fields. */
export function filterHosts(hosts, query) {
  const needle = String(query ?? '').trim().toLowerCase()
  if (!needle) return hosts
  return hosts.filter((host) => {
    const haystack = [
      host.key, host.alias, host.hostname, host.user, String(host.port),
      host.proxyJump, host.note, ...(host.tags ?? []),
    ].join('\n').toLowerCase()
    return haystack.includes(needle)
  })
}

/** A concise host record for model-facing output. */
export function hostSummary(host) {
  const summary = {
    key: host.key,
    source: host.source,
    alias: host.alias,
    hostname: host.hostname,
    user: host.user,
    port: host.port,
    command: host.command,
    identityFiles: host.identityFiles,
    tags: host.tags ?? [],
  }
  if (host.proxyJump) summary.proxyJump = host.proxyJump
  if (host.proxyCommand) summary.proxyCommand = host.proxyCommand
  if (host.note) summary.note = host.note
  if (host.lastConnectedAt) summary.lastConnectedAt = host.lastConnectedAt
  if (host.configFile) summary.configFile = host.configFile
  if (host.configLine) summary.configLine = host.configLine
  return summary
}

/** Return a lossless-JSON copy: drop undefined keys and non-finite numbers. */
export function jsonSafe(value) {
  if (Array.isArray(value)) return value.map(jsonSafe)
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (value && typeof value === 'object') {
    const result = {}
    for (const [key, item] of Object.entries(value)) {
      if (item === undefined) continue
      result[key] = jsonSafe(item)
    }
    return result
  }
  return value
}
