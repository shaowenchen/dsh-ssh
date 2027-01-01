# dsh-ssh

English | [简体中文](./README.zh-CN.md)

Open **SSH** in the DeepSeek Harness left sidebar for one unified SSH manager: browse the hosts in your local OpenSSH configuration, search them, and open interactive logins in an embedded terminal. Connections belong to this plugin, not to a Chat Session, so switching sessions or leaving the panel never closes them. The same operations are available to the agent through the `ssh_manage` tool.

## Overview

### Plugin

Manage SSH connections from the sidebar.

The panel lists hosts from your OpenSSH configuration by recent use and opens each connection in an embedded terminal. Connections belong to the plugin: switching sessions or reloading the page keeps them alive.

![SSH host panel](docs/images/dsh-ssh-plugin.png)

## Install

This repository is a DeepSeek Harness plugin bundle. Install or update it directly from GitHub:

```sh
dsh plugin --profile web add github:shaowenchen/dsh-ssh
# update later
dsh plugin --profile web update dsh-ssh
```

Installing from a local `link:` or `file:` path is deprecated. For local development, commit and `git push` to GitHub first, then run `dsh plugin --profile web update dsh-ssh` so the profile installs the pushed GitHub commit instead of linking the working directory. Or install the same GitHub source from the Web UI plugin manager. Restart `dsh web` after installing or updating (the profile uses `patchReload: startup`).

Requirements: dsh `>=0.3.0-rc.1 <0.5.0`, Node `>=22`, and a local `ssh` client. The embedded terminal is bundled from `@xterm/xterm`; connections use the Web profile's subprocess PTY service.

## What it does

