/**
 * dsh-ssh — host half.
 *
 * Reads the local OpenSSH client configuration, merges saved preferences and
 * ad-hoc destinations, keeps plugin-level SSH terminal connections with a
 * replay buffer, and exposes the same operations over the authenticated exact
 * Fetch route `/api/dsh.ssh` and the model-facing `ssh_manage` tool.
 *
 * @module dsh-ssh
 */

import { homedir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { loadSshConfig, resolveSshPath } from './ssh-config.js'
import {
  addHostToConfig,
  copyHostInConfig,
  removeHostFromConfig,
  updateHostInConfig,
  validateConfigHostInput,
} from './ssh-config-edit.js'
import { createConnectionManager } from './connections.js'
import { resolveRecordDirectory } from './recorder.js'
import { buildSummaryMarkdown, collectRecordStats, summaryPrompt } from './statistics.js'
import { generateTotp, parseTotpImport } from './totp.js'
import {
  DEFAULT_CONNECT_TIMEOUT_SEC,
  DEFAULT_EXEC_TIMEOUT_SEC,
  DEFAULT_MAX_OUTPUT_BYTES,
  MAX_EXEC_TIMEOUT_SEC,
  MAX_NOTE_LENGTH,
  cleanTags,
  emptyState,
  filterHosts,
  findHost,
  hostSummary,
  jsonSafe,
  mergeSnapshot,
  normalizeState,
  runSsh,
} from './ssh-core.js'

export const name = 'dsh-ssh'

/** No hard service requirements: each capability activates when its service exists. */
export const inject = []

const ROUTE = '/api/dsh.ssh'
const DOMAIN_NAME = 'dsh_ssh_plugin'
const DOMAIN_VERSION = 1
const STATE_KEY = 'state'
const SUMMARY_SESSION_TITLE = 'ssh-daily'
const ASK_SESSION_PREFIX = 'ssh-'
const ASK_SESSION_MAX_NAME = 16

function askSessionTitle(alias) {
  const clean = String(alias ?? '')
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  const characters = Array.from(clean || 'host')
  const shortName = characters.length > ASK_SESSION_MAX_NAME
    ? `${characters.slice(0, ASK_SESSION_MAX_NAME - 1).join('')}…`
    : characters.join('')
  return `${ASK_SESSION_PREFIX}${shortName}`
}

// ── minimal zod-compatible schema (storageDomain only calls parse/safeParse) ──

function makeSchema(validate, label) {
  return {
    parse(value) {
      const result = validate(value)
      if (result !== true) throw new Error(`${label}: ${typeof result === 'string' ? result : 'invalid value'}`)
      return value
    },
    safeParse(value) {
      try {
        this.parse(value)
        return { success: true, data: value }
      } catch (error) {
        return { success: false, error }
      }
    },
  }
}

const stateSchema = makeSchema((value) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return 'expected an object'
  if (value.hosts !== undefined && (typeof value.hosts !== 'object' || value.hosts === null || Array.isArray(value.hosts))) return 'hosts must be an object'
  if (value.adhoc !== undefined && !Array.isArray(value.adhoc)) return 'adhoc must be an array'
  if (value.totp !== undefined && !Array.isArray(value.totp)) return 'totp must be an array'
  return true
}, 'ssh state')

const DOMAIN_SPEC = {
  name: DOMAIN_NAME,
  version: DOMAIN_VERSION,
  layout: 'single',
  tables: {
    /** One record, `state`, holding saved host metadata and ad-hoc destinations. */
    state: { valueSchema: stateSchema },
  },
}

function jsonResponse(payload, status = 200) {
  return Response.json(payload, { status, headers: { 'cache-control': 'no-store' } })
}

async function readJsonBody(request) {
  const text = await request.text()
  if (!text) return {}
  const parsed = JSON.parse(text)
  return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
}

function errorMessage(error) {
  return error instanceof Error ? error.message : String(error)
}

function readConfigValue(config, key) {
  const field = config && typeof config === 'object' ? config[key] : undefined
  return field && typeof field.get === 'function' ? field.get() : field
}

function readConfigString(config, key, fallback) {
  const value = readConfigValue(config, key)
  return typeof value === 'string' && value.trim() ? value.trim() : fallback
}

function readConfigNumber(config, key, fallback, min, max) {
  const raw = Number(readConfigValue(config, key))
  if (!Number.isFinite(raw)) return fallback
  return Math.min(max, Math.max(min, Math.trunc(raw)))
}

function readConfigBoolean(config, key, fallback) {
  const value = readConfigValue(config, key)
  if (typeof value === 'boolean') return value
  if (typeof value === 'string' && value.trim()) {
    const normalized = value.trim().toLowerCase()
    if (normalized === 'true') return true
    if (normalized === 'false') return false
  }
  return fallback
}

