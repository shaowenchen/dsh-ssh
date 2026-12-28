/**
 * Local, per-host terminal session recording.
 *
 * Records are JSON Lines files under the configured record directory. Terminal
 * input and output are both recorded, while password/passphrase prompts,
 * private-key blocks and common inline secret assignments are redacted.
 */

import { createHash } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import { chmod, mkdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

const MAX_LINE_BUFFER = 64 * 1024

const PRIVATE_KEY_BEGIN = /^\s*-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----\s*$/i
const PRIVATE_KEY_END = /^\s*-----END [A-Z0-9 ]*PRIVATE KEY-----\s*$/i

const SENSITIVE_PROMPT = new RegExp(
  '(?:password|passwd|passphrase|passcode|\\bpin\\b|verification code|one[-\\s]?time(?:\\s+(?:password|code))?'
  + '|two[-\\s]?factor|\\botp\\b|\\btoken\\b|密码|口令|验证码|私钥|秘钥)[^\\r\\n]*[:：]\\s*$',
  'i',
)

const SECRET_ASSIGNMENT = /((?:"?\b(?:password|passwd|passphrase|passcode|secret|token|api[_-]?key|private[_-]?key|access[_-]?key)\b"?\s*[=:]\s*))(?:"[^"]*"|'[^']*'|[^\s;&|,}]+)/gi
const SSHPASS_SECRET = /(\bsshpass\b[^\r\n]*?\s-p\s+)(?:"[^"]*"|'[^']*'|[^\s;&|]+)/gi
const PASSWORD_OPTION = /(--password\s+)(?:"[^"]*"|'[^']*'|[^\s;&|]+)/gi
const BEARER_TOKEN = /(Authorization:\s*Bearer\s+)\S+/gi

const ANSI_OSC = /\u001b\][^\u0007]*(?:\u0007|\u001b\\)/g
const ANSI_CSI = /\u001b\[[0-?]*[ -/]*[@-~]/g
const ANSI_CHARSET = /\u001b[()#][0-9A-Za-z]/g
const ANSI_SIMPLE = /\u001b[=>]/g

export function stripTerminalAnsi(text) {
  return String(text ?? '')
    .replace(ANSI_OSC, '')
    .replace(ANSI_CSI, '')
    .replace(ANSI_CHARSET, '')
    .replace(ANSI_SIMPLE, '')
}

function sanitizeSegment(value, fallback = 'host') {
  const cleaned = String(value ?? '').trim()
    .replace(/[^\p{L}\p{N}._-]+/gu, '_')
    .replace(/^[._-]+|[._-]+$/g, '')
    .slice(0, 64)
  return cleaned || fallback
}

function hostHash(host) {
  const identity = String(host?.key ?? host?.alias ?? '')
  return createHash('sha256').update(identity).digest('hex').slice(0, 8)
}

export function recordDirectoryNameForHost(host) {
  return `${sanitizeSegment(host?.alias ?? host?.key)}-${hostHash(host)}`
}

export function resolveRecordDirectory(configured) {
  const value = typeof configured === 'string' ? configured.trim() : ''
  if (!value) {
    const home = process.env.DSH_HOME?.trim() || join(homedir(), '.dsh')
    return join(home, 'ssh-records')
  }
  if (value === '~') return homedir()
  if (value.startsWith('~/')) return join(homedir(), value.slice(2))
  return resolve(value)
}

function sessionFileName(startedAt, connectionId) {
  const stamp = new Date(startedAt).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')
  return `${stamp}-${sanitizeSegment(connectionId, 'session').slice(0, 8)}.jsonl`
}

function scrubSecrets(line) {
  return line
    .replace(SECRET_ASSIGNMENT, '$1[redacted]')
    .replace(SSHPASS_SECRET, '$1[redacted]')
    .replace(PASSWORD_OPTION, '$1[redacted]')
    .replace(BEARER_TOKEN, '$1[redacted]')
}

class TranscriptRedactor {
  constructor() {
    this.buffer = ''
    this.inPrivateKey = false
  }

  push(rawText) {
    this.buffer += stripTerminalAnsi(rawText)
    let text = ''
    let redacted = false
    while (true) {
      const match = /\r\n|\r|\n/.exec(this.buffer)
      if (!match) break
      const line = this.buffer.slice(0, match.index)
      const delimiter = match[0]
      this.buffer = this.buffer.slice(match.index + delimiter.length)
      const result = this.processLine(line, delimiter)
      text += result.text
      redacted = redacted || result.redacted
    }
    if (!this.inPrivateKey && this.buffer.length > MAX_LINE_BUFFER) {
      const prefix = this.buffer.slice(0, this.buffer.length - 1024)
      this.buffer = this.buffer.slice(this.buffer.length - 1024)
      const scrubbed = scrubSecrets(prefix)
      text += scrubbed
      redacted = redacted || scrubbed !== prefix
    }
    return { text, redacted }
  }

  processLine(line, delimiter) {
    if (this.inPrivateKey) {
      if (!PRIVATE_KEY_END.test(line)) return { text: '', redacted: true }
      this.inPrivateKey = false
      return { text: `[redacted private key]${delimiter}`, redacted: true }
    }
    if (PRIVATE_KEY_BEGIN.test(line)) {
      this.inPrivateKey = true
      return { text: '', redacted: true }
    }
    const scrubbed = scrubSecrets(line)
    return { text: scrubbed + delimiter, redacted: scrubbed !== line }
  }

  flush() {
    if (this.inPrivateKey) {
      this.inPrivateKey = false
      this.buffer = ''
      return { text: '[redacted private key]\n', redacted: true }
    }
    if (!this.buffer) return { text: '', redacted: false }
    const line = this.buffer
    this.buffer = ''
    const scrubbed = scrubSecrets(line)
    return { text: scrubbed, redacted: scrubbed !== line }
  }
}

class SessionRecorder {
  constructor(stream, file, host, connectionId, startedAt, logger) {
    this.stream = stream
    this.path = file
    this.host = host
    this.connectionId = connectionId
    this.startedAt = startedAt
    this.logger = logger
    this.inputRedactor = new TranscriptRedactor()
    this.outputRedactor = new TranscriptRedactor()
    this.promptTail = ''
    this.promptActive = false
    this.closed = false
    this.failed = false
    this.finishPromise = null
    stream.on('error', (error) => {
      this.failed = true
      logger?.warn?.(`dsh-ssh: session record write failed: ${error instanceof Error ? error.message : String(error)}`)
    })
    this.writeEvent({
      type: 'session',
      ts: new Date(startedAt).toISOString(),
      connectionId,
      hostKey: host.key,
      alias: host.alias,
      hostname: host.hostname,
      user: host.user || '',
      port: host.port,
      command: host.command,
    })
  }

  writeEvent(event) {
    if (this.closed || this.failed) return
    try {
      this.stream.write(`${JSON.stringify({ ts: new Date().toISOString(), ...event })}\n`)
    } catch (error) {
      this.failed = true
      this.logger?.warn?.(`dsh-ssh: session record failed: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  updatePromptState(rawText) {
    this.promptTail = (this.promptTail + String(rawText)).slice(-1024)
    const clean = stripTerminalAnsi(this.promptTail)
    const lastLine = (clean.split(/\r\n|\r|\n/).pop() || '')
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
      .trimEnd()
    this.promptActive = SENSITIVE_PROMPT.test(lastLine)
  }

  output(rawText) {
    if (!rawText) return
    this.updatePromptState(rawText)
    const { text, redacted } = this.outputRedactor.push(rawText)
    if (text) {
      this.writeEvent({
        type: 'output',
        data: text,
        ...(redacted ? { redacted: true } : {}),
      })
    }
  }

  input(rawText) {
    let remaining = String(rawText ?? '')
    while (remaining.length > 0) {
      if (this.promptActive) {
        const newlineIndex = remaining.search(/[\r\n]/)
        const ctrlCIndex = remaining.indexOf('\u0003')
        if (ctrlCIndex >= 0 && (newlineIndex < 0 || ctrlCIndex < newlineIndex)) {
          this.writeEvent({ type: 'input', data: '[redacted]^C', redacted: true, reason: 'password-prompt' })
          this.promptActive = false
          remaining = remaining.slice(ctrlCIndex + 1)
          continue
        }
        if (newlineIndex < 0) return
        const delimiter = remaining.startsWith('\r\n', newlineIndex) ? '\r\n' : remaining[newlineIndex]
        this.writeEvent({
          type: 'input',
          data: `[redacted]${delimiter}`,
          redacted: true,
          reason: 'password-prompt',
        })
        this.promptActive = false
        remaining = remaining.slice(newlineIndex + delimiter.length)
        continue
      }
      const { text, redacted } = this.inputRedactor.push(remaining)
      if (text) {
        this.writeEvent({
          type: 'input',
          data: text,
          ...(redacted ? { redacted: true, reason: 'secret' } : {}),
        })
      }
      remaining = ''
    }
  }

  finish(status = {}) {
    if (this.finishPromise) return this.finishPromise
    this.finishPromise = (async () => {
      const inputTail = this.inputRedactor.flush()
      if (inputTail.text) {
        this.writeEvent({
          type: 'input',
          data: inputTail.text,
          ...(inputTail.redacted ? { redacted: true, reason: 'secret' } : {}),
        })
      }
      const outputTail = this.outputRedactor.flush()
      if (outputTail.text) {
        this.writeEvent({
          type: 'output',
          data: outputTail.text,
          ...(outputTail.redacted ? { redacted: true } : {}),
        })
      }
      this.writeEvent({
        type: 'end',
        state: status.state ?? 'closed',
        exitCode: status.exitCode ?? null,
        signal: status.signal ?? null,
        error: status.error ?? null,
      })
      this.closed = true
      await new Promise((resolveEnd) => {
        if (this.stream.destroyed || this.stream.writableEnded) {
          resolveEnd()
          return
        }
        this.stream.once('error', () => resolveEnd())
        this.stream.end(() => resolveEnd())
      })
    })()
    return this.finishPromise
  }
}

export async function createSessionRecorder(options = {}) {
  const {
    recordDir,
    host,
    connectionId,
    startedAt = Date.now(),
    logger,
  } = options
  const baseDir = resolveRecordDirectory(recordDir)
  const hostDir = join(baseDir, recordDirectoryNameForHost(host))
  await mkdir(hostDir, { recursive: true, mode: 0o700 })
  await chmod(hostDir, 0o700).catch(() => {})
  const file = join(hostDir, sessionFileName(startedAt, connectionId))
  const stream = createWriteStream(file, { flags: 'a', mode: 0o600 })
  await new Promise((resolveOpen, rejectOpen) => {
    const onError = (error) => {
      stream.off('open', onOpen)
      rejectOpen(error)
    }
    const onOpen = () => {
      stream.off('error', onError)
      resolveOpen()
    }
    stream.once('open', onOpen)
    stream.once('error', onError)
  }).catch((error) => {
    stream.destroy()
    throw error
  })
  return new SessionRecorder(stream, file, host ?? {}, connectionId, startedAt, logger)
}
