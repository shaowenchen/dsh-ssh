/**
 * dsh-ssh — browser half.
 *
 * A sidebar entry ("SSH") opening a plugin-level manager that lists the hosts
 * from the local OpenSSH configuration and saved manual destinations, keeps
 * persistent SSH connections with an embedded terminal, and exposes search,
 * notes, connectivity tests and one-shot remote commands.
 */
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import xtermCss from '@xterm/xterm/css/xterm.css'

    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } = React

    const NS = 'dshSsh'
    const PANEL_ID = 'ssh'
    const API = 'api/dsh.ssh'
    const STYLE_ID = 'dsh-ssh-style'

    const ZH = {
      'panel.title': 'SSH',
      'panel.subtitle': '{count} 台主机 · {config}',
      'panel.backToList': '返回列表',
      'panel.loading': '正在读取 SSH 配置…',
      'panel.loadError': '读取失败：{message}',
      'panel.retry': '重试',
      'panel.emptyTitle': '还没有可用的 SSH 主机',
      'panel.emptyBody': '点击“添加主机”写入本机 SSH 配置，或手动编辑 ~/.ssh/config 后刷新。',
      'panel.noMatch': '没有匹配搜索条件的主机',
      'search.placeholder': '搜索别名、主机、用户、标签或备注…',
      'search.label': '搜索主机',
      'search.clear': '清除搜索',
      'action.refresh': '刷新',
      'action.add': '添加主机',
      'action.close': '关闭',
      'action.cancel': '取消',
      'action.save': '保存',
      'action.copyCommand': '复制 SSH 命令',
      'action.copied': '已复制 SSH 命令',
      'action.copyFailed': '复制失败',
      'totp.add': '+TOTP',
      'totp.addTitle': '添加 TOTP',
      'totp.name': '名称 / 备注',
      'totp.namePlaceholder': '例如 GitHub、公司 VPN',
      'totp.secret': '密钥或 otpauth 链接',
      'totp.secretPlaceholder': 'Base32 密钥，或 otpauth://totp/...',
      'totp.hint': '支持直接填写 Base32 密钥，或粘贴 otpauth://totp/... 链接。密钥保存在本机插件存储中，验证码在本机生成。',
      'totp.required': '请输入 TOTP 密钥或 otpauth 链接。',
      'totp.invalid': '无法解析 TOTP 密钥或 otpauth 链接。',
      'totp.notFound': '找不到该 TOTP 项目。',
      'totp.limit': 'TOTP 项目数量已达上限。',
      'totp.added': '已添加 TOTP：{label}',
      'totp.removed': '已移除 TOTP：{label}',
      'totp.copyShort': '复制',
      'totp.copyLabel': '复制 {label} 的 TOTP 验证码',
      'totp.copied': '已复制 {label} 的验证码',
      'totp.copyFailed': '无法获取或复制验证码',
      'totp.removeLabel': '移除 {label} 的 TOTP',
      'totp.removeTitle': '移除 TOTP',
      'totp.removeConfirm': '移除 TOTP 项目“{label}”？',
      'totp.barLabel': '置顶 TOTP',
      'totp.badge': 'TOTP',
      'host.connect': '连接',
      'host.connecting': '连接中…',
      'host.test': '测试',
      'host.testing': '测试中…',
      'host.details': '详情',
      'host.hideDetails': '收起',
      'host.lastConnected': '最近连接 {time}',
      'host.defaultUser': '默认用户',
      'host.noteLabel': '备注与标签',
      'host.note': '备注',
      'host.notePlaceholder': '给这台主机写点备注…',
      'host.tags': '标签',
      'host.tagsPlaceholder': '逗号分隔，例如 prod, k8s',
      'host.saveMeta': '保存备注',
      'host.saved': '已保存',
      'host.remove': '移除',
      'host.removeConfigIntro': '从本机 SSH 配置中移除 {alias}？',
      'host.removeManualIntro': '仅从插件列表中移除主机 {alias}？不会修改 SSH 配置。',
      'host.removeConnectionsNote': '同时关闭它的 {count} 个连接。',
      'host.removeMetaNote': '它的备注和标签也会一并删除。',
      'host.duplicate': '复制',
      'host.duplicateLabel': '复制主机 {alias}',
      'host.edit': '编辑',
      'host.editLabel': '编辑主机 {alias}',
      'host.removeLabel': '移除主机 {alias}',
      'host.closeAll': '关闭全部连接 ({count})',
      'host.closeAllLabel': '关闭 {alias} 的全部 {count} 个连接',
      'host.closeAllTitle': '关闭全部连接',
      'host.closeAllConfirm': '关闭 {alias} 的全部 SSH 连接（{count} 个）？',
      'host.closeOne': '关闭',
      'host.closeOneLabel': '关闭 {alias} 的一个连接',
      'host.testConnection': '测试非交互登录',
      'host.runCommand': '执行命令',
      'host.source': '配置来源',
      'host.options': '生效配置',
      'host.noOptions': '没有额外配置项',
      'host.command': 'SSH 命令',
      'badge.manual': '手动',
      'badge.jump': '跳板 {jump}',
      'test.running': '正在测试非交互登录…',
      'test.reachable': '非交互登录成功 · {ms} ms',
      'test.failed': '非交互登录失败：{detail}',
      'test.timedOut': '非交互登录超时（{ms} ms）',
      'test.exit': '退出码 {code}',
      'test.noDetail': 'ssh 失败',
      'test.authRequired': '可能需要交互式认证：{detail}（可直接点击“连接”登录）',
      'test.hint': '测试使用 BatchMode，不会提示输入密码，也不会确认新的主机密钥；需要交互登录请直接点击“连接”。',
      'adhoc.title': '添加主机',
      'adhoc.hint': '保存会修改本机 SSH 配置：{configFile}，新增一个 Host 配置块。',
      'adhoc.name': '名称 / 别名（可选）',
      'adhoc.namePlaceholder': '例如 生产跳板机',
      'adhoc.hostname': '主机或 IP',
      'adhoc.hostnamePlaceholder': '例如 203.0.113.4 或 example.com',
      'adhoc.user': '用户（可选）',
      'adhoc.userPlaceholder': '留空使用当前用户',
      'adhoc.port': '端口',
      'adhoc.required': '请填写主机或 IP',
      'adhoc.invalidHostname': '主机名不能包含空格或控制字符',
      'adhoc.invalidAlias': '名称 / 别名不能包含空格、@、!、通配符或方括号',
      'adhoc.invalidUser': '用户不能包含空格或控制字符',
      'adhoc.invalidPort': '端口必须是 1–65535 的整数',
      'adhoc.save': '仅保存',
      'adhoc.saveConnect': '保存并连接',
      'copy.title': '复制主机',
      'copy.hint': '将复制源主机的 Host 配置项（包括 ProxyJump、IdentityFile 等），并以新的 Host 配置块写入本机 SSH 配置：{configFile}。可以在保存前修改名称和连接参数。',
      'edit.title': '编辑主机',
      'edit.hint': '将修改本机 SSH 配置中的 Host 块：{configFile}。修改别名会关闭该主机现有的连接。',
      'edit.nameLabel': '名称 / 别名',
      'edit.aliasRequired': '编辑主机时名称 / 别名不能为空',
      'exec.title': '在 {alias} 上执行命令',
      'exec.command': '远程命令',
      'exec.commandPlaceholder': '例如 uptime',
      'exec.timeout': '超时（秒）',
      'exec.run': '执行',
      'exec.running': '执行中…',
      'exec.cancel': '取消',
      'exec.cancelling': '正在取消…',
      'exec.cancelled': '已取消',
      'exec.required': '请输入命令',
      'exec.ok': '执行成功',
      'exec.failed': '失败（退出码 {code}）',
      'exec.timedOut': '执行超时',
      'exec.duration': '{ms} ms',
      'exec.truncated': '输出已截断，已到达上限。',
      'exec.emptyOutput': '命令没有输出。',
      'footer.updated': '更新于 {time}',
      'footer.memory': '未持久化（存储服务不可用）',
      'footer.connections': '连接 {count}',
      'warnings.title': '{count} 条配置提示',
      'warnings.more': '还有 {count} 条提示',
      'notice.connected': '已打开 {alias} 的终端',
      'notice.connectionClosed': '已关闭 SSH 连接',
      'notice.saved': '已保存',
      'notice.hostSaved': '已保存主机 {alias} 到 {configFile}',
      'notice.hostSavedAndConnected': '已保存主机 {alias} 到 {configFile}，并打开终端',
      'notice.hostSavedBusy': '已保存主机 {alias} 到 {configFile}；另一个连接正在打开，请稍后在主机列表点击连接。',
      'notice.hostSavedConnectFailed': '已保存主机 {alias} 到 {configFile}，但连接失败：{error}',
      'notice.hostUpdated': '已更新主机 {alias} 到 {configFile}',
      'notice.hostUpdatedAndConnected': '已更新主机 {alias} 到 {configFile}，并打开终端',
      'notice.hostUpdatedBusy': '已更新主机 {alias} 到 {configFile}；另一个连接正在打开，请稍后重试。',
      'notice.hostUpdatedConnectFailed': '已更新主机 {alias} 到 {configFile}，但连接失败：{error}',
      'notice.removed': '已移除主机 {alias}',
      'notice.connectionsClosed': '已关闭 {count} 个连接',
      'tab.label': 'SSH 面板',
      'tab.hosts': '主机',
      'tab.connection': 'SSH {alias}',
      'connection.running': '运行中',
      'connection.exited': '已断开',
      'connection.failed': '连接失败',
      'connection.closed': '已关闭',
      'connection.close': '关闭连接',
      'connection.closeCurrent': '关闭当前连接',
      'connection.closeAll': '关闭全部连接',
      'connection.add': '新建连接',
      'connection.menu.label': '连接标签操作',
      'connection.menu.close': '关闭当前连接',
      'connection.menu.closeLeft': '关闭左侧全部',
      'connection.menu.closeRight': '关闭右侧全部',
      'connection.menu.closeOthers': '关闭其他连接',
      'connection.menu.closeAll': '关闭全部连接',
      'connection.closeManyTitle': '关闭多个连接',
      'connection.closeManyConfirm': '关闭 {count} 个 SSH 连接？',
      'error.hostExists': '主机别名已存在，请换一个别名。',
      'error.includeBlock': '该主机配置块包含 Include 指令，无法自动修改，请手动编辑配置文件。',
      'error.unknownHost': '找不到该主机。',
      'error.notDeclared': '主机没有在 SSH 配置文件中找到。',
      'error.conflict': '新主机的生效配置被更早的全局选项覆盖，已回滚，请检查 SSH 配置。',
      'error.editComplex': '该主机由共享 Host 行或多个配置块声明，无法安全自动编辑，请手动修改 SSH 配置。',
      'error.legacyAdhocEdit': '旧版手动主机无法直接编辑，请移除后重新添加。',
      'error.withDetail': '操作失败：{detail}',
      'connection.closeLabel': '关闭 {alias} 的连接',
      'connection.closeConfirm': '关闭 {alias} 的 SSH 连接？',
      'connection.reconnect': '重新连接',
      'connection.exitCode': '退出码 {code}',
      'connection.signal': '信号 {signal}',
      'connection.outputTruncated': '早期输出已截断，已保留最近的输出。',
      'connection.streamOverflow': '终端输出积压过多，正在重连并恢复屏幕。',
      'connection.pasteHint': '当前远程程序没有开启 bracketed paste，多行粘贴可能被自动缩进；在 vim 中可先执行 :set paste。',
      'connection.exitedHint': '连接已结束，可关闭此标签或重新连接。',
      'connection.status': '连接状态',
      'terminal.label': 'SSH 终端 {alias}',
      'terminal.pasteUnavailable': '无法读取剪贴板，请使用浏览器右键粘贴。',
      'host.openTab': '打开标签',
      'host.open': '打开',
      'host.closeConnection': '关闭连接',
      'action.confirm': '确认',
    }

    const EN = {
      'panel.title': 'SSH',
      'panel.subtitle': '{count} hosts · {config}',
      'panel.backToList': 'Back to list',
      'panel.loading': 'Reading the SSH configuration…',
      'panel.loadError': 'Could not read the configuration: {message}',
      'panel.retry': 'Retry',
      'panel.emptyTitle': 'No SSH hosts yet',
      'panel.emptyBody': 'Use Add host to write a Host block to the local SSH config, or edit ~/.ssh/config manually and refresh.',
      'panel.noMatch': 'No host matches the search',
      'search.placeholder': 'Search alias, host, user, tag or note…',
      'search.label': 'Search hosts',
      'search.clear': 'Clear search',
      'action.refresh': 'Refresh',
      'action.add': 'Add host',
      'action.close': 'Close',
      'action.cancel': 'Cancel',
      'action.save': 'Save',
      'action.copyCommand': 'Copy SSH command',
      'action.copied': 'SSH command copied',
      'action.copyFailed': 'Copy failed',
      'totp.add': '+TOTP',
      'totp.addTitle': 'Add TOTP',
      'totp.name': 'Name / note',
      'totp.namePlaceholder': 'e.g. GitHub, company VPN',
      'totp.secret': 'Secret or otpauth link',
      'totp.secretPlaceholder': 'Base32 secret, or otpauth://totp/...',
      'totp.hint': 'Enter a Base32 secret or paste an otpauth://totp/... link. The secret is stored in local plugin storage and codes are generated locally.',
      'totp.required': 'Enter a TOTP secret or otpauth link.',
      'totp.invalid': 'Could not parse the TOTP secret or otpauth link.',
      'totp.notFound': 'TOTP entry not found.',
      'totp.limit': 'TOTP entry limit reached.',
      'totp.added': 'TOTP added: {label}',
      'totp.removed': 'TOTP removed: {label}',
      'totp.copyShort': 'Copy',
      'totp.copyLabel': 'Copy TOTP code for {label}',
      'totp.copied': 'Copied the code for {label}',
      'totp.copyFailed': 'Could not get or copy the TOTP code',
      'totp.removeLabel': 'Remove TOTP for {label}',
      'totp.removeTitle': 'Remove TOTP',
      'totp.removeConfirm': 'Remove TOTP entry "{label}"?',
      'totp.barLabel': 'Pinned TOTP',
      'totp.badge': 'TOTP',
      'host.connect': 'Connect',
      'host.connecting': 'Connecting…',
      'host.test': 'Test',
      'host.testing': 'Testing…',
      'host.details': 'Details',
      'host.hideDetails': 'Hide',
      'host.lastConnected': 'Last connected {time}',
      'host.defaultUser': 'default user',
      'host.noteLabel': 'Note and tags',
      'host.note': 'Note',
      'host.notePlaceholder': 'Write a note for this host…',
      'host.tags': 'Tags',
      'host.tagsPlaceholder': 'Comma separated, for example prod, k8s',
      'host.saveMeta': 'Save note',
      'host.saved': 'Saved',
      'host.remove': 'Remove',
      'host.removeConfigIntro': 'Remove {alias} from the local SSH config?',
      'host.removeManualIntro': 'Remove host {alias} only from the plugin? The SSH config is not changed.',
      'host.removeConnectionsNote': 'Its {count} connections will also be closed.',
      'host.removeMetaNote': 'Its note and tags will also be deleted.',
      'host.duplicate': 'Duplicate',
      'host.duplicateLabel': 'Duplicate host {alias}',
      'host.edit': 'Edit',
      'host.editLabel': 'Edit host {alias}',
      'host.removeLabel': 'Remove host {alias}',
      'host.closeAll': 'Close all connections ({count})',
      'host.closeAllLabel': 'Close all {count} connections to {alias}',
      'host.closeAllTitle': 'Close all connections',
      'host.closeAllConfirm': 'Close all {count} SSH connections to {alias}?',
      'host.closeOne': 'Close',
      'host.closeOneLabel': 'Close one connection to {alias}',
      'host.testConnection': 'Test non-interactive login',
      'host.runCommand': 'Run command',
      'host.source': 'Configuration source',
      'host.options': 'Effective configuration',
      'host.noOptions': 'No additional options',
      'host.command': 'SSH command',
      'badge.manual': 'Manual',
      'badge.jump': 'Jump {jump}',
      'test.running': 'Testing non-interactive login…',
      'test.reachable': 'Non-interactive login succeeded · {ms} ms',
      'test.failed': 'Non-interactive login failed: {detail}',
      'test.timedOut': 'Non-interactive login timed out ({ms} ms)',
      'test.exit': 'exit code {code}',
      'test.noDetail': 'ssh failed',
      'test.authRequired': 'Interactive authentication may be required: {detail} (use Connect to log in)',
      'test.hint': 'The test runs with BatchMode: it never prompts for a password or confirms a new host key. Use Connect for interactive logins.',
      'adhoc.title': 'Add host',
      'adhoc.hint': 'Saving writes a new Host block to the local SSH config: {configFile}.',
      'adhoc.name': 'Name / alias (optional)',
      'adhoc.namePlaceholder': 'For example Production bastion',
      'adhoc.hostname': 'Host or IP',
      'adhoc.hostnamePlaceholder': 'For example 203.0.113.4 or example.com',
      'adhoc.user': 'User (optional)',
      'adhoc.userPlaceholder': 'Empty uses the current user',
      'adhoc.port': 'Port',
      'adhoc.required': 'Enter a host or IP address',
      'adhoc.invalidHostname': 'Hostname must not contain whitespace or control characters',
      'adhoc.invalidAlias': 'Name / alias must not contain whitespace, @, !, wildcards or brackets',
      'adhoc.invalidUser': 'User must not contain whitespace or control characters',
      'adhoc.invalidPort': 'Port must be an integer between 1 and 65535',
      'adhoc.save': 'Save only',
      'adhoc.saveConnect': 'Save and connect',
      'copy.title': 'Duplicate host',
      'copy.hint': 'Copies the source Host directives (including ProxyJump, IdentityFile, and so on) into a new Host block in the local SSH config: {configFile}. Edit the name and connection settings before saving.',
      'edit.title': 'Edit host',
      'edit.hint': 'Updates the Host block in the local SSH config: {configFile}. Renaming the host closes its existing connections.',
      'edit.nameLabel': 'Name / alias',
      'edit.aliasRequired': 'Name / alias is required when editing a host',
      'exec.title': 'Run a command on {alias}',
      'exec.command': 'Remote command',
      'exec.commandPlaceholder': 'For example uptime',
      'exec.timeout': 'Timeout (seconds)',
      'exec.run': 'Run',
      'exec.running': 'Running…',
      'exec.cancel': 'Cancel',
      'exec.cancelling': 'Cancelling…',
      'exec.cancelled': 'Cancelled',
      'exec.required': 'Enter a command',
      'exec.ok': 'Completed',
      'exec.failed': 'Failed (exit code {code})',
      'exec.timedOut': 'Timed out',
      'exec.duration': '{ms} ms',
      'exec.truncated': 'Output was truncated at the configured limit.',
      'exec.emptyOutput': 'The command produced no output.',
      'footer.updated': 'Updated {time}',
      'footer.memory': 'Not persisted (storage service unavailable)',
      'footer.connections': '{count} connections',
      'warnings.title': '{count} configuration warnings',
      'warnings.more': '{count} more warnings',
      'notice.connected': 'Opened terminal for {alias}',
      'notice.connectionClosed': 'SSH connection closed',
      'notice.saved': 'Saved',
      'notice.hostSaved': 'Saved host {alias} to {configFile}',
      'notice.hostSavedAndConnected': 'Saved host {alias} to {configFile} and opened its terminal',
      'notice.hostSavedBusy': 'Saved host {alias} to {configFile}; another connection is opening, use Connect from the host list shortly.',
      'notice.hostSavedConnectFailed': 'Saved host {alias} to {configFile}, but the connection failed: {error}',
      'notice.hostUpdated': 'Updated host {alias} in {configFile}',
      'notice.hostUpdatedAndConnected': 'Updated host {alias} in {configFile} and opened its terminal',
      'notice.hostUpdatedBusy': 'Updated host {alias} in {configFile}; another connection is opening, try again shortly.',
      'notice.hostUpdatedConnectFailed': 'Updated host {alias} in {configFile}, but the connection failed: {error}',
      'notice.removed': 'Removed host {alias}',
      'notice.connectionsClosed': 'Closed {count} connections',
      'tab.label': 'SSH panel',
      'tab.hosts': 'Hosts',
      'tab.connection': 'SSH {alias}',
      'connection.running': 'Running',
      'connection.exited': 'Disconnected',
      'connection.failed': 'Connection failed',
      'connection.closed': 'Closed',
      'connection.close': 'Close connection',
      'connection.closeCurrent': 'Close current connection',
      'connection.closeAll': 'Close all connections',
      'connection.add': 'New connection',
      'connection.menu.label': 'Connection tab actions',
      'connection.menu.close': 'Close current connection',
      'connection.menu.closeLeft': 'Close all to the left',
      'connection.menu.closeRight': 'Close all to the right',
      'connection.menu.closeOthers': 'Close other connections',
      'connection.menu.closeAll': 'Close all connections',
      'connection.closeManyTitle': 'Close multiple connections',
      'connection.closeManyConfirm': 'Close {count} SSH connections?',
      'error.hostExists': 'Host alias already exists; choose another alias.',
      'error.includeBlock': 'This Host block contains an Include directive and cannot be changed automatically; edit the config manually.',
      'error.unknownHost': 'Host not found.',
      'error.notDeclared': 'The host was not found in the SSH config files.',
      'error.conflict': 'Earlier global options override the new host; the change was rolled back. Check the SSH config.',
      'error.editComplex': 'This host is declared by a shared Host line or multiple blocks and cannot be edited safely; edit the SSH config manually.',
      'error.legacyAdhocEdit': 'Legacy manual hosts cannot be edited; remove the host and add it again.',
      'error.withDetail': 'Operation failed: {detail}',
      'connection.closeLabel': 'Close {alias} connection',
      'connection.closeConfirm': 'Close the SSH connection to {alias}?',
      'connection.reconnect': 'Reconnect',
      'connection.exitCode': 'Exit code {code}',
      'connection.signal': 'Signal {signal}',
      'connection.outputTruncated': 'Early output was truncated; recent output is retained.',
      'connection.streamOverflow': 'Terminal output backlog exceeded; reconnecting and restoring the screen.',
      'connection.pasteHint': 'The remote program has not enabled bracketed paste; multi-line pastes may be auto-indented. In Vim, run :set paste first.',
      'connection.exitedHint': 'The connection ended. Close this tab or reconnect.',
      'connection.status': 'Connection state',
      'terminal.label': 'SSH terminal {alias}',
      'terminal.pasteUnavailable': 'Cannot read the clipboard; use the browser context menu to paste.',
      'host.openTab': 'Open tab',
      'host.open': 'Open',
      'host.closeConnection': 'Close connection',
      'action.confirm': 'Confirm',
    }

    const EMPTY_DATA = {
      hosts: [],
      warnings: [],
      files: [],
      configFile: '',
      config: {},
      storage: 'memory',
      storageError: null,
      generatedAt: 0,
      connections: [],
      totp: [],
    }

    function interpolate(template, params) {
      if (!params) return template
      return String(template).replace(/\{(\w+)\}/g, (match, key) => (
        Object.prototype.hasOwnProperty.call(params, key) ? String(params[key]) : match
      ))
    }

    function makeT(t) {
      return (key, params) => interpolate(typeof t === 'function' ? t(key) : key, params)
    }

    function errorMessage(error) {
      return error instanceof Error ? error.message : String(error)
    }

    function friendlyError(t, error) {
      const message = errorMessage(error)
      if (/TOTP entry not found/i.test(message)) return t('totp.notFound')
      if (/TOTP entry limit/i.test(message)) return t('totp.limit')
      if (/TOTP|otpauth|Base32/i.test(message)) return t('totp.invalid')
      if (/already exists/i.test(message)) return t('error.hostExists')
      if (/Include directive/i.test(message)) return t('error.includeBlock')
      if (/^unknown SSH host/i.test(message)) return t('error.unknownHost')
      if (/not declared|not found in the SSH config files/i.test(message)) return t('error.notDeclared')
      if (/Legacy manual hosts/i.test(message)) return t('error.legacyAdhocEdit')
      if (/effective (User|HostName|Port)|Cannot add host .* safely|conflicting global options/i.test(message)) {
        return t('error.conflict')
      }
      if (/Cannot edit host .* safely: effective/i.test(message)) return t('error.conflict')
      if (/shared Host line|multiple Host blocks|old alias .* still declared/i.test(message)) {
        return t('error.editComplex')
      }
      return t('error.withDetail', { detail: message })
    }

    function formatDateTime(timestamp) {
      const number = Number(timestamp)
      if (!Number.isFinite(number) || number <= 0) return ''
      const date = new Date(number)
      const now = new Date()
      const pad = (value) => String(value).padStart(2, '0')
      const base = `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
      return date.getFullYear() === now.getFullYear() ? base : `${date.getFullYear()}-${base}`
    }

    function formatClock(timestamp) {
      const number = Number(timestamp)
      if (!Number.isFinite(number) || number <= 0) return ''
      const date = new Date(number)
      const pad = (value) => String(value).padStart(2, '0')
      return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
    }

    async function copyText(text) {
      try {
        if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          await navigator.clipboard.writeText(text)
          return
        }
      } catch {
        /* Fall through to the legacy selection path. */
      }
      if (typeof document === 'undefined') throw new Error('copy unavailable')
      const area = document.createElement('textarea')
      area.value = text
      area.setAttribute('readonly', '')
      area.style.position = 'fixed'
      area.style.opacity = '0'
      document.body.appendChild(area)
      area.select()
      const ok = typeof document.execCommand === 'function' ? document.execCommand('copy') : false
      if (area.parentNode) area.parentNode.removeChild(area)
      if (!ok) throw new Error('copy unavailable')
    }

    /* ---------- icons ---------- */

    function Icon({ size = 16, children, ...rest }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': 'true', ...rest,
      }, children)
    }

    function IconTerminal({ size = 16 }) {
      return h(Icon, { size }, h('rect', { x: 3, y: 4, width: 18, height: 16, rx: 2.5 }), h('path', { d: 'M7 9.5 10.5 12 7 14.5' }), h('path', { d: 'M12.5 14.5H17' }))
    }

    function IconArrowLeft({ size = 16 }) {
      return h(Icon, { size }, h('path', { d: 'M10 5 5 12l5 7' }), h('path', { d: 'M5.5 12H20' }))
    }

    function IconRefresh({ size = 16, spinning = false }) {
      return h(Icon, { size, className: spinning ? 'dshssh-spin' : undefined },
        h('path', { d: 'M20 12a8 8 0 0 1-13.7 5.6' }),
        h('path', { d: 'M4 12a8 8 0 0 1 13.7-5.6' }),
        h('path', { d: 'M17.7 2.8v4h-4' }),
        h('path', { d: 'M6.3 21.2v-4h4' }))
    }

    function IconPlus({ size = 16 }) {
      return h(Icon, { size }, h('path', { d: 'M12 5v14' }), h('path', { d: 'M5 12h14' }))
    }

    function IconSearch({ size = 15 }) {
      return h(Icon, { size }, h('circle', { cx: 11, cy: 11, r: 6.5 }), h('path', { d: 'm16 16 4 4' }))
    }

    function IconClose({ size = 14 }) {
      return h(Icon, { size }, h('path', { d: 'M6 6l12 12' }), h('path', { d: 'M18 6 6 18' }))
    }

    function IconCopy({ size = 15 }) {
      return h(Icon, { size },
        h('rect', { x: 8, y: 8, width: 12, height: 12, rx: 2 }),
        h('path', { d: 'M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2' }))
    }

    function IconChevron({ size = 14, open = false }) {
      return h(Icon, {
        size, style: { transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .15s ease' },
      }, h('path', { d: 'm6 9 6 6 6-6' }))
    }

    function IconWarning({ size = 15 }) {
      return h(Icon, { size },
        h('path', { d: 'M12 4 3 20h18L12 4Z' }),
        h('path', { d: 'M12 10v4' }),
        h('path', { d: 'M12 17.2v.1' }))
    }

    function IconPlay({ size = 15 }) {
      return h(Icon, { size }, h('path', { d: 'M8 5.5v13l10.5-6.5L8 5.5Z' }))
    }

    function IconPower({ size = 13 }) {
      return h(Icon, { size },
        h('path', { d: 'M12 3v9' }),
        h('path', { d: 'M7.5 6.8a7 7 0 1 0 9 0' }))
    }

    function IconKey({ size = 13 }) {
      return h(Icon, { size },
        h('circle', { cx: 8, cy: 15, r: 3 }),
        h('path', { d: 'm10.2 12.8 7.8-7.8' }),
        h('path', { d: 'm15 8 3 3' }))
    }

    function IconEdit({ size = 13 }) {
      return h(Icon, { size },
        h('path', { d: 'M4 20h4L18.5 9.5a2.1 2.1 0 0 0-3-3L5 17v3Z' }),
        h('path', { d: 'm13.5 7.5 3 3' }))
    }

    function IconTrash({ size = 13 }) {
      return h(Icon, { size },
        h('path', { d: 'M4 7h16' }),
        h('path', { d: 'M9 7V4h6v3' }),
        h('path', { d: 'm6 7 1 13h10l1-13' }),
        h('path', { d: 'M10 11v6M14 11v6' }))
    }

    function Spinner() {
      return h('span', { className: 'dshssh-spinner', 'aria-hidden': 'true' })
    }

    /* ---------- styles ---------- */

    const CSS = xtermCss + `
.dshssh-root{container-type:inline-size;min-width:0;width:100%;height:100%;overflow:auto;box-sizing:border-box;background:var(--dsw-alias-bg-base,#fafafa);color:var(--dsw-alias-label-primary,#1a1a1a);font-size:14px;line-height:1.5;font-family:var(--dsw-font-family,-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif);-webkit-font-smoothing:antialiased}
.dshssh-root *{box-sizing:border-box}
.dshssh-page{max-width:1200px;margin:0 auto;padding:28px 32px 56px;display:flex;flex-direction:column;gap:16px}
.dshssh-header{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap}
.dshssh-heading{display:flex;align-items:center;gap:12px;min-width:0}
.dshssh-logo{width:42px;height:42px;border-radius:12px;display:flex;align-items:center;justify-content:center;flex:none;background:var(--dsw-alias-bg-layer-2,#f0f1f3);border:1px solid var(--dsw-alias-border-l1,#e6e6e6);color:var(--dsw-alias-brand-primary,#4d6bfe)}
.dshssh-titlewrap{display:flex;flex-direction:column;gap:2px;min-width:0}
.dshssh-title{font-size:21px;font-weight:650;letter-spacing:-.01em;color:var(--dsw-alias-label-primary,#1a1a1a);line-height:1.3;margin:0}
.dshssh-sub{font-size:12.5px;color:var(--dsw-alias-label-secondary,#6b6b6b);overflow-wrap:anywhere}
.dshssh-headactions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.dshssh-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:34px;padding:0 13px;border:1px solid var(--dsw-alias-border-l1,#e2e2e2);border-radius:10px;background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-secondary,#555);font:inherit;font-size:12.5px;font-weight:500;cursor:pointer;white-space:nowrap;transition:background .15s ease,border-color .15s ease,color .15s ease,box-shadow .15s ease}
.dshssh-btn:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2,#f5f5f5);color:var(--dsw-alias-label-primary,#1a1a1a);border-color:var(--dsw-alias-border-l2,#d0d0d0)}
.dshssh-btn[data-active="true"]{border-color:var(--dsw-alias-brand-primary,#4d6bfe);background:color-mix(in srgb,var(--dsw-alias-brand-primary,#4d6bfe) 8%,transparent);color:var(--dsw-alias-brand-primary,#4d6bfe)}
.dshssh-btn:disabled{opacity:.55;cursor:default}
.dshssh-btn:focus-visible,.dshssh-chip:focus-visible,.dshssh-iconbtn:focus-visible,.dshssh-aliasbtn:focus-visible,.dshssh-searchclear:focus-visible,.dshssh-tabmain:focus-visible,.dshssh-tab-hosts:focus-visible,.dshssh-tabclose:focus-visible,.dshssh-tab-add:focus-visible,.dshssh-menuitem:focus-visible,.dshssh-toast-close:focus-visible,.dshssh-actionbtn:focus-visible,.dshssh-totpcopy:focus-visible,.dshssh-totpremove:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#4d6bfe);outline-offset:2px}
.dshssh-btn-primary{border-color:var(--dsw-alias-button-primary-fill,var(--dsw-alias-brand-primary,#4d6bfe));background:var(--dsw-alias-button-primary-fill,var(--dsw-alias-brand-primary,#4d6bfe));color:var(--dsw-alias-label-primary-foreground,#fff)}
.dshssh-btn-primary:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover,var(--dsw-alias-brand-primary,#4d6bfe));color:var(--dsw-alias-label-primary-foreground,#fff)}
.dshssh-btn-danger{border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary,#e5484d) 55%,var(--dsw-alias-border-l1,#e2e2e2));color:var(--dsw-alias-state-error-primary,#e5484d)}
.dshssh-btn-danger:hover:not(:disabled){background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#e5484d) 8%,var(--dsw-alias-bg-layer-1,#fff));border-color:var(--dsw-alias-state-error-primary,#e5484d);color:var(--dsw-alias-state-error-primary,#e5484d)}
.dshssh-btn-sm{height:30px;padding:0 10px;border-radius:9px;font-size:12px}
.dshssh-btn-ghost{border-color:transparent;background:transparent}
.dshssh-btn-ghost:hover:not(:disabled){border-color:transparent;background:var(--dsw-alias-bg-layer-2,#f0f1f3);color:var(--dsw-alias-label-primary,#1a1a1a)}
.dshssh-iconbtn{display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;padding:0;border:1px solid transparent;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary,#6b6b6b);cursor:pointer;flex:none;transition:background .15s ease,color .15s ease}
.dshssh-iconbtn:hover{background:var(--dsw-alias-bg-layer-2,#f0f1f3);color:var(--dsw-alias-label-primary,#1a1a1a)}
.dshssh-warnings{border:1px solid color-mix(in srgb,var(--dsw-alias-state-warn-primary,#d97706) 35%,var(--dsw-alias-border-l1,#e6e6e6));background:color-mix(in srgb,var(--dsw-alias-state-warn-primary,#d97706) 6%,var(--dsw-alias-bg-layer-1,#fff));border-radius:12px;padding:10px 14px;display:flex;flex-direction:column;gap:4px}
.dshssh-warnings-title{display:flex;align-items:center;gap:6px;font-size:12.5px;font-weight:600;color:var(--dsw-alias-state-warn-primary,#d97706)}
.dshssh-warnings-list{margin:0;padding-left:18px;font-size:12px;color:var(--dsw-alias-label-secondary,#6b6b6b);display:flex;flex-direction:column;gap:2px;overflow-wrap:anywhere}
.dshssh-toolbar{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.dshssh-search{position:relative;display:flex;align-items:center;gap:7px;flex:1 1 280px;min-width:0;max-width:520px;height:36px;padding:0 10px;border:1px solid var(--dsw-alias-border-l1,#e2e2e2);border-radius:10px;background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-tertiary,#8a8a8a);transition:border-color .15s ease}
.dshssh-search:focus-within{border-color:var(--dsw-alias-brand-primary,#4d6bfe)}
.dshssh-searchinput{flex:1;min-width:0;height:100%;border:0;outline:0;background:transparent;color:var(--dsw-alias-label-primary,#1a1a1a);font:inherit;font-size:12.5px}
.dshssh-searchinput::placeholder{color:var(--dsw-alias-label-tertiary,#8a8a8a)}
.dshssh-searchclear{display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-tertiary,#8a8a8a);cursor:pointer;flex:none}
.dshssh-searchclear:hover{background:var(--dsw-alias-bg-layer-2,#f0f1f3);color:var(--dsw-alias-label-primary,#1a1a1a)}
.dshssh-filters{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.dshssh-chip{display:inline-flex;align-items:center;gap:5px;height:30px;padding:0 10px;border:1px solid var(--dsw-alias-border-l1,#e6e6e6);border-radius:99px;background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-secondary,#6b6b6b);font:inherit;font-size:12px;cursor:pointer;white-space:nowrap;transition:border-color .12s ease,background .12s ease,color .12s ease}
.dshssh-chip:hover{background:var(--dsw-alias-bg-layer-2,#f5f5f5);color:var(--dsw-alias-label-primary,#1a1a1a)}
.dshssh-chip b{font-weight:600;font-size:11px;color:var(--dsw-alias-label-tertiary,#8a8a8a);font-variant-numeric:tabular-nums}
.dshssh-chip[data-active="true"]{border-color:var(--dsw-alias-brand-primary,#4d6bfe);background:color-mix(in srgb,var(--dsw-alias-brand-primary,#4d6bfe) 8%,transparent);color:var(--dsw-alias-brand-primary,#4d6bfe)}
.dshssh-chip[data-active="true"] b{color:var(--dsw-alias-brand-primary,#4d6bfe)}
.dshssh-list{display:flex;flex-direction:column;gap:8px}
.dshssh-item{background:var(--dsw-alias-bg-layer-1,#fff);border:1px solid var(--dsw-alias-border-l1,#e6e6e6);border-radius:14px;overflow:hidden;transition:border-color .15s ease}
.dshssh-item:hover{border-color:var(--dsw-alias-border-l2,#d0d0d0)}
.dshssh-row{display:flex;align-items:flex-start;gap:10px;padding:13px 14px;min-width:0}
.dshssh-itemmain{flex:1;min-width:0;display:flex;flex-direction:column;gap:4px}
.dshssh-titleline{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0}
.dshssh-aliasbtn{border:0;background:none;padding:0;font:inherit;font-size:15px;font-weight:650;line-height:1.35;color:var(--dsw-alias-label-primary,#1a1a1a);cursor:default;text-align:left;overflow-wrap:anywhere}
.dshssh-pill{display:inline-flex;align-items:center;height:20px;padding:0 7px;border:1px solid var(--dsw-alias-border-l1,#e6e6e6);border-radius:99px;background:var(--dsw-alias-bg-layer-2,#f0f1f3);color:var(--dsw-alias-label-secondary,#6b6b6b);font-size:10.5px;line-height:1;white-space:nowrap}
.dshssh-pill[data-state="running"]{border-color:color-mix(in srgb,var(--dsw-alias-brand-primary,#4d6bfe) 35%,var(--dsw-alias-border-l1,#e6e6e6));background:color-mix(in srgb,var(--dsw-alias-brand-primary,#4d6bfe) 8%,transparent);color:var(--dsw-alias-brand-primary,#4d6bfe)}
.dshssh-pill[data-state="failed"]{border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary,#e5484d) 35%,var(--dsw-alias-border-l1,#e6e6e6));background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#e5484d) 8%,transparent);color:var(--dsw-alias-state-error-primary,#e5484d)}
.dshssh-tag{display:inline-flex;align-items:center;height:20px;padding:0 7px;border-radius:99px;background:color-mix(in srgb,var(--dsw-alias-brand-primary,#4d6bfe) 9%,transparent);color:var(--dsw-alias-brand-primary,#4d6bfe);font-size:10.5px;line-height:1;white-space:nowrap}
.dshssh-subline{display:flex;align-items:center;gap:4px 12px;flex-wrap:wrap;font-size:12px;color:var(--dsw-alias-label-secondary,#6b6b6b);font-variant-numeric:tabular-nums;min-width:0}
.dshssh-mono{font-family:var(--ds-font-family-code,ui-monospace,SFMono-Regular,Menlo,monospace);font-size:12px;overflow-wrap:anywhere;white-space:pre-wrap}
.dshssh-note{font-size:12.5px;color:var(--dsw-alias-label-secondary,#6b6b6b);white-space:pre-wrap;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.dshssh-actions{display:flex;align-items:center;gap:8px;flex:none;flex-wrap:wrap;justify-content:flex-end}
.dshssh-actiongroup{display:inline-flex;align-items:center;gap:2px;flex-wrap:wrap;padding:2px;border:1px solid var(--dsw-alias-border-l1,#e6e6e6);border-radius:11px;background:var(--dsw-alias-bg-layer-2,#f2f3f5)}
.dshssh-actionbtn{display:inline-flex;align-items:center;gap:4px;height:26px;padding:0 8px;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary,#6b6b6b);font:inherit;font-size:11.5px;font-weight:500;cursor:pointer;white-space:nowrap;transition:background .15s ease,color .15s ease,box-shadow .15s ease}
.dshssh-actionbtn:hover:not(:disabled){background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-primary,#1a1a1a);box-shadow:0 1px 2px rgba(0,0,0,.06)}
.dshssh-actionbtn:disabled{opacity:.5;cursor:default}
.dshssh-actionbtn[data-tone="danger"]{color:var(--dsw-alias-state-error-primary,#e5484d)}
.dshssh-actionbtn[data-tone="danger"]:hover:not(:disabled){background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#e5484d) 9%,var(--dsw-alias-bg-layer-1,#fff));color:var(--dsw-alias-state-error-primary,#e5484d)}
.dshssh-testline{display:flex;align-items:flex-start;gap:6px;font-size:11.5px;line-height:1.5;color:var(--dsw-alias-label-secondary,#6b6b6b);overflow-wrap:anywhere}
.dshssh-testline[data-tone="success"]{color:var(--dsw-alias-state-success-primary,#2f8f46)}
.dshssh-testline[data-tone="error"]{color:var(--dsw-alias-state-error-primary,#e5484d)}
.dshssh-testline[data-tone="warn"]{color:var(--dsw-alias-state-warn-primary,#d97706)}
.dshssh-details{border-top:1px solid var(--dsw-alias-border-l1,#e6e6e6);padding:14px 16px 16px;display:flex;flex-direction:column;gap:14px}
.dshssh-details-section{display:flex;flex-direction:column;gap:7px;min-width:0}
.dshssh-details-title{font-size:11.5px;font-weight:600;letter-spacing:.02em;color:var(--dsw-alias-label-tertiary,#8a8a8a);text-transform:uppercase}
.dshssh-detail-grid{display:grid;grid-template-columns:minmax(120px,170px) minmax(0,1fr);gap:5px 14px;font-size:12px;align-items:start}
.dshssh-detail-key{color:var(--dsw-alias-label-tertiary,#8a8a8a)}
.dshssh-detail-val{color:var(--dsw-alias-label-primary,#1a1a1a);min-width:0;overflow-wrap:anywhere}
.dshssh-detail-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.dshssh-metaform{display:flex;flex-direction:column;gap:8px}
.dshssh-field{display:flex;flex-direction:column;gap:5px;min-width:0}
.dshssh-field-inline{flex-direction:row;align-items:center;justify-content:space-between;gap:12px}
.dshssh-label{font-size:12px;font-weight:500;color:var(--dsw-alias-label-secondary,#6b6b6b)}
.dshssh-input,.dshssh-textarea{width:100%;border:1px solid var(--dsw-alias-border-l1,#e2e2e2);border-radius:8px;background:var(--dsw-alias-bg-base,#fafafa);color:var(--dsw-alias-label-primary,#1a1a1a);font:inherit;font-size:12.5px;padding:7px 10px;outline:0;min-width:0}
.dshssh-input{height:34px}
.dshssh-textarea{resize:vertical;line-height:1.5;min-height:64px}
.dshssh-input:focus,.dshssh-textarea:focus{border-color:var(--dsw-alias-brand-primary,#4d6bfe)}
.dshssh-input::placeholder,.dshssh-textarea::placeholder{color:var(--dsw-alias-label-tertiary,#8a8a8a)}
.dshssh-field-inline .dshssh-input{width:120px;flex:none}
.dshssh-save-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.dshssh-saved{font-size:11.5px;color:var(--dsw-alias-state-success-primary,#2f8f46)}
.dshssh-empty{border:1px dashed var(--dsw-alias-border-l2,#d0d0d0);border-radius:14px;background:var(--dsw-alias-bg-layer-1,#fff);padding:40px 24px;display:flex;flex-direction:column;align-items:center;gap:8px;text-align:center}
.dshssh-empty-icon{color:var(--dsw-alias-label-tertiary,#8a8a8a);display:flex}
.dshssh-empty-title{font-size:14px;font-weight:600;color:var(--dsw-alias-label-primary,#1a1a1a)}
.dshssh-empty-body{font-size:12.5px;color:var(--dsw-alias-label-secondary,#6b6b6b);max-width:460px;overflow-wrap:anywhere}
.dshssh-empty-actions{display:flex;gap:8px;flex-wrap:wrap;justify-content:center;margin-top:4px}
.dshssh-footer{display:flex;align-items:center;gap:12px;flex-wrap:wrap;font-size:11.5px;color:var(--dsw-alias-label-tertiary,#8a8a8a);padding-top:2px}
.dshssh-errorline{color:var(--dsw-alias-state-error-primary,#e5484d)}
.dshssh-toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:900;display:flex;align-items:center;gap:10px;max-width:min(600px,calc(100vw - 32px));padding:10px 10px 10px 14px;border:1px solid var(--dsw-alias-border-l2,#d0d0d0);border-radius:11px;background:var(--dsw-alias-bg-overlay,#fff);color:var(--dsw-alias-label-primary,#1a1a1a);box-shadow:0 10px 32px rgba(0,0,0,.22);font-family:var(--dsw-font-family,-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif);font-size:12.5px;line-height:1.45}
.dshssh-toast[data-tone="success"]{border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary,#2f8f46) 45%,var(--dsw-alias-border-l1,#e6e6e6))}
.dshssh-toast[data-tone="error"]{border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary,#e5484d) 55%,var(--dsw-alias-border-l1,#e6e6e6))}
.dshssh-toast-dot{width:7px;height:7px;border-radius:50%;flex:none;background:var(--dsw-alias-label-tertiary,#8a8a8a)}
.dshssh-toast[data-tone="success"] .dshssh-toast-dot{background:var(--dsw-alias-state-success-primary,#2f8f46)}
.dshssh-toast[data-tone="error"] .dshssh-toast-dot{background:var(--dsw-alias-state-error-primary,#e5484d)}
.dshssh-toast-text{flex:1;min-width:0;overflow-wrap:anywhere}
.dshssh-toast-close{display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;padding:0;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-tertiary,#8a8a8a);cursor:pointer;flex:none}
.dshssh-toast-close:hover{background:var(--dsw-alias-bg-layer-2,#f0f1f3);color:var(--dsw-alias-label-primary,#1a1a1a)}
.dshssh-totpbar{position:sticky;top:8px;z-index:20;display:flex;align-items:center;flex-wrap:wrap;gap:8px;padding:8px 10px;border:1px solid var(--dsw-alias-border-l1,#e6e6e6);border-radius:14px;background:var(--dsw-alias-bg-layer-1,#fff);box-shadow:0 6px 20px rgba(0,0,0,.08)}
.dshssh-totpitem{display:inline-flex;align-items:center;gap:6px;min-width:0;height:30px;padding:0 4px 0 9px;border:1px solid var(--dsw-alias-border-l1,#e6e6e6);border-radius:999px;background:var(--dsw-alias-bg-layer-1,#fff)}
.dshssh-totpbadge{flex:none;padding:2px 4px;border-radius:4px;background:var(--dsw-alias-bg-layer-2,#f0f1f3);color:var(--dsw-alias-label-tertiary,#8a8a8a);font-size:9px;font-weight:700;line-height:1;letter-spacing:.06em}
.dshssh-totplabel{min-width:0;max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-primary,#1a1a1a);font-size:12px;font-weight:550}
.dshssh-totpcopy{display:inline-flex;align-items:center;gap:4px;flex:none;height:24px;padding:0 7px;border:0;border-radius:999px;background:transparent;color:var(--dsw-alias-brand-primary,#4d6bfe);font:inherit;font-size:11.5px;font-weight:550;cursor:pointer}
.dshssh-totpcopy:hover{background:color-mix(in srgb,var(--dsw-alias-brand-primary,#4d6bfe) 10%,transparent)}
.dshssh-totpremove{display:inline-flex;align-items:center;justify-content:center;flex:none;width:24px;height:24px;padding:0;border:0;border-radius:999px;background:transparent;color:var(--dsw-alias-label-tertiary,#8a8a8a);cursor:pointer}
.dshssh-totpremove:hover{background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#e5484d) 10%,transparent);color:var(--dsw-alias-state-error-primary,#e5484d)}
.dshssh-tabs{display:flex;align-items:center;gap:4px;flex-wrap:wrap;min-width:0;padding-bottom:8px;border-bottom:1px solid var(--dsw-alias-border-l1,#e6e6e6)}
.dshssh-tab{display:inline-flex;align-items:center;min-width:0;max-width:260px;border:1px solid transparent;border-radius:9px;background:transparent;color:var(--dsw-alias-label-secondary,#6b6b6b)}
.dshssh-tab:hover{background:var(--dsw-alias-bg-layer-2,#f0f1f3)}
.dshssh-tab[data-active="true"]{background:var(--dsw-alias-bg-layer-1,#fff);border-color:var(--dsw-alias-border-l1,#e6e6e6);color:var(--dsw-alias-label-primary,#1a1a1a)}
.dshssh-tabmain{display:inline-flex;align-items:center;gap:6px;height:32px;min-width:0;padding:0 4px 0 10px;border:0;background:transparent;color:inherit;font:inherit;font-size:12.5px;cursor:pointer}
.dshssh-tab-hosts{height:32px;padding:0 12px;border:1px solid transparent;border-radius:9px;background:transparent;color:var(--dsw-alias-label-secondary,#6b6b6b);font:inherit;font-size:12.5px;cursor:pointer;white-space:nowrap}
.dshssh-tab-hosts:hover{background:var(--dsw-alias-bg-layer-2,#f0f1f3);color:var(--dsw-alias-label-primary,#1a1a1a)}
.dshssh-tab-hosts[data-active="true"]{background:var(--dsw-alias-bg-layer-1,#fff);border-color:var(--dsw-alias-border-l1,#e6e6e6);color:var(--dsw-alias-label-primary,#1a1a1a)}
.dshssh-tab-hostcount{margin-left:5px;font-size:10.5px;color:var(--dsw-alias-label-tertiary,#8a8a8a);font-variant-numeric:tabular-nums}
.dshssh-tabdot{width:7px;height:7px;border-radius:50%;flex:none;background:var(--dsw-alias-state-success-primary,#2f8f46)}
.dshssh-tabdot[data-state="exited"],.dshssh-tabdot[data-state="closed"]{background:var(--dsw-alias-label-tertiary,#8a8a8a)}
.dshssh-tabdot[data-state="failed"]{background:var(--dsw-alias-state-error-primary,#e5484d)}
.dshssh-tablabel{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.dshssh-tabstate{font-size:10.5px;color:var(--dsw-alias-label-tertiary,#8a8a8a);white-space:nowrap}
.dshssh-tabclose{display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;margin-right:4px;padding:0;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-tertiary,#8a8a8a);cursor:pointer;flex:none}
.dshssh-tabclose:hover{background:var(--dsw-alias-bg-layer-2,#f0f1f3);color:var(--dsw-alias-label-primary,#1a1a1a)}
.dshssh-tab-add{display:inline-flex;align-items:center;justify-content:center;width:30px;height:32px;flex:none;border:1px dashed var(--dsw-alias-border-l2,#d0d0d0);border-radius:9px;background:transparent;color:var(--dsw-alias-label-tertiary,#8a8a8a);cursor:pointer;transition:background .15s ease,border-color .15s ease,color .15s ease}
.dshssh-tab-add:hover{background:var(--dsw-alias-bg-layer-2,#f0f1f3);border-color:var(--dsw-alias-brand-primary,#4d6bfe);color:var(--dsw-alias-brand-primary,#4d6bfe)}
.dshssh-menubackdrop{position:fixed;inset:0;z-index:1090}
.dshssh-menu{position:fixed;z-index:1100;min-width:196px;max-width:280px;padding:5px;display:flex;flex-direction:column;gap:1px;border:1px solid var(--dsw-alias-border-l2,#d0d0d0);border-radius:11px;background:var(--dsw-alias-bg-overlay,#fff);box-shadow:0 12px 34px rgba(0,0,0,.22);font-family:var(--dsw-font-family,-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif);font-size:12.5px}
.dshssh-menuitem{display:flex;align-items:center;width:100%;height:30px;padding:0 10px;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary,#6b6b6b);font:inherit;text-align:left;cursor:pointer;white-space:nowrap}
.dshssh-menuitem:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2,#f0f1f3);color:var(--dsw-alias-label-primary,#1a1a1a)}
.dshssh-menuitem:disabled{opacity:.4;cursor:default}
.dshssh-menuitem[data-tone="danger"]{color:var(--dsw-alias-state-error-primary,#e5484d)}
.dshssh-menuitem[data-tone="danger"]:hover:not(:disabled){background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#e5484d) 9%,var(--dsw-alias-bg-layer-1,#fff));color:var(--dsw-alias-state-error-primary,#e5484d)}
.dshssh-menusep{height:1px;margin:4px 6px;background:var(--dsw-alias-border-l1,#e6e6e6)}
.dshssh-termview{display:flex;flex-direction:column;gap:8px;min-width:0}
.dshssh-termhead{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.dshssh-termmeta{display:flex;align-items:center;gap:6px 12px;flex-wrap:wrap;min-width:0;font-size:12.5px}
.dshssh-termalias{font-weight:650;font-size:14px;color:var(--dsw-alias-label-primary,#1a1a1a);overflow-wrap:anywhere}
.dshssh-termsub{color:var(--dsw-alias-label-secondary,#6b6b6b)}
.dshssh-termstate{display:inline-flex;align-items:center;gap:5px;font-size:11.5px;white-space:nowrap;color:var(--dsw-alias-label-secondary,#6b6b6b)}
.dshssh-termstate::before{content:"";width:7px;height:7px;border-radius:50%;display:inline-block;background:var(--dsw-alias-state-success-primary,#2f8f46)}
.dshssh-termstate[data-state="exited"]::before,.dshssh-termstate[data-state="closed"]::before{background:var(--dsw-alias-label-tertiary,#8a8a8a)}
.dshssh-termstate[data-state="failed"]::before{background:var(--dsw-alias-state-error-primary,#e5484d)}
.dshssh-termactions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.dshssh-termhost{width:100%;height:clamp(360px,calc(100vh - 300px),820px);min-height:300px;overflow:hidden;border:1px solid var(--dsw-alias-border-l1,#e6e6e6);border-radius:12px;background:var(--dsw-alias-bg-base,#fafafa);color:var(--dsw-alias-label-primary,#1a1a1a)}
.dshssh-termhost .xterm{height:100%;padding:6px}
.dshssh-termfoot{font-size:11.5px;color:var(--dsw-alias-label-tertiary,#8a8a8a);overflow-wrap:anywhere}
.dshssh-termhint{font-size:11.5px;color:var(--dsw-alias-label-tertiary,#8a8a8a);overflow-wrap:anywhere}
.dshssh-spinner{width:12px;height:12px;border:2px solid currentColor;border-right-color:transparent;border-radius:50%;display:inline-block;flex:none;opacity:.75;animation:dshssh-spin .8s linear infinite}
.dshssh-spin{animation:dshssh-rotate .9s linear infinite}
@keyframes dshssh-spin{to{transform:rotate(360deg)}}
@keyframes dshssh-rotate{to{transform:rotate(360deg)}}
.dshssh-modalbackdrop{position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(0,0,0,.38)}
.dshssh-modal{width:min(560px,100%);max-height:min(82vh,760px);overflow:auto;border:1px solid var(--dsw-alias-border-l2,#d0d0d0);border-radius:16px;background:var(--dsw-alias-bg-overlay,#fff);color:var(--dsw-alias-label-primary,#1a1a1a);box-shadow:0 18px 50px rgba(0,0,0,.24);font-family:var(--dsw-font-family,-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif);font-size:14px;line-height:1.5}
.dshssh-modal *{box-sizing:border-box}
.dshssh-modal-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:16px 18px 0}
.dshssh-modal-title{margin:0;font-size:16px;font-weight:650;color:var(--dsw-alias-label-primary,#1a1a1a)}
.dshssh-modal-body{padding:14px 18px 18px}
.dshssh-form{display:flex;flex-direction:column;gap:12px}
.dshssh-form-actions{display:flex;align-items:center;justify-content:flex-end;gap:8px;flex-wrap:wrap}
.dshssh-hint{font-size:11.5px;color:var(--dsw-alias-label-tertiary,#8a8a8a)}
.dshssh-result{display:flex;flex-direction:column;gap:10px;margin-top:4px}
.dshssh-result-head{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;font-size:12px}
.dshssh-result-status[data-tone="success"]{color:var(--dsw-alias-state-success-primary,#2f8f46);font-weight:600}
.dshssh-result-status[data-tone="error"]{color:var(--dsw-alias-state-error-primary,#e5484d);font-weight:600}
.dshssh-result-status[data-tone="warn"]{color:var(--dsw-alias-state-warn-primary,#d97706);font-weight:600}
.dshssh-result-meta{color:var(--dsw-alias-label-tertiary,#8a8a8a);font-variant-numeric:tabular-nums}
.dshssh-output-block{display:flex;flex-direction:column;gap:4px;min-width:0}
.dshssh-output-label{font-size:10.5px;letter-spacing:.05em;text-transform:uppercase;color:var(--dsw-alias-label-tertiary,#8a8a8a)}
.dshssh-pre{max-height:260px;overflow:auto;margin:0;padding:10px 12px;border-radius:9px;border:1px solid var(--dsw-alias-border-l1,#e6e6e6);background:var(--dsw-alias-bg-base,#fafafa);color:var(--dsw-alias-label-primary,#1a1a1a);font-family:var(--ds-font-family-code,ui-monospace,SFMono-Regular,Menlo,monospace);font-size:11.5px;line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere}
.dshssh-error{font-size:12px;color:var(--dsw-alias-state-error-primary,#e5484d);overflow-wrap:anywhere}
.dshssh-confirm-message{font-size:13px;line-height:1.6;color:var(--dsw-alias-label-secondary,#6b6b6b);overflow-wrap:anywhere}
@container (max-width:760px){
  .dshssh-page{padding:18px 14px 40px;gap:12px}
  .dshssh-header{align-items:flex-start;flex-direction:column}
  .dshssh-headactions{width:100%}
  .dshssh-row{flex-wrap:wrap;padding-right:12px}
  .dshssh-actions{width:100%;justify-content:flex-start;padding-left:0}
  .dshssh-details{padding:14px}
  .dshssh-detail-grid{grid-template-columns:minmax(96px,130px) minmax(0,1fr)}
}
@media (prefers-reduced-motion: reduce){
  .dshssh-spinner,.dshssh-spin{animation:none}
}
`

    function installStyles() {
      let stopped = false
      const applyTo = (doc) => {
        if (!doc || !doc.head || !doc.getElementById) return
        const existing = doc.getElementById(STYLE_ID)
        if (existing) {
          if (existing.textContent !== CSS) existing.textContent = CSS
          return
        }
        const style = doc.createElement('style')
        style.id = STYLE_ID
        style.textContent = CSS
        doc.head.appendChild(style)
      }
      applyTo(document)
      const timer = setInterval(() => { if (!stopped) applyTo(document) }, 3000)
      return () => {
        stopped = true
        clearInterval(timer)
        const existing = document.getElementById(STYLE_ID)
        if (existing && existing.parentNode) existing.parentNode.removeChild(existing)
      }
    }

    /* ---------- data source ---------- */

    function normalizeData(payload) {
      const source = payload && typeof payload === 'object' ? payload : {}
      return {
        ...EMPTY_DATA,
        ...source,
        hosts: Array.isArray(source.hosts) ? source.hosts : [],
        warnings: Array.isArray(source.warnings) ? source.warnings : [],
        files: Array.isArray(source.files) ? source.files : [],
        connections: Array.isArray(source.connections) ? source.connections : [],
        totp: Array.isArray(source.totp) ? source.totp : [],
        config: source.config && typeof source.config === 'object' ? source.config : {},
      }
    }

    async function fetchSnapshot(force) {
      const response = await fetch(`${API}${force ? '?refresh=1' : ''}`, {
        credentials: 'same-origin',
        headers: { accept: 'application/json' },
      })
      let payload = null
      try {
        payload = await response.json()
      } catch {
        payload = null
      }
      if (!response.ok || !payload || payload.ok === false) {
        throw new Error(payload?.error || `HTTP ${response.status}`)
      }
      return payload
    }

    async function fetchTotpCodes() {
      const response = await fetch(`${API}?totp=1`, {
        credentials: 'same-origin',
        headers: { accept: 'application/json' },
      })
      let payload = null
      try {
        payload = await response.json()
      } catch {
        payload = null
      }
      if (!response.ok || !payload || payload.ok === false) {
        throw new Error(payload?.error || `HTTP ${response.status}`)
      }
      return Array.isArray(payload.totp) ? payload.totp : []
    }

    function cacheTotpEntries(entries, started = Date.now()) {
      const next = {}
      let soonest = Infinity
      for (const entry of entries) {
        const remaining = Number.isFinite(entry.remaining) ? entry.remaining : Number(entry.period)
        next[entry.id] = {
          ...entry,
          expiresAt: started + (Number.isFinite(remaining) ? remaining * 1000 : 0),
        }
        if (remaining > 0) soonest = Math.min(soonest, remaining)
      }
      return { next, soonest }
    }


    async function postOp(body, signal) {
      const response = await fetch(API, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(body),
        signal,
      })
      let payload = null
      try {
        payload = await response.json()
      } catch {
        payload = null
      }
      if (!response.ok || !payload || payload.ok === false) {
        throw new Error(payload?.error || `HTTP ${response.status}`)
      }
      return payload
    }

    function createSshSource() {
      let state = { status: 'idle', data: EMPTY_DATA, error: null }
      const listeners = new Set()
      let inflight = null
      let revision = 0

      function setState(patch) {
        state = { ...state, ...patch }
        for (const listener of [...listeners]) listener()
      }

      async function load(force = false) {
        if (inflight) return inflight
        const started = revision
        if (state.status === 'idle' || (force && state.status === 'error')) setState({ status: 'loading' })
        const task = fetchSnapshot(force === true)
          .then((payload) => {
            if (started === revision) {
              setState({ status: 'ready', data: normalizeData(payload), error: null })
            }
            return payload
          })
          .catch((error) => {
            if (started === revision) {
              setState({ status: state.status === 'ready' ? 'ready' : 'error', error: errorMessage(error) })
            }
            return null
          })
          .finally(() => { if (inflight === task) inflight = null })
        inflight = task
        return task
      }

      async function post(body, options = {}) {
        const payload = await postOp(body, options.signal)
        revision += 1
        if (payload && payload.snapshot) {
          setState({ status: 'ready', data: normalizeData(payload.snapshot), error: null })
        }
        return payload
      }

      return {
        getSnapshot: () => state,
        subscribe: (listener) => {
          listeners.add(listener)
          return () => listeners.delete(listener)
        },
        load,
        post,
      }
    }

    /* ---------- modal shell ---------- */

    function Modal({ title, closeLabel, onClose, dismissible = true, children }) {
      const ref = useRef(null)
      useEffect(() => {
        const previous = typeof document !== 'undefined' ? document.activeElement : null
        const focusables = () => Array.from(ref.current?.querySelectorAll(
          'a[href],button:not([disabled]),input:not([disabled]),textarea:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])',
        ) ?? [])
        const onKey = (event) => {
          if (event.key === 'Escape') {
            if (!dismissible) {
              event.stopPropagation()
              return
            }
            event.stopPropagation()
            onClose()
            return
          }
          if (event.key === 'Tab') {
            const items = focusables()
            if (items.length === 0) {
              event.preventDefault()
              return
            }
            const firstItem = items[0]
            const lastItem = items[items.length - 1]
            const active = document.activeElement
            if (event.shiftKey) {
              if (active === firstItem || !ref.current?.contains(active)) {
                event.preventDefault()
                lastItem.focus()
              }
            } else if (active === lastItem || !ref.current?.contains(active)) {
              event.preventDefault()
              firstItem.focus()
            }
          }
        }
        document.addEventListener('keydown', onKey)
        const first = ref.current?.querySelector('input,textarea,select')
          ?? ref.current?.querySelector('button')
        if (first && typeof first.focus === 'function') first.focus()
        return () => {
          document.removeEventListener('keydown', onKey)
          if (previous && typeof previous.focus === 'function') previous.focus()
        }
      }, [onClose, dismissible])
      return h('div', {
        className: 'dshssh-modalbackdrop',
        onMouseDown: (event) => {
          if (event.target === event.currentTarget && dismissible) onClose()
        },
      }, h('div', {
        className: 'dshssh-modal',
        role: 'dialog', 'aria-modal': 'true', 'aria-label': title, ref,
      },
      h('div', { className: 'dshssh-modal-head' },
        h('h2', { className: 'dshssh-modal-title' }, title),
        dismissible && h('button', {
          type: 'button', className: 'dshssh-iconbtn', onClick: onClose, 'aria-label': closeLabel ?? title,
        }, h(IconClose, { size: 16 }))),
      h('div', { className: 'dshssh-modal-body' }, children)))
    }

    /* ---------- dialogs ---------- */

    function ConfirmDialog({ title, message, confirmLabel, tone = 'default', t, onClose, onConfirm }) {
      return h(Modal, { title, closeLabel: t('action.close'), onClose },
        h('div', { className: 'dshssh-form' },
          h('div', { className: 'dshssh-confirm-message' }, message),
          h('div', { className: 'dshssh-form-actions' },
            h('button', { type: 'button', className: 'dshssh-btn', onClick: onClose }, t('action.cancel')),
            h('button', {
              type: 'button',
              className: `dshssh-btn ${tone === 'danger' ? 'dshssh-btn-danger' : 'dshssh-btn-primary'}`,
              onClick: onConfirm,
            }, confirmLabel ?? t('action.confirm')))))
    }

    function TotpDialog({ t, onClose, onSave }) {
      const [label, setLabel] = useState('')
      const [secret, setSecret] = useState('')
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState(null)

      const submit = async (event) => {
        event.preventDefault()
        if (busy) return
        if (!secret.trim()) {
          setError(t('totp.required'))
          return
        }
        setBusy(true)
        setError(null)
        try {
          await onSave({ label, secret })
        } catch (failure) {
          setError(friendlyError(t, failure))
          setBusy(false)
        }
      }

      return h(Modal, {
        title: t('totp.addTitle'), closeLabel: t('action.close'), onClose, dismissible: !busy,
      },
      h('form', { className: 'dshssh-form', onSubmit: submit },
        error && h('div', { className: 'dshssh-error', role: 'alert' }, error),
        h('label', { className: 'dshssh-field' },
          h('span', { className: 'dshssh-label' }, t('totp.name')),
          h('input', {
            className: 'dshssh-input', value: label, maxLength: 120,
            placeholder: t('totp.namePlaceholder'),
            onChange: (event) => setLabel(event.target.value),
          })),
        h('label', { className: 'dshssh-field' },
          h('span', { className: 'dshssh-label' }, t('totp.secret')),
          h('textarea', {
            className: 'dshssh-input dshssh-textarea', value: secret, rows: 3,
            placeholder: t('totp.secretPlaceholder'),
            spellCheck: false, autoCapitalize: 'off', autoCorrect: 'off',
            onChange: (event) => setSecret(event.target.value),
          })),
        h('div', { className: 'dshssh-hint' }, t('totp.hint')),
        h('div', { className: 'dshssh-form-actions' },
          h('button', { type: 'button', className: 'dshssh-btn', onClick: onClose, disabled: busy }, t('action.cancel')),
          h('button', { type: 'submit', className: 'dshssh-btn dshssh-btn-primary', disabled: busy }, t('action.save')))))
    }

    function AdhocDialog({ t, configFile, onClose, onSave, mode = 'add', initial }) {
      const [form, setForm] = useState(() => ({
        name: initial?.name ?? '',
        hostname: initial?.hostname ?? '',
        user: initial?.user ?? '',
        port: String(initial?.port ?? 22),
      }))
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState(null)
      const update = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }))
      const submit = async (connectAfter) => {
        const hostname = form.hostname.trim()
        if (!hostname) {
          setError(t('adhoc.required'))
          return
        }
        if (/[\s\u0000-\u001f]/u.test(hostname)) {
          setError(t('adhoc.invalidHostname'))
          return
        }
        if (mode === 'edit' && !form.name.trim()) {
          setError(t('edit.aliasRequired'))
          return
        }
        const alias = form.name.trim() || hostname
        if (/[\s\u0000-\u001f]/u.test(alias) || alias.startsWith('-') || /[*?[\]!@]/u.test(alias)) {
          setError(t('adhoc.invalidAlias'))
          return
        }
        const user = form.user.trim()
        if (user && /[\s\u0000-\u001f]/u.test(user)) {
          setError(t('adhoc.invalidUser'))
          return
        }
        const port = form.port.trim() === '' ? 22 : Number(form.port)
        if (!Number.isInteger(port) || port < 1 || port > 65535) {
          setError(t('adhoc.invalidPort'))
          return
        }
        if (busy) return
        setBusy(true)
        setError(null)
        try {
          await onSave({ ...form }, connectAfter)
        } catch (failure) {
          setError(friendlyError(t, failure))
          setBusy(false)
        }
      }
      const title = mode === 'copy' ? t('copy.title') : mode === 'edit' ? t('edit.title') : t('adhoc.title')
      const hint = mode === 'copy'
        ? t('copy.hint', { configFile: configFile || '~/.ssh/config' })
        : mode === 'edit'
          ? t('edit.hint', { configFile: configFile || '~/.ssh/config' })
          : t('adhoc.hint', { configFile: configFile || '~/.ssh/config' })
      const saveLabel = mode === 'add' ? t('adhoc.save') : t('action.save')
      return h(Modal, { title, closeLabel: t('action.close'), onClose },
        h('form', {
          className: 'dshssh-form',
          onSubmit: (event) => { event.preventDefault(); void submit(true) },
        },
        h('div', { className: 'dshssh-hint' }, hint),
        h('label', { className: 'dshssh-field' },
          h('span', { className: 'dshssh-label' }, mode === 'edit' ? t('edit.nameLabel') : t('adhoc.name')),
          h('input', {
            className: 'dshssh-input', value: form.name, onChange: update('name'),
            placeholder: t('adhoc.namePlaceholder'), autoComplete: 'off',
          })),
        h('label', { className: 'dshssh-field' },
          h('span', { className: 'dshssh-label' }, t('adhoc.hostname')),
          h('input', {
            className: 'dshssh-input', value: form.hostname, onChange: update('hostname'),
            placeholder: t('adhoc.hostnamePlaceholder'), required: true, autoComplete: 'off', spellCheck: false,
          })),
        h('label', { className: 'dshssh-field' },
          h('span', { className: 'dshssh-label' }, t('adhoc.user')),
          h('input', {
            className: 'dshssh-input', value: form.user, onChange: update('user'),
            placeholder: t('adhoc.userPlaceholder'), autoComplete: 'off', spellCheck: false,
          })),
        h('label', { className: 'dshssh-field dshssh-field-inline' },
          h('span', { className: 'dshssh-label' }, t('adhoc.port')),
          h('input', {
            className: 'dshssh-input', type: 'number', min: 1, max: 65535,
            value: form.port, onChange: update('port'), inputMode: 'numeric',
          })),
        error && h('div', { className: 'dshssh-error', role: 'alert' }, error),
        h('div', { className: 'dshssh-form-actions' },
          h('button', { type: 'button', className: 'dshssh-btn', onClick: onClose }, t('action.cancel')),
          h('button', {
            type: 'button', className: 'dshssh-btn', disabled: busy,
            onClick: () => void submit(false),
          }, saveLabel),
          h('button', {
            type: 'submit', className: 'dshssh-btn dshssh-btn-primary', disabled: busy,
          }, busy ? t('host.connecting') : t('adhoc.saveConnect')))))
    }

    function ExecDialog({ host, t, onClose, onRun }) {
      const [command, setCommand] = useState('')
      const [timeoutSec, setTimeoutSec] = useState('30')
      const [busy, setBusy] = useState(false)
      const [cancelling, setCancelling] = useState(false)
      const [error, setError] = useState(null)
      const [result, setResult] = useState(null)
      const abortRef = useRef(null)
      useEffect(() => () => { abortRef.current?.abort() }, [])
      const run = async (event) => {
        event.preventDefault()
        if (!command.trim()) {
          setError(t('exec.required'))
          return
        }
        if (busy) return
        const controller = new AbortController()
        const startedAt = Date.now()
        abortRef.current = controller
        setBusy(true)
        setCancelling(false)
        setError(null)
        setResult(null)
        try {
          const value = await onRun(command, Number(timeoutSec) || 30, controller.signal)
          setResult(value)
        } catch (failure) {
          if (controller.signal.aborted) {
            setResult({
              ok: false, cancelled: true, durationMs: Date.now() - startedAt,
              exitCode: null, signal: null, timedOut: false, stdout: '', stderr: '',
              truncated: false, spawnError: null,
            })
          } else {
            setError(errorMessage(failure))
          }
        } finally {
          if (abortRef.current === controller) abortRef.current = null
          setBusy(false)
          setCancelling(false)
        }
      }
      const cancel = () => {
        if (!busy) {
          onClose()
          return
        }
        if (cancelling) return
        setCancelling(true)
        abortRef.current?.abort()
      }
      const tone = result?.cancelled ? 'warn' : result?.ok ? 'success' : result?.timedOut ? 'warn' : 'error'
      const status = result?.cancelled ? t('exec.cancelled')
        : result?.timedOut ? t('exec.timedOut')
          : result?.ok ? t('exec.ok')
            : t('exec.failed', { code: result?.exitCode ?? '?' })
      return h(Modal, {
        title: t('exec.title', { alias: host.alias }), closeLabel: t('action.close'), onClose, dismissible: !busy,
      },
        h('form', { className: 'dshssh-form', onSubmit: run },
          h('label', { className: 'dshssh-field' },
            h('span', { className: 'dshssh-label' }, t('exec.command')),
            h('textarea', {
              className: 'dshssh-textarea', value: command, rows: 4, spellCheck: false,
              disabled: busy,
              placeholder: t('exec.commandPlaceholder'),
              onChange: (event) => setCommand(event.target.value),
            })),
          h('label', { className: 'dshssh-field dshssh-field-inline' },
            h('span', { className: 'dshssh-label' }, t('exec.timeout')),
            h('input', {
              className: 'dshssh-input', type: 'number', min: 1, max: 300,
              disabled: busy,
              value: timeoutSec, onChange: (event) => setTimeoutSec(event.target.value),
            })),
          h('div', { className: 'dshssh-hint dshssh-mono' }, host.command),
          error && h('div', { className: 'dshssh-error', role: 'alert' }, error),
          h('div', { className: 'dshssh-form-actions' },
            h('button', {
              type: 'button', className: 'dshssh-btn', onClick: cancel, disabled: cancelling,
            }, busy ? (cancelling ? t('exec.cancelling') : t('exec.cancel')) : t('action.close')),
            h('button', {
              type: 'submit', className: 'dshssh-btn dshssh-btn-primary', disabled: busy,
            }, busy ? h(React.Fragment, null, h(Spinner), t('exec.running')) : t('exec.run'))),
          result && h('div', { className: 'dshssh-result' },
            h('div', { className: 'dshssh-result-head' },
              h('span', { className: 'dshssh-result-status', 'data-tone': tone }, status),
              h('span', { className: 'dshssh-result-meta' }, t('exec.duration', { ms: result.durationMs }))),
            result.stdout && h('div', { className: 'dshssh-output-block' },
              h('div', { className: 'dshssh-output-label' }, 'stdout'),
              h('pre', { className: 'dshssh-pre' }, result.stdout)),
            result.stderr && h('div', { className: 'dshssh-output-block' },
              h('div', { className: 'dshssh-output-label' }, 'stderr'),
              h('pre', { className: 'dshssh-pre' }, result.stderr)),
            result.truncated && h('div', { className: 'dshssh-hint' }, t('exec.truncated')),
            result.spawnError && h('div', { className: 'dshssh-error' }, result.spawnError),
            !result.cancelled && !result.stdout && !result.stderr && !result.spawnError
              && h('div', { className: 'dshssh-hint' }, t('exec.emptyOutput')))))
    }

    /* ---------- host details ---------- */

    function testMessage(t, state) {
      if (!state) return null
      if (state.status === 'running') return { tone: 'neutral', text: t('test.running'), spinner: true }
      if (state.status === 'error') return { tone: 'error', text: t('test.failed', { detail: state.error }) }
      const result = state.result ?? {}
      if (result.reachable) return { tone: 'success', text: t('test.reachable', { ms: result.durationMs }) }
      if (result.timedOut) return { tone: 'warn', text: t('test.timedOut', { ms: result.durationMs }) }
      const detail = (result.stderr || '').trim().split('\n').filter(Boolean).pop()
        || result.spawnError
        || t('test.exit', { code: result.exitCode ?? '?' })
      if (/(permission denied|publickey|password|authentication|host key verification failed)/i.test(detail)) {
        return { tone: 'warn', text: t('test.authRequired', { detail: detail.slice(0, 220) }) }
      }
      return { tone: 'error', text: t('test.failed', { detail: detail.slice(0, 220) }) }
    }

    function HostDetails({ host, t, testState, onSavePref, onTest, onRun, onCopy, onRemove }) {
      const [note, setNote] = useState(host.note || '')
      const [tags, setTags] = useState((host.tags ?? []).join(', '))
      const [saving, setSaving] = useState(false)
      const [saved, setSaved] = useState(false)
      useEffect(() => {
        if (!saved) return undefined
        const timer = setTimeout(() => setSaved(false), 2000)
        return () => clearTimeout(timer)
      }, [saved])
      const save = async () => {
        if (saving) return
        setSaving(true)
        try {
          const pref = await onSavePref(host.key, {
            note,
            tags: tags.split(',').map((item) => item.trim()).filter(Boolean),
          })
          if (pref) {
            setNote(pref.note ?? '')
            setTags((pref.tags ?? []).join(', '))
          }
          setSaved(true)
        } catch {
          /* The panel reports the failure in its notice line. */
        } finally {
          setSaving(false)
        }
      }
      const optionRows = []
      for (const option of host.options ?? []) {
        if (Array.isArray(option.values) && option.values.length > 1) {
          for (const value of option.values) optionRows.push([option.label, value])
        } else {
          optionRows.push([option.label, option.value])
        }
      }
      const test = testMessage(t, testState)
      return h('div', { className: 'dshssh-details' },
        h('div', { className: 'dshssh-detail-actions' },
          h('button', { type: 'button', className: 'dshssh-btn dshssh-btn-sm', onClick: () => onTest(host) }, t('host.testConnection')),
          h('button', { type: 'button', className: 'dshssh-btn dshssh-btn-sm', onClick: () => onRun(host) }, h(IconPlay, { size: 13 }), t('host.runCommand')),
          h('button', { type: 'button', className: 'dshssh-btn dshssh-btn-sm', onClick: () => onCopy(host) }, h(IconCopy, { size: 13 }), t('action.copyCommand')),
          h('button', {
            type: 'button', className: 'dshssh-btn dshssh-btn-sm dshssh-btn-danger',
            'aria-label': t('host.removeLabel', { alias: host.alias }),
            onClick: () => onRemove(host),
          }, t('host.remove'))),
        test && h('div', {
          className: 'dshssh-testline', 'data-tone': test.tone === 'neutral' ? undefined : test.tone, role: 'status',
        }, test.spinner ? h(Spinner) : null, test.text),
        h('div', { className: 'dshssh-hint' }, t('test.hint')),
        h('div', { className: 'dshssh-details-section' },
          h('div', { className: 'dshssh-details-title' }, t('host.command')),
          h('div', { className: 'dshssh-mono' }, host.command)),
        host.source === 'config' && h('div', { className: 'dshssh-details-section' },
          h('div', { className: 'dshssh-details-title' }, t('host.source')),
          h('div', { className: 'dshssh-mono' }, `${host.configFile}:${host.configLine}`)),
        h('div', { className: 'dshssh-details-section' },
          h('div', { className: 'dshssh-details-title' }, t('host.options')),
          optionRows.length === 0
            ? h('div', { className: 'dshssh-hint' }, t('host.noOptions'))
            : h('div', { className: 'dshssh-detail-grid' },
              optionRows.flatMap(([label, value], index) => [
                h('div', { className: 'dshssh-detail-key dshssh-mono', key: `k-${index}` }, label),
                h('div', { className: 'dshssh-detail-val dshssh-mono', key: `v-${index}` }, String(value)),
              ]))),
        h('div', { className: 'dshssh-details-section' },
          h('div', { className: 'dshssh-details-title' }, t('host.noteLabel')),
          h('div', { className: 'dshssh-metaform' },
            h('label', { className: 'dshssh-field' },
              h('span', { className: 'dshssh-label' }, t('host.note')),
              h('textarea', {
                className: 'dshssh-textarea', rows: 3, value: note,
                placeholder: t('host.notePlaceholder'),
                onChange: (event) => setNote(event.target.value),
              })),
            h('label', { className: 'dshssh-field' },
              h('span', { className: 'dshssh-label' }, t('host.tags')),
              h('input', {
                className: 'dshssh-input', value: tags, placeholder: t('host.tagsPlaceholder'),
                onChange: (event) => setTags(event.target.value),
              })),
            h('div', { className: 'dshssh-save-row' },
              h('button', {
                type: 'button', className: 'dshssh-btn dshssh-btn-sm', disabled: saving,
                onClick: () => void save(),
              }, saving ? h(React.Fragment, null, h(Spinner), t('action.save')) : t('host.saveMeta')),
              saved && h('span', { className: 'dshssh-saved', role: 'status' }, t('host.saved'))))))
    }

    function HostRow({
      host, t, connecting, connectingAny, existingConnection,
      connectionCount,
      onConnect, onCloseAll, onDuplicate, onEdit, onRemove,
    }) {
      const title = host.alias
      return h('div', {
        className: 'dshssh-item',
        id: `dshssh-row-${encodeURIComponent(host.key)}`,
      },
        h('div', { className: 'dshssh-row' },
          h('div', { className: 'dshssh-itemmain' },
            h('div', { className: 'dshssh-titleline' },
              h('span', { className: 'dshssh-aliasbtn', title }, host.alias),
              host.source === 'adhoc' && h('span', { className: 'dshssh-pill' }, t('badge.manual')),
              host.proxyJump && h('span', { className: 'dshssh-pill' }, t('badge.jump', { jump: host.proxyJump })),
              existingConnection && h('span', {
                className: 'dshssh-pill', 'data-state': existingConnection.state,
              }, connectionStateText(t, existingConnection.state)),
              ...(host.tags ?? []).map((tag) => h('span', { className: 'dshssh-tag', key: tag }, tag))),
            h('div', { className: 'dshssh-subline' },
              h('span', { className: 'dshssh-mono' }, `${host.hostname}${host.port && host.port !== 22 ? `:${host.port}` : ''}`),
              h('span', null, host.user || t('host.defaultUser')),
              host.lastConnectedAt && h('span', null, t('host.lastConnected', { time: formatDateTime(host.lastConnectedAt) }))),
            host.note && h('div', { className: 'dshssh-note' }, host.note)),
          h('div', { className: 'dshssh-actions' },
            h('button', {
              type: 'button', className: 'dshssh-btn dshssh-btn-sm dshssh-btn-primary',
              disabled: connecting || connectingAny, onClick: () => onConnect(host),
            }, connecting ? h(React.Fragment, null, h(Spinner), t('host.connecting'))
              : h(React.Fragment, null, h(IconPlay, { size: 12 }),
                t(connectionCount > 0 ? 'host.open' : 'host.connect'))),
            connectionCount > 0 && h('button', {
              type: 'button', className: 'dshssh-btn dshssh-btn-sm dshssh-btn-ghost',
              'aria-label': t('host.closeAllLabel', { alias: host.alias, count: connectionCount }),
              title: t('host.closeAllLabel', { alias: host.alias, count: connectionCount }),
              onClick: () => onCloseAll(host),
            }, h(IconPower, { size: 13 }), t('host.closeConnection')),
            h('div', { className: 'dshssh-actiongroup' },
              h('button', {
                type: 'button', className: 'dshssh-actionbtn',
                'aria-label': t('host.duplicateLabel', { alias: host.alias }),
                onClick: () => onDuplicate(host),
              }, h(IconCopy), t('host.duplicate')),
              host.source !== 'adhoc' && h('button', {
                type: 'button', className: 'dshssh-actionbtn',
                'aria-label': t('host.editLabel', { alias: host.alias }),
                onClick: () => onEdit(host),
              }, h(IconEdit), t('host.edit')),
              h('button', {
                type: 'button', className: 'dshssh-actionbtn', 'data-tone': 'danger',
                'aria-label': t('host.removeLabel', { alias: host.alias }),
                onClick: () => onRemove(host),
              }, h(IconTrash), t('host.remove'))))))
    }

    /* ---------- main panel ---------- */

    const TAB_STORAGE_KEY = 'dsh-ssh.active-tab'
    const TERMINAL_FONT_STACK = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace'

    function readStoredTab() {
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          return window.localStorage.getItem(TAB_STORAGE_KEY) || 'hosts'
        }
      } catch { /* Storage is optional. */ }
      return 'hosts'
    }

    function storeTab(value) {
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem(TAB_STORAGE_KEY, value)
        }
      } catch { /* Storage is optional. */ }
    }

    function copyHostAlias(alias, hosts) {
      const used = new Set(hosts.map((host) => String(host.alias).toLowerCase()))
      let candidate = `${alias}-copy`
      let index = 2
      while (used.has(candidate.toLowerCase())) {
        candidate = `${alias}-copy${index}`
        index += 1
      }
      return candidate
    }

    function terminalFontFamily(theme) {
      const family = theme?.fontFamilies?.terminal
      return typeof family === 'string' && family.trim() ? `${family}, ${TERMINAL_FONT_STACK}` : TERMINAL_FONT_STACK
    }

    function terminalFontSize(theme) {
      const size = theme?.fontSizes?.terminal
      return Number.isFinite(size) ? size : 13
    }

    function normalizeClipboardText(text) {
      return String(text)
        .replace(/\r\n?/g, '\n')
        .replace(/[\u2028\u2029]/g, '\n')
    }

    function splitTerminalInput(data) {
      const chunks = []
      for (let offset = 0; offset < data.length; offset += 100000) {
        chunks.push(data.slice(offset, offset + 100000))
      }
      return chunks.length > 0 ? chunks : ['']
    }

    function readXtermTheme(element) {
      const style = getComputedStyle(element)
      const background = style.backgroundColor && style.backgroundColor !== 'rgba(0, 0, 0, 0)'
        ? style.backgroundColor : '#ffffff'
      const foreground = style.color || '#1a1a1a'
      return {
        background,
        foreground,
        cursor: foreground,
        cursorAccent: background,
        selectionBackground: foreground,
        selectionForeground: background,
        selectionInactiveBackground: foreground,
      }
    }

    function connectionStateText(t, state) {
      if (state === 'running') return t('connection.running')
      if (state === 'failed') return t('connection.failed')
      if (state === 'closed') return t('connection.closed')
      return t('connection.exited')
    }

    function ConnectionTerminal({ connection, t, apiPost, theme, onClose, onReconnect, onRefresh }) {
      const hostRef = useRef(null)
      const termRef = useRef(null)
      const fitRef = useRef(null)
      const [status, setStatus] = useState(connection.state)
      const [exitInfo, setExitInfo] = useState({ exitCode: connection.exitCode, signal: connection.signal })
      const [error, setError] = useState(null)
      const [truncated, setTruncated] = useState(false)
      const [pasteHint, setPasteHint] = useState(false)

      useEffect(() => {
        setStatus(connection.state)
        setExitInfo({ exitCode: connection.exitCode, signal: connection.signal })
      }, [connection.state, connection.exitCode, connection.signal])

      useEffect(() => {
        if (!pasteHint) return undefined
        const timer = setTimeout(() => setPasteHint(false), 12000)
        return () => clearTimeout(timer)
      }, [pasteHint])

      useEffect(() => {
        const host = hostRef.current
        if (!host) return undefined
        const term = new Terminal({
          minimumContrastRatio: 4.5,
          cursorBlink: true,
          fontSize: terminalFontSize(theme),
          fontFamily: terminalFontFamily(theme),
          scrollback: 5000,
          theme: readXtermTheme(host),
        })
        const fit = new FitAddon()
        term.loadAddon(fit)
        term.open(host)
        term.textarea?.setAttribute('aria-label', t('terminal.label', { alias: connection.alias }))
        termRef.current = term
        const controller = new AbortController()
        let pendingInput = ''
        let inputTimer = null
        let inputQueue = Promise.resolve()
        let resizeTimer = null
        let lastCols = connection.cols
        let lastRows = connection.rows
        let ended = false

        const enqueueInput = (data) => {
          if (!data) return
          const chunks = splitTerminalInput(data)
          inputQueue = inputQueue.then(async () => {
            for (const chunk of chunks) {
              try {
                await apiPost({ op: 'connection.write', id: connection.id, data: chunk })
              } catch (failure) {
                if (!controller.signal.aborted) setError(errorMessage(failure))
                break
              }
            }
          })
        }
        const flushInput = () => {
          if (!pendingInput) return
          const data = pendingInput
          pendingInput = ''
          enqueueInput(data)
        }
        const input = term.onData((data) => {
          pendingInput += data
          if (inputTimer === null) {
            inputTimer = setTimeout(() => {
              inputTimer = null
              flushInput()
            }, 8)
          }
        })
        const notePasteMode = (text) => {
          if (!text.includes('\n')) return
          let bracketed = false
          try { bracketed = term.modes?.bracketedPasteMode === true } catch { bracketed = false }
          if (!bracketed) setPasteHint(true)
        }
        const observePaste = (event) => {
          const text = event.clipboardData?.getData('text/plain')
          if (typeof text === 'string') notePasteMode(normalizeClipboardText(text))
        }
        host.addEventListener('paste', observePaste, true)
        const copySelection = () => {
          const selection = term.getSelection()
          if (!selection) return
          let copied = false
          if (typeof document !== 'undefined') {
            const area = document.createElement('textarea')
            area.value = selection
            area.setAttribute('readonly', '')
            area.style.position = 'fixed'
            area.style.opacity = '0'
            area.style.pointerEvents = 'none'
            const previous = document.activeElement
            document.body.appendChild(area)
            area.select()
            try {
              copied = typeof document.execCommand === 'function' ? document.execCommand('copy') : false
            } catch {
              copied = false
            }
            if (area.parentNode) area.parentNode.removeChild(area)
            try {
              if (previous && typeof previous.focus === 'function') previous.focus()
              else term.focus()
            } catch {
              /* Focus restoration is best-effort. */
            }
          }
          if (!copied) void copyText(selection).catch(() => setError(t('action.copyFailed')))
        }
        term.attachCustomKeyEventHandler((event) => {
          if (event.type !== 'keydown') return true
          const key = String(event.key || '').toLowerCase()
          const code = event.code || ''
          const modifier = event.ctrlKey || event.metaKey
          if (modifier && !event.altKey && (code === 'KeyV' || key === 'v')) {
            return false
          }
          if (modifier && !event.altKey && (code === 'KeyC' || key === 'c')) {
            if (event.shiftKey || event.metaKey || term.hasSelection()) {
              event.preventDefault()
              copySelection()
              return false
            }
            return true
          }
          if (event.ctrlKey && !event.shiftKey && (code === 'Insert' || key === 'insert')) {
            event.preventDefault()
            copySelection()
            return false
          }
          if (event.shiftKey && !event.ctrlKey && (code === 'Insert' || key === 'insert')) {
            return false
          }
          return true
        })
        const fitNow = () => {
          if (!host.isConnected || host.clientWidth === 0 || host.clientHeight === 0) return
          const dimensions = fit.proposeDimensions()
          if (!dimensions || !Number.isFinite(dimensions.cols) || !Number.isFinite(dimensions.rows)) return
          const cols = Math.max(2, Math.min(500, Math.floor(dimensions.cols)))
          const rows = Math.max(1, Math.min(200, Math.floor(dimensions.rows)))
          if (cols === term.cols && rows === term.rows) return
          term.resize(cols, rows)
          if (cols !== lastCols || rows !== lastRows) {
            lastCols = cols
            lastRows = rows
            if (resizeTimer !== null) clearTimeout(resizeTimer)
            resizeTimer = setTimeout(() => {
              resizeTimer = null
              void apiPost({ op: 'connection.resize', id: connection.id, cols, rows }).catch(() => {})
            }, 100)
          }
        }
        fitRef.current = fitNow
        const observer = new ResizeObserver(() => fitNow())
        observer.observe(host)
        requestAnimationFrame(() => { fitNow(); term.focus() })

        const runStream = async () => {
          while (!controller.signal.aborted) {
            let reader
            try {
              const response = await fetch(`${API}?stream=${encodeURIComponent(connection.id)}`, {
                credentials: 'same-origin',
                headers: { accept: 'application/x-ndjson' },
                signal: controller.signal,
              })
              if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`)
              reader = response.body.getReader()
              const decoder = new TextDecoder()
              let buffer = ''
              let stop = false
              while (!stop) {
                const { value, done } = await reader.read()
                if (done) break
                buffer += decoder.decode(value, { stream: true })
                let index
                while ((index = buffer.indexOf('\n')) >= 0) {
                  const line = buffer.slice(0, index)
                  buffer = buffer.slice(index + 1)
                  if (!line) continue
                  let event
                  try { event = JSON.parse(line) } catch { continue }
                  if (event.type === 'snapshot') {
                    term.reset()
                    if (event.data) term.write(event.data)
                    setTruncated(event.truncated === true)
                    if (event.info?.state) setStatus(event.info.state)
                    setExitInfo({
                      exitCode: event.info?.exitCode ?? null,
                      signal: event.info?.signal ?? null,
                    })
                    setError(event.info?.error || null)
                    if (event.info?.state && event.info.state !== 'running') {
                      ended = true
                      stop = true
                    }
                  } else if (event.type === 'output') {
                    term.write(event.data)
                  } else if (event.type === 'exit') {
                    setStatus(event.state || 'exited')
                    setExitInfo({ exitCode: event.exitCode ?? null, signal: event.signal ?? null })
                    if (event.error) setError(event.error)
                    onRefresh?.()
                    ended = true
                    stop = true
                  } else if (event.type === 'closed') {
                    setStatus('closed')
                    onRefresh?.()
                    ended = true
                    stop = true
                  } else if (event.type === 'overflow') {
                    setError(t('connection.streamOverflow'))
                    stop = true
                  }
                }
              }
              if (stop) await reader.cancel().catch(() => {})
              if (ended || controller.signal.aborted) break
            } catch (failure) {
              if (controller.signal.aborted) break
              if (failure && failure.name === 'AbortError') break
              setError(errorMessage(failure))
              try { await reader?.cancel() } catch { /* Ignore cancellation errors. */ }
            }
            if (ended || controller.signal.aborted) break
            await new Promise((resolve) => setTimeout(resolve, 1000))
          }
        }
        void runStream()
        return () => {
          controller.abort()
          observer.disconnect()
          host.removeEventListener('paste', observePaste, true)
          input.dispose()
          if (inputTimer !== null) {
            clearTimeout(inputTimer)
            inputTimer = null
          }
          if (resizeTimer !== null) clearTimeout(resizeTimer)
          if (pendingInput) {
            const data = pendingInput
            pendingInput = ''
            enqueueInput(data)
          }
          term.dispose()
          termRef.current = null
          fitRef.current = null
        }
      }, [connection.id, apiPost, t, onRefresh])

      useEffect(() => {
        const term = termRef.current
        const host = hostRef.current
        if (!term || !host) return
        term.options.theme = readXtermTheme(host)
        term.options.fontFamily = terminalFontFamily(theme)
        term.options.fontSize = terminalFontSize(theme)
        requestAnimationFrame(() => { fitRef.current?.() })
      }, [theme])

      const detail = status === 'running' ? null
        : exitInfo.exitCode !== null && exitInfo.exitCode !== undefined
          ? t('connection.exitCode', { code: exitInfo.exitCode })
          : exitInfo.signal ? t('connection.signal', { signal: exitInfo.signal }) : null
      const canReconnect = status !== 'running' && status !== 'closed'

      return h('div', { className: 'dshssh-termview' },
        h('div', { className: 'dshssh-termhead' },
          h('div', { className: 'dshssh-termmeta' },
            h('span', { className: 'dshssh-termalias' }, connection.alias),
            h('span', { className: 'dshssh-termsub dshssh-mono' },
              `${connection.user || 'ssh'}@${connection.hostname}${connection.port && connection.port !== 22 ? `:${connection.port}` : ''}`),
            h('span', { className: 'dshssh-termstate', 'data-state': status }, connectionStateText(t, status))),
          h('div', { className: 'dshssh-termactions' },
            canReconnect && h('button', {
              type: 'button', className: 'dshssh-btn dshssh-btn-sm dshssh-btn-primary',
              onClick: () => onReconnect(connection),
            }, t('connection.reconnect')),
            h('button', {
              type: 'button', className: 'dshssh-btn dshssh-btn-sm dshssh-btn-ghost',
              onClick: () => onClose(connection),
            }, t('connection.closeCurrent')))),
        error && h('div', { className: 'dshssh-error', role: 'alert' }, error),
        truncated && h('div', { className: 'dshssh-termhint' }, t('connection.outputTruncated')),
        pasteHint && h('div', { className: 'dshssh-termhint', role: 'status' }, t('connection.pasteHint')),
        h('div', {
          className: 'dshssh-termhost',
          ref: hostRef,
          role: 'region',
          'aria-label': t('terminal.label', { alias: connection.alias }),
        }),
        detail && h('div', { className: 'dshssh-termfoot' }, detail),
        canReconnect && h('div', { className: 'dshssh-termhint' }, t('connection.exitedHint')))
    }

    /* ---------- main panel ---------- */

    function Panel({ source, t, useTheme }) {
      const snapshot = useSyncExternalStore(source.subscribe, source.getSnapshot, source.getSnapshot)
      const data = snapshot.data
      const totpEntries = data.totp ?? []
      const totpIds = totpEntries.map((entry) => entry.id).join(',')
      const [query, setQuery] = useState('')
      const [connectingKey, setConnectingKey] = useState(null)
      const [modal, setModal] = useState(null)
      const [refreshing, setRefreshing] = useState(false)
      const [notice, setNotice] = useState(null)
      const [scrollTarget, setScrollTarget] = useState(null)
      const [selectedTab, setSelectedTab] = useState(() => readStoredTab())
      const [confirmState, setConfirmState] = useState(null)
      const [connectionMenu, setConnectionMenu] = useState(null)
      const [totpCodes, setTotpCodes] = useState({})
      const rootRef = useRef(null)
      const confirmResolve = useRef(null)

      const themeHook = typeof useTheme === 'function' ? useTheme : null
      const theme = themeHook ? themeHook((value) => value) : undefined

      useEffect(() => {
        void source.load(false)
        const timer = setInterval(() => {
          if (typeof document === 'undefined' || document.visibilityState !== 'hidden') void source.load(false)
        }, 15000)
        const onFocus = () => { void source.load(false) }
        const onVisible = () => {
          if (typeof document !== 'undefined' && document.visibilityState === 'visible') void source.load(false)
        }
        if (typeof window !== 'undefined') window.addEventListener('focus', onFocus)
        if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisible)
        return () => {
          clearInterval(timer)
          if (typeof window !== 'undefined') window.removeEventListener('focus', onFocus)
          if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisible)
        }
      }, [source])

      useEffect(() => {
        storeTab(selectedTab)
      }, [selectedTab])

      useEffect(() => {
        if (snapshot.status !== 'ready') return
        if (selectedTab === 'hosts') return
        if (!data.connections.some((connection) => connection.id === selectedTab)) {
          setSelectedTab('hosts')
        }
      }, [selectedTab, data.connections, snapshot.status])

      useEffect(() => {
        if (!notice || notice.tone === 'error') return undefined
        const timer = setTimeout(() => setNotice(null), 5000)
        return () => clearTimeout(timer)
      }, [notice])

      useEffect(() => {
        const root = rootRef.current
        if (!root) return undefined
        if (modal || confirmState) root.setAttribute('inert', '')
        else root.removeAttribute('inert')
        return () => { root.removeAttribute('inert') }
      }, [modal, confirmState])

      useEffect(() => {
        if (!connectionMenu) return undefined
        const onKey = (event) => {
          if (event.key === 'Escape') setConnectionMenu(null)
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [connectionMenu])

      useEffect(() => {
        if (!connectionMenu) return
        if (!data.connections.some((connection) => connection.id === connectionMenu.connectionId)) {
          setConnectionMenu(null)
        }
      }, [connectionMenu, data.connections])

      useEffect(() => {
        if (!totpIds) {
          setTotpCodes({})
          return undefined
        }
        let cancelled = false
        let timer = null
        const load = async () => {
          const started = Date.now()
          try {
            const entries = await fetchTotpCodes()
            if (cancelled) return
            const { next, soonest } = cacheTotpEntries(entries, started)
            setTotpCodes(next)
            const elapsed = Date.now() - started
            const delay = soonest === Infinity
              ? 5000
              : Math.max(250, soonest * 1000 - elapsed + 150)
            timer = setTimeout(load, Math.min(delay, 60000))
          } catch {
            if (!cancelled) timer = setTimeout(load, 3000)
          }
        }
        void load()
        return () => {
          cancelled = true
          if (timer !== null) clearTimeout(timer)
        }
      }, [totpIds])

      const showNotice = useCallback((tone, text) => setNotice({ tone, text }), [])
      const reloadConnections = useCallback(() => { void source.load(true) }, [source])
      const closeModal = useCallback(() => setModal(null), [])
      const openAdhoc = useCallback(() => setModal({ type: 'hostform', mode: 'add' }), [])
      const openTotp = useCallback(() => setModal({ type: 'totp' }), [])
      const openCopy = (host) => setModal({
        type: 'hostform',
        mode: 'copy',
        hostKey: host.key,
        initial: {
          name: copyHostAlias(host.alias, data.hosts),
          hostname: host.hostname,
          user: host.user || '',
          port: host.port,
        },
      })
      const openEdit = (host) => setModal({
        type: 'hostform',
        mode: 'edit',
        hostKey: host.key,
        initial: {
          name: host.alias,
          hostname: host.hostname,
          user: host.user || '',
          port: host.port,
        },
      })
      const askConfirm = useCallback((options) => new Promise((resolve) => {
        confirmResolve.current = resolve
        setConfirmState(options)
      }), [])
      const resolveConfirm = useCallback((value) => {
        setConfirmState(null)
        const resolve = confirmResolve.current
        confirmResolve.current = null
        resolve?.(value)
      }, [])
      const cancelConfirm = useCallback(() => resolveConfirm(false), [resolveConfirm])

      const filtered = useMemo(() => {
        const needle = query.trim().toLowerCase()
        const hosts = data.hosts
        if (!needle) return hosts
        return hosts.filter((host) => [
          host.key, host.alias, host.hostname, host.user, String(host.port),
          host.proxyJump, host.note, ...(host.tags ?? []),
        ].join('\n').toLowerCase().includes(needle))
      }, [data.hosts, query])

      useEffect(() => {
        if (!scrollTarget) return undefined
        const frame = requestAnimationFrame(() => {
          const element = document.getElementById(`dshssh-row-${encodeURIComponent(scrollTarget)}`)
          if (element && typeof element.scrollIntoView === 'function') {
            element.scrollIntoView({ block: 'nearest' })
          }
          setScrollTarget(null)
        })
        return () => cancelAnimationFrame(frame)
      }, [scrollTarget, data.hosts, query])

      const refresh = async () => {
        if (refreshing) return
        setRefreshing(true)
        try {
          await source.load(true)
        } finally {
          setRefreshing(false)
        }
      }

      const savePref = async (key, patch) => {
        try {
          const payload = await source.post({ op: 'setPref', key, ...patch })
          showNotice('success', t('notice.saved'))
          return payload.pref
        } catch (error) {
          showNotice('error', friendlyError(t, error))
          throw error
        }
      }

      const connectHost = async (host, options = {}) => {
        if (connectingKey) return { ok: false, busy: true, error: null }
        if (!options.forceNew) {
          const existing = data.connections.find((connection) => connection.hostKey === host.key && connection.state === 'running')
          if (existing) {
            setSelectedTab(existing.id)
            return { ok: true, existing: true }
          }
        }
        setConnectingKey(host.key)
        try {
          const payload = await source.post({ op: 'open', key: host.key, cols: 140, rows: 40 })
          if (payload.connection?.id) setSelectedTab(payload.connection.id)
          if (!options.suppressNotices) showNotice('success', t('notice.connected', { alias: host.alias }))
          return { ok: true }
        } catch (error) {
          if (!options.suppressNotices) showNotice('error', friendlyError(t, error))
          return { ok: false, error }
        } finally {
          setConnectingKey(null)
        }
      }

      const openHost = async (host) => {
        const hostConnections = data.connections
          .filter((connection) => connection.hostKey === host.key)
          .sort((left, right) => (right.createdAt ?? 0) - (left.createdAt ?? 0))
        if (hostConnections.length > 0) {
          const target = hostConnections.find((connection) => connection.state === 'running') ?? hostConnections[0]
          setSelectedTab(target.id)
          return
        }
        await connectHost(host, { forceNew: true })
      }

      const closeConnection = async (connection) => {
        if (connection.state === 'running') {
          const confirmed = await askConfirm({
            title: t('connection.close'),
            message: t('connection.closeConfirm', { alias: connection.alias }),
            confirmLabel: t('connection.close'),
            tone: 'danger',
          })
          if (!confirmed) return
        }
        const list = data.connections.filter((item) => item.hostKey === connection.hostKey)
        const index = list.findIndex((item) => item.id === connection.id)
        const fallback = (index >= 0
          ? [...list.slice(0, index)].reverse().concat(list.slice(index + 1))
          : list).find((item) => item.id !== connection.id)
        try {
          await source.post({ op: 'connection.close', id: connection.id })
          if (selectedTab === connection.id) setSelectedTab(fallback?.id ?? 'hosts')
          showNotice('success', t('notice.connectionClosed'))
        } catch (error) {
          showNotice('error', friendlyError(t, error))
        }
      }

      const reconnect = async (connection) => {
        if (connectingKey) return
        setConnectingKey(connection.hostKey)
        try {
          const payload = await source.post({ op: 'open', key: connection.hostKey, cols: 140, rows: 40 })
          if (payload.connection?.id) setSelectedTab(payload.connection.id)
          if (connection.state !== 'running') {
            try { await source.post({ op: 'connection.close', id: connection.id }) } catch { /* Already gone. */ }
          }
          showNotice('success', t('notice.connected', { alias: connection.alias }))
        } catch (error) {
          showNotice('error', friendlyError(t, error))
        } finally {
          setConnectingKey(null)
        }
      }

      const saveHost = async (form, connectAfter) => {
        if (modal?.mode === 'edit') {
          const oldKey = modal.hostKey
          const oldConnections = data.connections.filter((connection) => connection.hostKey === oldKey)
          const oldIds = new Set(oldConnections.map((connection) => connection.id))
          const fallback = data.connections.find((connection) => !oldIds.has(connection.id))
          const payload = await source.post({
            op: 'updateHost',
            key: oldKey,
            name: form.name,
            hostname: form.hostname,
            user: form.user,
            port: form.port,
          })
          setModal(null)
          const updated = (payload.snapshot?.hosts ?? []).find((host) => host.key === payload.key)
          const alias = updated?.alias || payload.key || form.name || form.hostname
          const configFile = payload.configFile || data.configFile || '~/.ssh/config'
          setQuery('')
          setScrollTarget(payload.key)
          if (payload.key !== oldKey && oldIds.has(selectedTab)) setSelectedTab(fallback?.id ?? 'hosts')
          if (!connectAfter) {
            showNotice('success', t('notice.hostUpdated', { alias, configFile }))
            return
          }
          const result = await connectHost(updated ?? { key: payload.key, alias }, { suppressNotices: true })
          if (result.ok) {
            showNotice('success', t('notice.hostUpdatedAndConnected', { alias, configFile }))
          } else if (result.busy) {
            showNotice('error', t('notice.hostUpdatedBusy', { alias, configFile }))
          } else {
            showNotice('error', t('notice.hostUpdatedConnectFailed', {
              alias, configFile, error: friendlyError(t, result.error),
            }))
          }
          return
        }
        const payload = await source.post(modal?.mode === 'copy'
          ? {
            op: 'cloneHost',
            key: modal.hostKey,
            name: form.name,
            hostname: form.hostname,
            user: form.user,
            port: form.port,
          }
          : {
            op: 'addHost',
            name: form.name,
            hostname: form.hostname,
            user: form.user,
            port: form.port,
          })
        setModal(null)
        const added = (payload.snapshot?.hosts ?? []).find((host) => host.key === payload.key)
        const alias = added?.alias || form.name || form.hostname
        const configFile = payload.configFile || data.configFile || '~/.ssh/config'
        setQuery('')
        setScrollTarget(payload.key)
        if (!connectAfter) {
          showNotice('success', t('notice.hostSaved', { alias, configFile }))
          return
        }
        const result = await connectHost(added ?? { key: payload.key, alias }, { suppressNotices: true })
        if (result.ok) {
          showNotice('success', t('notice.hostSavedAndConnected', { alias, configFile }))
        } else if (result.busy) {
          showNotice('error', t('notice.hostSavedBusy', { alias, configFile }))
        } else {
          showNotice('error', t('notice.hostSavedConnectFailed', {
            alias, configFile, error: friendlyError(t, result.error),
          }))
        }
      }

      const saveTotp = async (form) => {
        const payload = await source.post({ op: 'addTotp', label: form.label, secret: form.secret })
        setModal(null)
        showNotice('success', t('totp.added', {
          label: payload.totp?.label ?? (form.label || 'TOTP'),
        }))
      }

      const removeTotp = async (entry) => {
        const confirmed = await askConfirm({
          title: t('totp.removeTitle'),
          message: t('totp.removeConfirm', { label: entry.label }),
          confirmLabel: t('host.remove'),
          tone: 'danger',
        })
        if (!confirmed) return
        try {
          await source.post({ op: 'removeTotp', id: entry.id })
          showNotice('success', t('totp.removed', { label: entry.label }))
        } catch (error) {
          showNotice('error', friendlyError(t, error))
        }
      }

      const copyTotp = async (entry) => {
        try {
          let current = totpCodes[entry.id]
          if (!current?.code || (current.expiresAt ?? 0) <= Date.now()) {
            const started = Date.now()
            const { next } = cacheTotpEntries(await fetchTotpCodes(), started)
            setTotpCodes(next)
            current = next[entry.id]
          }
          if (!current?.code) throw new Error('missing TOTP code')
          await copyText(current.code)
          showNotice('success', t('totp.copied', { label: entry.label }))
        } catch {
          showNotice('error', t('totp.copyFailed'))
        }
      }

      const removeHost = async (host) => {
        const targets = data.connections.filter((connection) => connection.hostKey === host.key)
        const targetIds = new Set(targets.map((connection) => connection.id))
        const fallback = data.connections.find((connection) => !targetIds.has(connection.id))
        const fromConfig = host.source !== 'adhoc'
        const hasMeta = Boolean(host.note && host.note.trim()) || (host.tags?.length ?? 0) > 0
        const messageParts = [fromConfig
          ? t('host.removeConfigIntro', { alias: host.alias })
          : t('host.removeManualIntro', { alias: host.alias })]
        if (targets.length > 0) messageParts.push(t('host.removeConnectionsNote', { count: targets.length }))
        if (hasMeta) messageParts.push(t('host.removeMetaNote'))
        const message = messageParts.join(' ')
        const confirmed = await askConfirm({
          title: t('host.remove'),
          message,
          confirmLabel: t('host.remove'),
          tone: 'danger',
        })
        if (!confirmed) return
        try {
          await source.post({ op: 'removeHost', key: host.key })
          if (targetIds.has(selectedTab)) setSelectedTab(fallback?.id ?? 'hosts')
          showNotice('success', t('notice.removed', { alias: host.alias }))
        } catch (error) {
          showNotice('error', friendlyError(t, error))
        }
      }

      const closeAllHostConnections = async (host) => {
        const targets = data.connections.filter((connection) => connection.hostKey === host.key)
        if (targets.length === 0) return
        if (targets.some((connection) => connection.state === 'running')) {
          const confirmed = await askConfirm({
            title: t('host.closeAllTitle'),
            message: t('host.closeAllConfirm', { alias: host.alias, count: targets.length }),
            confirmLabel: t('connection.closeAll'),
            tone: 'danger',
          })
          if (!confirmed) return
        }
        const targetIds = new Set(targets.map((connection) => connection.id))
        const hostKey = targets[0]?.hostKey
        const fallback = data.connections.find((connection) => connection.hostKey === hostKey && !targetIds.has(connection.id))
        try {
          const payload = await source.post({ op: 'connection.closeHost', key: host.key })
          if (targetIds.has(selectedTab)) setSelectedTab(fallback?.id ?? 'hosts')
          showNotice('success', t('notice.connectionsClosed', {
            count: payload.closed ?? targets.length,
          }))
        } catch (error) {
          showNotice('error', friendlyError(t, error))
        }
      }

      const closeManyConnections = async (targets) => {
        if (targets.length === 0) return
        if (targets.some((connection) => connection.state === 'running')) {
          const confirmed = await askConfirm({
            title: t('connection.closeManyTitle'),
            message: t('connection.closeManyConfirm', { count: targets.length }),
            confirmLabel: t('connection.closeAll'),
            tone: 'danger',
          })
          if (!confirmed) return
        }
        const targetIds = new Set(targets.map((connection) => connection.id))
        const hostKey = targets[0]?.hostKey
        const fallback = data.connections.find((connection) => connection.hostKey === hostKey && !targetIds.has(connection.id))
        try {
          const payload = await source.post({ op: 'connection.closeMany', ids: [...targetIds] })
          if (targetIds.has(selectedTab)) setSelectedTab(fallback?.id ?? 'hosts')
          showNotice('success', t('notice.connectionsClosed', {
            count: payload.closed ?? targets.length,
          }))
        } catch (error) {
          showNotice('error', friendlyError(t, error))
        }
      }

      const clearSearch = () => setQuery('')

      const connections = data.connections
      const selectedConnection = selectedTab === 'hosts'
        ? undefined
        : connections.find((connection) => connection.id === selectedTab)
      const activeHostKey = selectedConnection?.hostKey
      const hostConnections = activeHostKey
        ? connections.filter((connection) => connection.hostKey === activeHostKey)
        : []
      const openConnectionMenu = (event, connection) => {
        event.preventDefault()
        const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 1280
        const viewportHeight = typeof window !== 'undefined' ? window.innerHeight : 800
        setConnectionMenu({
          connectionId: connection.id,
          x: Math.max(8, Math.min(event.clientX, viewportWidth - 208)),
          y: Math.max(8, Math.min(event.clientY, viewportHeight - 240)),
        })
      }
      const connectionTabs = hostConnections.map((connection) => {
        const label = connection.alias
        const stateText = connectionStateText(t, connection.state)
        const mainButton = h('button', {
          type: 'button', className: 'dshssh-tabmain',
          'aria-current': selectedTab === connection.id ? 'page' : undefined,
          'aria-label': `${label} — ${stateText}`,
          title: `${t('tab.connection', { alias: connection.alias })} — ${stateText}`,
          onClick: () => setSelectedTab(connection.id),
        },
        h('span', { className: 'dshssh-tabdot', 'data-state': connection.state, 'aria-hidden': 'true' }),
        h('span', { className: 'dshssh-tablabel' }, label),
        h('span', { className: 'dshssh-tabstate' }, stateText))
        const closeButton = h('button', {
          type: 'button', className: 'dshssh-tabclose',
          'aria-label': t('connection.closeLabel', { alias: label }),
          title: t('connection.closeLabel', { alias: label }),
          onClick: (event) => { event.stopPropagation(); void closeConnection(connection) },
        }, h(IconClose, { size: 12 }))
        return h('div', {
          key: connection.id,
          className: 'dshssh-tab',
          'data-active': selectedTab === connection.id,
          'data-state': connection.state,
          onContextMenu: (event) => openConnectionMenu(event, connection),
        }, mainButton, closeButton)
      })
      const addTab = h('button', {
        type: 'button', className: 'dshssh-tab-add',
        'aria-label': t('connection.add'), title: t('connection.add'),
        onClick: () => {
          const host = data.hosts.find((item) => item.key === activeHostKey)
          if (host) void connectHost(host, { forceNew: true })
        },
      }, h(IconPlus, { size: 14 }))
      const tabs = selectedConnection && h('div', {
        className: 'dshssh-tabs', role: 'group', 'aria-label': t('tab.label'),
      }, connectionTabs, addTab)

      const totpBar = totpEntries.length > 0 && h('div', {
        className: 'dshssh-totpbar', role: 'group', 'aria-label': t('totp.barLabel'),
      }, totpEntries.map((entry) => h('div', { key: entry.id, className: 'dshssh-totpitem' },
        h('span', { className: 'dshssh-totpbadge' }, t('totp.badge')),
        h('span', {
          className: 'dshssh-totplabel',
          title: entry.issuer ? `${entry.issuer} · ${entry.label}` : entry.label,
        }, entry.label),
        h('button', {
          type: 'button', className: 'dshssh-totpcopy',
          title: t('totp.copyLabel', { label: entry.label }),
          'aria-label': t('totp.copyLabel', { label: entry.label }),
          onClick: () => void copyTotp(entry),
        }, h(IconCopy, { size: 13 }), t('totp.copyShort')),
        h('button', {
          type: 'button', className: 'dshssh-totpremove',
          title: t('totp.removeLabel', { label: entry.label }),
          'aria-label': t('totp.removeLabel', { label: entry.label }),
          onClick: () => void removeTotp(entry),
        }, h(IconTrash, { size: 13 })))))

      const loading = snapshot.status === 'loading' || snapshot.status === 'idle'
      const header = h('div', { className: 'dshssh-header' },
        h('div', { className: 'dshssh-heading' },
          h('div', { className: 'dshssh-logo' }, h(IconTerminal, { size: 22 })),
          h('div', { className: 'dshssh-titlewrap' },
            h('h1', { className: 'dshssh-title' }, t('panel.title')),
            h('div', { className: 'dshssh-sub' }, t('panel.subtitle', {
              count: data.hosts.length,
              config: data.configFile || '~/.ssh/config',
            })))),
        h('div', { className: 'dshssh-headactions' },
          selectedConnection && h('button', {
            type: 'button', className: 'dshssh-btn dshssh-btn-ghost', onClick: () => setSelectedTab('hosts'),
          }, h(IconArrowLeft, { size: 15 }), t('panel.backToList')),
          h('button', {
            type: 'button', className: 'dshssh-btn dshssh-btn-ghost', onClick: () => void refresh(), disabled: refreshing,
          }, h(IconRefresh, { size: 15, spinning: refreshing }), t('action.refresh')),
          h('button', {
            type: 'button', className: 'dshssh-btn', onClick: openTotp, title: t('totp.addTitle'),
          }, t('totp.add')),
          h('button', {
            type: 'button', className: 'dshssh-btn dshssh-btn-primary', onClick: openAdhoc,
          }, h(IconPlus, { size: 15 }), t('action.add'))))

      const warnings = data.warnings.length > 0 && h('div', { className: 'dshssh-warnings', role: 'status' },
        h('div', { className: 'dshssh-warnings-title' },
          h(IconWarning, { size: 15 }), t('warnings.title', { count: data.warnings.length })),
        h('ul', { className: 'dshssh-warnings-list' },
          data.warnings.slice(0, 4).map((warning, index) => h('li', { key: index }, warning))),
        data.warnings.length > 4 && h('div', { className: 'dshssh-hint' },
          t('warnings.more', { count: data.warnings.length - 4 })))

      const toolbar = h('div', { className: 'dshssh-toolbar' },
        h('div', { className: 'dshssh-search' },
          h(IconSearch, { size: 15 }),
          h('input', {
            className: 'dshssh-searchinput', type: 'search', value: query,
            'aria-label': t('search.label'), placeholder: t('search.placeholder'),
            onChange: (event) => setQuery(event.target.value),
          }),
          query && h('button', {
            type: 'button', className: 'dshssh-searchclear',
            'aria-label': t('search.clear'), title: t('search.clear'),
            onClick: () => setQuery(''),
          }, h(IconClose, { size: 13 }))))

      let content
      if (loading && data.hosts.length === 0) {
        content = h('div', { className: 'dshssh-empty', role: 'status' },
          h('div', { className: 'dshssh-empty-icon' }, h(Spinner)),
          h('div', { className: 'dshssh-empty-title' }, t('panel.loading')))
      } else if (snapshot.status === 'error' && data.hosts.length === 0) {
        content = h('div', { className: 'dshssh-empty' },
          h('div', { className: 'dshssh-empty-title' }, t('panel.loadError', { message: snapshot.error || '' })),
          h('div', { className: 'dshssh-empty-actions' },
            h('button', { type: 'button', className: 'dshssh-btn', onClick: () => void refresh() }, t('panel.retry'))))
      } else if (data.hosts.length === 0) {
        content = h('div', { className: 'dshssh-empty' },
          h('div', { className: 'dshssh-empty-icon' }, h(IconTerminal, { size: 26 })),
          h('div', { className: 'dshssh-empty-title' }, t('panel.emptyTitle')),
          h('div', { className: 'dshssh-empty-body' }, t('panel.emptyBody')),
          h('div', { className: 'dshssh-empty-actions' },
            h('button', { type: 'button', className: 'dshssh-btn dshssh-btn-primary', onClick: openAdhoc },
              h(IconPlus, { size: 15 }), t('action.add'))))
      } else if (filtered.length === 0) {
        content = h('div', { className: 'dshssh-empty' },
          h('div', { className: 'dshssh-empty-title' }, t('panel.noMatch')),
          h('div', { className: 'dshssh-empty-actions' },
            h('button', { type: 'button', className: 'dshssh-btn', onClick: clearSearch }, t('search.clear'))))
      } else {
        content = h('div', { className: 'dshssh-list' },
          filtered.map((host) => {
            const hostConnections = connections
              .filter((connection) => connection.hostKey === host.key)
              .sort((left, right) => (right.createdAt ?? 0) - (left.createdAt ?? 0))
            const runningConnection = hostConnections.find((connection) => connection.state === 'running')
            const existingConnection = runningConnection ?? hostConnections[0]
            return h(HostRow, {
              key: host.key,
              host,
              t,
              connecting: connectingKey === host.key,
              connectingAny: connectingKey !== null,
              existingConnection,
              connectionCount: hostConnections.length,
              onConnect: (target) => void openHost(target),
              onDuplicate: (target) => openCopy(target),
              onEdit: (target) => openEdit(target),
              onRemove: (target) => void removeHost(target),
              onCloseAll: (target) => void closeAllHostConnections(target),
            })
          }))
      }

      const footer = h('div', { className: 'dshssh-footer' },
        h('span', null, t('footer.updated', { time: formatClock(data.generatedAt) })),
        connections.length > 0 && h('span', null, t('footer.connections', { count: connections.length })),
        data.storage === 'memory' && h('span', null, t('footer.memory')),
        data.storageError && h('span', { className: 'dshssh-errorline', role: 'status' }, data.storageError),
        snapshot.error && data.hosts.length > 0 && h('span', { className: 'dshssh-errorline', role: 'status' }, snapshot.error))

      let dialog = null
      if (confirmState) {
        dialog = h(ConfirmDialog, {
          ...confirmState,
          t,
          onClose: cancelConfirm,
          onConfirm: () => resolveConfirm(true),
        })
      } else if (modal?.type === 'hostform') {
        dialog = h(AdhocDialog, {
          t,
          configFile: data.configFile,
          mode: modal.mode,
          initial: modal.initial,
          onClose: closeModal,
          onSave: saveHost,
        })
      } else if (modal?.type === 'totp') {
        dialog = h(TotpDialog, {
          t,
          onClose: closeModal,
          onSave: saveTotp,
        })
      }

      let connectionMenuNode = null
      if (connectionMenu) {
        const menuConnection = hostConnections.find((connection) => connection.id === connectionMenu.connectionId)
        if (menuConnection) {
          const index = hostConnections.findIndex((connection) => connection.id === menuConnection.id)
          const left = hostConnections.slice(0, index)
          const right = hostConnections.slice(index + 1)
          const others = hostConnections.filter((connection) => connection.id !== menuConnection.id)
          const closeMenu = () => setConnectionMenu(null)
          connectionMenuNode = h(React.Fragment, null,
            h('div', {
              className: 'dshssh-menubackdrop',
              onMouseDown: closeMenu,
              onContextMenu: (event) => {
                event.preventDefault()
                closeMenu()
              },
            }),
            h('div', {
              className: 'dshssh-menu', role: 'menu',
              'aria-label': t('connection.menu.label'),
              style: { left: `${connectionMenu.x}px`, top: `${connectionMenu.y}px` },
            },
            h('button', {
              type: 'button', className: 'dshssh-menuitem', role: 'menuitem',
              onClick: () => { closeMenu(); void closeConnection(menuConnection) },
            }, t('connection.menu.close')),
            h('div', { className: 'dshssh-menusep', 'aria-hidden': 'true' }),
            h('button', {
              type: 'button', className: 'dshssh-menuitem', role: 'menuitem',
              disabled: left.length === 0,
              onClick: () => { closeMenu(); void closeManyConnections(left) },
            }, t('connection.menu.closeLeft')),
            h('button', {
              type: 'button', className: 'dshssh-menuitem', role: 'menuitem',
              disabled: right.length === 0,
              onClick: () => { closeMenu(); void closeManyConnections(right) },
            }, t('connection.menu.closeRight')),
            h('button', {
              type: 'button', className: 'dshssh-menuitem', role: 'menuitem',
              disabled: others.length === 0,
              onClick: () => { closeMenu(); void closeManyConnections(others) },
            }, t('connection.menu.closeOthers')),
            h('div', { className: 'dshssh-menusep', 'aria-hidden': 'true' }),
            h('button', {
              type: 'button', className: 'dshssh-menuitem', role: 'menuitem', 'data-tone': 'danger',
              onClick: () => { closeMenu(); void closeManyConnections(hostConnections) },
            }, t('connection.menu.closeAll'))))
        }
      }

      return h(React.Fragment, null,
        h('div', { className: 'dshssh-root', ref: rootRef },
          h('div', { className: 'dshssh-page' },
            header, totpBar, warnings, tabs,
            selectedConnection
              ? h(ConnectionTerminal, {
                key: selectedConnection.id,
                connection: selectedConnection,
                t,
                apiPost: source.post,
                theme,
                onClose: (connection) => { void closeConnection(connection) },
                onReconnect: (connection) => { void reconnect(connection) },
                onRefresh: reloadConnections,
              })
              : h(React.Fragment, null, toolbar, content),
            footer)),
        notice && h('div', {
          className: 'dshssh-toast', 'data-tone': notice.tone,
          role: notice.tone === 'error' ? 'alert' : 'status',
        },
        h('span', { className: 'dshssh-toast-dot', 'aria-hidden': 'true' }),
        h('span', { className: 'dshssh-toast-text' }, notice.text),
        h('button', {
          type: 'button', className: 'dshssh-toast-close',
          'aria-label': t('action.close'), title: t('action.close'),
          onClick: () => setNotice(null),
        }, h(IconClose, { size: 13 }))),
        dialog,
        connectionMenuNode)
    }

    /* ---------- client plugin ---------- */

    export default {
      name: 'dsh-ssh',
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh: ZH, en: EN }), 'dsh-ssh: dictionaries')
        const t = makeT(ctx.locale.bind(NS))
        ctx.effect(() => installStyles(), 'dsh-ssh: styles')

        const source = createSshSource()

        ctx.effect(
          () => ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
            name: 'sidebar.panellist',
            id: PANEL_ID,
            order: 30,
            label: () => t('panel.title'),
            locale: NS,
          }, ({ size }) => h(IconTerminal, { size: typeof size === 'number' ? size : 16 }))),
          'dsh-ssh: sidebar entry',
        )

        ctx.effect(
          () => ctx.slots.inject('main', () => ctx.slots.register({
            name: 'main',
            key: PANEL_ID,
            locale: NS,
          }, (props) => h(Panel, { ...props, t, source }))),
          'dsh-ssh: main panel',
        )

      },
    }