function readPluginConfig(config) {
  return {
    configFile: readConfigString(config, 'configFile', ''),
    connectTimeoutSec: readConfigNumber(config, 'connectTimeoutSec', DEFAULT_CONNECT_TIMEOUT_SEC, 1, 120),
    execTimeoutSec: readConfigNumber(config, 'execTimeoutSec', DEFAULT_EXEC_TIMEOUT_SEC, 1, MAX_EXEC_TIMEOUT_SEC),
    maxOutputBytes: readConfigNumber(config, 'maxOutputBytes', DEFAULT_MAX_OUTPUT_BYTES, 1024, 1048576),
    terminalBufferBytes: readConfigNumber(config, 'terminalBufferBytes', 524288, 4096, 4194304),
    maxConnections: readConfigNumber(config, 'maxConnections', 12, 1, 100),
    sshBinary: readConfigString(config, 'sshBinary', 'ssh'),
    recordSessions: readConfigBoolean(config, 'recordSessions', true),
    recordDir: readConfigString(config, 'recordDir', ''),
  }
}

function clampInt(value, fallback, min, max) {
  const raw = Number(value)
  if (!Number.isFinite(raw)) return fallback
  return Math.min(max, Math.max(min, Math.trunc(raw)))
}

function createStore(ctx, config) {
  let state = emptyState()
  const askConnections = new Map()
  let domain = null
  let storageError = null
  let persistChain = Promise.resolve()
  let configCache = null

  function invalidateConfigCache() {
    configCache = null
  }

  function resolveConfigFile() {
    const envOverride = process.env.DSH_SSH_CONFIG
    if (envOverride && envOverride.trim()) return resolveSshPath(envOverride.trim(), homedir(), homedir())
    const configured = readConfigString(config, 'configFile', '')
    if (configured) return resolveSshPath(configured, homedir(), homedir())
    return join(homedir(), '.ssh', 'config')
  }

  function hasState() {
    return Object.keys(state.hosts).length > 0
      || state.adhoc.length > 0
      || state.totp.length > 0
      || Object.keys(state.askSessions).length > 0
  }

  function totpPublic(entry) {
    return {
      id: entry.id,
      label: entry.label,
      issuer: entry.issuer,
      digits: entry.digits,
      period: entry.period,
      algorithm: entry.algorithm,
      createdAt: entry.createdAt,
    }
  }

  function totpList() {
    return state.totp.map(totpPublic)
  }

  function totpCodes() {
    const now = Date.now()
    return state.totp.map((entry) => {
      try {
        return { ...totpPublic(entry), ...generateTotp(entry, now) }
      } catch {
        return { ...totpPublic(entry), code: null, remaining: 0 }
      }
    })
  }

  function attachDomain(facility) {
    let disposed = false
    let handle = null
    const opening = (async () => {
      try {
        const opened = await facility.open(DOMAIN_SPEC)
        if (disposed) {
          await opened.close().catch(() => {})
          return
        }
        handle = opened
        domain = opened
        const stored = opened.table('state').get(STATE_KEY)
        if (stored !== undefined) {
          state = normalizeState(stored)
        } else if (hasState()) {
          await opened.table('state').put(STATE_KEY, state)
        }
        storageError = null
      } catch (error) {
        storageError = `storage domain: ${errorMessage(error)}`
        ctx.logger?.warn?.(`dsh-ssh: ${storageError}`)
      }
    })()
    return () => {
      disposed = true
      if (handle) {
        const closing = handle
        handle = null
        domain = null
        closing.close().catch(() => {})
      }
      return opening.then(() => undefined)
    }
  }

  function persist() {
    if (!domain) return Promise.resolve(false)
    const copy = JSON.parse(JSON.stringify(state))
    persistChain = persistChain.then(async () => {
      if (!domain) return
      try {
        await domain.table('state').put(STATE_KEY, copy)
        storageError = null
      } catch (error) {
        storageError = `storage write: ${errorMessage(error)}`
        ctx.logger?.warn?.(`dsh-ssh: ${storageError}`)
      }
    })
    return persistChain.then(() => storageError === null)
  }

  function snapshot(force = false) {
    const configFile = resolveConfigFile()
    const now = Date.now()
    let parsed
    if (!force && configCache && configCache.file === configFile && now - configCache.at < 1000) {
      parsed = configCache.parsed
    } else {
      parsed = loadSshConfig({ file: configFile })
      configCache = { file: configFile, at: now, parsed }
    }
    return mergeSnapshot(parsed, state, {
      config: readPluginConfig(config),
      storage: domain ? 'persistent' : 'memory',
      storageError,
      connections: connections.list(),
      totp: totpList(),
    })
  }

  function requireHost(identifier) {
    const current = snapshot()
    const host = findHost(current.hosts, identifier)
    if (!host) throw new Error(`unknown SSH host: ${identifier}`)
    return host
  }

  function hostView(key) {
    const current = snapshot()
    return findHost(current.hosts, key)
  }

  async function testHost(identifier, signal) {
    const host = requireHost(identifier)
    const pluginConfig = readPluginConfig(config)
    const result = await runSsh(host, {
      command: 'echo DSH_SSH_OK',
      timeoutSec: pluginConfig.connectTimeoutSec,
      maxOutputBytes: pluginConfig.maxOutputBytes,
      binary: pluginConfig.sshBinary,
      batch: true,
      signal,
    })
    return {
      hostKey: host.key,
      alias: host.alias,
      command: host.command,
      reachable: result.ok,
      ...result,
    }
  }

  async function execHost(identifier, command, timeoutSec, signal) {
    if (typeof command !== 'string' || !command.trim()) throw new Error('command is required')
    const host = requireHost(identifier)
    const pluginConfig = readPluginConfig(config)
    const timeout = clampInt(timeoutSec, pluginConfig.execTimeoutSec, 1, MAX_EXEC_TIMEOUT_SEC)
    const result = await runSsh(host, {
      command,
      timeoutSec: timeout,
      maxOutputBytes: pluginConfig.maxOutputBytes,
      binary: pluginConfig.sshBinary,
      batch: true,
      signal,
    })
    return {
      hostKey: host.key,
      alias: host.alias,
      command,
      timeoutSec: timeout,
      ...result,
    }
  }

  async function setPref(key, patch) {
    if (typeof key !== 'string' || !key) throw new Error('host key is required')
    const raw = patch && typeof patch === 'object' ? patch : {}
    const current = state.hosts[key] ?? {
      tags: [],
      note: '',
      lastConnectedAt: null,
    }
    const next = { ...current }
    if ('tags' in raw) next.tags = cleanTags(raw.tags)
    if ('note' in raw) next.note = String(raw.note ?? '').slice(0, MAX_NOTE_LENGTH)
    state.hosts[key] = next
    const persisted = await persist()
    return { key, pref: next, persisted }
  }

  async function addTotp(input) {
    if (state.totp.length >= 100) throw new Error('TOTP entry limit reached')
    const parsed = parseTotpImport(input)
    const entry = {
      id: randomUUID(),
      ...parsed,
      createdAt: Date.now(),
    }
    state.totp.push(entry)
    const persisted = await persist()
    return { entry: totpPublic(entry), persisted }
  }

  async function removeTotp(identifier) {
    const id = String(identifier ?? '')
    const index = state.totp.findIndex((entry) => entry.id === id)
    if (index < 0) throw new Error('TOTP entry not found')
    const [removed] = state.totp.splice(index, 1)
    const persisted = await persist()
    return { removed: totpPublic(removed), persisted }
  }

  async function removeAdhoc(identifier) {
    const id = String(identifier ?? '').replace(/^adhoc:/, '')
    const index = state.adhoc.findIndex((entry) => entry.id === id)
    if (index < 0) throw new Error('ad-hoc host not found')
    const [removed] = state.adhoc.splice(index, 1)
    delete state.hosts[`adhoc:${removed.id}`]
    delete state.askSessions[`adhoc:${removed.id}`]
    askConnections.delete(`adhoc:${removed.id}`)
    const closed = await connections.closeHost(`adhoc:${removed.id}`)
    const persisted = await persist()
    return { removed, persisted, closed }
  }

  const connections = createConnectionManager({
    ctx,
    getConfig: () => readPluginConfig(config),
    resolveHost: (identifier) => requireHost(identifier),
    logger: ctx.logger,
    onOpened: async (host) => {
      const meta = state.hosts[host.key] ?? {
        tags: [],
        note: '',
        lastConnectedAt: null,
      }
      state.hosts[host.key] = {
        ...meta,
        lastConnectedAt: Date.now(),
      }
      void persist()
    },
  })

  const openConnection = (identifier, request) => connections.open(identifier, request)
  const writeConnection = (id, data, meta) => connections.write(id, data, meta)
  const resizeConnection = (id, cols, rows) => connections.resize(id, cols, rows)
  const closeConnection = (id) => connections.close(id)
  const closeHostConnections = (hostKey) => connections.closeHost(hostKey)
  const closeConnections = (ids) => connections.closeMany(ids)
  const streamConnection = (id, signal) => connections.stream(id, signal)
  const dispose = () => connections.dispose()

  function setAskConnection(identifier, connectionId) {
    const host = requireHost(identifier)
    if (!connectionId) {
      askConnections.delete(host.key)
      return { ok: true, hostKey: host.key, connectionId: null }
    }
    const id = String(connectionId)
    if (!connections.has(id)) throw new Error(`unknown SSH connection: ${id}`)
    const info = connections.getInfo(id)
    if (info.hostKey !== host.key) throw new Error('connection does not belong to this host')
    askConnections.set(host.key, id)
    return {
      ok: true,
      hostKey: host.key,
      connectionId: id,
      alias: info.alias,
      state: info.state,
    }
  }

  function askConnectionForSession(sessionId) {
    if (!sessionId) return null
    const match = Object.entries(state.askSessions).find(([, id]) => id === sessionId)
    if (!match) return null
    const connectionId = askConnections.get(match[0])
    if (!connectionId || !connections.has(connectionId)) return null
    try {
      const info = connections.getInfo(connectionId)
      return info.state === 'running' ? info : null
    } catch {
      return null
    }
  }

  async function execConnection(id, script, timeoutSec, signal) {
    const info = connections.getInfo(String(id))
    const pluginConfig = readPluginConfig(config)
    const timeout = clampInt(timeoutSec, pluginConfig.execTimeoutSec, 1, MAX_EXEC_TIMEOUT_SEC)
    const result = await connections.exec(String(id), script, {
      timeoutSec: timeout,
      maxOutputBytes: pluginConfig.maxOutputBytes,
      signal,
    })
    return {
      hostKey: info.hostKey,
      alias: info.alias,
      connectionId: info.id,
      command: script,
      timeoutSec: timeout,
      ...result,
    }
  }

  function isSessionNotFound(error) {
    const code = error && typeof error === 'object' ? (error.code ?? error.name ?? '') : ''
    const message = error instanceof Error ? error.message : String(error ?? '')
    return String(code).includes('not-found') || /session\/not-found|unknown\s+session|not found/i.test(message)
  }

  function summaryWorkspace(sessionId) {
    const registry = typeof ctx.get === 'function' ? ctx.get('workspaceRegistry') : undefined
    if (!registry || typeof registry.list !== 'function') return undefined
    try {
      const workspaces = registry.list()
      if (sessionId) {
        const member = workspaces.find((workspace) => (
          workspace && Array.isArray(workspace.sessionIds) && workspace.sessionIds.includes(sessionId)
        ))
        if (member) return member
      }
      return workspaces[0]
    } catch {
      return undefined
    }
  }

  function workspaceDirectory(registry, workspace) {
    if (!workspace) return undefined
    if (workspace.defaultEnvironmentId !== undefined
      && registry && registry.environments
      && typeof registry.environments.mainDirectory === 'function') {
      try {
        const directory = registry.environments.mainDirectory(workspace.defaultEnvironmentId)
        if (typeof directory === 'string' && directory) return directory
      } catch { /* fall back to the pre-0.4 workspace path */ }
    }
    return typeof workspace.path === 'string' && workspace.path ? workspace.path : undefined
  }

  async function collectStats(period = 'today', now = new Date()) {
    const current = snapshot()
    const pluginConfig = readPluginConfig(config)
    return collectRecordStats({
      recordDir: pluginConfig.recordDir,
      hosts: current.hosts,
      connections: connections.list(),
      totpCount: state.totp.length,
      recordSessions: pluginConfig.recordSessions !== false,
      period,
      now,
      logger: ctx.logger,
    })
  }

  async function stats(period = 'today') {
    return (await collectStats(period)).stats
  }

  async function summarizePeriod(period) {
    if (period !== 'today' && period !== 'week' && period !== 'month' && period !== 'all') {
      throw new Error('period must be today, week, month, or all')
    }
    const sessionController = typeof ctx.get === 'function' ? ctx.get('sessionController') : undefined
    if (!sessionController || typeof sessionController.create !== 'function' || typeof sessionController.prompt !== 'function') {
      throw new Error('DSH session controller is unavailable')
    }
    const now = new Date()
    const result = await collectStats(period, now)
    const promptText = summaryPrompt(period, buildSummaryMarkdown(result))
    const content = [{ type: 'text', text: promptText }]
    const signal = new AbortController().signal
    const sendPrompt = (sessionId) => sessionController.prompt({
      requestId: randomUUID(),
      sessionId,
      mode: 'queue',
      content,
    }, signal)
    let sessionId = state.summarySessionId || null
    if (sessionId) {
      const registry = typeof ctx.get === 'function' ? ctx.get('workspaceRegistry') : undefined
      if (registry && typeof registry.list === 'function') {
        let grouped = false
        let workspaceCount = 0
        try {
          const workspaces = registry.list()
          workspaceCount = workspaces.length
          grouped = workspaces.some((workspace) => (
            workspace && Array.isArray(workspace.sessionIds) && workspace.sessionIds.includes(sessionId)
          ))
        } catch { grouped = true }
        if (!grouped && workspaceCount > 0) sessionId = null
      }
      if (sessionId) {
        try {
          await sendPrompt(sessionId)
        } catch (error) {
          if (!isSessionNotFound(error)) throw error
          sessionId = null
        }
      }
    }
    if (!sessionId) {
      const registry = typeof ctx.get === 'function' ? ctx.get('workspaceRegistry') : undefined
      const workspace = summaryWorkspace()
      const cwd = workspaceDirectory(registry, workspace) ?? resolveRecordDirectory(readPluginConfig(config).recordDir)
      await mkdir(cwd, { recursive: true })
      const createdSession = await sessionController.create({ cwd })
      sessionId = createdSession && createdSession.sessionId
      if (!sessionId) throw new Error('failed to create ssh-daily session')
      if (typeof sessionController.rename === 'function') {
        await sessionController.rename({ sessionId, title: SUMMARY_SESSION_TITLE })
      }
      if (workspace && typeof workspace.attachSession === 'function') {
        await workspace.attachSession(sessionId)
      }
      state.summarySessionId = sessionId
      await persist()
      await sendPrompt(sessionId)
    }
    return { ok: true, sessionId, title: SUMMARY_SESSION_TITLE, period }
  }

  async function summarizePeriods() {
    const periods = ['today', 'week', 'month']
    const results = []
    for (const period of periods) results.push(await summarizePeriod(period))
    return {
      ok: true,
      sessionId: results[0]?.sessionId ?? null,
      title: SUMMARY_SESSION_TITLE,
      periods,
      results,
    }
  }

  async function ensureAskSession(identifier, options = {}) {
    const current = snapshot()
    const host = findHost(current.hosts, identifier)
    if (!host) throw new Error(`unknown SSH host: ${identifier}`)
    const title = askSessionTitle(host.alias)
    const sessionController = typeof ctx.get === 'function' ? ctx.get('sessionController') : undefined
    if (!sessionController || typeof sessionController.create !== 'function') {
      throw new Error('DSH session controller is unavailable')
    }
    const registry = typeof ctx.get === 'function' ? ctx.get('workspaceRegistry') : undefined
    let sessionId = options.fresh === true ? '' : state.askSessions[host.key] || ''
    if (sessionId && registry && typeof registry.list === 'function') {
      let grouped = false
      try {
        grouped = registry.list().some((workspace) => (
          workspace && Array.isArray(workspace.sessionIds) && workspace.sessionIds.includes(sessionId)
        ))
      } catch {
        grouped = true
      }
      if (!grouped) sessionId = ''
    }
    if (sessionId && typeof sessionController.list === 'function') {
      try {
        const listed = await sessionController.list({}, new AbortController().signal)
        const items = Array.isArray(listed?.items) ? listed.items : []
        if (!items.some((item) => item && item.sessionId === sessionId)) sessionId = ''
      } catch {
        /* The list is a best-effort existence check; rename below catches a deleted session. */
      }
    }
    if (sessionId) {
      let missing = false
      if (typeof sessionController.rename === 'function') {
        try {
          await sessionController.rename({ sessionId, title })
        } catch (error) {
          if (isSessionNotFound(error)) missing = true
          /* other title rename failures are optional */
        }
      }
      if (!missing) {
        return { ok: true, sessionId, title, created: false, hostKey: host.key, alias: host.alias }
      }
      sessionId = ''
    }
    const workspace = summaryWorkspace()
    const cwd = workspaceDirectory(registry, workspace) ?? resolveRecordDirectory(readPluginConfig(config).recordDir)
    await mkdir(cwd, { recursive: true })
    const createdSession = await sessionController.create({ cwd })
    sessionId = createdSession && createdSession.sessionId
    if (!sessionId) throw new Error('failed to create ask session')
    if (typeof sessionController.rename === 'function') {
      try {
        await sessionController.rename({ sessionId, title })
      } catch {
        /* title rename is optional */
      }
    }
    if (workspace && typeof workspace.attachSession === 'function') {
      try {
        await workspace.attachSession(sessionId)
      } catch {
        /* attaching is optional */
      }
    }
    state.askSessions[host.key] = sessionId
    await persist()
    return { ok: true, sessionId, title, created: true, hostKey: host.key, alias: host.alias }
  }

  function askHostForSession(sessionId) {
    if (!sessionId) return null
    const match = Object.entries(state.askSessions).find(([, id]) => id === sessionId)
    if (!match) return null
    try {
      return findHost(snapshot().hosts, match[0]) || null
    } catch {
      return null
    }
  }

  async function addHost(input) {
    const configFile = resolveConfigFile()
    const validated = validateConfigHostInput(input)
    const current = snapshot()
    if (current.hosts.some((host) => host.alias.toLowerCase() === validated.alias.toLowerCase())) {
      throw new Error(`Host alias "${validated.alias}" already exists`)
    }
    const added = await addHostToConfig(configFile, input)
    invalidateConfigCache()
    return { key: added.alias, record: added, configFile: added.file }
  }

  async function removeHost(identifier) {
    const current = snapshot()
    const host = findHost(current.hosts, identifier)
    if (!host) throw new Error(`unknown SSH host: ${identifier}`)
    if (host.source === 'adhoc') {
      const result = await removeAdhoc(host.key)
      return { key: host.key, alias: host.alias, closed: result.closed, configFiles: [], persisted: result.persisted }
    }
    const configFile = resolveConfigFile()
    const removed = await removeHostFromConfig(configFile, host.alias)
    invalidateConfigCache()
    const closed = await connections.closeHost(host.key)
    delete state.hosts[host.key]
    delete state.askSessions[host.key]
    askConnections.delete(host.key)
    const persisted = await persist()
    return { key: host.key, alias: host.alias, closed, configFiles: removed.files, persisted }
  }

  async function updateHost(identifier, input) {
    const current = snapshot()
    const host = findHost(current.hosts, identifier)
    if (!host) throw new Error(`unknown SSH host: ${identifier}`)
    if (host.source === 'adhoc') {
      throw new Error('Legacy manual hosts cannot be edited; remove the host and add it again.')
    }
    const configFile = resolveConfigFile()
    const updated = await updateHostInConfig(configFile, host.alias, input)
    invalidateConfigCache()
    const oldKey = host.key
    const newKey = updated.alias
    let closed = 0
    if (newKey !== oldKey) {
      closed = await connections.closeHost(oldKey)
      let changed = false
      if (state.hosts[oldKey]) {
        state.hosts[newKey] = state.hosts[oldKey]
        delete state.hosts[oldKey]
        changed = true
      }
      if (state.askSessions[oldKey]) {
        state.askSessions[newKey] = state.askSessions[oldKey]
        delete state.askSessions[oldKey]
        changed = true
      }
      if (askConnections.has(oldKey)) {
        askConnections.set(newKey, askConnections.get(oldKey))
        askConnections.delete(oldKey)
      }
      if (changed) await persist()
    }
    return {
      key: newKey,
      alias: newKey,
      previousKey: oldKey,
      closed,
      configFile: updated.file,
    }
  }

  async function cloneHost(identifier, input) {
    const current = snapshot()
    const source = findHost(current.hosts, identifier)
    if (!source) throw new Error(`unknown SSH host: ${identifier}`)
    const configFile = resolveConfigFile()
    const validated = validateConfigHostInput(input)
    if (current.hosts.some((host) => host.alias.toLowerCase() === validated.alias.toLowerCase())) {
      throw new Error(`Host alias "${validated.alias}" already exists`)
    }
    const copied = source.source === 'adhoc'
      ? await addHostToConfig(configFile, input)
      : await copyHostInConfig(configFile, source.alias, input)
    invalidateConfigCache()
    const sourceMeta = state.hosts[source.key]
    if (sourceMeta) {
      state.hosts[copied.alias] = {
        tags: [...(sourceMeta.tags ?? [])],
        note: sourceMeta.note ?? '',
        lastConnectedAt: null,
      }
      await persist()
    }
    return {
      key: copied.alias,
      record: copied,
      configFile: copied.file,
      sourceKey: source.key,
    }
  }

  return {
    snapshot,
    hostView,
    testHost,
    execHost,
    setPref,
    addTotp,
    removeTotp,
    totpCodes,
    removeAdhoc,
    addHost,
    removeHost,
    updateHost,
    cloneHost,
    openConnection,
    writeConnection,
    resizeConnection,
    closeConnection,
    closeHostConnections,
    closeConnections,
    streamConnection,
    stats,
    summarizePeriod,
    summarizePeriods,
    ensureAskSession,
    askHostForSession,
    setAskConnection,
    askConnectionForSession,
    execConnection,
    connectionInfo: (id) => connections.getInfo(id),
    dispose,
    attachDomain,
  }
}

