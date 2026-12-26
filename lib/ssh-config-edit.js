/**
 * Edit the local OpenSSH user configuration for the plugin's host management.
 *
 * Operations are intentionally narrow: append one concrete Host block before
 * the first existing Host/Match block (so its explicit values win with
 * OpenSSH's first-value-wins rules), or remove an alias from the Host blocks
 * that declare it. Writes are atomic, keep a `.dsh-ssh.bak` copy of each
 * changed file, and roll back when the result does not parse as expected.
 *
 * @module dsh-ssh/ssh-config-edit
 */

import { chmod, copyFile, mkdir, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { loadSshConfig, parseConfigLine, tokenize } from './ssh-config.js'

const BACKUP_SUFFIX = '.dsh-ssh.bak'

function errorMessage(error) {
  return error instanceof Error ? error.message : String(error)
}

function lineEnding(text) {
  return text.includes('\r\n') ? '\r\n' : '\n'
}

function formatValue(value) {
  const input = String(value)
  if (/^[^\s"'\\#]+$/u.test(input)) return input
  return `"${input.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`
}

function blockStart(line) {
  const parsed = parseConfigLine(line)
  if (parsed === null) return false
  const keyword = parsed.keyword.toLowerCase()
  return keyword === 'host' || keyword === 'match'
}

/**
 * Validate a host created from the Add host dialog.
 */
export function validateConfigHostInput(input, fallbackUser = '') {
  const raw = input && typeof input === 'object' ? input : {}
  const hostname = typeof raw.hostname === 'string' ? raw.hostname.trim() : ''
  if (!hostname) throw new Error('hostname is required')
  if (/[\s\u0000-\u001f]/u.test(hostname)) throw new Error('hostname must not contain whitespace or control characters')
  if (hostname.length > 255) throw new Error('hostname is too long')
  const name = typeof raw.name === 'string' ? raw.name.trim() : ''
  const alias = name || hostname
  if (alias.length > 128) throw new Error('host alias is too long')
  if (/[\s\u0000-\u001f]/u.test(alias)) throw new Error('host alias must not contain whitespace or control characters')
  if (alias.startsWith('-')) throw new Error('host alias must not start with "-"')
  if (/[*?[\]!@]/u.test(alias)) throw new Error('host alias must not contain "@", "!", wildcard or bracket characters')
  const user = typeof raw.user === 'string' ? raw.user.trim() : fallbackUser
  if (user && /[\s\u0000-\u001f]/u.test(user)) throw new Error('user must not contain whitespace or control characters')
  if (user.length > 128) throw new Error('user is too long')
  const rawPort = raw.port === undefined || raw.port === null || raw.port === '' ? 22 : Number(raw.port)
  if (!Number.isInteger(rawPort) || rawPort < 1 || rawPort > 65535) {
    throw new Error('port must be an integer between 1 and 65535')
  }
  return { alias, hostname, user, port: rawPort }
}

export function buildHostBlock({ alias, hostname, user, port }) {
  const lines = [`Host ${formatValue(alias)}`, `  HostName ${formatValue(hostname)}`]
  if (port !== undefined) lines.push(`  Port ${Number(port)}`)
  if (user) lines.push(`  User ${formatValue(user)}`)
  return lines
}

/**
 * Remove one concrete alias from every Host block in a config text.
 * A shared Host line keeps its other patterns and options; a block that
 * mentions only this alias is removed entirely.
 */
export function removeAliasFromText(text, alias) {
  const target = String(alias).toLowerCase()
  const eol = lineEnding(text)
  const lines = String(text).split(/\r?\n/)
  const output = []
  let changed = false
  let index = 0
  while (index < lines.length) {
    const parsed = parseConfigLine(lines[index])
    if (parsed !== null && parsed.keyword.toLowerCase() === 'host') {
      const patterns = tokenize(parsed.value)
      if (patterns.some((pattern) => pattern.toLowerCase() === target)) {
        let end = index + 1
        while (end < lines.length && !blockStart(lines[end])) end += 1
        let cut = end
        while (cut > index + 1 && parseConfigLine(lines[cut - 1]) === null) cut -= 1
        const remaining = patterns.filter((pattern) => pattern.toLowerCase() !== target)
        const hasPositive = remaining.some((pattern) => !pattern.startsWith('!'))
        if (remaining.length === 0 || !hasPositive) {
          const hasInclude = lines.slice(index + 1, end).some((line) => {
            const nested = parseConfigLine(line)
            return nested !== null && nested.keyword.toLowerCase() === 'include'
          })
          if (hasInclude) {
            throw new Error(`Cannot remove Host ${alias}: its block contains an Include directive; edit the configuration manually.`)
          }
          changed = true
          for (let cursor = cut; cursor < end; cursor += 1) output.push(lines[cursor])
          index = end
          continue
        }
        output.push(`Host ${remaining.map(formatValue).join(' ')}`)
        for (let cursor = index + 1; cursor < end; cursor += 1) output.push(lines[cursor])
        changed = true
        index = end
        continue
      }
    }
    output.push(lines[index])
    index += 1
  }
  return changed ? { text: output.join(eol), changed: true } : { text, changed: false }
}

/**
 * Insert one Host block before the first Host/Match block so its explicit
 * values win over later Host * defaults.
 */
export function insertHostBlockText(text, blockLines) {
  const eol = lineEnding(text)
  if (text.trim() === '') return `${blockLines.join(eol)}${eol}`
  const hadTrailingNewline = /\r?\n$/.test(text)
  const lines = text.split(/\r?\n/)
  if (hadTrailingNewline) lines.pop()
  let index = lines.findIndex((line) => blockStart(line))
  if (index < 0) index = lines.length
  const before = index > 0 && lines[index - 1].trim() !== '' ? [''] : []
  const after = index < lines.length && lines[index].trim() !== '' ? [''] : []
  const next = [...lines.slice(0, index), ...before, ...blockLines, ...after, ...lines.slice(index)]
  return `${next.join(eol)}${eol}`
}

async function readTextOrNull(file) {
  try {
    return await readFile(file, 'utf8')
  } catch (error) {
    if (error && error.code === 'ENOENT') return null
    throw error
  }
}

async function fileMode(file) {
  try {
    return (await stat(file)).mode & 0o777
  } catch {
    return undefined
  }
}

async function atomicWrite(file, content, mode) {
  await mkdir(dirname(file), { recursive: true, mode: 0o700 })
  const temporary = `${file}.dsh-ssh-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}.tmp`
  try {
    await writeFile(temporary, content, 'utf8')
    if (mode !== undefined) await chmod(temporary, mode)
    await rename(temporary, file)
  } catch (error) {
    await unlink(temporary).catch(() => {})
    throw error
  }
}

async function backup(file) {
  try {
    await copyFile(file, `${file}${BACKUP_SUFFIX}`)
  } catch (error) {
    if (!error || error.code !== 'ENOENT') throw error
  }
}

/**
 * Add one concrete Host block to the local OpenSSH config file.
 */
export async function addHostToConfig(file, input) {
  const host = validateConfigHostInput(input)
  const parsed = loadSshConfig({ file })
  if (parsed.hosts.some((entry) => entry.alias.toLowerCase() === host.alias.toLowerCase())) {
    throw new Error(`Host alias "${host.alias}" already exists in the SSH configuration`)
  }
  const original = await readTextOrNull(file)
  const mode = await fileMode(file)
  const next = insertHostBlockText(original ?? '', buildHostBlock(host))
  if (original !== null) await backup(file)
  await atomicWrite(file, next, mode)

  const after = loadSshConfig({ file })
  const added = after.hosts.find((entry) => entry.alias.toLowerCase() === host.alias.toLowerCase())
  let mismatch = null
  if (!added) mismatch = 'the new Host block was not parsed'
  else if (added.hostname !== host.hostname) mismatch = `effective HostName is ${added.hostname}`
  else if (added.port !== host.port) mismatch = `effective Port is ${added.port}`
  else if (host.user && added.user !== host.user) mismatch = `effective User is ${added.user}`
  if (mismatch !== null) {
    if (original === null) await unlink(file).catch(() => {})
    else await atomicWrite(file, original, mode).catch(() => {})
    throw new Error(`Cannot add host "${host.alias}" safely: ${mismatch}. The configuration may have conflicting global options.`)
  }
  return { ...host, file }
}

/**
 * Remove a concrete alias from every user-config file that declares it.
 */
export async function removeHostFromConfig(file, alias) {
  const parsed = loadSshConfig({ file })
  if (!parsed.hosts.some((entry) => entry.alias.toLowerCase() === alias.toLowerCase())) {
    throw new Error(`Host "${alias}" is not declared in the SSH configuration`)
  }
  const planned = []
  for (const configFile of parsed.files) {
    const original = await readTextOrNull(configFile)
    if (original === null) continue
    const result = removeAliasFromText(original, alias)
    if (!result.changed) continue
    planned.push({ file: configFile, original, next: result.text, mode: await fileMode(configFile) })
  }
  if (planned.length === 0) throw new Error(`Host "${alias}" was not found in the SSH config files`)
  const written = []
  try {
    for (const item of planned) {
      await backup(item.file)
      await atomicWrite(item.file, item.next, item.mode)
      written.push(item)
    }
  } catch (error) {
    for (const item of written.reverse()) {
      await atomicWrite(item.file, item.original, item.mode).catch(() => {})
    }
    throw error
  }
  const after = loadSshConfig({ file })
  if (after.hosts.some((entry) => entry.alias.toLowerCase() === alias.toLowerCase())) {
    for (const item of planned) {
      await atomicWrite(item.file, item.original, item.mode).catch(() => {})
    }
    throw new Error(`Host "${alias}" could not be removed safely; the configuration was restored.`)
  }
  return { alias, files: planned.map((item) => item.file) }
}

function locateHostBlock(text, alias) {
  const target = String(alias).toLowerCase()
  const lines = String(text).split(/\r?\n/)
  for (let index = 0; index < lines.length; index += 1) {
    const parsed = parseConfigLine(lines[index])
    if (parsed === null || parsed.keyword.toLowerCase() !== 'host') continue
    const patterns = tokenize(parsed.value)
    if (!patterns.some((pattern) => pattern.toLowerCase() === target)) continue
    let end = index + 1
    while (end < lines.length && !blockStart(lines[end])) end += 1
    const hasInclude = lines.slice(index + 1, end).some((line) => {
      const nested = parseConfigLine(line)
      return nested !== null && nested.keyword.toLowerCase() === 'include'
    })
    return { index, end, patterns, hasInclude, lines, eol: lineEnding(text) }
  }
  return null
}

/**
 * Edit the concrete Host block that declares `currentAlias`, preserving all
 * other options in that block.
 */
export async function updateHostInConfig(file, currentAlias, input) {
  const rawInput = input && typeof input === 'object' ? input : {}
  const requestedName = typeof rawInput.name === 'string' ? rawInput.name.trim() : ''
  const host = validateConfigHostInput({ ...rawInput, name: requestedName || currentAlias })
  const parsed = loadSshConfig({ file })
  const current = parsed.hosts.find((entry) => entry.alias.toLowerCase() === String(currentAlias).toLowerCase())
  if (!current) throw new Error(`Host "${currentAlias}" is not declared in the SSH configuration`)
  if (host.alias.toLowerCase() !== String(currentAlias).toLowerCase()
    && parsed.hosts.some((entry) => entry.alias.toLowerCase() === host.alias.toLowerCase())) {
    throw new Error(`Host alias "${host.alias}" already exists in the SSH configuration`)
  }
  const matches = []
  for (const configFile of parsed.files) {
    const original = await readTextOrNull(configFile)
    if (original === null) continue
    const located = locateHostBlock(original, currentAlias)
    if (located !== null) matches.push({ file: configFile, original, ...located })
  }
  if (matches.length === 0) throw new Error(`Host "${currentAlias}" was not found in the SSH config files`)
  if (matches.length > 1) {
    throw new Error(`Host "${currentAlias}" is declared in multiple Host blocks; edit the configuration manually.`)
  }
  const match = matches[0]
  if (match.patterns.length !== 1) {
    throw new Error(`Host "${currentAlias}" is declared in a shared Host line; edit the configuration manually.`)
  }
  if (match.hasInclude) {
    throw new Error(`Cannot edit Host ${currentAlias}: its block contains an Include directive; edit the configuration manually.`)
  }
  const kept = []
  for (let index = match.index + 1; index < match.end; index += 1) {
    const parsedLine = parseConfigLine(match.lines[index])
    const keyword = parsedLine?.keyword.toLowerCase()
    if (keyword === 'hostname' || keyword === 'port' || keyword === 'user') continue
    kept.push(match.lines[index])
  }
  const replacement = buildHostBlock(host)
  const nextLines = [
    ...match.lines.slice(0, match.index),
    ...replacement,
    ...kept,
    ...match.lines.slice(match.end),
  ]
  const next = nextLines.join(match.eol)
  const mode = await fileMode(match.file)
  await backup(match.file)
  await atomicWrite(match.file, next, mode)

  const after = loadSshConfig({ file })
  const updated = after.hosts.find((entry) => entry.alias.toLowerCase() === host.alias.toLowerCase())
  let mismatch = null
  if (!updated) mismatch = 'the edited Host block was not parsed'
  else if (updated.hostname !== host.hostname) mismatch = `effective HostName is ${updated.hostname}`
  else if (updated.port !== host.port) mismatch = `effective Port is ${updated.port}`
  else if (host.user && updated.user !== host.user) mismatch = `effective User is ${updated.user}`
  if (mismatch === null && host.alias.toLowerCase() !== String(currentAlias).toLowerCase()
    && after.hosts.some((entry) => entry.alias.toLowerCase() === String(currentAlias).toLowerCase())) {
    mismatch = `the old alias ${currentAlias} is still declared`
  }
  if (mismatch !== null) {
    await atomicWrite(match.file, match.original, mode).catch(() => {})
    throw new Error(`Cannot edit host "${currentAlias}" safely: ${mismatch}. The configuration may have conflicting global options.`)
  }
  return { ...host, file: match.file, previousAlias: currentAlias }
}

function findHostBlocks(text, alias) {
  const target = String(alias).toLowerCase()
  const eol = lineEnding(text)
  const lines = String(text).split(/\r?\n/)
  const blocks = []
  for (let index = 0; index < lines.length; index += 1) {
    const parsed = parseConfigLine(lines[index])
    if (parsed === null || parsed.keyword.toLowerCase() !== 'host') continue
    let end = index + 1
    while (end < lines.length && !blockStart(lines[end])) end += 1
    const patterns = tokenize(parsed.value)
    if (patterns.some((pattern) => pattern.toLowerCase() === target)) {
      const hasInclude = lines.slice(index + 1, end).some((line) => {
        const nested = parseConfigLine(line)
        return nested !== null && nested.keyword.toLowerCase() === 'include'
      })
      blocks.push({ index, end, patterns, hasInclude, lines, eol })
    }
    index = end - 1
  }
  return blocks
}

/**
 * Clone a concrete host into a new Host block, preserving its other
 * directives (ProxyJump, IdentityFile, ProxyCommand, ...) and applying the
 * edited HostName/Port/User/alias from the duplicate dialog.
 */
export async function copyHostInConfig(file, sourceAlias, input) {
  const host = validateConfigHostInput(input)
  const parsed = loadSshConfig({ file })
  if (!parsed.hosts.some((entry) => entry.alias.toLowerCase() === String(sourceAlias).toLowerCase())) {
    throw new Error(`Host "${sourceAlias}" is not declared in the SSH configuration`)
  }
  if (parsed.hosts.some((entry) => entry.alias.toLowerCase() === host.alias.toLowerCase())) {
    throw new Error(`Host alias "${host.alias}" already exists in the SSH configuration`)
  }
  const blocks = []
  for (const configFile of parsed.files) {
    const text = await readTextOrNull(configFile)
    if (text === null) continue
    for (const block of findHostBlocks(text, sourceAlias)) blocks.push({ file: configFile, ...block })
  }
  if (blocks.length === 0) throw new Error(`Host "${sourceAlias}" was not found in the SSH config files`)
  if (blocks.some((block) => block.hasInclude)) {
    throw new Error(`Cannot copy Host ${sourceAlias}: its block contains an Include directive; edit the configuration manually.`)
  }
  const optionLines = []
  for (const block of blocks) {
    for (let index = block.index + 1; index < block.end; index += 1) {
      const line = block.lines[index]
      const parsedLine = parseConfigLine(line)
      const keyword = parsedLine?.keyword.toLowerCase()
      if (keyword === 'hostname' || keyword === 'port' || keyword === 'user') continue
      optionLines.push(line)
    }
  }
  while (optionLines.length > 0 && parseConfigLine(optionLines[optionLines.length - 1]) === null) {
    optionLines.pop()
  }
  const original = await readTextOrNull(file)
  const mode = await fileMode(file)
  const blockLines = [...buildHostBlock(host), ...optionLines]
  const next = insertHostBlockText(original ?? '', blockLines)
  if (original !== null) await backup(file)
  await atomicWrite(file, next, mode)

  const after = loadSshConfig({ file })
  const added = after.hosts.find((entry) => entry.alias.toLowerCase() === host.alias.toLowerCase())
  let mismatch = null
  if (!added) mismatch = 'the copied Host block was not parsed'
  else if (added.hostname !== host.hostname) mismatch = `effective HostName is ${added.hostname}`
  else if (added.port !== host.port) mismatch = `effective Port is ${added.port}`
  else if (host.user && added.user !== host.user) mismatch = `effective User is ${added.user}`
  if (mismatch !== null) {
    if (original === null) await unlink(file).catch(() => {})
    else await atomicWrite(file, original, mode).catch(() => {})
    throw new Error(`Cannot copy host "${sourceAlias}" safely: ${mismatch}. The configuration may have conflicting global options.`)
  }
  return { ...host, file, sourceAlias }
}

export function configErrorMessage(error) {
  return errorMessage(error)
}