- **Reads the real OpenSSH configuration.** Parses `~/.ssh/config` and recursive `Include` files, including globs, quoted values, `Host` patterns and negated patterns. Options keep OpenSSH's precedence: the first obtained scalar value wins, while options such as `IdentityFile` accumulate in order. `Match` blocks are counted and reported as warnings because they are not evaluated. Wildcard-only aliases (`Host db*.internal`) are not listed as connectable hosts.
- **Host browser.** The SSH panel is a full-height, full-width two-column workspace: the host list stays on the left while the selected host's Insights, connections and tabs appear on the right; there is no drill-in host page and no outer page margin. Search alias, hostname, user, port, jump host, tags and notes from the left pane. There is no filter row: the list is simply ordered by most recent use, with never-used hosts following in alias order. Each list row shows the alias, effective user/hostname/port, connection state and connection count, so the list stays compact. Right-click a host row for **Duplicate**, **Edit**, **Close connection** and **Remove** actions. On narrow screens, tablets and coarse-pointer devices the host list becomes a drawer opened from the header, the Insights/terminal area keeps the full height, header actions scroll horizontally, and inputs/buttons are enlarged for touch so mobile browsers do not zoom on focus.
- **Persistent plugin-level connections.** Opening the SSH panel always lands on the split workspace with the host list visible. Selecting a host opens its **Insights** page on the right without leaving the list. The **+** tab starts a new local `ssh` client directly in a PTY owned by the plugin and opens an embedded xterm terminal on the right. Connections are not tied to any Chat Session: leave the SSH panel, switch Chat Sessions, reload the page, or change main panels and the connection keeps running with output buffered in the Host for replay; reopen it from either pane. The right pane keeps an **Insights** tab fixed first, followed by one tab per connection of the selected host, and a **+** tab that directly opens a new connection to the same host (no host selection needed; it always creates a new terminal instead of reusing an existing connection). Each connection tab has an **X** that closes that single connection, and right-clicking a tab offers close current, close all to the left, close all to the right, close other connections and close all connections for the current host. Connection tabs follow the hostname in the current shell prompt (for example `root@aliyun-bj-f-k8s-master-01:~#` shows `aliyun-bj-f-k8s-master-01`), so nested `ssh` sessions show the machine you are actually operating on; the terminal header keeps the configured host as context. The terminal header **Close current connection** / **Reconnect** manage only the current connection and show the remote exit code. Multiple connections can be open at once (default limit 12), using your normal OpenSSH configuration, keys, `ssh-agent` and jump hosts, so password-based hosts still prompt normally inside the terminal.
- **Panel fullscreen.** The header **Fullscreen** button expands the entire SSH workspace to the browser viewport, covering the host list, operations, terminal, Insights and statistics. Press **Exit fullscreen** or Escape to return. The terminal keeps its own fullscreen control as well.
- **Local session recording.** Interactive SSH connections are recorded as JSON Lines under `~/.dsh/ssh-records/<alias>-<host hash>/<timestamp>-<connection>.jsonl` by default (set `recordDir` to change the root or `recordSessions: false` to disable). Input and output events carry timestamps, and the terminal header shows a `REC` badge whose tooltip is the record path. Input while a password, passphrase, PIN, OTP or verification-code prompt is active is suppressed and logged as `[redacted]`; private-key blocks become `[redacted private key]`, and common inline assignments (password/token/API key) and `sshpass -p` values are scrubbed in both directions. Directories and files are created owner-only (`0700`/`0600`).
- **Non-interactive login test through the agent/CLI.** The `ssh_manage test` action, HTTP API and CLI run `ssh -o BatchMode=yes -o NumberOfPasswordPrompts=0 -o ConnectTimeout=… -- <destination> "echo DSH_SSH_OK"` and report whether key/agent authentication succeeds, with duration, exit code and stderr. It never prompts for a password or host-key confirmation.
- **Code-friendly clipboard and paste.** `Ctrl/Cmd+C` copies the terminal selection when one exists (with no selection, Ctrl+C still interrupts), `Ctrl/Cmd+Shift+C` and `Ctrl+Insert` copy, and `Ctrl/Cmd+Shift+V` / `Shift+Insert` paste. Pasted text is normalized to clean line endings and passed through xterm's bracketed-paste handling; large pastes are queued in order so bracketed-paste wrappers and multi-byte text are never interleaved. Browser-generated paste events and Linux middle-click paste are ignored, and leftover xterm helper-textarea content is cleared after selection/copy, so text is inserted only through the terminal context menu or an explicit paste shortcut. If the remote program has not enabled bracketed paste, the terminal shows a short hint (for Vim use `:set paste`).
- **Clean shell prompts.** While a normal-screen shell is active, xterm automatic terminal replies (focus reports, device attributes, color probes, cursor-position reports and mode reports) are suppressed so late replies cannot be echoed into the prompt and executed as shell commands. Full-screen programs still receive them.
- **Pinned TOTP shortcuts.** Use **+TOTP** in the panel header to add a Base32 secret or paste an `otpauth://totp/...` link. Entries appear in a sticky bar at the top of the panel with a label, a **Copy** button and a remove button. The numeric code is never rendered in the UI; **Copy** fetches the current code from the Host and copies it. Secrets are stored in the plugin's local state on the Host and codes are generated there.
- **Statistics page and analysis.** **Stats** in the panel header opens an overview of today, this week, this month or all time in the right pane while the host list stays visible: host/connection/TOTP counts, recorded session/input/size totals, an activity trend chart, per-host aggregates and recent sessions. Click **Stats** again, or select a host, to leave the overview. **Analyze** on the stats page inspects the currently selected time range, creates or reuses a DSH session titled `ssh-daily` (attached to the first workspace when available), queues the summary into it and opens the session.
- **Insights in the current host session.** Selecting a host opens its Insights page directly; right-click the terminal or a connection tab and choose **Insights**, or use the **Insights** tab, to switch to an embedded DSH conversation for the selected host, reusing one session titled `ssh-<alias>` per host. If the stored conversation was deleted, the panel automatically creates a new session for that host; the **New session** button in the Insights header also starts a fresh conversation at any time. The session is bound to that host: `ssh_manage` resolves the session's host automatically, and the session prompt context tells the agent to run commands on it. Asking, for example, “which GPU nodes are there?” can therefore execute the needed command on the host and report the result. Use the **Host tab** selector in the Insights header to choose which open connection's host tab Insights should operate on; opening Insights from a terminal or connection tab automatically selects that source tab, and choosing a connection tab from another host switches the right pane to that host's Insights session. When a live connection tab is selected, `ssh_manage exec` sends the command or script into that connection's terminal as input and returns the captured output and exit code to the agent; because it uses the live terminal, it runs on whatever host that tab is currently logged into, including after a nested `ssh`. Commands that wait for a password or interactive input should be run in the terminal directly. The current terminal selection, or the recent terminal output when nothing is selected, is inserted into the native composer as a quote so you can add a question and send. Clicking an SSH connection tab or **+** switches to the terminal without closing the connection; **Open in DSH** opens the same Insights session in the main conversation view.
- **Remote commands through the agent/CLI.** `ssh_manage exec`, the HTTP API and CLI run one non-interactive command on a host with a timeout and bounded stdout/stderr. Output is capped by `maxOutputBytes`, and the agent command can be cancelled with its request signal.
- **Tags, notes and recents.** Stored per host through the `dsh_ssh_plugin` storage domain so they survive restarts; tags and notes remain visible on the host row. If the storage service is unavailable the panel still works in memory and says so in the footer.
- **Add and remove hosts in the SSH config.** **Add host** writes a new `Host` block (`HostName`, `Port`, `User`) into the local OpenSSH user config (`~/.ssh/config` or the configured `configFile`) before the first existing `Host`/`Match` block so its explicit values win, and keeps a `.dsh-ssh.bak` copy of each changed file. **Remove** deletes the alias from every config file that declares it: a shared `Host web backup` line keeps its other patterns and options, while a single-host block is removed entirely; all connections to that host are closed, and its plugin metadata (note and tags) is deleted. Removal also works across `Include` files, and refuses to auto-remove a block that itself contains an `Include` directive. If earlier global options would override a new host, the add is rolled back with an explanation.
- **Duplicate and edit hosts.** **Duplicate** opens an editable dialog prefilled with `<alias>-copy` (or `<alias>-copy2`, and so on if already taken) plus the source HostName/Port/User. Saving copies the source Host block's other directives (`ProxyJump`, `IdentityFile`, `ProxyCommand`, `ForwardAgent`, ...) into the new block and copies the note/tags metadata. **Edit** opens the same dialog for an existing concrete host, requires a non-empty alias, and updates its Host line and HostName/Port/User in place while preserving other options. Shared `Host` lines, multiple declarations and blocks containing `Include` are refused for safe manual editing. Renaming a host closes that host's existing connections.
- **Close all connections for one host from the host context menu.** Right-click a host row and choose **Close connection** to terminate and remove every connection tab for that host after confirmation, without touching other hosts; use the tab **X** or right-click menu when you only want to close one or a side of the tab list.
- **Warnings.** Missing includes, include cycles, invalid ports, skipped `Match` blocks and unusable aliases are shown at the top of the panel and returned by the agent tool.
- **Agent tool `ssh_manage`.** Actions: `list`, `get`, `test`, `exec`, `connect`. `connect` opens a plugin-level connection (returning its connection id) that appears in the SSH panel; it does not depend on or change any Chat Session. `get`, `test`, `exec` and `connect` require `host` in ordinary sessions, but inside a host-bound SSH Insights session `host` may be omitted and defaults to that session's host. In a host-bound Insights session with a selected live connection tab, `exec` runs the script as terminal input on that connection (same as typing) and returns the captured output and exit code; otherwise it runs one BatchMode `ssh` command. `test` is always BatchMode. Interactive commands may wait until timeout when run through the terminal input path.
- **CLI.** `dsh-ssh list`, `test`, `exec` and `connect` use the same parser and runner.

