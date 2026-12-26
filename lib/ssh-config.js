/**
 * Read and resolve a local OpenSSH client configuration.
 *
 * The parser follows the parts of ssh_config(5) that matter for a host
 * browser: Include expansion (with cycle protection), Host pattern matching,
 * first-obtained-value-wins scalars, accumulated multi-value options, and
 * Match blocks (reported but not evaluated). It never contacts a destination.
 *
 * @module dsh-ssh/ssh-config
 */

import { existsSync, globSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { homedir, userInfo } from 'node:os'
import { dirname, isAbsolute, join, resolve } from 'node:path'

/** Options that may appear more than once and accumulate in order. */
export const MULTI_VALUE_KEYS = new Set([
  'certificatefile',
  'dynamicforward',
  'identityfile',
  'localforward',
  'remoteforward',
  'sendenv',
  'setenv',
  'tag',
])

/** Canonical OpenSSH spelling for display. */
export const CANONICAL_KEYS = {
  certificatefile: 'CertificateFile',
  compression: 'Compression',
  controlmaster: 'ControlMaster',
  controlpath: 'ControlPath',
  controlpersist: 'ControlPersist',
  dynamicforward: 'DynamicForward',
  forwardagent: 'ForwardAgent',
  forwardx11: 'ForwardX11',
  hostkeyalgorithms: 'HostKeyAlgorithms',
  hostname: 'HostName',
  identitiesonly: 'IdentitiesOnly',
  identityfile: 'IdentityFile',
  localforward: 'LocalForward',
  port: 'Port',
  preferredauthentications: 'PreferredAuthentications',
  proxycommand: 'ProxyCommand',
  proxyjump: 'ProxyJump',
  pubkeyacceptedalgorithms: 'PubkeyAcceptedAlgorithms',
  pubkeyacceptedkeytypes: 'PubkeyAcceptedKeyTypes',
  remoteforward: 'RemoteForward',
  sendenv: 'SendEnv',
  serveralivecountmax: 'ServerAliveCountMax',
  serveraliveinterval: 'ServerAliveInterval',
  setenv: 'SetEnv',
  stricthostkeychecking: 'StrictHostKeyChecking',
  tag: 'Tag',
  user: 'User',
  userknownhostsfile: 'UserKnownHostsFile',
}

export function canonicalKey(key) {
  return CANONICAL_KEYS[String(key).toLowerCase()] ?? String(key)
}

/** Expand a leading `~` or `~/` against the supplied home directory. */
export function expandUserPath(value, home = homedir()) {
  const input = String(value ?? '')
  if (input === '~') return home
  if (input.startsWith('~/')) return resolve(home, input.slice(2))
  return input
}

/** Resolve a config path, accepting `~` and relative paths against `base`. */
export function resolveSshPath(value, home = homedir(), base = home) {
  const expanded = expandUserPath(String(value ?? '').trim(), home)
  return isAbsolute(expanded) ? expanded : resolve(base, expanded)
}

/** Remove an unquoted `#` comment. */
function stripComment(line) {
  let quote = null
  let escaped = false
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index]
    if (escaped) {
      escaped = false
      continue
    }
    if (char === '\\') {
      escaped = true
      continue
    }
    if (quote !== null) {
      if (char === quote) quote = null
      continue
    }
    if (char === '"' || char === "'") {
      quote = char
      continue
    }
    if (char === '#' && (index === 0 || /\s/.test(line[index - 1]))) return line.slice(0, index)
  }
  return line
}

/** Split a config value on whitespace while honoring quotes and backslashes. */
export function tokenize(value) {
  const tokens = []
  let current = ''
  let quote = null
  let escaped = false
  let started = false
  for (const char of String(value ?? '')) {
    if (escaped) {
      current += char
      escaped = false
      started = true
      continue
    }
    if (char === '\\') {
      escaped = true
      continue
    }
    if (quote !== null) {
      if (char === quote) {
        quote = null
      } else {
        current += char
      }
      started = true
      continue
    }
    if (char === '"' || char === "'") {
      quote = char
      started = true
      continue
    }
    if (/\s/.test(char)) {
      if (started) {
        tokens.push(current)
        current = ''
        started = false
      }
      continue
    }
    current += char
    started = true
  }
  if (escaped) current += '\\'
  if (started) tokens.push(current)
  return tokens
}

/** Parse one line into its keyword and remainder. */
export function parseConfigLine(rawLine) {
  const line = stripComment(rawLine).trim()
  if (!line) return null
  const match = /^(\S+?)(?:\s*=\s*|\s+)(.*)$/.exec(line)
  if (!match) return { keyword: line, value: '' }
  return { keyword: match[1], value: match[2].trim() }
}

