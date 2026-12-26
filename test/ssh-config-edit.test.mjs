import test from 'node:test'
import assert from 'node:assert/strict'
import { access, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  addHostToConfig,
  copyHostInConfig,
  insertHostBlockText,
  removeAliasFromText,
  removeHostFromConfig,
  updateHostInConfig,
  validateConfigHostInput,
} from '../lib/ssh-config-edit.js'
import { loadSshConfig } from '../lib/ssh-config.js'

async function fixture(files) {
  const root = await mkdtemp(join(tmpdir(), 'dsh-ssh-edit-'))
  for (const [path, content] of Object.entries(files)) {
    const target = join(root, path)
    await mkdir(join(target, '..'), { recursive: true })
    await writeFile(target, content, 'utf8')
  }
  return root
}

test('removes an alias from a shared Host line and removes a single-host block entirely', () => {
  const text = [
    'Host web backup',
    '  HostName 10.0.0.1',
    '  User deploy',
    '',
    'Host db',
    '  HostName db.example',
    '',
  ].join('\n')
  const shared = removeAliasFromText(text, 'backup')
  assert.equal(shared.changed, true)
  assert.match(shared.text, /^Host web\n/)
  assert.doesNotMatch(shared.text, /backup/)
  assert.match(shared.text, /HostName 10\.0\.0\.1/)

  const single = removeAliasFromText(text, 'web')
  assert.equal(single.changed, true)
  assert.doesNotMatch(single.text, /Host web/)
  assert.match(single.text, /Host backup/)
  assert.match(single.text, /Host db/)

  const untouched = removeAliasFromText(text, 'missing')
  assert.equal(untouched.changed, false)
  assert.equal(untouched.text, text)
})

test('refuses to remove a single-host block that contains an Include directive', () => {
  const text = [
    'Host web',
    '  HostName web.example',
    '  Include extra.conf',
    '',
  ].join('\n')
  assert.throws(() => removeAliasFromText(text, 'web'), /Include/)
})

test('inserts a new Host block before the first existing Host/Match block', () => {
  const text = [
    'ServerAliveInterval 30',
    '',
    'Host *',
    '  User global',
    '',
  ].join('\n')
  const inserted = insertHostBlockText(text, ['Host ops', '  HostName 203.0.113.9', '  Port 2222'])
  assert.match(inserted, /^ServerAliveInterval 30\n\nHost ops\n  HostName 203\.0\.113\.9\n  Port 2222\n\nHost \*/)
})

test('validates host input before writing', () => {
  assert.deepEqual(validateConfigHostInput({ name: 'ops', hostname: '203.0.113.9', user: 'root', port: '2222' }), {
    alias: 'ops', hostname: '203.0.113.9', user: 'root', port: 2222,
  })
  assert.equal(validateConfigHostInput({ hostname: '203.0.113.9' }).alias, '203.0.113.9')
  assert.throws(() => validateConfigHostInput({ hostname: '' }), /hostname is required/)
  assert.throws(() => validateConfigHostInput({ name: 'bad alias', hostname: 'h' }), /alias/)
  assert.throws(() => validateConfigHostInput({ name: '-bad', hostname: 'h' }), /alias/)
  assert.throws(() => validateConfigHostInput({ name: 'bad@alias', hostname: 'h' }), /alias/)
  assert.throws(() => validateConfigHostInput({ hostname: 'h', port: 70000 }), /port/)
})

test('adds and removes a Host block in the main config file with a backup', async () => {
  const home = await fixture({
    '.ssh/config': [
      'Host *',
      '  StrictHostKeyChecking no',
      '',
      'Host web',
      '  HostName 10.0.0.1',
      '',
    ].join('\n'),
  })
  const file = join(home, '.ssh', 'config')
  const added = await addHostToConfig(file, { name: 'ops', hostname: '203.0.113.9', user: 'root', port: 2222 })
  assert.equal(added.alias, 'ops')
  const parsed = loadSshConfig({ file })
  const ops = parsed.hosts.find((host) => host.alias === 'ops')
  assert.equal(ops.hostname, '203.0.113.9')
  assert.equal(ops.user, 'root')
  assert.equal(ops.port, 2222)
  assert.equal(ops.proxyJump, '')
  await access(`${file}.dsh-ssh.bak`)

  await assert.rejects(() => addHostToConfig(file, { name: 'ops', hostname: '203.0.113.10' }), /already exists/)

  const removed = await removeHostFromConfig(file, 'ops')
  assert.equal(removed.files[0], file)
  const after = loadSshConfig({ file })
  assert.equal(after.hosts.some((host) => host.alias === 'ops'), false)
  const text = await readFile(file, 'utf8')
  assert.doesNotMatch(text, /Host ops/)
  assert.match(text, /Host web/)
})