## Usage

1. Open **SSH** in the left sidebar. The panel opens as a two-column workspace with the host list on the left and the selected host's Insights or connection tabs on the right.
2. Search the hosts read from `~/.ssh/config` in the left pane; the most recently used hosts are at the top.
3. Select a host on the left to open its Insights page on the right. Click an existing connection tab, or **+** in the tab bar to open a new connection and terminal tab.
4. Right-click a host row and use **Close connection** to close all of that host's connections; close individual tabs with their **X** or right-click a tab for close-left/right/others/all.
5. Right-click a host row for **Duplicate**, **Edit** and **Remove** to change Host blocks in the local SSH config and close their connections; use **Add host** to create a new host.
6. Toggle **Stats** to view statistics on the right while the host list stays visible. Switch to other pages freely; connections remain until you close them or the Host process restarts.

The panel refreshes on mount, on window focus, after mutations, and every 5 seconds while visible, so edits to `~/.ssh/config` and connections opened elsewhere appear without restarting DeepSeek Harness. **Refresh** reads the files immediately.

### Configuration

The plugin has no schema-driven settings page in this version. Its row accepts these optional fields in `cordis.patch.yml`:

```yaml
- id: dsh-ssh
  name: dsh-ssh
  config:
    configFile: ~/.ssh/config
    connectTimeoutSec: 8
    execTimeoutSec: 30
    maxOutputBytes: 65536
    terminalBufferBytes: 524288
    maxConnections: 12
    sshBinary: ssh
    recordSessions: true
    recordDir: ~/.dsh/ssh-records
```

| Field | Default | Meaning |
|---|---|---|
| `configFile` | `~/.ssh/config` | OpenSSH user config file. `DSH_SSH_CONFIG` overrides it. |
| `connectTimeoutSec` | `8` | Timeout for the connectivity test and SSH `ConnectTimeout`. |
| `execTimeoutSec` | `30` | Default timeout for a non-interactive remote command. |
| `maxOutputBytes` | `65536` | Independent stdout/stderr retention limit. |
| `terminalBufferBytes` | `524288` | Per-connection output replay buffer kept in Host memory. |
| `maxConnections` | `12` | Maximum retained plugin-level connections (running or exited, until closed). |
| `sshBinary` | `ssh` | Local SSH executable. |
| `recordSessions` | `true` | Record interactive connection input/output to local JSONL files. |
| `recordDir` | `~/.dsh/ssh-records` | Root directory for per-host session recordings. |

## HTTP API

The authenticated route is `/api/dsh.ssh`.