function wildcardRegex(pattern) {
  let out = '^'
  for (const char of String(pattern)) {
    if (char === '*') out += '.*'
    else if (char === '?') out += '.'
    else if ('\\^$+?.()|{}[]'.includes(char)) out += `\\${char}`
    else out += char
  }
  out += '$'
  return new RegExp(out, 'i')
}

/** Whether an OpenSSH Host pattern token is a concrete alias. */
export function isConcretePattern(pattern) {
  const value = String(pattern ?? '')
  return value.length > 0 && !value.startsWith('!') && !/[*?[\]]/.test(value)
}

/** Whether an OpenSSH Host pattern list matches a concrete alias. */
export function matchHostPatterns(alias, patterns) {
  let positive = false
  let matchedPositive = false
  for (const raw of patterns ?? []) {
    const pattern = String(raw)
    if (pattern.startsWith('!')) {
      if (wildcardRegex(pattern.slice(1)).test(alias)) return false
      continue
    }
    positive = true
    if (wildcardRegex(pattern).test(alias)) matchedPositive = true
  }
  return positive && matchedPositive
}

function defaultUser() {
  try {
    return userInfo().username
  } catch {
    return process.env.USER || process.env.USERNAME || 'root'
  }
}

function expandIncludePattern(pattern, baseDir, home) {
  const raw = String(pattern)
  const expanded = expandUserPath(raw, home)
  return isAbsolute(expanded) ? expanded : resolve(baseDir, expanded)
}

/**
 * Load a local SSH config file.
 *
 * @param {object} [options]
 * @param {string} [options.file] Config file, default `~/.ssh/config`.
 * @param {string} [options.home] Home directory used for `~` and default paths.
 * @param {(path: string) => string} [options.readFile] File reader override.
 * @param {(path: string) => boolean} [options.exists] Existence check override.
 * @param {(path: string) => string} [options.realpath] Realpath override.
 * @param {(pattern: string) => string[]} [options.glob] Glob override.
 * @returns {{
 *   hosts: Array<object>,
 *   warnings: string[],
 *   files: string[],
 *   configFile: string,
 *   matchBlocks: number,
 * }}
 */