// ── model-facing tool ──

function createTool(store) {
  return {
    name: 'ssh_manage',
    description:
      'Work with the local OpenSSH hosts from ~/.ssh/config (including Include) and saved ad-hoc destinations. '
      + 'Use action "list" to browse hosts, "get" for one host\'s effective configuration, "test" to check key-based connectivity, '
      + '"exec" to run one command or shell script, and "connect" to open a persistent interactive ssh connection managed by the plugin. '
      + 'Inside a host-bound SSH Insights session with a selected live connection tab, "exec" sends the command or script into that terminal as input and returns the captured output, exactly like typing it; otherwise it runs one BatchMode ssh command. '
      + 'Inside a host-bound SSH Insights session (created for one host and titled ssh-<alias>), get/test/exec/connect may omit host to use that session\'s host. '
      + 'Connections are plugin-level (not tied to a Chat Session), stay alive until closed or the Host restarts, and appear in the SSH panel with their terminal output. '
      + 'Uses the local ssh client and the user\'s existing key/agent authentication; passwords are never handled. '
      + 'Non-interactive operations use BatchMode and therefore fail instead of prompting.',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['list', 'get', 'test', 'exec', 'connect'],
          description: 'Operation to perform.',
        },
        host: {
          type: 'string',
          description: 'Host key, alias or hostname for get/test/exec/connect. Required for all actions except list; inside a host-bound SSH Insights session it may be omitted to use that session\'s host.',
        },
        command: {
          type: 'string',
          description: 'Remote command or multi-line shell script for exec. Required for exec.',
        },
        timeoutSec: {
          type: 'number',
          description: 'Timeout in seconds for test/exec, between 1 and 300.',
        },
        query: {
          type: 'string',
          description: 'Optional case-insensitive search over alias, hostname, user, tags and notes for list.',
        },
        limit: {
          type: 'number',
          description: 'For list, maximum hosts to return (default 50, maximum 200).',
        },
      },
      required: ['action'],
      additionalProperties: false,
    },
    output: {
      schema: {},
      render(_args, value) {
        return [{ type: 'text', text: JSON.stringify(value, null, 2) }]
      },
    },
    async execute(args, exec) {
      const input = args && typeof args === 'object' ? args : {}
      const action = String(input.action ?? '')
      if (action === 'list') {
        const current = store.snapshot()
        let hosts = filterHosts(current.hosts, input.query)
        const limit = clampInt(input.limit, 50, 1, 200)
        return jsonSafe({
          total: hosts.length,
          hosts: hosts.slice(0, limit).map(hostSummary),
          warnings: current.warnings,
          configFile: current.configFile,
        })
      }
      const sessionId = exec?.agent?.id ?? exec?.agent?.session?.id
      if (action === 'exec' && !input.host) {
        const connectionTarget = typeof store.askConnectionForSession === 'function'
          ? store.askConnectionForSession(sessionId)
          : null
        if (connectionTarget) {
          return jsonSafe(await store.execConnection(
            connectionTarget.id,
            input.command,
            input.timeoutSec,
            exec?.signal,
          ))
        }
      }
      let hostInput = input.host ? String(input.host) : ''
      if (!hostInput) {
        const boundHost = typeof store.askHostForSession === 'function'
          ? store.askHostForSession(sessionId)
          : null
        if (boundHost) hostInput = boundHost.key
      }
      if (!hostInput) {
        throw new Error(`host is required for action "${action}" unless this is a host-bound SSH Insights session`)
      }
      if (action === 'get') {
        const host = store.hostView(hostInput)
        if (!host) throw new Error(`unknown SSH host: ${hostInput}`)
        return jsonSafe({
          ...hostSummary(host),
          options: host.options,
        })
      }
      if (action === 'test') {
        return jsonSafe(await store.testHost(hostInput, exec?.signal))
      }
      if (action === 'exec') {
        return jsonSafe(await store.execHost(hostInput, input.command, input.timeoutSec, exec?.signal))
      }
      if (action === 'connect') {
        return jsonSafe(await store.openConnection(hostInput, { cols: 120, rows: 36 }))
      }
      throw new Error(`unknown action: ${action} (expected list, get, test, exec or connect)`)
    },
  }
}