- `GET /api/dsh.ssh` returns `{ ok, hosts, warnings, files, configFile, config, storage, generatedAt, connections }`.
- `GET /api/dsh.ssh?stream=<connectionId>` returns a long-lived `application/x-ndjson` stream. The first frame is a `snapshot` with the replay buffer, then `output`, `exit`, `closed` or `overflow` frames.
- `GET /api/dsh.ssh?totp=1` returns the current codes and period metadata for pinned TOTP entries (never the secrets).
- `GET /api/dsh.ssh?stats=today|week|month|all` returns aggregated SSH statistics and recording trends for the selected period.
- `POST /api/dsh.ssh` with an operation in `op`:
  - `setPref` `{ key, tags?, note? }`
  - `addTotp` `{ label?, secret }` — adds a pinned TOTP; `secret` accepts Base32 or `otpauth://totp/...`
  - `removeTotp` `{ id }` — removes a TOTP entry
  - `summarizePeriods` — creates/reuses the `ssh-daily` session and queues today/week/month summaries
  - `summarizePeriod` `{ period: "today|week|month|all" }` — queues one period summary
  - `ensureAsk` `{ key, fresh? }` — creates or reuses the host's DSH Insights session (`ssh-<alias>`) without sending a prompt
  - `setAskConnection` `{ key, connectionId? }` — selects the live connection tab whose terminal receives `ssh_manage exec` scripts
  - `addHost` `{ name?, hostname, user?, port? }` — writes a Host block to the local SSH config
  - `cloneHost` `{ key, name?, hostname, user?, port? }` — copies one host block into a new Host block
  - `updateHost` `{ key, name?, hostname, user?, port? }` — updates an existing Host block in place
  - `removeHost` `{ key }` — removes the host from the local SSH config and closes its connections
  - `test` `{ key }`
  - `exec` `{ key, command, timeoutSec? }`
  - `open` `{ key, cols?, rows? }` — starts a plugin-level connection and returns `{ connection, snapshot }`
  - `connection.write` `{ id, data, session?, sessionOrder?, seq? }` — ordering metadata lets concurrent browser writes be applied in order
  - `connection.resize` `{ id, cols, rows }`
  - `connection.close` `{ id }`
  - `connection.closeHost` `{ key }` — close all connections for one host
  - `connection.closeMany` `{ ids }` — close an arbitrary set of connections (used by the tab menu)
  - `refresh`

Mutations that change saved state return the fresh `snapshot` as well as the operation result.

## CLI

```sh
dsh-ssh list [--query TEXT] [--json] [--config FILE]
dsh-ssh test <alias> [--timeout SEC] [--json]
dsh-ssh exec <alias> [--timeout SEC] -- <remote command>
dsh-ssh connect <alias> [--run]
```

The CLI reads the same config and uses the same BatchMode SSH runner. `connect <alias>` prints the local `ssh` command; `--run` launches it in the foreground.

## Security and limitations

- **No password handling.** Interactive password prompts belong to the terminal; tests and remote commands use `BatchMode=yes` and fail instead of waiting for input.
- **Host-key checks follow OpenSSH.** The plugin never edits `known_hosts` and never auto-trusts a new host key. Test and exec inherit the user's `StrictHostKeyChecking` / `UserKnownHostsFile` settings.
- **Interactive terminals are unconfined.** The **+** button starts `ssh` through the Host subprocess PTY because it must read the user's keys and agent. It is a user-initiated login running with the Host user's permissions; it is not sandboxed. Connections end when closed, when the plugin is unloaded, or when the Host process restarts.
- **Connection output is bounded.** Each connection keeps the most recent `terminalBufferBytes` in memory for replay; earlier output is marked as truncated. Connections do not survive a Host restart.
- **`Match` blocks are not evaluated.** Their options are ignored and a warning is shown. `Host` patterns, `Include`, first-value precedence and multi-value options are supported.
- **No SFTP/file transfer or port-forward management yet.** Remote commands and interactive ssh (where you can use `scp`, `sftp` or `-L` yourself) are supported.
- **Remote commands are real.** `ssh_manage exec` runs whatever the model asks on the remote host through the local `ssh` client; normal Harness tool approval policy still applies.

## Development

```sh
npm install
npm run build
node --test --test-force-exit test/*.test.mjs
```

`src/client.js` is the browser source; `scripts/build-client.mjs` bundles it together with `@xterm/xterm` and its stylesheet into `lib/client.js` for the DeepSeek Harness module loader. The tests cover the config parser, Include expansion and cycles, Host matching, first-value precedence, safe config add/remove and rollback, state normalization, snapshot merging, argument construction, BatchMode execution, connection lifecycle, output streaming, limits, timeouts and output truncation.

## License

MIT
