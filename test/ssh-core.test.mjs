import test from 'node:test'
import assert from 'node:assert/strict'
import { chmod, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  buildHostCommand,
  buildSshArgv,
  emptyState,
  findHost,
  mergeSnapshot,
  normalizeState,
  runSsh,
  validateAdhoc,
} from '../lib/ssh-core.js'

function configHost(overrides = {}) {
  return {
    key: 'web',
    source: 'config',
    alias: 'web',
    hostname: '10.0.0.1',
    user: 'deploy',
    port: 22,
    identityFiles: [],
    proxyJump: '',
    proxyCommand: '',
    forwardAgent: '',
    options: [],
    configFile: '/tmp/config',
    configLine: 1,
    ...overrides,
  }
}

test('builds interactive and BatchMode ssh argv without a local shell', () => {
  const web = configHost()
  assert.equal(buildHostCommand(web), 'ssh web')
  assert.deepEqual(buildSshArgv(web, { batch: true, timeoutSec: 5, command: 'echo hi' }), [
    'ssh', '-o', 'BatchMode=yes', '-o', 'NumberOfPasswordPrompts=0',
    '-o', 'ConnectTimeout=5', '--', 'web', 'echo hi',
  ])
  const adhoc = configHost({
    key: 'adhoc:1', source: 'adhoc', alias: 'ops', hostname: '203.0.113.4', user: 'root', port: 2222,
  })
  assert.equal(buildHostCommand(adhoc), 'ssh -p 2222 root@203.0.113.4')
  assert.deepEqual(buildSshArgv(adhoc, { batch: true, timeoutSec: 3, command: 'uptime' }), [
    'ssh', '-o', 'BatchMode=yes', '-o', 'NumberOfPasswordPrompts=0',
    '-o', 'ConnectTimeout=3', '-p', '2222', '--', 'root@203.0.113.4', 'uptime',
  ])
  assert.equal(buildHostCommand({ source: 'config', alias: 'name with space' }), "ssh 'name with space'")
})

test('validates ad-hoc destinations and normalizes persisted state', () => {
  const record = validateAdhoc({ name: ' ops ', hostname: ' 203.0.113.4 ', user: ' root ', port: '2222' }, 123)
  assert.equal(record.name, 'ops')
  assert.equal(record.hostname, '203.0.113.4')
  assert.equal(record.user, 'root')
  assert.equal(record.port, 2222)
  assert.equal(record.createdAt, 123)
  assert.ok(record.id)
  assert.throws(() => validateAdhoc({ hostname: '' }), /hostname is required/)
  assert.throws(() => validateAdhoc({ hostname: 'a b' }), /whitespace/)
  assert.throws(() => validateAdhoc({ hostname: 'h', port: 0 }), /port/)
  assert.throws(() => validateAdhoc({ hostname: 'h', port: 70000 }), /port/)

  const state = normalizeState({
    hosts: {
      web: { tags: [' prod ', 'prod', 'x'.repeat(100)], note: 'n'.repeat(3000), lastConnectedAt: '5' },
      '': {},
    },
    adhoc: [
      { id: 'a1', hostname: 'h1', user: 'u', port: 22, createdAt: 10 },
      { id: 'a1', hostname: 'duplicate' },
      { hostname: '' },
    ],
    askSessions: { web: 's1', missing: 's2' },
    askSelected: { web: true, missing: true, orphan: true, empty: false },
  })
  assert.deepEqual(state.hosts.web.tags, ['prod', 'x'.repeat(32)])
  assert.equal(state.hosts.web.note.length, 2000)
  assert.equal(state.hosts.web.lastConnectedAt, 5)
  assert.equal(state.adhoc.length, 1)
  assert.equal(state.adhoc[0].hostname, 'h1')
  assert.deepEqual(state.askSessions, { web: 's1', missing: 's2' })
  assert.deepEqual(state.askSelected, { web: true, missing: true })
})

test('merges config hosts, ad-hoc hosts and preferences with most recently used first', () => {
  const parsed = {
    hosts: [configHost({ key: 'zeta', alias: 'zeta' }), configHost({ key: 'alpha', alias: 'alpha' })],
    warnings: ['w'],
    files: ['/tmp/config'],
    configFile: '/tmp/config',
  }
  const state = normalizeState({
    hosts: {
      zeta: { tags: ['prod'], note: 'note', lastConnectedAt: 100 },
      alpha: { lastConnectedAt: 200 },
      'adhoc:1': { lastConnectedAt: 300 },
    },
    adhoc: [{ id: '1', name: 'manual', hostname: '203.0.113.4', user: 'root', port: 2222, createdAt: 1 }],
  })
  const snapshot = mergeSnapshot(parsed, state, { config: { connectTimeoutSec: 8 } })
  assert.deepEqual(snapshot.hosts.map((host) => host.alias), ['manual', 'alpha', 'zeta'])
  const manual = snapshot.hosts.find((host) => host.source === 'adhoc')
  assert.equal(manual.command, 'ssh -p 2222 root@203.0.113.4')
  assert.equal(manual.lastConnectedAt, 300)
  assert.equal(snapshot.hosts.find((host) => host.alias === 'zeta').note, 'note')
  assert.equal(findHost(snapshot.hosts, 'zeta').key, 'zeta')
  assert.equal(findHost(snapshot.hosts, '203.0.113.4').source, 'adhoc')
  assert.equal(snapshot.warnings[0], 'w')
  assert.deepEqual(snapshot.config, { connectTimeoutSec: 8 })
})

async function fakeSsh(source) {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-ssh-run-'))
  const file = join(dir, 'ssh')
  await writeFile(file, `#!/bin/sh\n${source}\n`, 'utf8')
  await chmod(file, 0o755)
  return file
}

test('runs ssh, captures output, and reports success and non-zero exits', async () => {
  const binary = await fakeSsh('echo "ARGS:$*"\necho "ERR" >&2\nexit 0')
  const result = await runSsh(configHost(), { binary, command: 'echo hi', timeoutSec: 3, batch: true })
  assert.equal(result.ok, true)
  assert.equal(result.exitCode, 0)
  assert.match(result.stdout, /ARGS:.*-- web echo hi/)
  assert.equal(result.stderr.trim(), 'ERR')

  const failing = await fakeSsh('echo bad >&2\nexit 3')
  const failed = await runSsh(configHost(), { binary: failing, command: 'false', timeoutSec: 3 })
  assert.equal(failed.ok, false)
  assert.equal(failed.exitCode, 3)
  assert.equal(failed.stderr.trim(), 'bad')

  const missing = await runSsh(configHost(), { binary: join(binary, '..', 'missing'), timeoutSec: 1 })
  assert.equal(missing.ok, false)
  assert.ok(missing.spawnError)
})

test('times out long ssh operations and truncates retained output', async () => {
  const sleeper = await fakeSsh('sleep 5\necho done')
  const timed = await runSsh(configHost(), { binary: sleeper, command: 'sleep', timeoutSec: 1 })
  assert.equal(timed.ok, false)
  assert.equal(timed.timedOut, true)
  assert.ok(timed.durationMs < 4500)

  const chatty = await fakeSsh('i=0\nwhile [ $i -lt 200 ]; do printf "0123456789"; i=$((i+1)); done')
  const truncated = await runSsh(configHost(), { binary: chatty, maxOutputBytes: 1024, timeoutSec: 3 })
  assert.equal(truncated.truncated, true)
  assert.equal(Buffer.byteLength(truncated.stdout), 1024)
})