export function loadSshConfig(options = {}) {
  const home = options.home ?? homedir()
  const configFile = resolveSshPath(options.file ?? join(home, '.ssh', 'config'), home, home)
  const readFile = options.readFile ?? ((path) => readFileSync(path, 'utf8'))
  const exists = options.exists ?? ((path) => existsSync(path))
  const realpath = options.realpath ?? ((path) => {
    try {
      return realpathSync(path)
    } catch {
      return resolve(path)
    }
  })
  const glob = options.glob ?? ((pattern) => globSync(pattern))
  const warnings = []
  const warningSet = new Set()
  const warn = (message) => {
    if (warningSet.has(message)) return
    warningSet.add(message)
    warnings.push(message)
  }
  const state = { blocks: [], files: [], matchBlocks: 0 }

  if (!exists(configFile)) {
    return {
      hosts: [],
      warnings: [`SSH config not found: ${configFile}`],
      files: [],
      configFile,
      matchBlocks: 0,
    }
  }

  function processFile(filePath, stack) {
    const real = realpath(filePath)
    if (stack.has(real)) {
      warn(`Include cycle skipped: ${filePath}`)
      return
    }
    let text
    try {
      text = readFile(filePath)
    } catch (error) {
      warn(`Cannot read ${filePath}: ${error instanceof Error ? error.message : String(error)}`)
      return
    }
    stack.add(real)
    state.files.push(filePath)
    if (state.blocks.length === 0) {
      state.blocks.push({ type: 'host', patterns: ['*'], options: [], file: filePath, line: 1, implicit: true })
    }
    let currentBlock = state.blocks[state.blocks.length - 1]
    const lines = String(text).split(/\r?\n/)
    for (let index = 0; index < lines.length; index += 1) {
      const parsed = parseConfigLine(lines[index])
      if (parsed === null) continue
      const lower = parsed.keyword.toLowerCase()
      if (lower === 'host') {
        const patterns = tokenize(parsed.value)
        currentBlock = {
          type: 'host',
          patterns: patterns.length > 0 ? patterns : ['*'],
          options: [],
          file: filePath,
          line: index + 1,
        }
        state.blocks.push(currentBlock)
        continue
      }
      if (lower === 'match') {
        state.matchBlocks += 1
        warn(`Match blocks are not evaluated (line ${index + 1} in ${filePath}); their options are ignored`)
        currentBlock = { type: 'match', raw: parsed.value, options: [], file: filePath, line: index + 1 }
        state.blocks.push(currentBlock)
        continue
      }
      if (lower === 'include') {
        const patterns = tokenize(parsed.value)
        if (patterns.length === 0) {
          warn(`Empty Include at line ${index + 1} in ${filePath}`)
          continue
        }
        for (const pattern of patterns) {
          const resolved = expandIncludePattern(pattern, dirname(configFile), home)
          let matches
          try {
            matches = glob(resolved)
          } catch {
            matches = exists(resolved) ? [resolved] : []
          }
          if (!Array.isArray(matches)) matches = []
          matches = matches
            .filter((candidate) => {
              try {
                return statSync(candidate).isFile()
              } catch {
                return exists(candidate)
              }
            })
            .sort((left, right) => left.localeCompare(right))
          if (matches.length === 0) {
            warn(`Include not found: ${resolved}`)
            continue
          }
          for (const included of matches) processFile(included, stack)
        }
        currentBlock = state.blocks[state.blocks.length - 1]
        continue
      }
      if (currentBlock.type !== 'host') continue
      if (!parsed.value && lower !== 'forwardagent') {
        warn(`Option ${parsed.keyword} without a value at line ${index + 1} in ${filePath}`)
        continue
      }
      currentBlock.options.push({
        key: lower,
        keyOriginal: parsed.keyword,
        value: parsed.value,
        file: filePath,
        line: index + 1,
      })
    }
    stack.delete(real)
  }

  processFile(configFile, new Set())

  const aliases = []
  const aliasSeen = new Set()
  const aliasBlock = new Map()
  for (const block of state.blocks) {
    if (block.type !== 'host') continue
    for (const pattern of block.patterns) {
      if (!isConcretePattern(pattern)) continue
      if (pattern.startsWith('-')) {
        warn(`Host alias starting with "-" cannot be used as an ssh destination: ${pattern}`)
        continue
      }
      if (aliasSeen.has(pattern)) continue
      aliasSeen.add(pattern)
      aliases.push(pattern)
      aliasBlock.set(pattern, block)
    }
  }

  const user = defaultUser()
  const hosts = aliases.map((alias) => {
    const values = new Map()
    const multi = new Map()
    let matchedBlock = null
    for (const block of state.blocks) {
      if (block.type !== 'host') continue
      if (!matchHostPatterns(alias, block.patterns)) continue
      if (matchedBlock === null) matchedBlock = block
      for (const option of block.options) {
        if (MULTI_VALUE_KEYS.has(option.key)) {
          const list = multi.get(option.key) ?? []
          list.push(option)
          multi.set(option.key, list)
        } else if (!values.has(option.key)) {
          values.set(option.key, option)
        }
      }
    }
    const optionEntries = []
    for (const [key, entry] of values) {
      optionEntries.push({
        key,
        label: canonicalKey(key),
        value: entry.value,
        file: entry.file,
        line: entry.line,
      })
    }
    for (const [key, entries] of multi) {
      optionEntries.push({
        key,
        label: canonicalKey(key),
        value: entries.map((entry) => entry.value).join(' '),
        values: entries.map((entry) => entry.value),
        file: entries[0]?.file,
        line: entries[0]?.line,
      })
    }
    const hostName = values.get('hostname')?.value || alias
    const userName = values.get('user')?.value || user
    const portText = values.get('port')?.value || '22'
    const portNumber = Number(portText)
    const port = Number.isInteger(portNumber) && portNumber > 0 && portNumber < 65536 ? portNumber : 22
    if (port !== portNumber) warn(`Host ${alias}: invalid Port "${portText}", using 22`)
    const identityFiles = (multi.get('identityfile') ?? []).map((entry) => expandUserPath(entry.value, home))
    const proxyJump = values.get('proxyjump')?.value || ''
    const proxyCommand = values.get('proxycommand')?.value || ''
    const forwardAgent = values.get('forwardagent')?.value || ''
    const sourceBlock = aliasBlock.get(alias) ?? matchedBlock
    return {
      key: alias,
      source: 'config',
      alias,
      hostname: hostName,
      user: userName,
      port,
      identityFiles,
      proxyJump,
      proxyCommand,
      forwardAgent,
      options: optionEntries,
      configFile: sourceBlock?.file ?? configFile,
      configLine: sourceBlock?.line ?? 1,
    }
  })

  return {
    hosts,
    warnings,
    files: [...new Set(state.files)],
    configFile,
    matchBlocks: state.matchBlocks,
  }
}
