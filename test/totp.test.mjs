import test from 'node:test'
import assert from 'node:assert/strict'
import { generateTotp, parseTotpImport } from '../lib/totp.js'

test('generates RFC 6238 TOTP codes', () => {
  const entry = {
    secret: 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ',
    digits: 8,
    period: 30,
    algorithm: 'sha1',
  }
  assert.equal(generateTotp(entry, 59 * 1000).code, '94287082')
  assert.equal(generateTotp(entry, 1111111109 * 1000).code, '07081804')
  assert.equal(generateTotp(entry, 2000000000 * 1000).code, '69279037')
  assert.equal(generateTotp({ ...entry, digits: 6 }, 59 * 1000).code, '287082')
})

test('parses otpauth URIs and manual Base32 secrets', () => {
  const fromUri = parseTotpImport({
    secret: 'otpauth://totp/Example:alice@google.com?secret=JBSWY3DPEHPK3PXP&issuer=Example&digits=8&period=60&algorithm=SHA256',
  })
  assert.equal(fromUri.secret, 'JBSWY3DPEHPK3PXP')
  assert.equal(fromUri.label, 'alice@google.com')
  assert.equal(fromUri.issuer, 'Example')
  assert.equal(fromUri.digits, 8)
  assert.equal(fromUri.period, 60)
  assert.equal(fromUri.algorithm, 'sha256')

  const labelled = parseTotpImport({ label: 'Server', secret: 'jbsw y3dp ehpk 3pxp' })
  assert.equal(labelled.label, 'Server')
  assert.equal(labelled.secret, 'JBSWY3DPEHPK3PXP')
  assert.equal(labelled.digits, 6)
  assert.equal(labelled.period, 30)
  assert.equal(labelled.algorithm, 'sha1')
})

test('rejects invalid TOTP secrets and otpauth URIs', () => {
  assert.throws(() => parseTotpImport({ label: 'Bad', secret: 'not base32!' }), /Base32/)
  assert.throws(() => parseTotpImport({ secret: '' }), /required/)
  assert.throws(() => parseTotpImport({ secret: 'otpauth://hotp/Test?secret=JBSWY3DPEHPK3PXP' }), /otpauth/)
})
