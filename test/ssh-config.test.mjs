import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadSshConfig, matchHostPatterns, tokenize } from '../lib/ssh-config.js'

async function fixture(files) {
  const root = await mkdtemp(join(tmpdir(), 'dsh-ssh-config-'))
  for (const [path, content] of Object.entries(files)) {
    const target = join(root, path)
    await mkdir(join(target, '..'), { recursive: true })
    await writeFile(target, content, 'utf8')
  }
  return root
}

test('parses hosts, applies Host patterns and accumulates multi-value options', async () => {
  const home = await fixture({
    '.ssh/config': [
      'Host *',
      '  ServerAliveInterval 30',
      '  StrictHostKeyChecking no',
      '  IdentityFile ~/.ssh/id_a',
      '',
      'Host web backup',
      '  HostName 10.0.0.1',
      '  User deploy',
      '  Port 2200',
      '  IdentityFile ~/.ssh/id_web',
      '  ProxyJump bastion',
      '',
      'Host db*.internal',
      '  HostName db.example',
      '',
      'Host bastion',
      '  HostName bastion.example',
      '',
    ].join('\n'),
  })
  const result = loadSshConfig({ file: join(home, '.ssh', 'config'), home })
  assert.deepEqual(result.hosts.map((host) => host.alias), ['web', 'backup', 'bastion'])
  const web = result.hosts.find((host) => host.alias === 'web')
  assert.equal(web.hostname, '10.0.0.1')
  assert.equal(web.user, 'deploy')
  assert.equal(web.port, 2200)
  assert.equal(web.proxyJump, 'bastion')
  assert.deepEqual(web.identityFiles, [join(home, '.ssh', 'id_a'), join(home, '.ssh', 'id_web')])
  assert.equal(web.configLine, 6)
  const serverAlive = web.options.find((option) => option.key === 'serveraliveinterval')
  assert.equal(serverAlive.value, '30')
  const strict = web.options.find((option) => option.key === 'stricthostkeychecking')
  assert.equal(strict.value, 'no')
  const bastion = result.hosts.find((host) => host.alias === 'bastion')
  assert.equal(bastion.hostname, 'bastion.example')
  assert.equal(bastion.proxyJump, '')
})

test('first obtained scalar value wins, later blocks do not overwrite it', async () => {
  const home = await fixture({
    '.ssh/config': [
      'Host web',
      '  User deploy',
      '  User other',
      '  Port 2222',
      '',
      'Host *',
      '  User global',
      '  Port 22',
      '',
    ].join('\n'),
  })
  const { hosts } = loadSshConfig({ file: join(home, '.ssh', 'config'), home })
  const web = hosts.find((host) => host.alias === 'web')
  assert.equal(web.user, 'deploy')
  assert.equal(web.port, 2222)
  assert.equal(web.user, 'deploy')
})

test('expands Includes recursively, supports globs, ignores cycles and reports missing files', async () => {
  const home = await fixture({
    '.ssh/config': [
      'Include conf.d/*.conf',
      'Include ~/.ssh/missing.conf',
      '',
    ].join('\n'),
    '.ssh/conf.d/10-web.conf': [
      'Host web',
      '  HostName web.example',
      '',
      'Include ~/.ssh/conf.d/nested.conf',
      '',
    ].join('\n'),
    '.ssh/conf.d/nested.conf': [
      'Host nested',
      '  HostName nested.example',
      '',
      'Include ~/.ssh/config',
      '',
    ].join('\n'),
  })
  const result = loadSshConfig({ file: join(home, '.ssh', 'config'), home })
  assert.deepEqual(result.hosts.map((host) => host.alias).sort(), ['nested', 'web'])
  assert.ok(result.warnings.some((warning) => warning.includes('Include cycle')))
  assert.ok(result.warnings.some((warning) => warning.includes('missing.conf')))
  assert.deepEqual(result.files.map((file) => file.split('/').pop()).sort(), ['10-web.conf', 'config', 'nested.conf'])
})

test('skips Match blocks and keeps options after the next Host', async () => {
  const home = await fixture({
    '.ssh/config': [
      'Match exec "true"',
      '  HostName ignored.example',
      '  User ignored',
      'Host real',
      '  HostName real.example',
      '',
    ].join('\n'),
  })
  const result = loadSshConfig({ file: join(home, '.ssh', 'config'), home })
  assert.equal(result.matchBlocks, 1)
  assert.ok(result.warnings.some((warning) => warning.includes('Match blocks')))
  assert.equal(result.hosts.length, 1)
  assert.equal(result.hosts[0].alias, 'real')
  assert.equal(result.hosts[0].hostname, 'real.example')
})

test('reports invalid ports, leading-dash aliases and a missing config file', async () => {
  const home = await fixture({
    '.ssh/config': [
      'Host bad-port',
      '  Port 99999',
      'Host -dash',
      '  HostName nope.example',
      '',
    ].join('\n'),
  })
  const result = loadSshConfig({ file: join(home, '.ssh', 'config'), home })
  assert.ok(result.warnings.some((warning) => warning.includes('invalid Port')))
  assert.ok(result.warnings.some((warning) => warning.includes('starting with "-"')))
  const badPort = result.hosts.find((host) => host.alias === 'bad-port')
  assert.equal(badPort.port, 22)
  assert.equal(result.hosts.some((host) => host.alias === '-dash'), false)

  const missing = loadSshConfig({ file: join(home, 'no-such-config'), home })
  assert.deepEqual(missing.hosts, [])
  assert.ok(missing.warnings[0].includes('not found'))
})

test('wildcard matching honors positives and negations', () => {
  assert.equal(matchHostPatterns('web-01', ['web-*']), true)
  assert.equal(matchHostPatterns('db-01', ['web-*']), false)
  assert.equal(matchHostPatterns('web-01', ['*', '!web-*']), false)
  assert.equal(matchHostPatterns('api-01', ['*', '!web-*']), true)
  assert.equal(matchHostPatterns('api-01', ['!web-*']), false)
  assert.equal(matchHostPatterns('api-01', ['api-?1']), true)
})

test('tokenize handles quotes, comments and escapes', () => {
  assert.deepEqual(tokenize('one "two three" four'), ['one', 'two three', 'four'])
  assert.deepEqual(tokenize("'single quoted' plain"), ['single quoted', 'plain'])
  assert.deepEqual(tokenize('a\\ b c'), ['a b', 'c'])
})
