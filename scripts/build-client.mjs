/**
 * Bundle src/client.js (including @xterm/xterm and its stylesheet) into the
 * DeepSeek Harness browser module wrapped at lib/client.js.
 */

import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const result = await build({
  absWorkingDir: root,
  entryPoints: ['src/client.js'],
  bundle: true,
  format: 'iife',
  globalName: 'DshSshClient',
  platform: 'browser',
  target: ['es2022'],
  external: ['react'],
  write: false,
  loader: { '.css': 'text' },
  legalComments: 'none',
  minify: false,
  logLevel: 'silent',
})
const output = result.outputFiles?.[0]?.text
if (!output) throw new Error('esbuild produced no client output')
const wrapped = `/* Generated from src/client.js by scripts/build-client.mjs. */
window.__ModuleLoader__.load({
  id: 'dsh-ssh',
  factory(require) {
${output}
    return DshSshClient.default
  },
})
`
await mkdir(resolve(root, 'lib'), { recursive: true })
await writeFile(resolve(root, 'lib/client.js'), wrapped)
console.log(`Built lib/client.js (${wrapped.length} bytes)`)
