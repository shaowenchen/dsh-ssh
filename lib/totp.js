/**
 * Minimal RFC 6238 TOTP support for the plugin's pinned convenience codes.
 * Secrets live in the plugin state and codes are generated only on the Host.
 */

import { createHmac } from 'node:crypto'

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
const ALGORITHMS = new Set(['sha1', 'sha256', 'sha512'])

export function normalizeBase32(value) {
  const clean = String(value ?? '').toUpperCase().replace(/[\s-]/g, '').replace(/=+$/g, '')
  if (!clean) throw new Error('TOTP secret is required')
  if (!/^[A-Z2-7]+$/.test(clean)) throw new Error('Invalid TOTP Base32 secret')
  return clean
}

export function base32Decode(value) {
  const clean = normalizeBase32(value)
  const bytes = []
  let buffer = 0
  let bits = 0
  for (const char of clean) {
    const index = BASE32_ALPHABET.indexOf(char)
    if (index < 0) throw new Error('Invalid TOTP Base32 secret')
    buffer = (buffer << 5) | index
    bits += 5
    if (bits >= 8) {
      bytes.push((buffer >>> (bits - 8)) & 0xff)
      bits -= 8
      buffer &= (1 << bits) - 1
    }
  }
  return Buffer.from(bytes)
}

function boundedInteger(value, fallback, min, max, label) {
  if (value === undefined || value === null || value === '') return fallback
  const number = Number(value)
  if (!Number.isInteger(number) || number < min || number > max) {
    throw new Error(`TOTP ${label} must be an integer between ${min} and ${max}`)
  }
  return number
}

function parseOtpauthUri(uri) {
  let url
  try {
    url = new URL(uri)
  } catch {
    throw new Error('Invalid TOTP otpauth URI')
  }
  if (url.protocol !== 'otpauth:' || url.host.toLowerCase() !== 'totp') {
    throw new Error('Only otpauth://totp/ URIs are supported')
  }
  const secret = url.searchParams.get('secret')
  if (!secret) throw new Error('TOTP otpauth URI is missing a secret')
  const decodedLabel = decodeURIComponent(url.pathname.replace(/^\/+/, ''))
  const labelParts = decodedLabel.split(':')
  const pathIssuer = labelParts.length > 1 ? labelParts[0].trim() : ''
  const account = labelParts.length > 1 ? labelParts.slice(1).join(':').trim() : decodedLabel.trim()
  const issuer = (url.searchParams.get('issuer') || pathIssuer || '').trim()
  const algorithm = (url.searchParams.get('algorithm') || 'sha1').toLowerCase()
  return {
    secret: normalizeBase32(secret),
    label: account || decodedLabel || issuer || 'TOTP',
    issuer,
    digits: boundedInteger(url.searchParams.get('digits'), 6, 6, 8, 'digits'),
    period: boundedInteger(url.searchParams.get('period'), 30, 10, 120, 'period'),
    algorithm: ALGORITHMS.has(algorithm) ? algorithm : 'sha1',
  }
}

/** Parse a manual Base32 secret or an otpauth://totp/ URI. */
export function parseTotpImport(input) {
  const raw = input && typeof input === 'object' ? input : {}
  const label = typeof raw.label === 'string' ? raw.label.trim().slice(0, 120) : ''
  const rawSecret = typeof raw.secret === 'string' ? raw.secret.trim() : ''
  if (!rawSecret) throw new Error('TOTP secret is required')
  let parsed
  if (/^otpauth:\/\//i.test(rawSecret)) {
    parsed = parseOtpauthUri(rawSecret)
  } else {
    const algorithm = typeof raw.algorithm === 'string' ? raw.algorithm.toLowerCase() : 'sha1'
    parsed = {
      secret: normalizeBase32(rawSecret),
      label: '',
      issuer: typeof raw.issuer === 'string' ? raw.issuer.trim().slice(0, 120) : '',
      digits: boundedInteger(raw.digits, 6, 6, 8, 'digits'),
      period: boundedInteger(raw.period, 30, 10, 120, 'period'),
      algorithm: ALGORITHMS.has(algorithm) ? algorithm : 'sha1',
    }
  }
  return {
    ...parsed,
    label: label || parsed.label || parsed.issuer || 'TOTP',
  }
}

/** Generate the current code for one stored entry. */
export function generateTotp(entry, time = Date.now()) {
  const secret = normalizeBase32(entry.secret)
  const digits = Number.isInteger(entry.digits) ? entry.digits : 6
  const period = Number.isInteger(entry.period) ? entry.period : 30
  const algorithm = ALGORITHMS.has(entry.algorithm) ? entry.algorithm : 'sha1'
  const counter = Math.floor(time / 1000 / period)
  const buffer = Buffer.alloc(8)
  buffer.writeBigUInt64BE(BigInt(counter))
  const digest = createHmac(algorithm, base32Decode(secret)).update(buffer).digest()
  const offset = digest[digest.length - 1] & 0x0f
  const binary = ((digest[offset] & 0x7f) << 24)
    | ((digest[offset + 1] & 0xff) << 16)
    | ((digest[offset + 2] & 0xff) << 8)
    | (digest[offset + 3] & 0xff)
  const code = String(binary % (10 ** digits)).padStart(digits, '0')
  const remaining = period - (Math.floor(time / 1000) % period)
  return { code, remaining, period, digits }
}