// ── Cordis plugin ──

export function apply(ctx, config) {
  const store = createStore(ctx, config)

  ctx.effect(() => () => store.dispose(), 'dsh-ssh: connection cleanup')

  ctx.inject(['storageDomain'], (scope) => {
    scope.effect(() => store.attachDomain(scope.storageDomain), 'dsh-ssh: storage domain')
  })

  // Exact Fetch route on the authenticated /api channel; the browser half calls it.
  ctx.inject(['connection'], (scope) => {
    scope.effect(() => scope.connection.fetch.register({
      path: ROUTE,
      methods: ['GET', 'POST'],
      requestBody: 'buffered',
      async fetch(request) {
        try {
          if (request.method === 'GET') {
            const url = new URL(request.url)
            const streamId = url.searchParams.get('stream')
            if (streamId) {
              const stream = store.streamConnection(streamId, request.signal)
              return new Response(stream, {
                headers: {
                  'content-type': 'application/x-ndjson; charset=utf-8',
                  'cache-control': 'no-store, no-transform',
                  'x-accel-buffering': 'no',
                },
              })
            }
            if (url.searchParams.has('totp')) {
              return jsonResponse({ ok: true, totp: store.totpCodes() })
            }
            if (url.searchParams.has('stats')) {
              return jsonResponse({
                ok: true,
                stats: await store.stats(url.searchParams.get('stats') || 'today'),
              })
            }
            return jsonResponse(await store.snapshot(url.searchParams.has('refresh')))
          }
          const body = await readJsonBody(request)
          const op = String(body.op ?? '')
          const identifier = body.key ?? body.host ?? body.alias
          if (op === 'refresh') {
            return jsonResponse({ ok: true, snapshot: await store.snapshot(true) })
          }
          if (op === 'setPref') {
            if (!identifier) throw new Error('host key is required')
            const result = await store.setPref(String(identifier), body)
            return jsonResponse({ ok: true, pref: result.pref, persisted: result.persisted, snapshot: await store.snapshot() })
          }
          if (op === 'addTotp') {
            const result = await store.addTotp({ label: body.label, secret: body.secret })
            return jsonResponse({
              ok: true,
              totp: result.entry,
              persisted: result.persisted,
              snapshot: await store.snapshot(),
            })
          }
          if (op === 'removeTotp') {
            if (!body.id) throw new Error('TOTP id is required')
            const result = await store.removeTotp(String(body.id))
            return jsonResponse({
              ok: true,
              removed: result.removed,
              persisted: result.persisted,
              snapshot: await store.snapshot(),
            })
          }
          if (op === 'summarizePeriods') {
            return jsonResponse(await store.summarizePeriods())
          }
          if (op === 'summarizePeriod') {
            return jsonResponse(await store.summarizePeriod(String(body.period ?? '')))
          }
          if (op === 'ensureAsk') {
            const key = body.key ?? body.host ?? body.alias
            if (!key) throw new Error('host key is required')
            return jsonResponse(await store.ensureAskSession(String(key), { fresh: body.fresh === true }))
          }
          if (op === 'setAskConnection') {
            const key = body.key ?? body.host ?? body.alias
            if (!key) throw new Error('host key is required')
            return jsonResponse(store.setAskConnection(
              String(key),
              body.connectionId ? String(body.connectionId) : null,
            ))
          }
          if (op === 'addHost') {
            const result = await store.addHost({
              name: body.name,
              hostname: body.hostname,
              user: body.user,
              port: body.port,
            })
            return jsonResponse({
              ok: true,
              key: result.key,
              host: result.record,
              configFile: result.configFile,
              snapshot: await store.snapshot(),
            })
          }
          if (op === 'removeHost') {
            if (!identifier) throw new Error('host key is required')
            const result = await store.removeHost(String(identifier))
            return jsonResponse({
              ok: true,
              key: result.key,
              alias: result.alias,
              closed: result.closed,
              configFiles: result.configFiles,
              persisted: result.persisted,
              snapshot: await store.snapshot(),
            })
          }
          if (op === 'updateHost') {
            if (!identifier) throw new Error('host key is required')
            const result = await store.updateHost(String(identifier), {
              name: body.name,
              hostname: body.hostname,
              user: body.user,
              port: body.port,
            })
            return jsonResponse({
              ok: true,
              key: result.key,
              previousKey: result.previousKey,
              closed: result.closed,
              configFile: result.configFile,
              snapshot: await store.snapshot(),
            })
          }
          if (op === 'cloneHost') {
            if (!identifier) throw new Error('host key is required')
            const result = await store.cloneHost(String(identifier), {
              name: body.name,
              hostname: body.hostname,
              user: body.user,
              port: body.port,
            })
            return jsonResponse({
              ok: true,
              key: result.key,
              host: result.record,
              configFile: result.configFile,
              sourceKey: result.sourceKey,
              snapshot: await store.snapshot(),
            })
          }
          if (op === 'test') {
            if (!identifier) throw new Error('host key is required')
            return jsonResponse({ ok: true, result: await store.testHost(String(identifier), request.signal) })
          }
          if (op === 'exec') {
            if (!identifier) throw new Error('host key is required')
            return jsonResponse({
              ok: true,
              result: await store.execHost(String(identifier), body.command, body.timeoutSec, request.signal),
            })
          }
          if (op === 'open') {
            if (!identifier) throw new Error('host key is required')
            const connection = await store.openConnection(String(identifier), {
              cols: body.cols,
              rows: body.rows,
            })
            return jsonResponse({ ok: true, connection, snapshot: await store.snapshot() })
          }
          if (op === 'connection.write') {
            const id = body.id ?? body.connectionId
            if (!id) throw new Error('connection id is required')
            await store.writeConnection(String(id), body.data, {
              session: body.session,
              sessionOrder: body.sessionOrder,
              seq: body.seq,
            })
            return jsonResponse({ ok: true })
          }
          if (op === 'connection.resize') {
            const id = body.id ?? body.connectionId
            if (!id) throw new Error('connection id is required')
            await store.resizeConnection(String(id), body.cols, body.rows)
            return jsonResponse({ ok: true })
          }
          if (op === 'connection.close') {
            const id = body.id ?? body.connectionId
            if (!id) throw new Error('connection id is required')
            await store.closeConnection(String(id))
            return jsonResponse({ ok: true, snapshot: await store.snapshot() })
          }
          if (op === 'connection.closeHost') {
            if (!identifier) throw new Error('host key is required')
            const closed = await store.closeHostConnections(String(identifier))
            return jsonResponse({ ok: true, closed, snapshot: await store.snapshot() })
          }
          if (op === 'connection.closeMany') {
            if (!Array.isArray(body.ids)) throw new Error('connection ids are required')
            const closed = await store.closeConnections(body.ids)
            return jsonResponse({ ok: true, closed, snapshot: await store.snapshot() })
          }
          return jsonResponse({ ok: false, error: `unknown op: ${op}` }, 400)
        } catch (error) {
          return jsonResponse({ ok: false, error: errorMessage(error) }, 400)
        }
      },
    }), 'dsh-ssh: api route')

  })

  // Model-facing tool; available in every profile that mounts a tool registry.
  ctx.inject(['tools'], (scope) => {
    scope.effect(() => scope.tools.register(createTool(store)), 'dsh-ssh: ssh_manage tool')
  })

  // Tell host-bound Insights sessions which ssh_manage default applies to them.
  ctx.inject(['tools', 'systemPrompt'], (scope) => {
    scope.effect(() => scope.systemPrompt.context({
      name: 'dsh-ssh:host',
      order: 130,
      interpolate: false,
      text: (context) => {
        const host = store.askHostForSession(context?.session?.id)
        if (!host) return ''
        const endpoint = `${host.user || 'ssh'}@${host.hostname}${host.port && host.port !== 22 ? `:${host.port}` : ''}`
        return `This is an SSH Insights session bound to host ${JSON.stringify(host.alias)} (${endpoint}). `
          + 'When the user asks to inspect, run a script, or change this host, call ssh_manage with action "exec" and omit host. '
          + 'If a live connection tab is selected for this Insights session, exec types the command or script into that terminal and returns the captured output and exit code, just like the user typed it; because it runs in that terminal it executes on whatever host the terminal is currently logged into, including after a nested ssh. '
          + 'Without a selected live connection, exec falls back to a BatchMode ssh command. '
          + 'Report actual command results and do not invent host state; avoid commands that need ongoing interactive input, and if the user needs a password prompt or full-screen program, ask them to run it in the SSH terminal directly.'
      },
    }), 'dsh-ssh: ask host context')
  })
}