test('removes a host declared in an Include file', async () => {
  const home = await fixture({
    '.ssh/config': 'Include conf.d/*.conf\nHost web\n  HostName web.example\n',
    '.ssh/conf.d/extra.conf': 'Host nested\n  HostName nested.example\n',
  })
  const file = join(home, '.ssh', 'config')
  const removed = await removeHostFromConfig(file, 'nested')
  assert.equal(removed.files.length, 1)
  assert.match(removed.files[0], /extra\.conf$/)
  const after = loadSshConfig({ file })
  assert.equal(after.hosts.some((host) => host.alias === 'nested'), false)
  assert.equal(after.hosts.some((host) => host.alias === 'web'), true)
})

test('rolls back when an earlier global option would override the new host', async () => {
  const home = await fixture({
    '.ssh/config': 'User global\n\nHost web\n  HostName web.example\n',
  })
  const file = join(home, '.ssh', 'config')
  const original = await readFile(file, 'utf8')
  await assert.rejects(
    () => addHostToConfig(file, { name: 'ops', hostname: '203.0.113.9', user: 'root', port: 2222 }),
    /effective User/,
  )
  assert.equal(await readFile(file, 'utf8'), original)
})

test('edits a concrete Host block while preserving other options', async () => {
  const home = await fixture({
    '.ssh/config': [
      'Host *',
      '  StrictHostKeyChecking no',
      '',
      'Host web',
      '  HostName 10.0.0.1',
      '  ProxyJump bastion',
      '  User deploy',
      '  Port 2200',
      '  IdentityFile ~/.ssh/id_web',
      '',
      'Host shared other',
      '  HostName shared.example',
      '',
    ].join('\n'),
  })
  const file = join(home, '.ssh', 'config')
  const updated = await updateHostInConfig(file, 'web', {
    name: 'web2', hostname: '10.0.0.2', user: 'root', port: 2222,
  })
  assert.equal(updated.alias, 'web2')
  assert.equal(updated.previousAlias, 'web')
  const parsed = loadSshConfig({ file })
  assert.equal(parsed.hosts.some((host) => host.alias === 'web'), false)
  const web2 = parsed.hosts.find((host) => host.alias === 'web2')
  assert.equal(web2.hostname, '10.0.0.2')
  assert.equal(web2.user, 'root')
  assert.equal(web2.port, 2222)
  assert.equal(web2.proxyJump, 'bastion')
  const text = await readFile(file, 'utf8')
  assert.match(text, /ProxyJump bastion/)
  assert.match(text, /IdentityFile ~\/\.ssh\/id_web/)
  await access(`${file}.dsh-ssh.bak`)

  await assert.rejects(
    () => updateHostInConfig(file, 'shared', { name: 'shared2', hostname: 'shared.example' }),
    /shared Host line/,
  )
  await assert.rejects(
    () => updateHostInConfig(file, 'web2', { name: 'other', hostname: 'x.example' }),
    /already exists/,
  )
})

test('copies a Host block, preserving its options and applying edited fields', async () => {
  const home = await fixture({
    '.ssh/config': [
      'Host web',
      '  HostName 10.0.0.1',
      '  ProxyJump bastion',
      '  User deploy',
      '  Port 2200',
      '  IdentityFile ~/.ssh/id_web',
      '  ForwardAgent yes',
      '',
    ].join('\n'),
  })
  const file = join(home, '.ssh', 'config')
  const copied = await copyHostInConfig(file, 'web', {
    name: 'web-copy', hostname: '10.0.0.9', user: 'root', port: 2222,
  })
  assert.equal(copied.alias, 'web-copy')
  assert.equal(copied.sourceAlias, 'web')
  const parsed = loadSshConfig({ file })
  assert.equal(parsed.hosts.some((host) => host.alias === 'web'), true)
  const clone = parsed.hosts.find((host) => host.alias === 'web-copy')
  assert.equal(clone.hostname, '10.0.0.9')
  assert.equal(clone.user, 'root')
  assert.equal(clone.port, 2222)
  assert.equal(clone.proxyJump, 'bastion')
  assert.equal(clone.forwardAgent, 'yes')
  assert.match(clone.identityFiles[0], /id_web$/)
  await access(`${file}.dsh-ssh.bak`)
})
