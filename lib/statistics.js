/**
 * SSH operation statistics and summary material derived from local recordings.
 */

import { readdir, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { recordDirectoryNameForHost, resolveRecordDirectory } from './recorder.js'

const PERIODS = new Set(['today', 'week', 'month', 'all'])
const MAX_COMMANDS_PER_SESSION = 300
const MAX_SUMMARY_CHARS = 2_000_000
const READ_CONCURRENCY = 6

const PERIOD_LABELS = {
  today: '今天',
  week: '本周',
  month: '本月',
  all: '全部',
}

function pad(number) {
  return String(number).padStart(2, '0')
}

function localDateKey(ms) {
  const date = new Date(ms)
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function formatLocalDateTime(ms) {
  const date = new Date(ms)
  return `${localDateKey(ms)} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

function formatDuration(ms) {
  const totalSeconds = Math.max(0, Math.round(Number(ms) / 1000))
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  if (hours > 0) return `${hours}h${pad(minutes)}m`
  if (minutes > 0) return `${minutes}m${pad(seconds)}s`
  return `${seconds}s`
}

function localMidnight(now) {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
}

export function periodInfo(period, now = new Date()) {
  if (!PERIODS.has(period)) throw new Error('period must be today, week, month, or all')
  const endMs = now.getTime()
  const dayStart = localMidnight(now)
  if (period === 'today') {
    return { period, startMs: dayStart, endMs, unit: 'hour' }
  }
  if (period === 'week') {
    const day = (now.getDay() + 6) % 7
    return {
      period,
      startMs: new Date(now.getFullYear(), now.getMonth(), now.getDate() - day).getTime(),
      endMs,
      unit: 'day',
    }
  }
  if (period === 'month') {
    return {
      period,
      startMs: new Date(now.getFullYear(), now.getMonth(), 1).getTime(),
      endMs,
      unit: 'day',
    }
  }
  return { period, startMs: null, endMs, unit: 'day' }
}

function chartBuckets(period, now) {
  const dayStart = localMidnight(now)
  const buckets = []
  const byKey = new Map()
  if (period === 'today') {
    for (let hour = 0; hour < 24; hour += 1) {
      const start = dayStart + hour * 3600000
      const bucket = { key: String(hour), label: `${pad(hour)}:00`, start, sessions: 0, inputLines: 0, bytes: 0 }
      buckets.push(bucket)
      byKey.set(bucket.key, bucket)
    }
    return { unit: 'hour', buckets, byKey }
  }
  let start
  let days
  if (period === 'week') {
    const day = (now.getDay() + 6) % 7
    start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - day)
    days = 7
  } else if (period === 'month') {
    start = new Date(now.getFullYear(), now.getMonth(), 1)
    days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
  } else {
    start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29)
    days = 30
  }
  for (let index = 0; index < days; index += 1) {
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + index)
    const key = localDateKey(date.getTime())
    const bucket = {
      key,
      label: period === 'week' ? `${pad(date.getMonth() + 1)}-${pad(date.getDate())}` : `${date.getDate()}`,
      start: date.getTime(),
      sessions: 0,
      inputLines: 0,
      bytes: 0,
    }
    buckets.push(bucket)
    byKey.set(key, bucket)
  }
  return { unit: 'day', buckets, byKey }
}

function parseFileStart(name) {
  const match = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z-.*\.jsonl$/.exec(name)
  if (!match) return null
  return Date.UTC(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
    Number(match[4]),
    Number(match[5]),
    Number(match[6]),
  )
}

function inputCommandLines(data) {
  return String(data ?? '')
    .split(/\r\n|\r|\n/)
    .map((line) => line
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
      .trim())
    .filter(Boolean)
}

function hostFromSession(header, fallbackHost, dirName) {
  return {
    hostKey: header?.hostKey || fallbackHost?.key || dirName || 'unknown',
    alias: header?.alias || fallbackHost?.alias || dirName || 'unknown',
    hostname: header?.hostname || fallbackHost?.hostname || '',
    user: header?.user || fallbackHost?.user || '',
    port: header?.port ?? fallbackHost?.port ?? 22,
  }
}

async function parseSessionFile(descriptor, expectedHost) {
  const [fileInfo, text] = await Promise.all([
    stat(descriptor.path),
    readFile(descriptor.path, 'utf8'),
  ])
  let header = null
  let startedAt = descriptor.startMs ?? fileInfo.mtimeMs
  let endedAt = null
  let ended = false
  let endState = null
  let lastTs = null
  let inputLines = 0
  const commands = []
  for (const line of text.split('\n')) {
    if (!line.trim()) continue
    let event
    try {
      event = JSON.parse(line)
    } catch {
      continue
    }
    const ts = Date.parse(event.ts)
    if (Number.isFinite(ts)) lastTs = ts
    if (event.type === 'session' && !header) {
      header = event
      if (Number.isFinite(ts)) startedAt = ts
      continue
    }
    if (event.type === 'input') {
      const lines = inputCommandLines(event.data)
      inputLines += lines.length
      for (const item of lines) {
        if (item.startsWith('[redacted]')) continue
        if (commands.length < MAX_COMMANDS_PER_SESSION) commands.push(item.slice(0, 500))
      }
      continue
    }
    if (event.type === 'end') {
      ended = true
      endState = event.state ?? null
      if (Number.isFinite(ts)) endedAt = ts
    }
  }
  if (endedAt === null) endedAt = lastTs ?? fileInfo.mtimeMs
  const host = hostFromSession(header, expectedHost, descriptor.dirName)
  return {
    connectionId: header?.connectionId || descriptor.name.replace(/\.jsonl$/, ''),
    hostKey: host.hostKey,
    alias: host.alias,
    hostname: host.hostname,
    user: host.user,
    port: host.port,
    startedAt,
    endedAt,
    durationMs: Math.max(0, endedAt - startedAt),
    inputLines,
    commands,
    ended,
    endState,
    sizeBytes: fileInfo.size,
    file: descriptor.path,
  }
}

async function readSessionDescriptors(recordRoot, hosts, period, now, logger) {
  const info = periodInfo(period, now)
  const hostByKey = new Map(hosts.map((host) => [host.key, host]))
  const hostByDir = new Map()
  for (const host of hosts) hostByDir.set(recordDirectoryNameForHost(host), host)
  let dirs
  try {
    dirs = await readdir(recordRoot, { withFileTypes: true })
  } catch (error) {
    if (error && (error.code === 'ENOENT' || error.code === 'ENOTDIR')) return []
    throw error
  }
  const files = []
  for (const dir of dirs) {
    if (!dir.isDirectory()) continue
    const dirName = dir.name
    const hostDir = join(recordRoot, dirName)
    let children
    try {
      children = await readdir(hostDir, { withFileTypes: true })
    } catch (error) {
      logger?.warn?.(`dsh-ssh: cannot read record directory ${hostDir}: ${error instanceof Error ? error.message : String(error)}`)
      continue
    }
    for (const child of children) {
      if (!child.isFile() || !child.name.endsWith('.jsonl')) continue
      const fileStart = parseFileStart(child.name)
      if (info.startMs !== null && fileStart !== null && (fileStart < info.startMs || fileStart > info.endMs)) continue
      files.push({
        path: join(hostDir, child.name),
        name: child.name,
        dirName,
        startMs: fileStart,
        expectedHost: hostByDir.get(dirName),
      })
    }
  }
  const results = []
  let cursor = 0
  const workers = Array.from({ length: Math.min(READ_CONCURRENCY, files.length) }, async () => {
    while (true) {
      const index = cursor
      cursor += 1
      if (index >= files.length) return
      const descriptor = files[index]
      try {
        const session = await parseSessionFile(descriptor, descriptor.expectedHost)
        if (info.startMs !== null && (session.startedAt < info.startMs || session.startedAt > info.endMs)) continue
        const current = hostByKey.get(session.hostKey)
        if (current) {
          session.alias = current.alias
          session.hostname = current.hostname
          session.user = current.user
          session.port = current.port
        }
        results.push(session)
      } catch (error) {
        logger?.warn?.(`dsh-ssh: cannot read session record ${descriptor.path}: ${error instanceof Error ? error.message : String(error)}`)
      }
    }
  })
  await Promise.all(workers)
  return results
}

function emptyStats(period, info, options, recordRoot) {
  return {
    period,
    generatedAt: Date.now(),
    range: { start: info.startMs, end: info.endMs },
    recordingEnabled: options.recordSessions !== false,
    recordDir: recordRoot,
    hosts: {
      total: options.hosts.length,
      config: options.hosts.filter((host) => host.source === 'config').length,
      adhoc: options.hosts.filter((host) => host.source === 'adhoc').length,
    },
    connections: {
      total: options.connections.length,
      running: options.connections.filter((connection) => connection.state === 'running').length,
      exited: options.connections.filter((connection) => connection.state === 'exited').length,
      failed: options.connections.filter((connection) => connection.state === 'failed').length,
    },
    totp: { total: options.totpCount ?? 0 },
    recording: {
      sessions: 0,
      activeHosts: 0,
      inputLines: 0,
      bytes: 0,
      durationMs: 0,
    },
    perHost: [],
    recentSessions: [],
    trend: { unit: info.unit, buckets: [] },
  }
}

/**
 * Collect per-host SSH recording statistics for one period.
 * Returns public stats plus internal full sessions (with commands) for summaries.
 */
export async function collectRecordStats(options = {}) {
  const {
    recordDir,
    hosts = [],
    connections = [],
    totpCount = 0,
    period = 'today',
    now = new Date(),
    logger,
  } = options
  const info = periodInfo(period, now)
  const recordRoot = resolveRecordDirectory(recordDir)
  const stats = emptyStats(period, info, { hosts, connections, totpCount, recordSessions: options.recordSessions }, recordRoot)
  const sessions = await readSessionDescriptors(recordRoot, hosts, period, now, logger)
  const hostByKey = new Map(hosts.map((host) => [host.key, host]))
  const chart = chartBuckets(period, now)
  const perHost = new Map()
  const activeHostKeys = new Set()
  let totalInputLines = 0
  let totalBytes = 0
  let totalDuration = 0

  const ensureHost = (session) => {
    const key = session.hostKey || session.alias || 'unknown'
    let host = perHost.get(key)
    if (!host) {
      const current = hostByKey.get(key)
      host = {
        hostKey: key,
        alias: current?.alias ?? session.alias ?? key,
        hostname: current?.hostname ?? session.hostname ?? '',
        user: current?.user ?? session.user ?? '',
        port: current?.port ?? session.port ?? 22,
        sessions: 0,
        inputLines: 0,
        bytes: 0,
        durationMs: 0,
        runningConnections: 0,
        lastConnectedAt: current?.lastConnectedAt ?? null,
        lastActivityAt: 0,
      }
      perHost.set(key, host)
    }
    return host
  }

  for (const session of sessions) {
    const host = ensureHost(session)
    host.sessions += 1
    host.inputLines += session.inputLines
    host.bytes += session.sizeBytes
    host.durationMs += session.durationMs
    host.lastActivityAt = Math.max(host.lastActivityAt, session.endedAt, session.startedAt)
    activeHostKeys.add(host.hostKey)
    totalInputLines += session.inputLines
    totalBytes += session.sizeBytes
    totalDuration += session.durationMs
    if (period === 'today') {
      if (localDateKey(session.startedAt) === localDateKey(now.getTime())) {
        const bucket = chart.byKey.get(String(new Date(session.startedAt).getHours()))
        if (bucket) {
          bucket.sessions += 1
          bucket.inputLines += session.inputLines
          bucket.bytes += session.sizeBytes
        }
      }
    } else {
      const bucket = chart.byKey.get(localDateKey(session.startedAt))
      if (bucket) {
        bucket.sessions += 1
        bucket.inputLines += session.inputLines
        bucket.bytes += session.sizeBytes
      }
    }
  }

  const runningByHost = new Map()
  for (const connection of connections) {
    if (connection.state !== 'running') continue
    runningByHost.set(connection.hostKey, (runningByHost.get(connection.hostKey) ?? 0) + 1)
  }
  for (const [key, count] of runningByHost) {
    const current = hostByKey.get(key)
    let host = perHost.get(key)
    if (!host) {
      host = {
        hostKey: key,
        alias: current?.alias ?? key,
        hostname: current?.hostname ?? '',
        user: current?.user ?? '',
        port: current?.port ?? 22,
        sessions: 0,
        inputLines: 0,
        bytes: 0,
        durationMs: 0,
        runningConnections: 0,
        lastConnectedAt: current?.lastConnectedAt ?? null,
        lastActivityAt: 0,
      }
      perHost.set(key, host)
    }
    host.runningConnections = count
    host.lastActivityAt = Math.max(host.lastActivityAt, current?.lastConnectedAt ?? 0)
  }

  const rangedHosts = [...perHost.values()].map((host) => {
    const current = hostByKey.get(host.hostKey)
    if (current) {
      host.alias = current.alias
      host.hostname = current.hostname
      host.user = current.user
      host.port = current.port
      host.lastConnectedAt = current.lastConnectedAt ?? host.lastConnectedAt
    }
    return host
  }).sort((left, right) => (
    right.lastActivityAt - left.lastActivityAt
    || right.sessions - left.sessions
    || left.alias.localeCompare(right.alias)
  ))

  const recentSessions = [...sessions]
    .sort((left, right) => right.startedAt - left.startedAt)
    .slice(0, 12)
    .map(({ commands: _commands, ...session }) => session)

  stats.recording = {
    sessions: sessions.length,
    activeHosts: activeHostKeys.size,
    inputLines: totalInputLines,
    bytes: totalBytes,
    durationMs: totalDuration,
  }
  stats.perHost = rangedHosts
  stats.recentSessions = recentSessions
  stats.trend = {
    unit: chart.unit,
    buckets: chart.buckets.map(({ key: _key, ...bucket }) => bucket),
  }
  return { stats, sessions }
}

export function buildSummaryMarkdown(result) {
  const { stats, sessions } = result
  const periodLabel = PERIOD_LABELS[stats.period] ?? stats.period
  const lines = [
    `# SSH 操作记录摘要（${periodLabel}）`,
    '',
    `- 主机：${stats.hosts.total}（配置 ${stats.hosts.config}，手动 ${stats.hosts.adhoc}）`,
    `- 当前连接：${stats.connections.running} 运行中，共保留 ${stats.connections.total}`,
    `- TOTP 项目：${stats.totp.total}`,
    `- 录制会话：${stats.recording.sessions}，输入行：${stats.recording.inputLines}，录制大小：${stats.recording.bytes} 字节，累计时长：${formatDuration(stats.recording.durationMs)}`,
    '',
  ]
  if (sessions.length === 0) {
    lines.push('本周期没有录制到交互式 SSH 操作。', '')
  }
  const sessionsByHost = new Map()
  for (const session of sessions) {
    const key = session.hostKey || session.alias || 'unknown'
    const list = sessionsByHost.get(key) ?? []
    list.push(session)
    sessionsByHost.set(key, list)
  }
  for (const host of stats.perHost) {
    if (host.sessions === 0) continue
    lines.push(`## ${host.alias}${host.hostname ? `（${host.user || 'ssh'}@${host.hostname}${host.port && host.port !== 22 ? `:${host.port}` : ''}）` : ''}`)
    lines.push('')
    const hostSessions = (sessionsByHost.get(host.hostKey) ?? [])
      .sort((left, right) => left.startedAt - right.startedAt)
    for (const session of hostSessions) {
      const endLabel = session.ended ? formatLocalDateTime(session.endedAt) : '未结束'
      lines.push(`### ${formatLocalDateTime(session.startedAt)} ~ ${endLabel}（${formatDuration(session.durationMs)}，输入 ${session.inputLines} 行）`)
      if (session.commands.length === 0) {
        lines.push('', '（该会话没有可用的命令行输入）', '')
      } else {
        lines.push('', '```text')
        lines.push(...session.commands)
        lines.push('```', '')
      }
    }
  }
  const markdown = lines.join('\n').trim()
  if (markdown.length <= MAX_SUMMARY_CHARS) return markdown
  return `${markdown.slice(0, MAX_SUMMARY_CHARS)}\n\n…（记录已截断）`
}

export function summaryPrompt(period, markdown) {
  const label = PERIOD_LABELS[period] ?? period
  return [
    `请根据下面的 SSH 操作统计和录制摘要，总结${label}的远程操作情况。`,
    '请输出：1. 总体情况；2. 各主机主要操作；3. 异常或风险；4. 后续建议。',
    '只依据下面提供的材料，不要调用工具；不要臆测未记录的内容。',
    '',
    markdown,
  ].join('\n')
}
