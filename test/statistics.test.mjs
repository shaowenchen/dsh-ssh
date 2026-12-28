import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSessionRecorder } from '../lib/recorder.js'
import { buildSummaryMarkdown, collectRecordStats } from '../lib/statistics.js'

const HOSTS = [
  {
    key: 'web', alias: 'web', hostname: '10.0.0.1', user: 'deploy', port: 2200,
    source: 'config', lastConnectedAt: null,
  },
  {
    key: 'db', alias: 'db', hostname: '10.0.0.2', user: 'root', port: 22,
    source: 'adhoc', lastConnectedAt: null,
  },
]

async function recordSession(dir, host, connectionId, startedAt, commands) {
  const recorder = await createSessionRecorder({
    recordDir: dir, host, connectionId, startedAt,
  })
  recorder.output('$ ')
  for (const command of commands) {
    recorder.input(`${command}\r`)
    recorder.output(`${command}\r\n`)
  }
  await recorder.finish({ state: 'closed', exitCode: 0, signal: null })
}

test('aggregates recordings per host and period', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-ssh-stats-'))
  const now = new Date(2026, 11, 28, 10, 0, 0)
  const todaySession = new Date(2026, 11, 28, 9, 0, 0).getTime()
  const yesterdaySession = new Date(2026, 11, 27, 9, 0, 0).getTime()
  await recordSession(dir, HOSTS[0], '11111111-1111-1111-1111-111111111111', todaySession, ['echo hello', 'ls -la'])
  await recordSession(dir, HOSTS[1], '22222222-2222-2222-2222-222222222222', yesterdaySession, ['uname -a'])

  const today = await collectRecordStats({
    recordDir: dir,
    hosts: HOSTS,
    connections: [{ hostKey: 'web', state: 'running' }],
    totpCount: 3,
    period: 'today',
    now,
  })
  assert.equal(today.stats.hosts.total, 2)
  assert.equal(today.stats.hosts.config, 1)
  assert.equal(today.stats.hosts.adhoc, 1)
  assert.equal(today.stats.connections.running, 1)
  assert.equal(today.stats.totp.total, 3)
  assert.equal(today.stats.recording.sessions, 1)
  assert.equal(today.stats.recording.activeHosts, 1)
  assert.equal(today.stats.recording.inputLines, 2)
  assert.ok(today.stats.recording.bytes > 0)
  assert.equal(today.stats.perHost[0].alias, 'web')
  assert.equal(today.stats.perHost[0].sessions, 1)
  assert.equal(today.stats.perHost[0].runningConnections, 1)
  assert.equal(today.stats.trend.unit, 'hour')
  assert.equal(today.stats.trend.buckets.length, 24)
  assert.equal(today.stats.trend.buckets.find((bucket) => bucket.label === '09:00').sessions, 1)
  assert.equal(today.stats.recentSessions[0].commands, undefined)

  const month = await collectRecordStats({
    recordDir: dir,
    hosts: HOSTS,
    connections: [],
    totpCount: 3,
    period: 'month',
    now,
  })
  assert.equal(month.stats.recording.sessions, 2)
  assert.equal(month.stats.recording.activeHosts, 2)
  assert.equal(month.stats.recording.inputLines, 3)
  assert.equal(month.stats.perHost.length, 2)
  assert.equal(month.stats.perHost.find((host) => host.alias === 'db').sessions, 1)
  const markdown = buildSummaryMarkdown(month)
  assert.match(markdown, /web/)
  assert.match(markdown, /echo hello/)
  assert.match(markdown, /uname -a/)
})
