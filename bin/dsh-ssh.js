#!/usr/bin/env node
/**
 * dsh-ssh — small command-line companion for listing hosts from the local
 * OpenSSH configuration and running the same BatchMode ssh operations.
 */

import { spawn } from 'node:child_process'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { loadSshConfig } from '../lib/ssh-config.js'
import {
  DEFAULT_CONNECT_TIMEOUT_SEC,
  DEFAULT_EXEC_TIMEOUT_SEC,
  emptyState,
  filterHosts,
  findHost,
  hostSummary,
  mergeSnapshot,
  runSsh,
} from '../lib/ssh-core.js'

function parseArgs(argv) {
  const args = [...argv]
  const options = {}
  const positional = []
  let passthrough = false
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index]
    if (passthrough) {
      positional.push(arg)
      continue
    }
    if (arg === '--') {
      passthrough = true
      continue
    }
    if (arg === '--json') {
      options.json = true
      continue
    }
    if (arg === '--run') {
      options.run = true
      continue
    }
    if (arg === '--config' || arg === '--query' || arg === '--timeout' || arg === '--ssh') {
      const value = args[index + 1]
      index += 1
      if (value === undefined) throw new Error(`${arg} requires a value`)
      if (arg === '--config') options.config = value
      if (arg === '--query') options.query = value
      if (arg === '--timeout') options.timeout = Number(value)
      if (arg === '--ssh') options.ssh = value
      continue
    }
    if (arg.startsWith('--')) throw new Error(`unknown option: ${arg}`)
    positional.push(arg)
  }
  return { options, positional }
}

function configFile(options) {
  return options.config || process.env.DSH_SSH_CONFIG || join(homedir(), '.ssh', 'config')
}

function loadHosts(options) {
  const parsed = loadSshConfig({ file: configFile(options) })
  return mergeSnapshot(parsed, emptyState())
}

function printHosts(hosts) {
  if (hosts.length === 0) {
    console.log('No SSH hosts found.')
    return
  }
  const rows = hosts.map((host) => ({
    alias: host.alias,
    hostname: host.hostname,
    user: host.user,
    port: String(host.port),
    source: host.source,
    proxy: host.proxyJump || '',
  }))
  const headers = ['ALIAS', 'HOSTNAME', 'USER', 'PORT', 'SOURCE', 'PROXYJUMP']
  const keys = ['alias', 'hostname', 'user', 'port', 'source', 'proxy']
  const widths = headers.map((header, index) => Math.max(header.length, ...rows.map((row) => row[keys[index]].length)))
  const line = (values) => values.map((value, index) => value.padEnd(widths[index])).join('  ').trimEnd()
  console.log(line(headers))
  for (const row of rows) console.log(line(keys.map((key) => row[key])))
}

function hostLine(host) {
  const destination = host.source === 'adhoc'
    ? `${host.user ? `${host.user}@` : ''}${host.hostname}:${host.port}`
    : `${host.hostname}:${host.port}`
  return `${host.alias} → ${destination} (${host.user})`
}

async function main() {
  const { options, positional } = parseArgs(process.argv.slice(2))
  const command = positional.shift()
  if (!command || command === 'help' || command === '--help' || command === '-h') {
    console.log(`Usage:
  dsh-ssh list [--query TEXT] [--json] [--config FILE]
  dsh-ssh test <alias> [--timeout SEC] [--json] [--config FILE]
  dsh-ssh exec <alias> [--timeout SEC] [--json] [--config FILE] -- <remote command>
  dsh-ssh connect <alias> [--run] [--config FILE]

Environment:
  DSH_SSH_CONFIG  Override the OpenSSH config file path.

Authentication uses the local ssh client and your existing keys/agent.`)
    return 0
  }

  if (command === 'list') {
    const current = loadHosts(options)
    const hosts = filterHosts(current.hosts, options.query)
    if (options.json) {
      console.log(JSON.stringify({
        configFile: current.configFile,
        warnings: current.warnings,
        hosts: hosts.map(hostSummary),
      }, null, 2))
    } else {
      if (current.warnings.length > 0) {
        for (const warning of current.warnings) console.error(`warning: ${warning}`)
      }
      printHosts(hosts)
    }
    return 0
  }

  const alias = positional.shift()
  if (!alias) throw new Error(`${command} requires a host alias`)
  const current = loadHosts(options)
  const host = findHost(current.hosts, alias)
  if (!host) throw new Error(`unknown SSH host: ${alias}`)

  if (command === 'connect') {
    if (options.run) {
      const child = spawn('ssh', host.source === 'adhoc'
        ? ['-p', String(host.port), '--', host.user ? `${host.user}@${host.hostname}` : host.hostname]
        : ['--', host.alias], { stdio: 'inherit' })
      return await new Promise((resolve) => {
        child.on('error', (error) => {
          console.error(error.message)
          resolve(1)
        })
        child.on('close', (code) => resolve(typeof code === 'number' ? code : 1))
      })
    }
    console.log(host.command)
    return 0
  }

  if (command === 'test') {
    const result = await runSsh(host, {
      command: 'echo DSH_SSH_OK',
      timeoutSec: options.timeout || DEFAULT_CONNECT_TIMEOUT_SEC,
      binary: options.ssh || 'ssh',
      batch: true,
    })
    if (options.json) {
      console.log(JSON.stringify({ host: hostLine(host), reachable: result.ok, ...result }, null, 2))
    } else if (result.ok) {
      console.log(`reachable: ${hostLine(host)} (${result.durationMs} ms)`)
    } else {
      console.error(`unreachable: ${hostLine(host)}`)
      if (result.timedOut) console.error(`timed out after ${result.timedOut ? result.durationMs : 0} ms`)
      if (result.spawnError) console.error(result.spawnError)
      if (result.stderr.trim()) console.error(result.stderr.trim())
    }
    return result.ok ? 0 : 1
  }

  if (command === 'exec') {
    const remoteCommand = positional.join(' ').trim()
    if (!remoteCommand) throw new Error('exec requires a remote command after --')
    const result = await runSsh(host, {
      command: remoteCommand,
      timeoutSec: options.timeout || DEFAULT_EXEC_TIMEOUT_SEC,
      binary: options.ssh || 'ssh',
      batch: true,
    })
    if (options.json) {
      console.log(JSON.stringify({ host: hostLine(host), ...result }, null, 2))
    } else {
      if (result.stdout) process.stdout.write(result.stdout)
      if (result.stderr) process.stderr.write(result.stderr)
      if (result.timedOut) console.error('command timed out')
    }
    return result.ok ? 0 : (result.exitCode ?? 1)
  }

  throw new Error(`unknown command: ${command}`)
}

main()
  .then((code) => { process.exitCode = code })
  .catch((error) => {
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = 1
  })
