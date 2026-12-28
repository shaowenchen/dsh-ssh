import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSessionRecorder } from '../lib/recorder.js'

const HOST = {
  key: 'web',
  alias: 'web',
  hostname: '10.0.0.1',
  user: 'deploy',
  port: 2200,
  command: 'ssh web',
}

async function readEvents(file) {
  const text = await readFile(file, 'utf8')
  return text.trim().split('\n').filter(Boolean).map((line) => JSON.parse(line))
}

test('records terminal input/output and redacts password prompts and secrets', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-ssh-record-'))
  const recorder = await createSessionRecorder({
    recordDir: dir,
    host: HOST,
    connectionId: '11111111-2222-3333-4444-555555555555',
    startedAt: Date.parse('2026-12-28T10:21:50Z'),
  })
  assert.match(recorder.path, /web-[0-9a-f]{8}\/20261228T102150Z-11111111\.jsonl$/)
  const fileInfo = await stat(recorder.path)
  assert.equal(fileInfo.mode & 0o777, 0o600)

  recorder.output('Welcome\r\n')
  recorder.output('[sudo] password for deploy: ')
  recorder.input('topsecret\r')
  recorder.input('echo ok\r')
  recorder.output('ok\r\n')
  recorder.output('-----BEGIN OPENSSH PRIVATE KEY-----\r\nabc123\r\n-----END OPENSSH PRIVATE KEY-----\r\n')
  recorder.output('export API_KEY=abc123\r\n')
  recorder.output('Authorization: Bearer abc123\r\n')
  recorder.input('-----BEGIN OPENSSH PRIVATE KEY-----\nsecretline\n-----END OPENSSH PRIVATE KEY-----\n')
  await recorder.finish({ state: 'closed', exitCode: null, signal: null })

  const text = await readFile(recorder.path, 'utf8')
  for (const secret of ['topsecret', 'abc123', 'secretline']) {
    assert.equal(text.includes(secret), false, secret)
  }
  const events = await readEvents(recorder.path)
  assert.equal(events[0].type, 'session')
  assert.equal(events[0].alias, 'web')
  assert.ok(events.some((event) => event.type === 'input'
    && event.redacted === true
    && event.reason === 'password-prompt'
    && event.data.startsWith('[redacted]')))
  assert.ok(events.some((event) => event.type === 'input' && event.data.includes('echo ok')))
  assert.ok(events.some((event) => event.type === 'output' && event.data.includes('[redacted private key]')))
  assert.ok(events.some((event) => event.type === 'output' && event.data.includes('API_KEY=[redacted]')))
  assert.ok(events.some((event) => event.type === 'output' && event.data.includes('Bearer [redacted]')))
  assert.equal(events.at(-1).type, 'end')
  assert.equal(events.at(-1).state, 'closed')
})

test('redacts passphrase and verification-code prompts', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-ssh-record-'))
  const recorder = await createSessionRecorder({
    recordDir: dir,
    host: HOST,
    connectionId: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
  })
  recorder.output("Enter passphrase for key '/home/deploy/.ssh/id_ed25519': ")
  recorder.input('keypass\r')
  recorder.input('id\r')
  recorder.output('Verification code: ')
  recorder.input('123456\r')
  recorder.input('uptime\r')
  await recorder.finish({ state: 'closed' })

  const text = await readFile(recorder.path, 'utf8')
  assert.equal(text.includes('keypass'), false)
  assert.equal(text.includes('123456'), false)
  assert.ok(text.includes('uptime'))
  const redacted = (await readEvents(recorder.path)).filter((event) => event.redacted === true)
  assert.equal(redacted.length, 2)
})
