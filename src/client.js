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
      'panel.fullscreen': '全屏',
      'panel.exitFullscreen': '退出全屏',
      'panel.exitFullscreenShort': '退出全屏',
      'panel.selectHost': '从左侧选择一台主机',
      'panel.loading': '正在读取 SSH 配置…',
      'panel.loadError': '读取失败：{message}',
      'panel.retry': '重试',
      'panel.emptyTitle': '还没有可用的 SSH 主机',
      'panel.emptyBody': '点击“添加主机”写入本机 SSH 配置，或手动编辑 ~/.ssh/config 后刷新。',
      'panel.noMatch': '没有匹配搜索条件的主机',
      'search.placeholder': '搜索别名、主机、用户、标签或备注…',
      'search.label': '搜索主机',
      'search.clear': '清除搜索',
      'search.clearShort': '清除搜索',
      'action.refresh': '刷新',
      'action.add': '添加主机',
      'action.addShort': '添加主机',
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
      'stats.open': '统计',
      'stats.title': 'SSH 统计',
      'stats.subtitle': '录制目录：{dir}',
      'stats.refresh': '刷新统计',
      'stats.refreshShort': '刷新统计',
      'stats.period.label': '统计周期',
      'stats.period.today': '今天',
      'stats.period.week': '本周',
      'stats.period.month': '本月',
      'stats.period.all': '全部',
      'stats.period.todayShort': '今天',
      'stats.period.weekShort': '本周',
      'stats.period.monthShort': '本月',
      'stats.period.allShort': '全部',
      'stats.loading': '正在统计…',
      'stats.loadError': '统计失败：{message}',
      'stats.hosts': '主机',
      'stats.hostsSub': '配置 {config} · 手动 {adhoc}',
      'stats.connections': '运行中连接',
      'stats.connectionsSub': '共保留 {total} · 已结束 {exited}',
      'stats.sessions': '录制会话',
      'stats.sessionsSub': '活跃主机 {hosts} · 输入行 {input}',
      'stats.bytes': '录制数据',
      'stats.bytesSub': '累计时长 {duration}',
      'stats.totp': 'TOTP 项目',
      'stats.totpSub': '置顶验证码',
      'stats.trend.title': '趋势 · {period}',
      'stats.trend.empty': '这个周期还没有录制数据',
      'stats.chart.sessions': '会话',
      'stats.chart.inputLines': '输入行',
      'stats.chart.inputLinesShort': '输入行',
      'stats.chart.metric': '统计指标',
      'stats.chart.label': '按{unit}统计的操作趋势',
      'stats.chart.unit.hour': '小时',
      'stats.chart.unit.day': '天',
      'stats.hostsTable.title': '主机统计',
      'stats.hostsTable.host': '主机',
      'stats.hostsTable.sessions': '会话',
      'stats.hostsTable.inputLines': '输入行',
      'stats.hostsTable.bytes': '录制大小',
      'stats.hostsTable.duration': '时长',
      'stats.hostsTable.last': '最近活动',
      'stats.hostsTable.running': '{count} 运行中',
      'stats.recent.title': '最近会话',
      'stats.recent.meta': '{duration} · {input} 行输入',
      'stats.empty': '还没有录制记录',
      'stats.summary.button': '分析',
      'stats.summary.working': '分析中…',
      'stats.summary.hint': '分析当前所选时间区间的 SSH 操作并写入 ssh-daily 会话',
      'stats.summary.failed': '无法生成分析：{message}',
      'stats.summary.created': '已生成分析会话：{sessionId}',
      'host.connect': '连接',
      'host.connecting': '连接中…',
      'host.test': '测试',
      'host.testing': '测试中…',
      'host.details': '详情',
      'host.list': '主机列表',
      'host.listShort': '主机列表',
      'host.menu.label': '主机操作',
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
      'adhoc.saveShort': '仅保存',
      'adhoc.saveConnect': '保存并连接',
      'adhoc.saveConnectShort': '连接',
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
      'connection.recording': '录制中：{path}',
      'connection.menu.label': '连接标签操作',
      'connection.menu.close': '关闭当前连接',
      'connection.menu.closeLeft': '关闭左侧全部',
      'connection.menu.closeRight': '关闭右侧全部',
      'connection.menu.closeOthers': '关闭其他连接',
      'connection.menu.closeAll': '关闭全部连接',
      'connection.menu.closeShort': '关闭',
      'connection.menu.closeLeftShort': '左侧',
      'connection.menu.closeRightShort': '右侧',
      'connection.menu.closeOthersShort': '其他',
      'connection.menu.closeAllShort': '全部',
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
      'terminal.menu': '终端操作',
      'terminal.copySelection': '复制选中内容',
      'terminal.copySelectionShort': '复制',
      'terminal.paste': '粘贴',
      'ask.menu': '洞察',
      'ask.title': '主机洞察',
      'ask.loading': '正在打开洞察会话…',
      'ask.newSession': '新建会话',
      'ask.newSessionShort': '新建会话',
      'ask.unavailable': '当前无法内嵌 DSH 洞察会话',
      'ask.failed': '打开洞察会话失败：{message}',
      'ask.quoteLabel': 'SSH 终端',
      'ask.quoteNoOutput': '当前终端没有可引用的输出',
      'ask.openInDsh': '在 DSH 中打开',
      'ask.openInDshShort': '打开',
      'ask.hostTab': '主机标签',
      'ask.hostTabSelect': '选择要操作的主机标签',
      'ask.hostTabPlaceholder': '选择主机标签…',
      'ask.hostTabPlaceholderShort': '选择',
      'ask.noOpenConnection': '没有打开的连接',
      'ask.noOpenConnectionShort': '无连接',
      'terminal.fullscreen': '全屏',
      'terminal.exitFullscreen': '退出全屏',
      'terminal.exitFullscreenShort': '退出全屏',
      'terminal.fullscreenUnavailable': '当前环境不支持全屏。',
      'terminal.pasteUnavailable': '无法读取剪贴板，请使用 Ctrl+V 粘贴。',
      'host.openTab': '打开标签',
      'host.open': '打开',
      'host.closeConnection': '关闭连接',
      'host.closeConnectionShort': '关闭连接',
      'action.confirm': '确认',
    }

    const EN = {
      'panel.title': 'SSH',
      'panel.subtitle': '{count} hosts · {config}',
      'panel.backToList': 'Back to list',
      'panel.fullscreen': 'Fullscreen',
      'panel.exitFullscreen': 'Exit fullscreen',
      'panel.exitFullscreenShort': 'Exit',
      'panel.selectHost': 'Select a host from the list',
      'panel.loading': 'Reading the SSH configuration…',
      'panel.loadError': 'Could not read the configuration: {message}',
      'panel.retry': 'Retry',
      'panel.emptyTitle': 'No SSH hosts yet',
      'panel.emptyBody': 'Use Add host to write a Host block to the local SSH config, or edit ~/.ssh/config manually and refresh.',
      'panel.noMatch': 'No host matches the search',
      'search.placeholder': 'Search alias, host, user, tag or note…',
      'search.label': 'Search hosts',
      'search.clear': 'Clear search',
      'search.clearShort': 'Clear',
      'action.refresh': 'Refresh',
      'action.add': 'Add host',
      'action.addShort': 'Add',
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
      'stats.open': 'Stats',
      'stats.title': 'SSH statistics',
      'stats.subtitle': 'Recordings: {dir}',
      'stats.refresh': 'Refresh stats',
      'stats.refreshShort': 'Refresh',
      'stats.period.label': 'Period',
      'stats.period.today': 'Today',
      'stats.period.week': 'This week',
      'stats.period.month': 'This month',
      'stats.period.all': 'All',
      'stats.period.todayShort': 'Today',
      'stats.period.weekShort': 'Week',
      'stats.period.monthShort': 'Month',
      'stats.period.allShort': 'All',
      'stats.loading': 'Loading statistics…',
      'stats.loadError': 'Could not load statistics: {message}',
      'stats.hosts': 'Hosts',
      'stats.hostsSub': 'Config {config} · manual {adhoc}',
      'stats.connections': 'Running connections',
      'stats.connectionsSub': '{total} retained · {exited} ended',
      'stats.sessions': 'Recorded sessions',
      'stats.sessionsSub': '{hosts} active hosts · {input} input lines',
      'stats.bytes': 'Recorded size',
      'stats.bytesSub': 'Total duration {duration}',
      'stats.totp': 'TOTP entries',
      'stats.totpSub': 'Pinned codes',
      'stats.trend.title': 'Trend · {period}',
      'stats.trend.empty': 'No recorded data for this period',
      'stats.chart.sessions': 'Sessions',
      'stats.chart.inputLines': 'Input lines',
      'stats.chart.inputLinesShort': 'Lines',
      'stats.chart.metric': 'Chart metric',
      'stats.chart.label': 'Activity trend by {unit}',
      'stats.chart.unit.hour': 'hour',
      'stats.chart.unit.day': 'day',
      'stats.hostsTable.title': 'Hosts',
      'stats.hostsTable.host': 'Host',
      'stats.hostsTable.sessions': 'Sessions',
      'stats.hostsTable.inputLines': 'Input lines',
      'stats.hostsTable.bytes': 'Recorded',
      'stats.hostsTable.duration': 'Duration',
      'stats.hostsTable.last': 'Last activity',
      'stats.hostsTable.running': '{count} running',
      'stats.recent.title': 'Recent sessions',
      'stats.recent.meta': '{duration} · {input} input lines',
      'stats.empty': 'No recordings yet',
      'stats.summary.button': 'Analyze',
      'stats.summary.working': 'Analyzing…',
      'stats.summary.hint': 'Analyze SSH activity for the selected time range into the ssh-daily session',
      'stats.summary.failed': 'Could not generate analysis: {message}',
      'stats.summary.created': 'Analysis session created: {sessionId}',
      'host.connect': 'Connect',
      'host.connecting': 'Connecting…',
      'host.test': 'Test',
      'host.testing': 'Testing…',
      'host.details': 'Details',
      'host.list': 'Host list',
      'host.listShort': 'Hosts',
      'host.menu.label': 'Host actions',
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
      'adhoc.saveShort': 'Save',
      'adhoc.saveConnect': 'Save and connect',
      'adhoc.saveConnectShort': 'Connect',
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
      'connection.failed': 'Failed',
      'connection.closed': 'Closed',
      'connection.close': 'Close connection',
      'connection.closeCurrent': 'Close current connection',
      'connection.closeAll': 'Close all connections',
      'connection.add': 'New connection',
      'connection.recording': 'Recording: {path}',
      'connection.menu.label': 'Connection tab actions',
      'connection.menu.close': 'Close current connection',
      'connection.menu.closeLeft': 'Close all to the left',
      'connection.menu.closeRight': 'Close all to the right',
      'connection.menu.closeOthers': 'Close other connections',
      'connection.menu.closeAll': 'Close all connections',
      'connection.menu.closeShort': 'Close',
      'connection.menu.closeLeftShort': 'Left',
      'connection.menu.closeRightShort': 'Right',
      'connection.menu.closeOthersShort': 'Others',
      'connection.menu.closeAllShort': 'All',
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
      'terminal.menu': 'Terminal actions',
      'terminal.copySelection': 'Copy selection',
      'terminal.copySelectionShort': 'Copy',
      'terminal.paste': 'Paste',
      'ask.menu': 'Insights',
      'ask.title': 'Insights',
      'ask.loading': 'Opening Insights session…',
      'ask.newSession': 'New session',
      'ask.newSessionShort': 'New',
      'ask.unavailable': 'Embedded DSH Insights conversation is unavailable',
      'ask.failed': 'Could not open Insights session: {message}',
      'ask.quoteLabel': 'SSH terminal',
      'ask.quoteNoOutput': 'No terminal output to quote yet',
      'ask.openInDsh': 'Open in DSH',
      'ask.openInDshShort': 'Open',
      'ask.hostTab': 'Host tab',
      'ask.hostTabSelect': 'Choose the host tab to operate on',
      'ask.hostTabPlaceholder': 'Choose a host tab…',
      'ask.hostTabPlaceholderShort': 'Select',
      'ask.noOpenConnection': 'No open connection',
      'ask.noOpenConnectionShort': 'None',
      'terminal.fullscreen': 'Fullscreen',
      'terminal.exitFullscreen': 'Exit fullscreen',
      'terminal.exitFullscreenShort': 'Exit',
      'terminal.fullscreenUnavailable': 'Fullscreen is not available in this environment.',
      'terminal.pasteUnavailable': 'Cannot read the clipboard; use Ctrl+V to paste.',
      'host.openTab': 'Open tab',
      'host.open': 'Open',
      'host.closeConnection': 'Close connection',
      'host.closeConnectionShort': 'Close',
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

    function isUnknownSessionError(error) {
      if (!error) return false
      const code = error && typeof error === 'object' ? (error.code ?? error.name ?? '') : ''
      const message = error instanceof Error ? error.message : String(error)
      const text = `${String(code)} ${message}`
      return /unknown\s+session/i.test(message)
        || /unknown[-_]?session/i.test(String(code))
        || /session[\/_-]?not[-_]?found/i.test(text)
        || /session\b[^.]{0,80}\b(not found|does not exist|deleted|missing)/i.test(message)
    }

    function insertQuoteIntoSession({ sessionsService, conversationService, sessionId, quote }) {
      try {
        const actx = sessionsService && typeof sessionsService.scope === 'function'
          ? sessionsService.scope(sessionId)
          : undefined
        const conversation = (actx && typeof actx.get === 'function' ? actx.get('conversation') : undefined)
          || conversationService
        const input = actx && conversation && conversation.input && typeof conversation.input.for === 'function'
          ? conversation.input.for(actx)
          : undefined
        if (input && typeof input.insertQuote === 'function' && input.insertQuote(quote.text, quote.summary)) {
          if (typeof input.focus === 'function') {
            try { input.focus() } catch { /* Focus is best effort. */ }
          }
          return { applied: true, fallback: false }
        }
        const binding = sessionsService && typeof sessionsService.binding === 'function'
          ? sessionsService.binding(sessionId)
          : undefined
        if (binding && conversation && conversation.input
          && typeof conversation.input.requestDraftInitialization === 'function') {
          const result = conversation.input.requestDraftInitialization(binding, {
            prompt: quote.fallback,
            whenDraftExists: 'append',
          })
          if (result === 'applied') {
            if (input && typeof input.focus === 'function') {
              try { input.focus() } catch { /* Focus is best effort. */ }
            }
            return { applied: true, fallback: true }
          }
        }
        return { applied: false, error: 'The session composer is unavailable' }
      } catch (error) {
        return { applied: false, error: errorMessage(error) }
      }
    }

    function terminalRecentText(term, maxLines = 160, maxChars = 16000) {
      try {
        const buffer = term?.buffer?.active
        if (!buffer) return ''
        const end = Math.min(buffer.length, buffer.baseY + buffer.cursorY + 1)
        const start = Math.max(0, end - maxLines)
        const lines = []
        for (let index = start; index < end; index += 1) {
          const line = buffer.getLine(index)?.translateToString(true)
          if (line !== undefined) lines.push(line)
        }
        let text = lines.join('\n').replace(/\s+$/g, '')
        if (text.length > maxChars) text = `…${text.slice(-maxChars)}`
        return text
      } catch {
        return ''
      }
    }

    const SHELL_PROMPT_HOST_PATTERN = /^\s*(?:\([^)]*\)\s*)?\[?[^\s@\[\]]+@([A-Za-z0-9][A-Za-z0-9._-]*)(?=[\s:\]])(?:[^\r\n]*?)(?:\]?\s*[#$%])(?:\s|$)/

    function shellPromptHostFromLine(line) {
      const match = SHELL_PROMPT_HOST_PATTERN.exec(String(line || ''))
      return match ? match[1] : null
    }

    function terminalPromptHost(term) {
      try {
        const buffer = term?.buffer?.active
        if (!buffer || buffer.type === 'alternate') return null
        const cursorLine = Math.min(buffer.length - 1, buffer.baseY + buffer.cursorY)
        for (let offset = 0; offset < 3; offset += 1) {
          const index = cursorLine - offset
          if (index < 0) break
          const line = buffer.getLine(index)?.translateToString(true)
          if (!line) continue
          const host = shellPromptHostFromLine(line)
          if (host) return host
        }
        return null
      } catch {
        return null
      }
    }

    function buildTerminalQuote(t, connection, transcript, currentHost) {
      const endpoint = `${connection.user || 'ssh'}@${connection.hostname}${connection.port && connection.port !== 22 ? `:${connection.port}` : ''}`
      const displayAlias = currentHost || connection.alias
      let content = ''
      try { content = String(transcript?.getSelection?.() || '') } catch { content = '' }
      if (!content) {
        try { content = String(transcript?.getRecent?.() || '') } catch { content = '' }
      }
      let bounded = content
      if (bounded.length > 16000) bounded = `${bounded.slice(0, 16000)}\n…`
      const header = `[SSH] ${displayAlias} · ${endpoint}`
      const text = bounded ? `${header}\n${bounded}` : header
      const fallback = text.split('\n').map((line) => `> ${line}`).join('\n')
      const preview = bounded ? bounded.replace(/\s+/g, ' ').trim().slice(0, 500) : t('ask.quoteNoOutput')
      return {
        text,
        fallback,
        summary: {
          label: t('ask.quoteLabel'),
          title: displayAlias,
          detail: endpoint,
          body: preview || t('ask.quoteNoOutput'),
        },
      }
    }

    function handleMenuKeyDown(event, onClose) {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        onClose()
        return
      }
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
      if (typeof document === 'undefined') return
      const items = Array.from(event.currentTarget.querySelectorAll('.dshssh-menuitem:not(:disabled)'))
      if (items.length === 0) return
      event.preventDefault()
      event.stopPropagation()
      const active = items.indexOf(document.activeElement)
      let next = active
      if (event.key === 'Home') next = 0
      else if (event.key === 'End') next = items.length - 1
      else if (active < 0) next = event.key === 'ArrowDown' ? 0 : items.length - 1
      else next = (active + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length
      items[next].focus()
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

    function formatBytes(value) {
      const number = Number(value)
      if (!Number.isFinite(number) || number <= 0) return '0 B'
      const units = ['B', 'KB', 'MB', 'GB', 'TB']
      let size = number
      let index = 0
      while (size >= 1024 && index < units.length - 1) {
        size /= 1024
        index += 1
      }
      const digits = index === 0 ? 0 : size >= 100 ? 0 : size >= 10 ? 1 : 2
      return `${size.toFixed(digits)} ${units[index]}`
    }

    function formatDurationMs(value) {
      const totalSeconds = Math.max(0, Math.round(Number(value) / 1000))
      const hours = Math.floor(totalSeconds / 3600)
      const minutes = Math.floor((totalSeconds % 3600) / 60)
      const seconds = totalSeconds % 60
      if (hours > 0) return `${hours}h ${minutes}m`
      if (minutes > 0) return `${minutes}m ${seconds}s`
      return `${seconds}s`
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
      const previous = document.activeElement
      const area = document.createElement('textarea')
      area.value = text
      area.setAttribute('readonly', '')
      area.style.position = 'fixed'
      area.style.opacity = '0'
      area.style.pointerEvents = 'none'
      document.body.appendChild(area)
      area.focus()
      area.select()
      try { area.setSelectionRange(0, area.value.length) } catch { /* Best-effort selection. */ }
      const ok = typeof document.execCommand === 'function' ? document.execCommand('copy') : false
      if (area.parentNode) area.parentNode.removeChild(area)
      try {
        if (previous && typeof previous.focus === 'function') previous.focus()
      } catch { /* Focus restoration is best-effort. */ }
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

    function IconFullscreen({ size = 15 }) {
      return h(Icon, { size },
        h('path', { d: 'M9 4H4v5' }),
        h('path', { d: 'M15 4h5v5' }),
        h('path', { d: 'M9 20H4v-5' }),
        h('path', { d: 'M15 20h5v-5' }))
    }

    function IconExitFullscreen({ size = 15 }) {
      return h(Icon, { size },
        h('path', { d: 'M4 9h5V4' }),
        h('path', { d: 'M20 9h-5V4' }),
        h('path', { d: 'M4 15h5v5' }),
        h('path', { d: 'M20 15h-5v5' }))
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

    function IconMore({ size = 16 }) {
      return h(Icon, { size },
        h('circle', { cx: 5, cy: 12, r: 1.3, fill: 'currentColor', stroke: 'none' }),
        h('circle', { cx: 12, cy: 12, r: 1.3, fill: 'currentColor', stroke: 'none' }),
        h('circle', { cx: 19, cy: 12, r: 1.3, fill: 'currentColor', stroke: 'none' }))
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

    function IconChart({ size = 15 }) {
      return h(Icon, { size },
        h('path', { d: 'M4 20V10' }),
        h('path', { d: 'M10 20V4' }),
        h('path', { d: 'M16 20v-6' }),
        h('path', { d: 'M21 20V8' }))
    }

    function IconSummary({ size = 15 }) {
      return h(Icon, { size },
        h('path', { d: 'M6 3h9l3 3v15H6z' }),
        h('path', { d: 'M15 3v4h3' }),
        h('path', { d: 'M9 11h6M9 15h6M9 19h4' }))
    }

    function IconServer({ size = 15 }) {
      return h(Icon, { size },
        h('rect', { x: 4, y: 5, width: 16, height: 6, rx: 2 }),
        h('rect', { x: 4, y: 13, width: 16, height: 6, rx: 2 }),
        h('path', { d: 'M8 8h.01M8 16h.01' }))
    }

    function IconPulse({ size = 15 }) {
      return h(Icon, { size },
        h('path', { d: 'M3 12h4l2-6 4 12 2-6h6' }))
    }

    function IconHistory({ size = 15 }) {
      return h(Icon, { size },
        h('path', { d: 'M3 12a9 9 0 1 0 3-6.7' }),
        h('path', { d: 'M3 4v5h5' }),
        h('path', { d: 'M12 7v5l3 2' }))
    }

    function IconDatabase({ size = 15 }) {
      return h(Icon, { size },
        h('ellipse', { cx: 12, cy: 5, rx: 7, ry: 3 }),
        h('path', { d: 'M5 5v7c0 1.7 3.1 3 7 3s7-1.3 7-3V5' }),
        h('path', { d: 'M5 12v7c0 1.7 3.1 3 7 3s7-1.3 7-3v-7' }))
    }

    function IconToday({ size = 15 }) {
      return h(Icon, { size },
        h('circle', { cx: 12, cy: 12, r: 4 }),
        h('path', { d: 'M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4' }))
    }

    function IconWeek({ size = 15 }) {
      return h(Icon, { size },
        h('rect', { x: 3, y: 5, width: 18, height: 16, rx: 2 }),
        h('path', { d: 'M3 10h18M8 3v4M16 3v4' }),
        h('path', { d: 'M7 14h2M11 14h2M15 14h2M7 17h2M11 17h2M15 17h2' }))
    }

    function IconMonth({ size = 15 }) {
      return h(Icon, { size },
        h('rect', { x: 3, y: 5, width: 18, height: 16, rx: 2 }),
        h('path', { d: 'M3 10h18M8 3v4M16 3v4' }),
        h('path', { d: 'M7 14h2M12 14h2M17 14h.5M7 17h2M12 17h2M17 17h.5' }))
    }

    function IconAll({ size = 15 }) {
      return h(Icon, { size },
        h('path', { d: 'M12 3 3 8l9 5 9-5-9-5Z' }),
        h('path', { d: 'm3 12 9 5 9-5' }),
        h('path', { d: 'm3 16 9 5 9-5' }))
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
.dshssh-root{container-type:inline-size;display:flex;flex-direction:column;min-width:0;width:100%;height:100%;min-height:0;overflow:hidden;box-sizing:border-box;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px);background:var(--dsw-alias-bg-base,#fafafa);color:var(--dsw-alias-label-primary,#1a1a1a);font-size:14px;line-height:1.5;font-family:var(--dsw-font-family,-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif);-webkit-font-smoothing:antialiased}
.dshssh-root[data-immersive="true"]{position:fixed;inset:0;z-index:1000;width:100vw;height:100vh;height:100dvh;max-width:none;max-height:none;padding-top:env(safe-area-inset-top,0px);padding-right:env(safe-area-inset-right,0px);padding-bottom:env(safe-area-inset-bottom,0px);padding-left:env(safe-area-inset-left,0px)}
.dshssh-root *{box-sizing:border-box}
.dshssh-page{flex:1;min-height:0;min-width:0;width:100%;height:100%;margin:0;padding:0;display:flex;flex-direction:column;gap:0}
.dshssh-header{flex:none;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:nowrap;min-height:52px;padding:8px 16px;border-bottom:.5px solid var(--dsw-alias-border-l3,#d0d0d0);background:var(--dsw-alias-bg-base,#fafafa)}
.dshssh-heading{display:flex;align-items:center;gap:10px;min-width:0;flex:1}
.dshssh-logo{width:32px;height:32px;border-radius:9px;display:flex;align-items:center;justify-content:center;flex:none;background:var(--dsw-alias-bg-layer-2,#f0f1f3);border:1px solid var(--dsw-alias-border-l1,#e6e6e6);color:var(--dsw-alias-brand-primary,#4d6bfe)}
.dshssh-titlewrap{display:flex;align-items:center;gap:10px;min-width:0;flex:1}
.dshssh-title{flex:none;display:flex;align-items:center;height:36px;min-height:36px;font-size:16px;font-weight:500;letter-spacing:-.01em;color:var(--dsw-alias-label-primary,#1a1a1a);line-height:24px;margin:0}
.dshssh-sub{min-width:0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary,#6b6b6b);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dshssh-headactions{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.dshssh-headerfs{flex:none}
.dshssh-header .dshssh-btn{height:32px;padding:0 12px;border-radius:8px;font-size:13px;line-height:20px}
.dshssh-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:34px;padding:0 13px;border:1px solid var(--dsw-alias-border-l1,#e2e2e2);border-radius:10px;background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-secondary,#555);font:inherit;font-size:12.5px;font-weight:500;cursor:pointer;white-space:nowrap;transition:background .15s ease,border-color .15s ease,color .15s ease,box-shadow .15s ease}
.dshssh-btn:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2,#f5f5f5);color:var(--dsw-alias-label-primary,#1a1a1a);border-color:var(--dsw-alias-border-l2,#d0d0d0)}
.dshssh-btn[data-active="true"]{border-color:var(--dsw-alias-brand-primary,#4d6bfe);background:color-mix(in srgb,var(--dsw-alias-brand-primary,#4d6bfe) 8%,transparent);color:var(--dsw-alias-brand-primary,#4d6bfe)}
.dshssh-btn:disabled{opacity:.55;cursor:default}
.dshssh-btn:focus-visible,.dshssh-chip:focus-visible,.dshssh-iconbtn:focus-visible,.dshssh-aliasbtn:focus-visible,.dshssh-searchclear:focus-visible,.dshssh-tabmain:focus-visible,.dshssh-tab-hosts:focus-visible,.dshssh-tabclose:focus-visible,.dshssh-tab-add:focus-visible,.dshssh-tab-more:focus-visible,.dshssh-drawerclose:focus-visible,.dshssh-hostmore:focus-visible,.dshssh-termmore:focus-visible,.dshssh-menuitem:focus-visible,.dshssh-action-error-close:focus-visible,.dshssh-actionbtn:focus-visible,.dshssh-totpcopy:focus-visible,.dshssh-totpremove:focus-visible,.dshssh-segbtn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#4d6bfe);outline-offset:2px}
.dshssh-btn-primary{border-color:var(--dsw-alias-button-primary-fill,var(--dsw-alias-brand-primary,#4d6bfe));background:var(--dsw-alias-button-primary-fill,var(--dsw-alias-brand-primary,#4d6bfe));color:var(--dsw-alias-label-primary-foreground,#fff)}
.dshssh-btn-primary:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover,var(--dsw-alias-brand-primary,#4d6bfe));color:var(--dsw-alias-label-primary-foreground,#fff)}
.dshssh-btn-danger{border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary,#e5484d) 55%,var(--dsw-alias-border-l1,#e2e2e2));color:var(--dsw-alias-state-error-primary,#e5484d)}
.dshssh-btn-danger:hover:not(:disabled){background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#e5484d) 8%,var(--dsw-alias-bg-layer-1,#fff));border-color:var(--dsw-alias-state-error-primary,#e5484d);color:var(--dsw-alias-state-error-primary,#e5484d)}
.dshssh-btn-sm{height:30px;padding:0 10px;border-radius:9px;font-size:12px}
.dshssh-btn-ghost{border-color:transparent;background:transparent}
.dshssh-btn-ghost:hover:not(:disabled){border-color:transparent;background:var(--dsw-alias-bg-layer-2,#f0f1f3);color:var(--dsw-alias-label-primary,#1a1a1a)}
.dshssh-iconbtn{display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;padding:0;border:1px solid transparent;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary,#6b6b6b);cursor:pointer;flex:none;transition:background .15s ease,color .15s ease}
.dshssh-iconbtn:hover{background:var(--dsw-alias-bg-layer-2,#f0f1f3);color:var(--dsw-alias-label-primary,#1a1a1a)}
.dshssh-warnings{flex:none;margin:8px 14px 0;border:1px solid color-mix(in srgb,var(--dsw-alias-state-warn-primary,#d97706) 35%,var(--dsw-alias-border-l1,#e6e6e6));background:color-mix(in srgb,var(--dsw-alias-state-warn-primary,#d97706) 6%,var(--dsw-alias-bg-layer-1,#fff));border-radius:12px;padding:10px 14px;display:flex;flex-direction:column;gap:4px}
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
.dshssh-workspace{position:relative;display:flex;flex:1;align-items:stretch;min-height:0;min-width:0}
.dshssh-mobilehostsbtn{display:none}
.dshssh-drawerclose{display:none;align-items:center;justify-content:center;width:40px;height:40px;flex:none;padding:0;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary,#6b6b6b);cursor:pointer}
.dshssh-drawerclose:hover{background:var(--dsw-alias-bg-layer-2,#f0f1f3);color:var(--dsw-alias-label-primary,#1a1a1a)}
.dshssh-hostlistbackdrop{display:none}
.dshssh-hostlist{display:flex;flex-direction:column;flex:none;width:clamp(220px,15vw,240px);max-width:42%;min-width:0;min-height:0;overflow:hidden;padding:0;border-right:.5px solid var(--dsw-alias-border-l2,#d0d0d0);background:var(--dsw-alias-bg-layer-1,#fff)}
.dshssh-hostlist .dshssh-toolbar{flex:none;padding:8px;border-bottom:.5px solid var(--dsw-alias-border-l1,#e6e6e6)}
.dshssh-hostlist .dshssh-search{max-width:none;flex:1 1 auto;height:32px;border-radius:8px;background:var(--dsw-alias-bg-base,#fafafa)}
.dshssh-hostlist .dshssh-list{flex:1;min-height:0;overflow-y:auto;padding:8px;gap:2px;overscroll-behavior:contain;-webkit-overflow-scrolling:touch}
.dshssh-hostlist .dshssh-empty{flex:1;min-height:0;overflow:auto;border:0;border-radius:0;background:transparent;padding:20px 12px;justify-content:center}
.dshssh-hostlistrow{display:flex;align-items:center;gap:2px;min-width:0;border-radius:6px}
.dshssh-hostlistitem{display:flex;align-items:flex-start;gap:7px;flex:1 1 auto;width:auto;min-width:0;padding:6px 8px;border:0;border-radius:6px;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer;transition:background .12s ease}
.dshssh-hostlistitem:hover{background:var(--dsw-alias-bg-layer-2,#f0f1f3)}
.dshssh-hostlistitem[data-active="true"]{background:color-mix(in srgb,var(--dsw-alias-brand-primary,#4d6bfe) 10%,transparent)}
.dshssh-hostmore{display:none;align-items:center;justify-content:center;width:40px;height:40px;flex:none;padding:0;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-tertiary,#8a8a8a);cursor:pointer}
.dshssh-hostmore:hover{background:var(--dsw-alias-bg-layer-2,#f0f1f3);color:var(--dsw-alias-label-primary,#1a1a1a)}
.dshssh-hostlistdot{width:7px;height:7px;margin-top:6px;border-radius:50%;flex:none;background:var(--dsw-alias-label-tertiary,#b0b0b0)}
.dshssh-hostlistdot[data-state="running"]{background:var(--dsw-alias-state-success-primary,#2f8f46)}
.dshssh-hostlistdot[data-state="failed"]{background:var(--dsw-alias-state-error-primary,#e5484d)}
.dshssh-hostlistdot[data-state="connecting"]{background:var(--dsw-alias-brand-primary,#4d6bfe)}
.dshssh-hostlistmain{display:flex;flex-direction:column;gap:1px;min-width:0;flex:1}
.dshssh-hostlistalias{font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary,#1a1a1a);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dshssh-hostlistendpoint{font-size:11px;color:var(--dsw-alias-label-tertiary,#8a8a8a);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dshssh-hostlistmeta{display:flex;align-items:center;gap:4px;flex-wrap:wrap;margin-top:2px}
.dshssh-hostlistcount{font-size:10.5px;color:var(--dsw-alias-label-tertiary,#8a8a8a);white-space:nowrap}
.dshssh-detailpane{flex:1;min-width:0;min-height:0;display:flex;flex-direction:column;gap:0;overflow:hidden;padding:0;background:var(--dsw-alias-bg-base,#fafafa)}
.dshssh-detailbody{flex:1;min-width:0;min-height:0;display:flex;flex-direction:column;overflow:auto}
.dshssh-detailbody[data-mode="host"],.dshssh-detailbody[data-mode="stats"]{padding:14px 16px}
.dshssh-detailbody[data-mode="terminal"],.dshssh-detailbody[data-mode="ask"]{overflow:hidden}
.dshssh-detailbody[data-mode="empty"]{align-items:center;justify-content:center}
.dshssh-detailbody[data-mode="empty"] .dshssh-empty{border:0;border-radius:0;background:transparent;padding:20px}
.dshssh-hostdetail{display:flex;flex-direction:column;min-width:0;border:1px solid var(--dsw-alias-border-l1,#e6e6e6);border-radius:14px;background:var(--dsw-alias-bg-layer-1,#fff);overflow:hidden}
.dshssh-hostdetailhead{display:flex;align-items:flex-start;justify-content:space-between;gap:14px;flex-wrap:wrap;padding:16px 18px}
.dshssh-hostdetailtitlewrap{display:flex;flex-direction:column;gap:4px;min-width:0;flex:1 1 240px}
.dshssh-hostdetailtitleline{display:flex;align-items:center;gap:7px;flex-wrap:wrap;min-width:0}
.dshssh-hostdetailtitle{margin:0;font-size:17px;font-weight:650;color:var(--dsw-alias-label-primary,#1a1a1a);overflow-wrap:anywhere}
.dshssh-hostdetailendpoint{color:var(--dsw-alias-label-secondary,#6b6b6b)}
.dshssh-hostdetailactions{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.dshssh-hostdetail .dshssh-details{padding:16px 18px 18px}
.dshssh-hostdetail .dshssh-detail-actions{display:none}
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
.dshssh-hostlistendpoint.dshssh-mono{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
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
.dshssh-footer{flex:none;display:flex;align-items:center;gap:12px;flex-wrap:wrap;font-size:11.5px;color:var(--dsw-alias-label-tertiary,#8a8a8a);padding:6px 14px;border-top:.5px solid var(--dsw-alias-border-l1,#e6e6e6);background:var(--dsw-alias-bg-base,#fafafa)}
.dshssh-errorline{color:var(--dsw-alias-state-error-primary,#e5484d)}
.dshssh-action-error{flex:none;display:flex;align-items:center;gap:8px;margin:0 12px 10px;padding:8px 10px;border:1px solid color-mix(in srgb,var(--dsw-alias-state-error-primary,#e5484d) 45%,var(--dsw-alias-border-l1,#e6e6e6));border-radius:9px;background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#e5484d) 6%,var(--dsw-alias-bg-layer-1,#fff));color:var(--dsw-alias-state-error-primary,#e5484d);font-size:12px;line-height:1.5}
.dshssh-action-error-text{flex:1;min-width:0;overflow-wrap:anywhere}
.dshssh-action-error-close{display:inline-flex;align-items:center;justify-content:center;flex:none;width:24px;height:24px;padding:0;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-state-error-primary,#e5484d);cursor:pointer}
.dshssh-action-error-close:hover{background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#e5484d) 10%,transparent)}
.dshssh-totpbar{flex:none;margin:8px 14px 0;position:static;z-index:20;display:flex;align-items:center;flex-wrap:wrap;gap:8px;padding:8px 10px;border:1px solid var(--dsw-alias-border-l1,#e6e6e6);border-radius:10px;background:var(--dsw-alias-bg-layer-1,#fff);box-shadow:none}
.dshssh-totpitem{display:inline-flex;align-items:center;gap:6px;min-width:0;height:30px;padding:0 4px 0 9px;border:1px solid var(--dsw-alias-border-l1,#e6e6e6);border-radius:999px;background:var(--dsw-alias-bg-layer-1,#fff)}
.dshssh-totpbadge{flex:none;padding:2px 4px;border-radius:4px;background:var(--dsw-alias-bg-layer-2,#f0f1f3);color:var(--dsw-alias-label-tertiary,#8a8a8a);font-size:9px;font-weight:700;line-height:1;letter-spacing:.06em}
.dshssh-totplabel{min-width:0;max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-primary,#1a1a1a);font-size:12px;font-weight:550}
.dshssh-totpcopy{display:inline-flex;align-items:center;gap:4px;flex:none;height:24px;padding:0 7px;border:0;border-radius:999px;background:transparent;color:var(--dsw-alias-brand-primary,#4d6bfe);font:inherit;font-size:11.5px;font-weight:550;cursor:pointer}
.dshssh-totpcopy:hover{background:color-mix(in srgb,var(--dsw-alias-brand-primary,#4d6bfe) 10%,transparent)}
.dshssh-totpremove{display:inline-flex;align-items:center;justify-content:center;flex:none;width:24px;height:24px;padding:0;border:0;border-radius:999px;background:transparent;color:var(--dsw-alias-label-tertiary,#8a8a8a);cursor:pointer}
.dshssh-totpremove:hover{background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#e5484d) 10%,transparent);color:var(--dsw-alias-state-error-primary,#e5484d)}
.dshssh-stats{display:flex;flex-direction:column;gap:14px;min-width:0}
.dshssh-stats-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap}
.dshssh-stats-heading{min-width:0}
.dshssh-stats-titlewrap{display:flex;align-items:center;gap:8px}
.dshssh-stats-icon{display:inline-flex;align-items:center;justify-content:center;flex:none;width:30px;height:30px;border-radius:9px;background:var(--dsw-alias-bg-layer-2,#f2f3f5);color:var(--dsw-alias-label-secondary,#6b6b6b)}
.dshssh-stats-title{margin:0;font-size:16px;font-weight:650;color:var(--dsw-alias-label-primary,#1a1a1a)}
.dshssh-stats-sub{margin-top:3px;font-size:11.5px;color:var(--dsw-alias-label-tertiary,#8a8a8a);overflow-wrap:anywhere}
.dshssh-stats-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.dshssh-segmented{display:inline-flex;align-items:center;gap:2px;padding:2px;border:1px solid var(--dsw-alias-border-l1,#e6e6e6);border-radius:9px;background:var(--dsw-alias-bg-layer-2,#f2f3f5)}
.dshssh-segbtn{display:inline-flex;align-items:center;justify-content:center;gap:5px;height:28px;padding:0 10px;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary,#6b6b6b);font:inherit;font-size:11.5px;font-weight:500;cursor:pointer;white-space:nowrap}
.dshssh-segbtn:hover{color:var(--dsw-alias-label-primary,#1a1a1a)}
.dshssh-segbtn[data-active="true"]{background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-primary,#1a1a1a);box-shadow:0 1px 2px rgba(0,0,0,.07)}
.dshssh-stats-cards{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:1px;border:1px solid var(--dsw-alias-border-l1,#e6e6e6);border-radius:12px;background:var(--dsw-alias-border-l1,#e6e6e6);overflow:hidden}
.dshssh-statcard{min-width:0;padding:13px 14px;background:var(--dsw-alias-bg-layer-1,#fff)}
.dshssh-statcard-top{display:flex;align-items:center;gap:7px;min-width:0}
.dshssh-statcard-icon{display:inline-flex;align-items:center;justify-content:center;flex:none;width:22px;height:22px;border-radius:6px;background:var(--dsw-alias-bg-layer-2,#f2f3f5);color:var(--dsw-alias-label-tertiary,#8a8a8a)}
.dshssh-statcard-label{min-width:0;font-size:11px;font-weight:550;line-height:1.35;color:var(--dsw-alias-label-secondary,#6b6b6b);overflow-wrap:anywhere}
.dshssh-statcard-value{margin-top:8px;font-size:22px;font-weight:700;line-height:1.15;color:var(--dsw-alias-label-primary,#1a1a1a);font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.dshssh-statcard-sub{margin-top:4px;font-size:10.5px;line-height:1.45;color:var(--dsw-alias-label-secondary,#6b6b6b);overflow-wrap:anywhere}
.dshssh-statspanel{min-width:0;padding:14px;border:1px solid var(--dsw-alias-border-l1,#e6e6e6);border-radius:12px;background:var(--dsw-alias-bg-layer-1,#fff)}
.dshssh-statspanel-head{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:10px}
.dshssh-statspanel-title{display:inline-flex;align-items:center;gap:6px;margin:0;font-size:12.5px;font-weight:650;color:var(--dsw-alias-label-primary,#1a1a1a)}
.dshssh-chart{display:flex;align-items:flex-end;gap:4px;height:150px;overflow-x:auto;padding-bottom:2px}
.dshssh-chart-col{display:flex;flex:1 1 0;min-width:8px;height:100%;flex-direction:column;align-items:stretch;justify-content:flex-end;gap:4px}
.dshssh-chart-track{display:flex;align-items:flex-end;height:120px;border-radius:3px;background:var(--dsw-alias-bg-layer-2,#f2f3f5);overflow:hidden}
.dshssh-chart-bar{width:100%;min-height:2px;border-radius:3px 3px 0 0;background:var(--dsw-alias-brand-primary,#4d6bfe);transition:height .2s ease}
.dshssh-chart-label{font-size:9px;line-height:1;color:var(--dsw-alias-label-tertiary,#8a8a8a);text-align:center;white-space:nowrap}
.dshssh-stats-tablewrap{overflow-x:auto;-webkit-overflow-scrolling:touch;overscroll-behavior-x:contain}
.dshssh-stats-table{min-width:680px;display:flex;flex-direction:column}
.dshssh-stats-row{display:grid;grid-template-columns:minmax(180px,2.2fr) 70px 80px 90px 80px 120px;gap:8px;align-items:center;padding:8px 2px;border-top:1px solid var(--dsw-alias-border-l1,#e6e6e6);font-size:12px;color:var(--dsw-alias-label-secondary,#6b6b6b);transition:background .15s ease}
.dshssh-stats-row:not(.dshssh-stats-row-head):hover{background:var(--dsw-alias-bg-layer-2,#f2f3f5);border-radius:8px}
.dshssh-stats-row-head{border-top:0;padding-top:0;font-size:10.5px;font-weight:600;color:var(--dsw-alias-label-tertiary,#8a8a8a);text-transform:uppercase;letter-spacing:.04em}
.dshssh-stats-hostcell{display:flex;flex-direction:column;gap:2px;min-width:0}
.dshssh-stats-hostcell strong{font-size:12.5px;color:var(--dsw-alias-label-primary,#1a1a1a);overflow-wrap:anywhere}
.dshssh-stats-hostsub{font-size:10.5px;color:var(--dsw-alias-label-tertiary,#8a8a8a);overflow-wrap:anywhere}
.dshssh-stats-running{align-self:flex-start;margin-top:2px;padding:1px 5px;border-radius:4px;background:color-mix(in srgb,var(--dsw-alias-state-success-primary,#2f8f46) 12%,transparent);color:var(--dsw-alias-state-success-primary,#2f8f46);font-size:9.5px;font-weight:600}
.dshssh-reclist{display:flex;flex-direction:column}
.dshssh-recitem{display:grid;grid-template-columns:90px minmax(80px,1fr) minmax(140px,1.5fr) minmax(80px,1fr);gap:8px;align-items:center;padding:7px 2px;border-top:1px solid var(--dsw-alias-border-l1,#e6e6e6);font-size:11.5px;color:var(--dsw-alias-label-secondary,#6b6b6b);transition:background .15s ease}
.dshssh-recitem:hover{background:var(--dsw-alias-bg-layer-2,#f2f3f5);border-radius:8px}
.dshssh-recitem:first-child{border-top:0}
.dshssh-recwhen{color:var(--dsw-alias-label-tertiary,#8a8a8a);white-space:nowrap}
.dshssh-rechost{font-weight:600;color:var(--dsw-alias-label-primary,#1a1a1a);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dshssh-recmeta{color:var(--dsw-alias-label-secondary,#6b6b6b)}
.dshssh-recfile{color:var(--dsw-alias-label-tertiary,#8a8a8a);font-family:var(--ds-font-family-code,ui-monospace,SFMono-Regular,Menlo,monospace);font-size:10.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dshssh-stats-loading{padding:28px;text-align:center;font-size:12px;color:var(--dsw-alias-label-tertiary,#8a8a8a);border:1px dashed var(--dsw-alias-border-l2,#d0d0d0);border-radius:12px}
.dshssh-stats-message{padding:8px 10px;border-radius:9px;font-size:12px;background:var(--dsw-alias-bg-layer-2,#f2f3f5);color:var(--dsw-alias-label-secondary,#6b6b6b)}
.dshssh-stats-message[data-tone="error"]{color:var(--dsw-alias-state-error-primary,#e5484d);background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#e5484d) 8%,transparent)}
.dshssh-stats-message[data-tone="success"]{color:var(--dsw-alias-state-success-primary,#2f8f46)}
.dshssh-tabs{flex:none;display:flex;align-items:center;gap:4px;flex-wrap:nowrap;min-width:0;padding:6px 10px;border-bottom:.5px solid var(--dsw-alias-border-l2,#d0d0d0);background:var(--dsw-alias-bg-base,#fafafa);overflow-x:auto;scrollbar-width:thin;-webkit-overflow-scrolling:touch;overscroll-behavior-x:contain}
.dshssh-tab{display:inline-flex;align-items:center;flex:none;min-width:0;max-width:260px;border:1px solid transparent;border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary,#6b6b6b)}
.dshssh-tab:hover{background:var(--dsw-alias-bg-layer-2,#f0f1f3)}
.dshssh-tab[data-active="true"]{background:var(--dsw-alias-bg-layer-1,#fff);border-color:var(--dsw-alias-border-l1,#e6e6e6);color:var(--dsw-alias-label-primary,#1a1a1a)}
.dshssh-tabmain{display:inline-flex;align-items:center;gap:6px;height:30px;min-width:0;padding:0 4px 0 10px;border:0;background:transparent;color:inherit;font:inherit;font-size:12.5px;cursor:pointer}
.dshssh-tab-hosts{height:32px;padding:0 12px;border:1px solid transparent;border-radius:9px;background:transparent;color:var(--dsw-alias-label-secondary,#6b6b6b);font:inherit;font-size:12.5px;cursor:pointer;white-space:nowrap}
.dshssh-tab-hosts:hover{background:var(--dsw-alias-bg-layer-2,#f0f1f3);color:var(--dsw-alias-label-primary,#1a1a1a)}
.dshssh-tab-hosts[data-active="true"]{background:var(--dsw-alias-bg-layer-1,#fff);border-color:var(--dsw-alias-border-l1,#e6e6e6);color:var(--dsw-alias-label-primary,#1a1a1a)}
.dshssh-tab-hostcount{margin-left:5px;font-size:10.5px;color:var(--dsw-alias-label-tertiary,#8a8a8a);font-variant-numeric:tabular-nums}
.dshssh-tabdot{width:7px;height:7px;border-radius:50%;flex:none;background:var(--dsw-alias-state-success-primary,#2f8f46)}
.dshssh-tabdot[data-state="exited"],.dshssh-tabdot[data-state="closed"]{background:var(--dsw-alias-label-tertiary,#8a8a8a)}
.dshssh-tabdot[data-state="failed"]{background:var(--dsw-alias-state-error-primary,#e5484d)}
.dshssh-tabdot[data-state="ask"]{background:var(--dsw-alias-brand-primary,#4d6bfe)}
.dshssh-tabdot[data-state="host"]{background:var(--dsw-alias-label-tertiary,#8a8a8a)}
.dshssh-tablabel{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.dshssh-tabstate{font-size:10.5px;color:var(--dsw-alias-label-tertiary,#8a8a8a);white-space:nowrap}
.dshssh-tabclose{display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;margin-right:4px;padding:0;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-tertiary,#8a8a8a);cursor:pointer;flex:none}
.dshssh-tabclose:hover{background:var(--dsw-alias-bg-layer-2,#f0f1f3);color:var(--dsw-alias-label-primary,#1a1a1a)}
.dshssh-tab-add{display:inline-flex;align-items:center;justify-content:center;width:28px;height:30px;flex:none;border:1px dashed var(--dsw-alias-border-l2,#d0d0d0);border-radius:7px;background:transparent;color:var(--dsw-alias-label-tertiary,#8a8a8a);cursor:pointer;transition:background .15s ease,border-color .15s ease,color .15s ease}
.dshssh-tab-add:hover{background:var(--dsw-alias-bg-layer-2,#f0f1f3);border-color:var(--dsw-alias-brand-primary,#4d6bfe);color:var(--dsw-alias-brand-primary,#4d6bfe)}
.dshssh-tab-more{display:none;align-items:center;justify-content:center;width:40px;height:40px;flex:none;padding:0;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-tertiary,#8a8a8a);cursor:pointer}
.dshssh-tab-more:hover{background:var(--dsw-alias-bg-layer-2,#f0f1f3);color:var(--dsw-alias-label-primary,#1a1a1a)}
.dshssh-menubackdrop{position:fixed;inset:0;z-index:1090}
.dshssh-menu{position:fixed;z-index:1100;min-width:196px;max-width:280px;padding:5px;display:flex;flex-direction:column;gap:1px;border:1px solid var(--dsw-alias-border-l2,#d0d0d0);border-radius:11px;background:var(--dsw-alias-bg-overlay,#fff);box-shadow:0 12px 34px rgba(0,0,0,.22);font-family:var(--dsw-font-family,-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif);font-size:12.5px}
.dshssh-menuitem{display:flex;align-items:center;width:100%;height:30px;padding:0 10px;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary,#6b6b6b);font:inherit;text-align:left;cursor:pointer;white-space:nowrap}
.dshssh-menuitem:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2,#f0f1f3);color:var(--dsw-alias-label-primary,#1a1a1a)}
.dshssh-menuitem:disabled{opacity:.4;cursor:default}
.dshssh-menuitem[data-tone="danger"]{color:var(--dsw-alias-state-error-primary,#e5484d)}
.dshssh-menuitem[data-tone="danger"]:hover:not(:disabled){background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#e5484d) 9%,var(--dsw-alias-bg-layer-1,#fff));color:var(--dsw-alias-state-error-primary,#e5484d)}
.dshssh-menusep{height:1px;margin:4px 6px;background:var(--dsw-alias-border-l1,#e6e6e6)}
.dshssh-termwrap{display:flex;flex:1;flex-direction:column;min-width:0;min-height:0;overflow:hidden}
.dshssh-termview{display:flex;flex:1;flex-direction:column;gap:0;min-width:0;min-height:0;overflow:hidden}
.dshssh-termview:fullscreen,.dshssh-termview:-webkit-full-screen{display:flex;flex-direction:column;width:100vw;height:100vh;box-sizing:border-box;padding:calc(12px + env(safe-area-inset-top,0px)) calc(12px + env(safe-area-inset-right,0px)) calc(12px + env(safe-area-inset-bottom,0px)) calc(12px + env(safe-area-inset-left,0px));gap:10px;background:var(--dsw-alias-bg-base,#fafafa);overflow:hidden}
.dshssh-termview:fullscreen .dshssh-termhost,.dshssh-termview:-webkit-full-screen .dshssh-termhost{flex:1 1 auto;height:auto;min-height:0;max-height:none;border-radius:10px}
.dshssh-termhead{flex:none;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:6px 12px;border-bottom:.5px solid var(--dsw-alias-border-l1,#e6e6e6);background:var(--dsw-alias-bg-layer-1,#fff)}
.dshssh-termmeta{display:flex;align-items:center;gap:6px 12px;flex-wrap:wrap;min-width:0;font-size:12.5px}
.dshssh-termalias{font-weight:650;font-size:14px;color:var(--dsw-alias-label-primary,#1a1a1a);overflow-wrap:anywhere}
.dshssh-termsub{color:var(--dsw-alias-label-secondary,#6b6b6b)}
.dshssh-termstate{display:inline-flex;align-items:center;gap:5px;font-size:11.5px;white-space:nowrap;color:var(--dsw-alias-label-secondary,#6b6b6b)}
.dshssh-termstate::before{content:"";width:7px;height:7px;border-radius:50%;display:inline-block;background:var(--dsw-alias-state-success-primary,#2f8f46)}
.dshssh-termstate[data-state="exited"]::before,.dshssh-termstate[data-state="closed"]::before{background:var(--dsw-alias-label-tertiary,#8a8a8a)}
.dshssh-termstate[data-state="failed"]::before{background:var(--dsw-alias-state-error-primary,#e5484d)}
.dshssh-rec{display:inline-flex;align-items:center;height:18px;padding:0 5px;border-radius:4px;background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#e5484d) 12%,transparent);color:var(--dsw-alias-state-error-primary,#e5484d);font-size:9.5px;font-weight:700;line-height:1;letter-spacing:.05em}
.dshssh-termactions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.dshssh-termmore{display:none;align-items:center;justify-content:center;width:40px;height:40px;flex:none;padding:0;border:1px solid transparent;border-radius:9px;background:transparent;color:var(--dsw-alias-label-secondary,#6b6b6b);cursor:pointer}
.dshssh-termmore:hover{background:var(--dsw-alias-bg-layer-2,#f0f1f3);color:var(--dsw-alias-label-primary,#1a1a1a)}
.dshssh-termhost{flex:1;width:100%;height:auto;min-height:0;overflow:hidden;border:0;border-radius:0;background:var(--dsw-alias-bg-base,#fafafa);color:var(--dsw-alias-label-primary,#1a1a1a)}
.dshssh-termhost .xterm{height:100%;padding:6px}
.dshssh-termfoot{flex:none;padding:4px 12px;font-size:11.5px;color:var(--dsw-alias-label-tertiary,#8a8a8a);overflow-wrap:anywhere}
.dshssh-termhint{flex:none;padding:4px 12px;font-size:11.5px;color:var(--dsw-alias-label-tertiary,#8a8a8a);overflow-wrap:anywhere}
.dshssh-termview>.dshssh-error{flex:none;padding:6px 12px 0}
.dshssh-askview{display:flex;flex:1;flex-direction:column;gap:0;min-width:0;min-height:0;overflow:hidden}
.dshssh-askhead{flex:none;display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:6px 12px;border-bottom:.5px solid var(--dsw-alias-border-l1,#e6e6e6);background:var(--dsw-alias-bg-layer-1,#fff)}
.dshssh-asktitle{font-size:13px;font-weight:650;color:var(--dsw-alias-label-primary,#1a1a1a);overflow-wrap:anywhere}
.dshssh-asktargetpick{display:inline-flex;align-items:center;gap:6px;min-width:0;max-width:min(360px,55vw)}
.dshssh-asktargetlabel{flex:none;font-size:11.5px;color:var(--dsw-alias-label-tertiary,#8a8a8a)}
.dshssh-askselect{min-width:0;max-width:260px;height:28px;padding:0 8px;border:.5px solid var(--dsw-alias-border-l2,#d0d0d0);border-radius:6px;background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-primary,#1a1a1a);font:inherit;font-size:12px;outline:none}
.dshssh-askselect:focus-visible{border-color:var(--dsw-alias-brand-primary,#4d6bfe);outline:2px solid var(--dsw-alias-brand-primary,#4d6bfe);outline-offset:1px}
.dshssh-askselect:disabled{opacity:.6}
.dshssh-askview>.dshssh-error{flex:none;padding:6px 12px 0}
.dshssh-asksession{display:flex;flex:1;flex-direction:column;height:auto;min-height:0;overflow:hidden;border:0;border-radius:0;background:var(--dsw-alias-bg-layer-1,#fff)}
.dshssh-asknative{display:flex;flex:1;flex-direction:column;width:100%;min-width:0;min-height:0}
.dshssh-asknative>.dshssh-error{padding:8px 12px 0}
.dshssh-asknative-body{display:flex;flex:1;width:100%;min-width:0;min-height:0}
.dshssh-asknative-body>*{flex:1;min-width:0;min-height:0}
.dshssh-askplaceholder{display:flex;flex:1;min-height:0;align-items:center;justify-content:center;padding:24px;text-align:center;color:var(--dsw-alias-label-secondary,#6b6b6b);font-size:12px}
.dshssh-askplaceholder-inner{display:flex;flex-direction:column;align-items:center;gap:10px}
.dshssh-spinner{width:12px;height:12px;border:2px solid currentColor;border-right-color:transparent;border-radius:50%;display:inline-block;flex:none;opacity:.75;animation:dshssh-spin .8s linear infinite}
.dshssh-spin{animation:dshssh-rotate .9s linear infinite}
@keyframes dshssh-spin{to{transform:rotate(360deg)}}
@keyframes dshssh-rotate{to{transform:rotate(360deg)}}
.dshssh-modalbackdrop{position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(0,0,0,.38)}
.dshssh-modal{width:min(560px,100%);max-height:min(82vh,760px);overflow:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;border:1px solid var(--dsw-alias-border-l2,#d0d0d0);border-radius:16px;background:var(--dsw-alias-bg-overlay,#fff);color:var(--dsw-alias-label-primary,#1a1a1a);box-shadow:0 18px 50px rgba(0,0,0,.24);font-family:var(--dsw-font-family,-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif);font-size:14px;line-height:1.5}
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
@container (max-width:960px){
  .dshssh-stats-cards{grid-template-columns:repeat(3,minmax(0,1fr))}
  .dshssh-statcard:last-child:nth-child(odd){grid-column:span 2}
}
@media (pointer: coarse){
  .dshssh-hostmore,.dshssh-tab-more,.dshssh-termmore{display:inline-flex}
  .dshssh-header .dshssh-btn{flex:none;height:40px;padding:0 12px;font-size:13px;touch-action:manipulation}
  .dshssh-btn{height:40px;padding:0 14px;font-size:13px;touch-action:manipulation}
  .dshssh-btn-sm{height:40px;padding:0 12px;border-radius:9px;font-size:12.5px}
  .dshssh-iconbtn{width:40px;height:40px}
  .dshssh-searchinput,.dshssh-input,.dshssh-textarea,.dshssh-askselect{font-size:16px}
  .dshssh-input{height:40px}
  .dshssh-hostlist .dshssh-search{height:44px}
  .dshssh-askselect{height:40px}
  .dshssh-searchclear{width:40px;height:40px;margin-right:-6px}
  .dshssh-tabs{padding:6px 8px;gap:6px}
  .dshssh-tabmain{height:40px;padding:0 6px 0 10px}
  .dshssh-tabclose{width:40px;height:40px}
  .dshssh-tab-add{width:40px;height:40px}
  .dshssh-hostlistitem{padding:9px 10px;border-radius:8px}
  .dshssh-hostlistdot{margin-top:5px}
  .dshssh-hostlistalias{font-size:14px;line-height:1.35}
  .dshssh-hostlistendpoint{font-size:12px;line-height:1.4}
  .dshssh-hostlistmeta{margin-top:1px}
  .dshssh-totpitem{height:44px}
  .dshssh-totpcopy{height:40px;min-width:40px;padding:0 10px;font-size:12.5px}
  .dshssh-totpremove{width:40px;height:40px}
  .dshssh-segbtn{height:40px}
  .dshssh-menuitem{height:40px}
  .dshssh-action-error-close{width:40px;height:40px}
  .dshssh-termhost .xterm-helper-textarea{font-size:16px!important}
  .dshssh-root button,.dshssh-root select{touch-action:manipulation}
}
@media (pointer: coarse) and (max-width: 900px){
  .dshssh-drawerclose{display:inline-flex}
}
@container (max-width:900px){
  .dshssh-header{gap:6px;padding:8px 12px}
  .dshssh-heading{flex:1;min-width:0}
  .dshssh-sub{font-size:11px}
  .dshssh-headactions{flex:1 1 auto;min-width:0;max-width:100%;flex-wrap:nowrap;overflow-x:auto;padding-bottom:2px;scrollbar-width:none;overscroll-behavior:contain}
  .dshssh-headactions::-webkit-scrollbar{display:none}
  .dshssh-header .dshssh-btn{flex:none;height:40px;padding:0 12px;font-size:13px;touch-action:manipulation}
  .dshssh-btn{height:40px;padding:0 14px;font-size:13px;touch-action:manipulation}
  .dshssh-btn-sm{height:40px;padding:0 12px;border-radius:9px;font-size:12.5px}
  .dshssh-iconbtn{width:40px;height:40px}
  .dshssh-mobilehostsbtn{display:inline-flex}
  .dshssh-totpbar{margin:6px 12px 0;padding:6px 8px;flex-wrap:wrap;max-height:32vh;max-height:32dvh;overflow-x:hidden;overflow-y:auto;overscroll-behavior:contain}
  .dshssh-totpbar .dshssh-totpitem{flex:1 1 100%;max-width:100%;height:44px}
  .dshssh-totplabel{flex:1 1 auto;max-width:none}
  .dshssh-totpcopy{height:40px;min-width:40px;padding:0 10px;font-size:12.5px}
  .dshssh-totpremove{width:40px;height:40px}
  .dshssh-warnings{margin:6px 12px 0;padding:8px 10px}
  .dshssh-workspace{flex-direction:column}
  .dshssh-hostlist{display:none;position:absolute;top:0;left:0;bottom:0;width:min(380px,88vw);max-width:none;height:100%;max-height:none;z-index:60;border-right:.5px solid var(--dsw-alias-border-l2,#d0d0d0);border-bottom:0;box-shadow:var(--dsw-elevation-panel,0 12px 34px rgba(0,0,0,.22))}
  .dshssh-hostlist[data-open="true"]{display:flex}
  .dshssh-hostlistbackdrop{display:block;position:absolute;inset:0;z-index:55;background:var(--dsw-alias-bg-mask-1,color-mix(in srgb,#000 38%,transparent))}
  .dshssh-hostlist .dshssh-toolbar{padding:8px}
  .dshssh-hostlist .dshssh-search{height:44px}
  .dshssh-searchinput,.dshssh-input,.dshssh-textarea,.dshssh-askselect{font-size:16px}
  .dshssh-input{height:40px}
  .dshssh-askselect{height:40px}
  .dshssh-searchclear{width:40px;height:40px;margin-right:-6px}
  .dshssh-hostlistitem{padding:9px 10px;border-radius:8px;touch-action:manipulation}
  .dshssh-hostlistdot{margin-top:5px}
  .dshssh-hostlistalias{font-size:14px;line-height:1.35}
  .dshssh-hostlistendpoint{font-size:12px;line-height:1.4}
  .dshssh-hostlistmeta{margin-top:1px}
  .dshssh-detailpane{flex:1;min-height:0}
  .dshssh-detailbody[data-mode="host"],.dshssh-detailbody[data-mode="stats"]{padding:12px}
  .dshssh-tabs{padding:6px 8px;gap:6px}
  .dshssh-tabmain{height:40px;padding:0 6px 0 10px}
  .dshssh-tabclose{width:40px;height:40px}
  .dshssh-tab-add{width:40px;height:40px}
  .dshssh-hostdetailhead{padding:12px}
  .dshssh-hostdetailactions{width:100%}
  .dshssh-hostdetailactions .dshssh-btn{flex:1 1 auto;min-width:92px}
  .dshssh-details{padding:14px}
  .dshssh-termhead{padding:8px 12px;gap:6px}
  .dshssh-termactions{gap:6px}
  .dshssh-askhead{padding:8px 12px;gap:8px}
  .dshssh-footer{padding:6px 12px}
  .dshssh-action-error{margin:0 12px 8px}
  .dshssh-action-error-close{width:40px;height:40px}
  .dshssh-chart-col{min-width:30px}
  .dshssh-actionbtn{height:40px;padding:0 10px}
  .dshssh-chip{height:40px}
  .dshssh-tab-hosts{height:40px}
  .dshssh-termhost .xterm-helper-textarea{font-size:16px!important}
  .dshssh-detail-grid{grid-template-columns:minmax(96px,130px) minmax(0,1fr)}
  .dshssh-stats-actions{width:100%}
  .dshssh-stats-actions .dshssh-segmented{width:100%}
  .dshssh-stats-actions .dshssh-segbtn{flex:1;height:40px;padding:0 12px;font-size:12.5px}
  .dshssh-segbtn{height:40px}
  .dshssh-recitem{grid-template-columns:80px minmax(0,1fr)}
  .dshssh-recmeta,.dshssh-recfile{grid-column:2}
  .dshssh-menuitem{height:40px}
  .dshssh-root button,.dshssh-root select{touch-action:manipulation}
}
@container (max-width:600px){
  .dshssh-hostmore,.dshssh-tab-more,.dshssh-termmore,.dshssh-drawerclose{display:inline-flex}
  .dshssh-stats-cards{grid-template-columns:repeat(2,minmax(0,1fr))}
  .dshssh-header{display:grid;grid-template-columns:minmax(0,1fr) auto;grid-template-areas:"heading fullscreen" "actions actions";align-items:center;gap:6px;padding:8px 12px}
  .dshssh-heading{grid-area:heading;width:100%}
  .dshssh-headactions{grid-area:actions;width:100%;flex-wrap:wrap;overflow-x:visible;padding-bottom:0}
  .dshssh-headerfs{grid-area:fullscreen;justify-self:end}
  .dshssh-header .dshssh-btn{height:40px;padding:0 10px;font-size:12.5px}
  .dshssh-asktargetpick{flex:1 1 100%;max-width:none}
  .dshssh-askselect{width:100%;max-width:none}
  .dshssh-stats-tablewrap{overflow-x:visible}
  .dshssh-stats-table{min-width:0;gap:8px}
  .dshssh-stats-row-head{display:none}
  .dshssh-stats-row{grid-template-columns:minmax(0,1fr);gap:6px;padding:10px 12px;border:1px solid var(--dsw-alias-border-l1,#e6e6e6);border-radius:10px;background:var(--dsw-alias-bg-layer-1,#fff)}
  .dshssh-stats-row:not(.dshssh-stats-row-head):hover{background:var(--dsw-alias-bg-layer-1,#fff);border-radius:10px}
  .dshssh-stats-row>span[data-label]{grid-column:1;display:flex;align-items:flex-start;justify-content:space-between;gap:12px;min-width:0;text-align:right;overflow-wrap:anywhere}
  .dshssh-stats-row>span[data-label]::before{content:attr(data-label);flex:none;color:var(--dsw-alias-label-tertiary,#8a8a8a);font-size:11px;text-align:left}
  .dshssh-recitem{grid-template-columns:minmax(0,1fr);gap:4px;padding:10px 12px;border:1px solid var(--dsw-alias-border-l1,#e6e6e6);border-radius:10px;background:var(--dsw-alias-bg-layer-1,#fff)}
  .dshssh-recitem:first-child{border-top:1px solid var(--dsw-alias-border-l1,#e6e6e6)}
  .dshssh-recwhen,.dshssh-rechost,.dshssh-recmeta,.dshssh-recfile{grid-column:1}
  .dshssh-rechost,.dshssh-recfile{white-space:normal;overflow-wrap:anywhere;text-overflow:clip}
  .dshssh-recfile{overflow:visible}
  .dshssh-pre{white-space:pre;overflow-wrap:normal}
}
@media (max-width:900px){
  .dshssh-modalbackdrop{padding:calc(16px + env(safe-area-inset-top,0px)) calc(16px + env(safe-area-inset-right,0px)) calc(16px + env(safe-area-inset-bottom,0px)) calc(16px + env(safe-area-inset-left,0px))}
  .dshssh-modal{max-height:calc(100vh - 32px - env(safe-area-inset-top,0px) - env(safe-area-inset-bottom,0px));max-height:calc(100dvh - 32px - env(safe-area-inset-top,0px) - env(safe-area-inset-bottom,0px))}
  .dshssh-menuitem{height:40px}
}
@media (max-width:600px){
  .dshssh-modalbackdrop{align-items:flex-end;padding:0}
  .dshssh-modal{width:100%;max-width:none;max-height:calc(100vh - env(safe-area-inset-top,0px) - 12px);max-height:calc(100dvh - env(safe-area-inset-top,0px) - 12px);border-radius:16px 16px 0 0;border-left:0;border-right:0;border-bottom:0}
  .dshssh-modal-head{padding:14px calc(16px + env(safe-area-inset-right,0px)) 0 calc(16px + env(safe-area-inset-left,0px))}
  .dshssh-modal-body{padding:14px calc(16px + env(safe-area-inset-right,0px)) calc(18px + env(safe-area-inset-bottom,0px)) calc(16px + env(safe-area-inset-left,0px))}
  .dshssh-modal .dshssh-iconbtn{width:40px;height:40px}
  .dshssh-modal .dshssh-btn{height:40px;padding:0 14px;font-size:13px}
  .dshssh-modal .dshssh-btn-sm{height:40px;padding:0 12px;border-radius:9px;font-size:12.5px}
  .dshssh-modal .dshssh-input{height:40px}
  .dshssh-modal .dshssh-input,.dshssh-modal .dshssh-textarea{font-size:16px}
  .dshssh-menu{left:calc(8px + env(safe-area-inset-left,0px))!important;right:calc(8px + env(safe-area-inset-right,0px))!important;top:auto!important;bottom:calc(8px + env(safe-area-inset-bottom,0px))!important;width:auto;min-width:0;max-width:none;max-height:calc(100vh - 24px - env(safe-area-inset-top,0px) - env(safe-area-inset-bottom,0px));max-height:calc(100dvh - 24px - env(safe-area-inset-top,0px) - env(safe-area-inset-bottom,0px));overflow-y:auto;overscroll-behavior:contain;padding:6px;border-radius:14px}
  .dshssh-menuitem{height:44px;padding:0 12px;font-size:14px}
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

    async function fetchStats(period) {
      const response = await fetch(`${API}?stats=${encodeURIComponent(period)}`, {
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
      return payload.stats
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
      let dataKey = null
      let updatedAt = 0
      const updatedAtListeners = new Set()

      function setState(patch) {
        state = { ...state, ...patch }
        for (const listener of [...listeners]) listener()
      }

      function setUpdatedAt(value) {
        const next = Number(value) || 0
        if (next === updatedAt) return
        updatedAt = next
        for (const listener of [...updatedAtListeners]) listener()
      }

      function applySnapshot(payload) {
        const data = normalizeData(payload)
        const nextKey = JSON.stringify(data, (key, value) => (key === 'generatedAt' ? undefined : value))
        setUpdatedAt(data.generatedAt)
        if (state.status === 'ready' && state.error === null && nextKey === dataKey) return false
        dataKey = nextKey
        setState({ status: 'ready', data, error: null })
        return true
      }

      async function load(force = false) {
        if (inflight) return inflight
        const started = revision
        if (state.status === 'idle' || (force && state.status === 'error')) setState({ status: 'loading' })
        const task = fetchSnapshot(force === true)
          .then((payload) => {
            if (started === revision) {
              applySnapshot(payload)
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
        const op = body && typeof body === 'object' ? body.op : undefined
        if (op !== 'connection.write' && op !== 'connection.resize') revision += 1
        if (payload && payload.snapshot) {
          revision += 1
          applySnapshot(payload.snapshot)
        }
        return payload
      }

      return {
        getSnapshot: () => state,
        subscribe: (listener) => {
          listeners.add(listener)
          return () => listeners.delete(listener)
        },
        subscribeUpdatedAt: (listener) => {
          updatedAtListeners.add(listener)
          return () => updatedAtListeners.delete(listener)
        },
        getUpdatedAt: () => updatedAt,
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
          type: 'button', className: 'dshssh-iconbtn', onClick: onClose,
          'aria-label': closeLabel ?? title, title: closeLabel ?? title,
        }, h(IconClose, { size: 16 }))),
      h('div', { className: 'dshssh-modal-body' }, children)))
    }

    /* ---------- dialogs ---------- */

    function ConfirmDialog({ title, message, confirmLabel, confirmTitle, tone = 'default', t, onClose, onConfirm }) {
      const confirmText = confirmLabel ?? t('action.confirm')
      const confirmHint = confirmTitle ?? confirmText
      return h(Modal, { title, closeLabel: t('action.close'), onClose },
        h('div', { className: 'dshssh-form' },
          h('div', { className: 'dshssh-confirm-message' }, message),
          h('div', { className: 'dshssh-form-actions' },
            h('button', { type: 'button', className: 'dshssh-btn', onClick: onClose }, t('action.cancel')),
            h('button', {
              type: 'button',
              className: `dshssh-btn ${tone === 'danger' ? 'dshssh-btn-danger' : 'dshssh-btn-primary'}`,
              title: confirmHint,
              'aria-label': confirmHint,
              onClick: onConfirm,
            }, confirmText))))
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
      const saveOnlyLabel = mode === 'add' ? t('adhoc.saveShort') : t('action.save')
      const saveOnlyTitle = mode === 'add' ? t('adhoc.save') : t('action.save')
      const saveConnectTitle = t('adhoc.saveConnect')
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
            title: saveOnlyTitle, 'aria-label': saveOnlyTitle,
            onClick: () => void submit(false),
          }, saveOnlyLabel),
          h('button', {
            type: 'submit', className: 'dshssh-btn dshssh-btn-primary', disabled: busy,
            title: saveConnectTitle, 'aria-label': saveConnectTitle,
          }, busy ? t('host.connecting') : t('adhoc.saveConnectShort')))))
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

    function HostDetails({ host, t, onSavePref }) {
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
      return h('div', { className: 'dshssh-details' },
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
                title: t('host.saveMeta'), 'aria-label': t('host.saveMeta'),
                onClick: () => void save(),
              }, saving ? h(React.Fragment, null, h(Spinner), t('action.save')) : t('action.save')),
              saved && h('span', { className: 'dshssh-saved', role: 'status' }, t('host.saved'))))))
    }

    function HostListItem({
      host, t, active, connecting, connectingAny, existingConnection,
      connectionCount, onSelect, onMenu,
    }) {
      const statusText = connecting
        ? t('host.connecting')
        : existingConnection
          ? connectionStateText(t, existingConnection.state)
          : null
      const menuLabel = t('host.menu.label')
      return h('div', { className: 'dshssh-hostlistrow' },
        h('button', {
          type: 'button',
          className: 'dshssh-hostlistitem',
          'aria-current': active ? 'page' : undefined,
          'data-active': active,
          'data-connecting': connecting || undefined,
          id: `dshssh-row-${encodeURIComponent(host.key)}`,
          onClick: () => onSelect(host),
          onContextMenu: (event) => onMenu(event, host),
        },
        h('span', {
          className: 'dshssh-hostlistdot',
          'data-state': connecting ? 'connecting' : existingConnection?.state ?? 'idle',
          'aria-hidden': 'true',
        }),
        h('span', { className: 'dshssh-hostlistmain' },
          h('span', { className: 'dshssh-hostlistalias' }, host.alias),
          h('span', { className: 'dshssh-hostlistendpoint dshssh-mono' },
            `${host.user ? `${host.user}@` : ''}${host.hostname}${host.port && host.port !== 22 ? `:${host.port}` : ''}`),
          (statusText || connectionCount > 0 || host.proxyJump) && h('span', { className: 'dshssh-hostlistmeta' },
            host.proxyJump && h('span', { className: 'dshssh-pill' }, t('badge.jump', { jump: host.proxyJump })),
            statusText && h('span', {
              className: 'dshssh-pill',
              'data-state': connecting ? 'connecting' : existingConnection?.state,
            }, statusText),
            connectionCount > 0 && h('span', { className: 'dshssh-hostlistcount' },
              t('footer.connections', { count: connectionCount }))))),
        h('button', {
          type: 'button',
          className: 'dshssh-hostmore',
          title: menuLabel,
          'aria-label': menuLabel,
          'aria-haspopup': 'menu',
          onClick: (event) => { event.stopPropagation(); onMenu(event, host) },
        }, h(IconMore, { size: 16 })))
    }

    /* ---------- main panel ---------- */

    const TERMINAL_FONT_STACK = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace'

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

    let inputSessionOrder = 0
    function nextInputSession() {
      const now = Date.now() * 1000
      inputSessionOrder = Math.max(now, inputSessionOrder + 1)
      return {
        id: `${inputSessionOrder.toString(36)}-${Math.random().toString(36).slice(2, 10)}`,
        order: inputSessionOrder,
      }
    }

    const TERMINAL_RESPONSE_PATTERN = /^(?:\x1b\[(?:[?>]?(?:\d*(?:;\d*)*)?[cRnIO]|[?>]?(?:\d*(?:;\d*)*)\$y|\d*(?:;\d*)*t)|\x1b\][0-9]+;[^\x07\x1b]*(?:\x07|\x1b\\)|\x1bP[^\x1b]*\x1b\\)+$/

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

    function ConnectionTerminal({
      connection, displayAlias, t, apiPost, theme, onClose, onReconnect, onRefresh, transcriptRef, onAsk, onHostChange,
    }) {
      const hostRef = useRef(null)
      const viewRef = useRef(null)
      const termRef = useRef(null)
      const fitRef = useRef(null)
      const askRef = useRef(onAsk)
      const hostChangeRef = useRef(onHostChange)
      const [status, setStatus] = useState(connection.state)
      const [exitInfo, setExitInfo] = useState({ exitCode: connection.exitCode, signal: connection.signal })
      const [error, setError] = useState(null)
      const [truncated, setTruncated] = useState(false)
      const [pasteHint, setPasteHint] = useState(false)
      const [contextMenu, setContextMenu] = useState(null)
      const [fullscreen, setFullscreen] = useState(false)
      const shownAlias = displayAlias || connection.alias

      useEffect(() => {
        askRef.current = onAsk
      }, [onAsk])

      useEffect(() => {
        hostChangeRef.current = onHostChange
      }, [onHostChange])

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
        if (!contextMenu) return undefined
        const onKey = (event) => {
          if (event.key !== 'Escape') return
          event.preventDefault()
          event.stopPropagation()
          setContextMenu(null)
          try { termRef.current?.focus?.() } catch { /* Focus is best effort. */ }
        }
        window.addEventListener('keydown', onKey, true)
        return () => window.removeEventListener('keydown', onKey, true)
      }, [contextMenu])

      useEffect(() => {
        if (typeof document === 'undefined') return undefined
        const updateFullscreen = () => {
          const view = viewRef.current
          const active = Boolean(view)
            && (document.fullscreenElement === view || document.webkitFullscreenElement === view)
          setFullscreen(active)
          requestAnimationFrame(() => {
            fitRef.current?.()
            try { termRef.current?.focus?.() } catch { /* Focus is best effort. */ }
          })
        }
        document.addEventListener('fullscreenchange', updateFullscreen)
        document.addEventListener('webkitfullscreenchange', updateFullscreen)
        return () => {
          document.removeEventListener('fullscreenchange', updateFullscreen)
          document.removeEventListener('webkitfullscreenchange', updateFullscreen)
        }
      }, [])

      useEffect(() => {
        const host = hostRef.current
        if (!host) return undefined
        const term = new Terminal({
          minimumContrastRatio: 1,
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
        let transcriptEntry = null
        if (transcriptRef) {
          transcriptEntry = {
            connectionId: connection.id,
            getSelection: () => {
              try { return term.getSelection() } catch { return '' }
            },
            getRecent: () => terminalRecentText(term),
            focus: () => {
              try { term.focus() } catch { /* Focus is best effort. */ }
            },
          }
          transcriptRef.current = transcriptEntry
        }
        const controller = new AbortController()
        const maxInputInflight = 3
        let pendingInput = ''
        let inputChunks = []
        let inputScheduled = false
        let inputInflight = 0
        let inputSeq = 0
        let inputSession = nextInputSession()
        let resizeTimer = null
        let lastCols = connection.cols
        let lastRows = connection.rows
        let ended = false

        function dispatchInputChunk(chunk) {
          const session = inputSession
          const seq = inputSeq
          inputSeq += 1
          inputInflight += 1
          void apiPost({
            op: 'connection.write',
            id: connection.id,
            data: chunk,
            session: session.id,
            sessionOrder: session.order,
            seq,
          }).catch((failure) => {
            if (!controller.signal.aborted) setError(errorMessage(failure))
            if (inputSession === session) {
              inputSession = nextInputSession()
              inputSeq = 0
            }
          }).finally(() => {
            inputInflight -= 1
            pumpInput()
          })
        }
        function pumpInput() {
          while (inputInflight < maxInputInflight) {
            if (inputChunks.length === 0) {
              if (!pendingInput) break
              const data = pendingInput
              pendingInput = ''
              inputChunks = splitTerminalInput(data)
            }
            const chunk = inputChunks.shift()
            if (!chunk) continue
            dispatchInputChunk(chunk)
          }
        }
        function scheduleInputFlush() {
          if (inputScheduled) return
          inputScheduled = true
          queueMicrotask(() => {
            inputScheduled = false
            pumpInput()
          })
        }
        const coreService = term._core?.coreService
        let userInputPending = false
        let userInputDisposable = null
        const markUserInput = () => {
          userInputPending = true
          queueMicrotask(() => { userInputPending = false })
        }
        if (coreService && typeof coreService.onUserInput === 'function') {
          try {
            userInputDisposable = coreService.onUserInput(markUserInput)
          } catch {
            userInputDisposable = null
          }
        }
        const input = term.onData((data) => {
          if (!userInputPending
            && term.buffer?.active?.type !== 'alternate'
            && TERMINAL_RESPONSE_PATTERN.test(data)) {
            return
          }
          pendingInput += data
          scheduleInputFlush()
        })
        let promptHost = null
        let promptScanTimer = null
        const reportPromptHost = () => {
          const host = terminalPromptHost(term)
          if (!host || host === promptHost) return
          promptHost = host
          hostChangeRef.current?.(connection.id, host)
        }
        const schedulePromptScan = () => {
          if (promptScanTimer !== null) return
          promptScanTimer = setTimeout(() => {
            promptScanTimer = null
            reportPromptHost()
          }, 60)
        }
        const writeParsed = typeof term.onWriteParsed === 'function'
          ? term.onWriteParsed(schedulePromptScan)
          : null
        const notePasteMode = (text) => {
          if (!text.includes('\n')) return
          let bracketed = false
          try { bracketed = term.modes?.bracketedPasteMode === true } catch { bracketed = false }
          if (!bracketed) setPasteHint(true)
        }
        const helperTextarea = term.textarea
        let composing = false
        let allowPaste = false
        let allowPasteTimer = null
        let helperClearTimer = null
        const clearHelperTextarea = () => {
          if (!helperTextarea || composing) return
          try {
            if (helperTextarea.value) helperTextarea.value = ''
            if (typeof helperTextarea.setSelectionRange === 'function') {
              helperTextarea.setSelectionRange(0, 0)
            }
          } catch { /* Best effort. */ }
        }
        const scheduleHelperClear = () => {
          if (!helperTextarea) return
          if (helperClearTimer !== null) clearTimeout(helperClearTimer)
          helperClearTimer = setTimeout(() => {
            helperClearTimer = null
            clearHelperTextarea()
          }, 0)
        }
        const onCompositionStart = () => { composing = true }
        const onCompositionEnd = () => { composing = false }
        const onHelperFocus = () => { clearHelperTextarea() }
        if (helperTextarea) {
          helperTextarea.addEventListener('compositionstart', onCompositionStart, true)
          helperTextarea.addEventListener('compositionend', onCompositionEnd, true)
          helperTextarea.addEventListener('focus', onHelperFocus, true)
        }
        const armPaste = () => {
          allowPaste = true
          if (allowPasteTimer !== null) clearTimeout(allowPasteTimer)
          allowPasteTimer = setTimeout(() => {
            allowPasteTimer = null
            allowPaste = false
          }, 1000)
        }
        const guardPaste = (event) => {
          if (!allowPaste) {
            event.preventDefault()
            event.stopImmediatePropagation()
            return
          }
          allowPaste = false
          if (allowPasteTimer !== null) {
            clearTimeout(allowPasteTimer)
            allowPasteTimer = null
          }
          const text = event.clipboardData?.getData('text/plain')
          if (typeof text === 'string') notePasteMode(normalizeClipboardText(text))
        }
        host.addEventListener('paste', guardPaste, true)
        host.addEventListener('keydown', markUserInput, true)
        host.addEventListener('input', markUserInput, true)
        host.addEventListener('paste', markUserInput, true)
        host.addEventListener('mouseup', scheduleHelperClear, true)
        host.addEventListener('click', scheduleHelperClear, true)
        host.addEventListener('focusin', clearHelperTextarea, true)
        const openTerminalMenu = (event) => {
          event.preventDefault()
          event.stopPropagation()
          clearHelperTextarea()
          const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 1280
          const viewportHeight = typeof window !== 'undefined' ? window.innerHeight : 800
          setContextMenu({
            x: Math.max(8, Math.min(event.clientX, viewportWidth - 220)),
            y: Math.max(8, Math.min(event.clientY, viewportHeight - 140)),
          })
          try { term.focus() } catch { /* Focus is best-effort. */ }
        }
        host.addEventListener('contextmenu', openTerminalMenu, true)
        const blockRightMouse = (event) => {
          if (event.button === 1) {
            event.preventDefault()
            event.stopPropagation()
          } else if (event.button === 2) {
            event.stopPropagation()
          }
        }
        host.addEventListener('mousedown', blockRightMouse, true)
        host.addEventListener('mouseup', blockRightMouse, true)
        host.addEventListener('auxclick', blockRightMouse, true)
        const copySelection = () => {
          const selection = term.getSelection()
          if (!selection) return
          void copyText(selection).catch(() => setError(t('action.copyFailed')))
            .finally(() => {
              clearHelperTextarea()
              try { term.focus() } catch { /* Focus restoration is best-effort. */ }
              scheduleHelperClear()
            })
        }
        term.attachCustomKeyEventHandler((event) => {
          if (event.type !== 'keydown') return true
          const key = String(event.key || '').toLowerCase()
          const code = event.code || ''
          const modifier = event.ctrlKey || event.metaKey
          if (modifier && !event.altKey && (code === 'KeyV' || key === 'v')) {
            armPaste()
            return false
          }
          if (modifier && !event.altKey && (code === 'KeyC' || key === 'c')) {
            if (event.shiftKey || event.metaKey || term.hasSelection()) {
              event.preventDefault()
              event.stopPropagation()
              copySelection()
              return false
            }
            return true
          }
          if (event.ctrlKey && !event.shiftKey && (code === 'Insert' || key === 'insert')) {
            event.preventDefault()
            event.stopPropagation()
            copySelection()
            return false
          }
          if (event.shiftKey && (code === 'Insert' || key === 'insert')) {
            armPaste()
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
                let outputBatch = ''
                const flushOutput = () => {
                  if (!outputBatch) return
                  const data = outputBatch
                  outputBatch = ''
                  term.write(data)
                }
                let index
                while ((index = buffer.indexOf('\n')) >= 0) {
                  const line = buffer.slice(0, index)
                  buffer = buffer.slice(index + 1)
                  if (!line) continue
                  let event
                  try { event = JSON.parse(line) } catch { continue }
                  if (event.type === 'output') {
                    if (event.data) outputBatch += event.data
                    continue
                  }
                  flushOutput()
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
                flushOutput()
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
          host.removeEventListener('paste', guardPaste, true)
          host.removeEventListener('keydown', markUserInput, true)
          host.removeEventListener('input', markUserInput, true)
          host.removeEventListener('paste', markUserInput, true)
          host.removeEventListener('mouseup', scheduleHelperClear, true)
          host.removeEventListener('click', scheduleHelperClear, true)
          host.removeEventListener('focusin', clearHelperTextarea, true)
          host.removeEventListener('contextmenu', openTerminalMenu, true)
          host.removeEventListener('mousedown', blockRightMouse, true)
          host.removeEventListener('mouseup', blockRightMouse, true)
          host.removeEventListener('auxclick', blockRightMouse, true)
          if (helperTextarea) {
            helperTextarea.removeEventListener('compositionstart', onCompositionStart, true)
            helperTextarea.removeEventListener('compositionend', onCompositionEnd, true)
            helperTextarea.removeEventListener('focus', onHelperFocus, true)
          }
          if (userInputDisposable && typeof userInputDisposable.dispose === 'function') {
            userInputDisposable.dispose()
          }
          input.dispose()
          if (writeParsed && typeof writeParsed.dispose === 'function') writeParsed.dispose()
          if (promptScanTimer !== null) {
            clearTimeout(promptScanTimer)
            promptScanTimer = null
          }
          if (resizeTimer !== null) clearTimeout(resizeTimer)
          if (allowPasteTimer !== null) {
            clearTimeout(allowPasteTimer)
            allowPasteTimer = null
          }
          if (helperClearTimer !== null) {
            clearTimeout(helperClearTimer)
            helperClearTimer = null
          }
          if (transcriptRef && transcriptRef.current === transcriptEntry) transcriptRef.current = null
          term.dispose()
          termRef.current = null
          fitRef.current = null
        }
      }, [connection.id, apiPost, t, onRefresh, transcriptRef])

      useEffect(() => {
        const term = termRef.current
        const host = hostRef.current
        if (!term || !host) return
        term.options.theme = readXtermTheme(host)
        term.options.fontFamily = terminalFontFamily(theme)
        term.options.fontSize = terminalFontSize(theme)
        requestAnimationFrame(() => { fitRef.current?.() })
      }, [theme])

      useEffect(() => {
        const term = termRef.current
        if (!term) return
        try {
          term.textarea?.setAttribute('aria-label', t('terminal.label', { alias: shownAlias }))
        } catch { /* Accessibility label is best effort. */ }
      }, [shownAlias, t])

      const detail = status === 'running' ? null
        : exitInfo.exitCode !== null && exitInfo.exitCode !== undefined
          ? t('connection.exitCode', { code: exitInfo.exitCode })
          : exitInfo.signal ? t('connection.signal', { signal: exitInfo.signal }) : null
      const canReconnect = status !== 'running' && status !== 'closed'
      const toggleFullscreen = async () => {
        const view = viewRef.current
        if (!view || typeof document === 'undefined') return
        try {
          const current = document.fullscreenElement || document.webkitFullscreenElement
          if (current === view) {
            const exit = document.exitFullscreen || document.webkitExitFullscreen
            if (!exit) throw new Error('fullscreen unavailable')
            await exit.call(document)
          } else {
            const request = view.requestFullscreen || view.webkitRequestFullscreen
            if (!request) throw new Error('fullscreen unavailable')
            await request.call(view)
          }
        } catch {
          setError(t('terminal.fullscreenUnavailable'))
        }
      }
      const hasSelection = termRef.current?.hasSelection?.() ?? false
      const copyMenuSelection = () => {
        const term = termRef.current
        const selection = term?.getSelection?.() ?? ''
        setContextMenu(null)
        if (!selection) return
        void copyText(selection)
          .catch(() => setError(t('action.copyFailed')))
          .finally(() => {
            try { term?.focus() } catch { /* Focus restoration is best-effort. */ }
          })
      }
      const pasteMenuClipboard = async () => {
        setContextMenu(null)
        try {
          if (typeof navigator === 'undefined' || !navigator.clipboard
            || typeof navigator.clipboard.readText !== 'function') {
            throw new Error('clipboard unavailable')
          }
          const text = await navigator.clipboard.readText()
          const term = termRef.current
          if (!text || !term) return
          const normalized = normalizeClipboardText(text)
          let bracketed = false
          try { bracketed = term.modes?.bracketedPasteMode === true } catch { bracketed = false }
          if (normalized.includes('\n') && !bracketed) setPasteHint(true)
          term.paste(normalized)
          term.focus()
        } catch {
          setError(t('terminal.pasteUnavailable'))
        }
      }
      const openTerminalMenuAt = (event) => {
        event.preventDefault()
        const target = event.currentTarget
        const rect = target && typeof target.getBoundingClientRect === 'function'
          ? target.getBoundingClientRect()
          : { left: 8, bottom: 8 }
        const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 1280
        const viewportHeight = typeof window !== 'undefined' ? window.innerHeight : 800
        setContextMenu({
          x: Math.max(8, Math.min(rect.left, viewportWidth - 208)),
          y: Math.max(8, Math.min(rect.bottom + 4, viewportHeight - 180)),
        })
      }
      const terminalMenuNode = contextMenu && h(React.Fragment, null,
        h('div', {
          className: 'dshssh-menubackdrop',
          onMouseDown: (event) => {
            event.preventDefault()
            event.stopPropagation()
            setContextMenu(null)
          },
          onClick: (event) => {
            event.preventDefault()
            event.stopPropagation()
            setContextMenu(null)
          },
          onContextMenu: (event) => {
            event.preventDefault()
            event.stopPropagation()
            setContextMenu(null)
          },
        }),
        h('div', {
          className: 'dshssh-menu', role: 'menu',
          'aria-label': t('terminal.menu'),
          style: { left: `${contextMenu.x}px`, top: `${contextMenu.y}px` },
          onKeyDown: (event) => handleMenuKeyDown(event, () => {
            setContextMenu(null)
            try { termRef.current?.focus?.() } catch { /* Focus is best effort. */ }
          }),
          onContextMenu: (event) => event.preventDefault(),
        },
        h('button', {
          type: 'button', className: 'dshssh-menuitem', role: 'menuitem',
          autoFocus: true,
          title: t('ask.title'), 'aria-label': t('ask.title'),
          onClick: () => { setContextMenu(null); askRef.current?.() },
        }, t('ask.menu')),
        h('div', { className: 'dshssh-menusep', 'aria-hidden': 'true' }),
        h('button', {
          type: 'button', className: 'dshssh-menuitem', role: 'menuitem',
          disabled: !hasSelection,
          title: t('terminal.copySelection'), 'aria-label': t('terminal.copySelection'),
          onClick: copyMenuSelection,
        }, t('terminal.copySelectionShort')),
        h('button', {
          type: 'button', className: 'dshssh-menuitem', role: 'menuitem',
          title: t('terminal.paste'), 'aria-label': t('terminal.paste'),
          onClick: () => { void pasteMenuClipboard() },
        }, t('terminal.paste'))))

      return h('div', { className: 'dshssh-termview', ref: viewRef },
        h('div', { className: 'dshssh-termhead' },
          h('div', { className: 'dshssh-termmeta' },
            h('span', { className: 'dshssh-termalias' }, shownAlias),
            h('span', { className: 'dshssh-termsub dshssh-mono' },
              shownAlias === connection.alias
                ? `${connection.user || 'ssh'}@${connection.hostname}${connection.port && connection.port !== 22 ? `:${connection.port}` : ''}`
                : `${connection.alias} · ${connection.user || 'ssh'}@${connection.hostname}${connection.port && connection.port !== 22 ? `:${connection.port}` : ''}`),
            h('span', { className: 'dshssh-termstate', 'data-state': status }, connectionStateText(t, status)),
            connection.recordPath && h('span', {
              className: 'dshssh-rec', title: connection.recordPath,
              'aria-label': t('connection.recording', { path: connection.recordPath }),
            }, 'REC')),
          h('div', { className: 'dshssh-termactions' },
            canReconnect && h('button', {
              type: 'button', className: 'dshssh-btn dshssh-btn-sm dshssh-btn-primary',
              title: t('connection.reconnect'), 'aria-label': t('connection.reconnect'),
              onClick: () => onReconnect(connection),
            }, t('connection.reconnect')),
            h('button', {
              type: 'button', className: 'dshssh-btn dshssh-btn-sm dshssh-btn-ghost',
              title: fullscreen ? t('terminal.exitFullscreen') : t('terminal.fullscreen'),
              'aria-label': fullscreen ? t('terminal.exitFullscreen') : t('terminal.fullscreen'),
              onClick: () => void toggleFullscreen(),
            }, fullscreen ? t('terminal.exitFullscreenShort') : t('terminal.fullscreen')),
            h('button', {
              type: 'button', className: 'dshssh-btn dshssh-btn-sm dshssh-btn-ghost',
              title: t('connection.closeCurrent'), 'aria-label': t('connection.closeCurrent'),
              onClick: () => onClose(connection),
            }, t('action.close')),
            h('button', {
              type: 'button', className: 'dshssh-termmore',
              title: t('terminal.menu'), 'aria-label': t('terminal.menu'),
              'aria-haspopup': 'menu',
              onClick: openTerminalMenuAt,
            }, h(IconMore, { size: 15 })))),
        error && h('div', { className: 'dshssh-error', role: 'alert' }, error),
        truncated && h('div', { className: 'dshssh-termhint' }, t('connection.outputTruncated')),
        pasteHint && h('div', { className: 'dshssh-termhint', role: 'status' }, t('connection.pasteHint')),
        h('div', {
          className: 'dshssh-termhost',
          ref: hostRef,
          role: 'region',
          'aria-label': t('terminal.label', { alias: shownAlias }),
        }),
        detail && h('div', { className: 'dshssh-termfoot' }, detail),
        canReconnect && h('div', { className: 'dshssh-termhint' }, t('connection.exitedHint')),
        terminalMenuNode)
    }

    function SshStatsPage({
      t, stats, loading, error, period, onPeriodChange, onRefresh, onSummary, summaryBusy, summaryMessage,
    }) {
      const [chartMetric, setChartMetric] = useState('sessions')
      const periods = ['today', 'week', 'month', 'all']
      const periodLabel = t(`stats.period.${period}`)
      const buckets = stats?.trend?.buckets ?? []
      const maxMetric = Math.max(1, ...buckets.map((bucket) => Number(bucket[chartMetric]) || 0))
      const card = (label, value, sub, icon) => h('div', { className: 'dshssh-statcard' },
        h('div', { className: 'dshssh-statcard-top' },
          h('span', { className: 'dshssh-statcard-icon' }, icon),
          h('span', { className: 'dshssh-statcard-label' }, label)),
        h('div', { className: 'dshssh-statcard-value' }, value),
        h('div', { className: 'dshssh-statcard-sub' }, sub))
      const cards = stats && [
        card(t('stats.hosts'), String(stats.hosts.total),
          t('stats.hostsSub', { config: stats.hosts.config, adhoc: stats.hosts.adhoc }),
          h(IconServer, { size: 16 })),
        card(t('stats.connections'), String(stats.connections.running),
          t('stats.connectionsSub', {
            total: stats.connections.total,
            exited: stats.connections.exited + stats.connections.failed,
          }), h(IconPulse, { size: 16 })),
        card(t('stats.sessions'), String(stats.recording.sessions),
          t('stats.sessionsSub', {
            hosts: stats.recording.activeHosts,
            input: stats.recording.inputLines,
          }), h(IconHistory, { size: 16 })),
        card(t('stats.bytes'), formatBytes(stats.recording.bytes),
          t('stats.bytesSub', {
            duration: formatDurationMs(stats.recording.durationMs),
          }), h(IconDatabase, { size: 16 })),
        card(t('stats.totp'), String(stats.totp.total), t('stats.totpSub'), h(IconKey, { size: 16 })),
      ]
      const chart = h('div', { className: 'dshssh-statspanel' },
        h('div', { className: 'dshssh-statspanel-head' },
          h('h3', { className: 'dshssh-statspanel-title' },
            h(IconChart, { size: 16 }), t('stats.trend.title', { period: periodLabel })),
          h('div', { className: 'dshssh-segmented', role: 'group', 'aria-label': t('stats.chart.metric') },
            ['sessions', 'inputLines'].map((metric) => {
              const fullLabel = metric === 'sessions' ? t('stats.chart.sessions') : t('stats.chart.inputLines')
              const shortLabel = metric === 'sessions' ? fullLabel : t('stats.chart.inputLinesShort')
              return h('button', {
                key: metric, type: 'button', className: 'dshssh-segbtn',
                'data-active': chartMetric === metric,
                'aria-pressed': chartMetric === metric,
                title: fullLabel,
                'aria-label': fullLabel,
                onClick: () => setChartMetric(metric),
              }, metric === 'sessions' ? h(IconHistory, { size: 15 }) : h(IconTerminal, { size: 15 }), shortLabel)
            }))),
        buckets.length === 0
          ? h('div', { className: 'dshssh-hint' }, t('stats.trend.empty'))
          : h('div', {
            className: 'dshssh-chart',
            role: 'img',
            'aria-label': t('stats.chart.label', {
              unit: stats?.trend?.unit === 'hour' ? t('stats.chart.unit.hour') : t('stats.chart.unit.day'),
            }),
          }, buckets.map((bucket, index) => {
            const value = Number(bucket[chartMetric]) || 0
            const height = value > 0 ? Math.max(2, Math.round((value / maxMetric) * 100)) : 0
            return h('div', {
              key: `${bucket.label}-${index}`,
              className: 'dshssh-chart-col',
              title: `${bucket.label} · ${t('stats.chart.sessions')} ${bucket.sessions} · ${t('stats.chart.inputLines')} ${bucket.inputLines}`,
            },
            h('div', { className: 'dshssh-chart-track' },
              h('div', { className: 'dshssh-chart-bar', style: { height: `${height}%` } })),
            h('span', { className: 'dshssh-chart-label' }, bucket.label))
          })))
      const hostTable = h('div', { className: 'dshssh-statspanel' },
        h('div', { className: 'dshssh-statspanel-head' },
          h('h3', { className: 'dshssh-statspanel-title' },
            h(IconServer, { size: 16 }), t('stats.hostsTable.title'))),
        stats && stats.perHost.length > 0
          ? h('div', { className: 'dshssh-stats-tablewrap' },
            h('div', { className: 'dshssh-stats-table' },
              h('div', { className: 'dshssh-stats-row dshssh-stats-row-head' },
                h('span', null, t('stats.hostsTable.host')),
                h('span', null, t('stats.hostsTable.sessions')),
                h('span', null, t('stats.hostsTable.inputLines')),
                h('span', null, t('stats.hostsTable.bytes')),
                h('span', null, t('stats.hostsTable.duration')),
                h('span', null, t('stats.hostsTable.last'))),
              stats.perHost.map((host) => h('div', { key: host.hostKey, className: 'dshssh-stats-row' },
                h('div', { className: 'dshssh-stats-hostcell' },
                  h('strong', null, host.alias),
                  h('span', { className: 'dshssh-stats-hostsub' },
                    `${host.user || 'ssh'}@${host.hostname}${host.port && host.port !== 22 ? `:${host.port}` : ''}`),
                  host.runningConnections > 0 && h('span', { className: 'dshssh-stats-running' },
                    t('stats.hostsTable.running', { count: host.runningConnections }))),
                h('span', { 'data-label': t('stats.hostsTable.sessions') }, String(host.sessions)),
                h('span', { 'data-label': t('stats.hostsTable.inputLines') }, String(host.inputLines)),
                h('span', { 'data-label': t('stats.hostsTable.bytes') }, formatBytes(host.bytes)),
                h('span', { 'data-label': t('stats.hostsTable.duration') }, formatDurationMs(host.durationMs)),
                h('span', { 'data-label': t('stats.hostsTable.last') },
                  host.lastActivityAt ? formatDateTime(host.lastActivityAt) : '—')))))
          : h('div', { className: 'dshssh-hint' }, t('stats.empty')))
      const recent = stats && stats.recentSessions.length > 0 && h('div', { className: 'dshssh-statspanel' },
        h('div', { className: 'dshssh-statspanel-head' },
          h('h3', { className: 'dshssh-statspanel-title' },
            h(IconHistory, { size: 16 }), t('stats.recent.title'))),
        h('div', { className: 'dshssh-reclist' },
          stats.recentSessions.map((session) => h('div', {
            key: `${session.connectionId}-${session.startedAt}`, className: 'dshssh-recitem',
          },
          h('span', { className: 'dshssh-recwhen' }, formatDateTime(session.startedAt)),
          h('span', { className: 'dshssh-rechost' }, session.alias),
          h('span', { className: 'dshssh-recmeta' }, t('stats.recent.meta', {
            duration: formatDurationMs(session.durationMs), input: session.inputLines,
          })),
          h('span', { className: 'dshssh-recfile', title: session.file },
            String(session.file ?? '').split('/').pop())))))
      return h('div', { className: 'dshssh-stats' },
        h('div', { className: 'dshssh-stats-head' },
          h('div', { className: 'dshssh-stats-heading' },
            h('div', { className: 'dshssh-stats-titlewrap' },
              h('span', { className: 'dshssh-stats-icon' }, h(IconChart, { size: 18 })),
              h('h2', { className: 'dshssh-stats-title' }, t('stats.title'))),
            stats && h('div', { className: 'dshssh-stats-sub' }, t('stats.subtitle', { dir: stats.recordDir || '' }))),
          h('div', { className: 'dshssh-stats-actions' },
            h('div', { className: 'dshssh-segmented', role: 'group', 'aria-label': t('stats.period.label') },
              periods.map((item) => {
                const PeriodIcon = item === 'today' ? IconToday
                  : item === 'week' ? IconWeek
                    : item === 'month' ? IconMonth : IconAll
                const fullLabel = t(`stats.period.${item}`)
                return h('button', {
                  key: item, type: 'button', className: 'dshssh-segbtn',
                  'data-active': period === item,
                  'aria-pressed': period === item,
                  title: fullLabel,
                  'aria-label': fullLabel,
                  onClick: () => onPeriodChange(item),
                }, h(PeriodIcon, { size: 15 }), t(`stats.period.${item}Short`))
              })),
            h('button', {
              type: 'button', className: 'dshssh-btn dshssh-btn-ghost',
              title: t('stats.refresh'),
              'aria-label': t('stats.refresh'),
              onClick: onRefresh, disabled: loading,
            }, h(IconRefresh, { size: 16, spinning: loading }), t('stats.refreshShort')),
            h('button', {
              type: 'button', className: 'dshssh-btn dshssh-btn-primary',
              onClick: () => void onSummary(period), disabled: summaryBusy,
              title: t('stats.summary.hint'),
            }, summaryBusy ? h(Spinner) : h(IconSummary, { size: 16 }),
            summaryBusy ? t('stats.summary.working') : t('stats.summary.button')))),
        summaryMessage && h('div', {
          className: 'dshssh-stats-message', 'data-tone': summaryMessage.tone, role: 'status',
        }, summaryMessage.text),
        error && h('div', { className: 'dshssh-error', role: 'alert' }, t('stats.loadError', { message: error })),
        !stats && loading && h('div', { className: 'dshssh-stats-loading', role: 'status' }, t('stats.loading')),
        stats && h(React.Fragment, null,
          h('div', { className: 'dshssh-stats-cards' }, cards),
          chart,
          hostTable,
          recent))
    }

    /* ---------- main panel ---------- */

    function UpdatedAt({ source, t }) {
      const updatedAt = useSyncExternalStore(
        source.subscribeUpdatedAt,
        source.getUpdatedAt,
        source.getUpdatedAt,
      )
      return h('span', null, t('footer.updated', { time: formatClock(updatedAt) }))
    }

    function FixedAskConversationView({ renderSlot }) {
      return renderSlot('conversation.session', { view: 'chat' })
    }

    const ASK_CONVERSATION_SLOTS = { views: FixedAskConversationView }

    function EmbeddedAskSession({
      hostKey,
      sessionId,
      t,
      sessionsService,
      conversationService,
      renderFactorySlot,
      SessionProvider,
      pendingQuote,
      onQuoteApplied,
      onSessionUnavailable,
    }) {
      const [conversationReference, setConversationReference] = useState(null)
      const [error, setError] = useState('')
      const quoteAppliedRef = useRef('')

      useEffect(() => {
        setConversationReference(null)
        setError('')
        if (!sessionId) return undefined
        if (!sessionsService || typeof sessionsService.retain !== 'function') {
          setError(t('ask.unavailable'))
          return undefined
        }
        let disposed = false
        let reference
        const handleFailure = (caught) => {
          if (disposed) return
          if (isUnknownSessionError(caught)) {
            setConversationReference(null)
            if (typeof onSessionUnavailable === 'function') {
              try { void onSessionUnavailable(hostKey, sessionId) } catch { /* Best effort. */ }
            }
            return
          }
          setError(errorMessage(caught))
        }
        try {
          reference = sessionsService.retain(sessionId, {
            source: 'dshSshAsk',
            facets: { conversation: true },
          })
          if (disposed) {
            if (reference && typeof reference.release === 'function') reference.release()
            return undefined
          }
          setConversationReference({ sessionId, reference })
          if (reference && reference.ready && typeof reference.ready.then === 'function') {
            reference.ready.catch(handleFailure)
          }
        } catch (caught) {
          handleFailure(caught)
        }
        return () => {
          disposed = true
          if (reference && typeof reference.release === 'function') reference.release()
        }
      }, [sessionId, sessionsService, hostKey, onSessionUnavailable, t])

      useEffect(() => {
        if (!sessionId || !sessionsService || !sessionsService.list) return undefined
        const store = sessionsService.list
        if (typeof store.subscribe !== 'function' || typeof store.getSnapshot !== 'function') return undefined
        let disposed = false
        let sawPresent = false
        let reported = false
        const check = () => {
          if (disposed || reported) return
          let snapshot
          try { snapshot = store.getSnapshot() } catch { return }
          if (!snapshot || (snapshot.phase !== undefined && snapshot.phase !== 'ready')) return
          if (!Array.isArray(snapshot.ids)) return
          if (snapshot.ids.includes(sessionId)) {
            sawPresent = true
            return
          }
          if (!sawPresent) return
          reported = true
          if (typeof onSessionUnavailable === 'function') {
            try { void onSessionUnavailable(hostKey, sessionId) } catch { /* Best effort. */ }
          }
        }
        check()
        let unsubscribe
        try { unsubscribe = store.subscribe(check) } catch { unsubscribe = undefined }
        return () => {
          disposed = true
          if (typeof unsubscribe === 'function') unsubscribe()
        }
      }, [sessionId, sessionsService, hostKey, onSessionUnavailable])

      useEffect(() => {
        if (!conversationReference || !pendingQuote || pendingQuote.hostKey !== hostKey) return undefined
        if (quoteAppliedRef.current === pendingQuote.key) return undefined
        let cancelled = false
        const apply = async () => {
          try {
            if (conversationReference.reference.ready
              && typeof conversationReference.reference.ready.then === 'function') {
              await conversationReference.reference.ready
            }
            if (cancelled) return
            await new Promise((resolve) => setTimeout(resolve, 0))
            if (cancelled) return
            const result = insertQuoteIntoSession({
              sessionsService,
              conversationService,
              sessionId,
              quote: pendingQuote,
            })
            if (cancelled) return
            if (!result.applied) {
              setError(result.error || t('ask.unavailable'))
              return
            }
            quoteAppliedRef.current = pendingQuote.key
            if (typeof onQuoteApplied === 'function') onQuoteApplied(pendingQuote.key)
          } catch (caught) {
            if (cancelled) return
            if (isUnknownSessionError(caught)) {
              setConversationReference(null)
              if (typeof onSessionUnavailable === 'function') {
                try { void onSessionUnavailable(hostKey, sessionId) } catch { /* Best effort. */ }
              }
              return
            }
            setError(errorMessage(caught))
          }
        }
        void apply()
        return () => { cancelled = true }
      }, [
        conversationReference,
        pendingQuote,
        hostKey,
        sessionId,
        sessionsService,
        conversationService,
        onQuoteApplied,
        t,
      ])

      const canRenderNative = Boolean(conversationReference)
        && typeof renderFactorySlot === 'function'
        && typeof SessionProvider === 'function'
      if (!canRenderNative) {
        return h('div', { className: 'dshssh-askplaceholder' },
          error || (!renderFactorySlot || !SessionProvider ? t('ask.unavailable') : t('ask.loading')))
      }
      return h('div', { className: 'dshssh-asknative' },
        error ? h('div', { className: 'dshssh-error', role: 'alert' }, error) : null,
        h('div', { className: 'dshssh-asknative-body' },
          h(SessionProvider, { session: conversationReference.reference },
            renderFactorySlot('conversation.content', {
              variant: 'embedded',
              phase: 'active',
              hero: false,
              onWorkspaceSelected: async () => {},
            }, { slots: ASK_CONVERSATION_SLOTS }))))
    }

    function Panel({
      source,
      t,
      useTheme,
      sessionsService,
      conversationService,
      getSessionsService,
      getConversationService,
      renderFactorySlot,
      SessionProvider,
    }) {
      if (!sessionsService && typeof getSessionsService === 'function') {
        sessionsService = getSessionsService()
      }
      if (!conversationService && typeof getConversationService === 'function') {
        conversationService = getConversationService()
      }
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
      const [selectedTab, setSelectedTab] = useState('hosts')
      const [selectedHostKey, setSelectedHostKey] = useState(null)
      const [hostListOpen, setHostListOpen] = useState(true)
      const [confirmState, setConfirmState] = useState(null)
      const [connectionMenu, setConnectionMenu] = useState(null)
      const [hostMenu, setHostMenu] = useState(null)
      const [connectionHosts, setConnectionHosts] = useState({})
      const [askTargets, setAskTargets] = useState({})
      const [immersive, setImmersive] = useState(false)
      const [totpCodes, setTotpCodes] = useState({})
      const [statsOpen, setStatsOpen] = useState(false)
      const [statsPeriod, setStatsPeriod] = useState('today')
      const [statsData, setStatsData] = useState(null)
      const [statsLoading, setStatsLoading] = useState(false)
      const [statsError, setStatsError] = useState(null)
      const [statsNonce, setStatsNonce] = useState(0)
      const [summaryBusy, setSummaryBusy] = useState(false)
      const [summaryMessage, setSummaryMessage] = useState(null)
      const [askHostKey, setAskHostKey] = useState(null)
      const [askSessions, setAskSessions] = useState({})
      const [askPendingQuote, setAskPendingQuote] = useState(null)
      const [askBusyKey, setAskBusyKey] = useState('')
      const [askError, setAskError] = useState(null)
      const rootRef = useRef(null)
      const confirmResolve = useRef(null)
      const transcriptRef = useRef(null)
      const askConnectionTargetRef = useRef('')
      const askRecoveryRef = useRef(new Set())

      const themeHook = typeof useTheme === 'function' ? useTheme : null
      const theme = themeHook ? themeHook((value) => value) : undefined

      const updateConnectionHost = useCallback((connectionId, host) => {
        setConnectionHosts((previous) => {
          const nextHost = host || ''
          if ((previous[connectionId] || '') === nextHost) return previous
          if (!nextHost) {
            if (!Object.prototype.hasOwnProperty.call(previous, connectionId)) return previous
            const next = { ...previous }
            delete next[connectionId]
            return next
          }
          return { ...previous, [connectionId]: nextHost }
        })
      }, [])

      const toggleImmersive = useCallback(async () => {
        if (immersive) {
          setImmersive(false)
          if (typeof document !== 'undefined' && document.fullscreenElement
            && typeof document.exitFullscreen === 'function') {
            try { await document.exitFullscreen() } catch { /* Fullscreen exit is best effort. */ }
          }
          return
        }
        setImmersive(true)
        const root = rootRef.current
        if (typeof document !== 'undefined' && root && !document.fullscreenElement) {
          const request = root.requestFullscreen || root.webkitRequestFullscreen
          if (typeof request === 'function') {
            try { await request.call(root) } catch { /* Keep the immersive layout. */ }
          }
        }
      }, [immersive])

      useEffect(() => {
        const element = rootRef.current
        if (!element) return undefined
        let lastAutoClose
        const syncDrawer = () => {
          const width = element.clientWidth
          const narrow = width <= 900
          const phone = width <= 600
          const touch = typeof window !== 'undefined'
            && typeof window.matchMedia === 'function'
            && window.matchMedia('(pointer: coarse)').matches
          const autoClose = phone || (narrow && touch)
          if (autoClose && lastAutoClose !== true) setHostListOpen(false)
          lastAutoClose = autoClose
        }
        syncDrawer()
        if (typeof ResizeObserver === 'function') {
          const observer = new ResizeObserver(syncDrawer)
          observer.observe(element)
          return () => observer.disconnect()
        }
        window.addEventListener('resize', syncDrawer)
        return () => window.removeEventListener('resize', syncDrawer)
      }, [])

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
        if (snapshot.status !== 'ready') return
        if (selectedTab === 'hosts') return
        const connection = data.connections.find((item) => item.id === selectedTab)
        if (!connection || (selectedHostKey && connection.hostKey !== selectedHostKey)) {
          setSelectedTab('hosts')
        }
      }, [selectedTab, selectedHostKey, data.connections, snapshot.status])

      useEffect(() => {
        if (snapshot.status !== 'ready') return
        if (selectedHostKey && data.hosts.some((host) => host.key === selectedHostKey)) return
        const next = data.hosts[0]
        if (next) {
          setSelectedHostKey(next.key)
          setSelectedTab('hosts')
          setAskHostKey(null)
          setAskPendingQuote(null)
          setAskError(null)
          setStatsOpen(false)
        } else if (selectedHostKey !== null) {
          setSelectedHostKey(null)
        }
      }, [snapshot.status, selectedHostKey, data.hosts])

      useEffect(() => {
        const root = rootRef.current
        if (!root) return undefined
        if (modal || confirmState) root.setAttribute('inert', '')
        else root.removeAttribute('inert')
        return () => { root.removeAttribute('inert') }
      }, [modal, confirmState])

      useEffect(() => {
        if (!connectionMenu && !hostMenu) return undefined
        const onKey = (event) => {
          if (event.key !== 'Escape') return
          event.preventDefault()
          event.stopPropagation()
          setConnectionMenu(null)
          setHostMenu(null)
        }
        window.addEventListener('keydown', onKey, true)
        return () => window.removeEventListener('keydown', onKey, true)
      }, [connectionMenu, hostMenu])

      useEffect(() => {
        if (!connectionMenu) return
        if (!data.connections.some((connection) => connection.id === connectionMenu.connectionId)) {
          setConnectionMenu(null)
        }
      }, [connectionMenu, data.connections])

      useEffect(() => {
        if (!hostMenu) return
        if (!data.hosts.some((host) => host.key === hostMenu.hostKey)) {
          setHostMenu(null)
        }
      }, [hostMenu, data.hosts])

      useEffect(() => {
        if (snapshot.status !== 'ready') return
        setConnectionHosts((previous) => {
          const keys = Object.keys(previous)
          if (keys.length === 0) return previous
          const activeIds = new Set(data.connections.map((connection) => connection.id))
          if (keys.every((key) => activeIds.has(key))) return previous
          const next = {}
          for (const key of keys) {
            if (activeIds.has(key)) next[key] = previous[key]
          }
          return next
        })
        setAskTargets((previous) => {
          const keys = Object.keys(previous)
          if (keys.length === 0) return previous
          const activeIds = new Set(data.connections.map((connection) => connection.id))
          if (keys.every((key) => activeIds.has(previous[key]))) return previous
          const next = {}
          for (const key of keys) {
            if (activeIds.has(previous[key])) next[key] = previous[key]
          }
          return next
        })
      }, [data.connections, snapshot.status])

      useEffect(() => {
        if (!selectedHostKey || askHostKey !== selectedHostKey) return
        const hostConnections = data.connections.filter((connection) => connection.hostKey === selectedHostKey)
        const target = hostConnections.find((connection) => connection.id === askTargets[selectedHostKey])
          || hostConnections.find((connection) => connection.id === selectedTab)
          || hostConnections.find((connection) => connection.state === 'running')
          || hostConnections[0]
        const signature = `${selectedHostKey}:${target?.id || ''}`
        if (askConnectionTargetRef.current === signature) return
        askConnectionTargetRef.current = signature
        void source.post({
          op: 'setAskConnection',
          key: selectedHostKey,
          connectionId: target?.id || null,
        }).catch(() => {})
      }, [selectedHostKey, askHostKey, askTargets, selectedTab, data.connections, source])

      useEffect(() => {
        if (typeof document === 'undefined') return undefined
        const onFullscreenChange = () => {
          const root = rootRef.current
          if (!document.fullscreenElement || document.fullscreenElement !== root) setImmersive(false)
        }
        document.addEventListener('fullscreenchange', onFullscreenChange)
        document.addEventListener('webkitfullscreenchange', onFullscreenChange)
        return () => {
          document.removeEventListener('fullscreenchange', onFullscreenChange)
          document.removeEventListener('webkitfullscreenchange', onFullscreenChange)
          const root = rootRef.current
          const fullscreenElement = document.fullscreenElement || document.webkitFullscreenElement
          if (root && fullscreenElement === root) {
            const exit = document.exitFullscreen || document.webkitExitFullscreen
            if (typeof exit === 'function') {
              try {
                const result = exit.call(document)
                if (result && typeof result.catch === 'function') result.catch(() => {})
              } catch { /* Fullscreen cleanup is best effort. */ }
            }
          }
        }
      }, [])

      useEffect(() => {
        if (!immersive || typeof document === 'undefined') return undefined
        const onKey = (event) => {
          if (event.key !== 'Escape' || document.fullscreenElement
            || modal || confirmState || connectionMenu || hostMenu) return
          event.preventDefault()
          void toggleImmersive()
        }
        document.addEventListener('keydown', onKey)
        return () => document.removeEventListener('keydown', onKey)
      }, [immersive, toggleImmersive, modal, confirmState, connectionMenu, hostMenu])

      useEffect(() => {
        if (!askHostKey || askHostKey === selectedHostKey) return
        setAskHostKey(null)
        setAskPendingQuote(null)
        setAskError(null)
      }, [askHostKey, selectedHostKey])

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

      useEffect(() => {
        if (!statsOpen) return undefined
        let cancelled = false
        setStatsLoading(true)
        setStatsError(null)
        fetchStats(statsPeriod)
          .then((stats) => {
            if (!cancelled) setStatsData(stats)
          })
          .catch((error) => {
            if (!cancelled) setStatsError(errorMessage(error))
          })
          .finally(() => {
            if (!cancelled) setStatsLoading(false)
          })
        return () => { cancelled = true }
      }, [statsOpen, statsPeriod, statsNonce])

      const showNotice = useCallback((tone, text) => {
        if (tone === 'error') setNotice({ tone, text })
        else setNotice(null)
      }, [])
      const reloadConnections = useCallback(() => { void source.load(true) }, [source])
      const closeModal = useCallback(() => setModal(null), [])
      const openAdhoc = useCallback(() => setModal({ type: 'hostform', mode: 'add' }), [])
      const openTotp = useCallback(() => setModal({ type: 'totp' }), [])
      const summarizeSsh = async (period) => {
        if (summaryBusy || !period) return
        setSummaryBusy(true)
        setSummaryMessage(null)
        try {
          const payload = await source.post({ op: 'summarizePeriod', period })
          if (payload?.sessionId && typeof source.openSession === 'function') {
            source.openSession(payload.sessionId)
            showNotice('success', t('stats.summary.created', { sessionId: payload.sessionId }))
          } else {
            const text = t('stats.summary.created', { sessionId: payload?.sessionId ?? '—' })
            setSummaryMessage({ tone: 'success', text })
            showNotice('success', text)
          }
        } catch (error) {
          const text = t('stats.summary.failed', { message: friendlyError(t, error) })
          setSummaryMessage({ tone: 'error', text })
          showNotice('error', text)
        } finally {
          setSummaryBusy(false)
        }
      }

      const ensureAskSession = useCallback(async (hostKey, fresh = false) => {
        if (!hostKey) throw new Error('host is unavailable')
        setAskBusyKey(hostKey)
        setAskError(null)
        try {
          const payload = await source.post({
            op: 'ensureAsk',
            key: hostKey,
            ...(fresh ? { fresh: true } : {}),
          })
          const sessionId = String(payload?.sessionId || '')
          if (!sessionId) throw new Error('ask session is missing')
          if (sessionsService && typeof sessionsService.refresh === 'function') {
            try { await sessionsService.refresh() } catch { /* Retain reports an unavailable session. */ }
          }
          setAskSessions((previous) => ({ ...previous, [hostKey]: sessionId }))
          return sessionId
        } catch (error) {
          setAskError(t('ask.failed', { message: errorMessage(error) }))
          throw error
        } finally {
          setAskBusyKey((previous) => (previous === hostKey ? '' : previous))
        }
      }, [source, sessionsService, t])

      const activateHostInsights = useCallback((hostKey) => {
        if (!hostKey) return
        setAskHostKey(hostKey)
        setAskPendingQuote(null)
        setAskError(null)
        if (!askSessions[hostKey] && askBusyKey !== hostKey) {
          ensureAskSession(hostKey).catch(() => {})
        }
      }, [askSessions, askBusyKey, ensureAskSession])

      useEffect(() => {
        if (snapshot.status !== 'ready') return
        if (!selectedHostKey || selectedTab !== 'hosts') return
        if (askHostKey === selectedHostKey) return
        activateHostInsights(selectedHostKey)
      }, [snapshot.status, selectedHostKey, selectedTab, askHostKey, activateHostInsights])

      const recoverAskSession = useCallback(async (hostKey, failedSessionId) => {
        if (!hostKey) return ''
        if (failedSessionId) {
          const attemptKey = `${hostKey}:${failedSessionId}`
          if (askRecoveryRef.current.has(attemptKey)) return ''
          askRecoveryRef.current.add(attemptKey)
        }
        try {
          return await ensureAskSession(hostKey, true)
        } catch {
          return ''
        }
      }, [ensureAskSession])

      const handleAskQuoteApplied = useCallback((key) => {
        setAskPendingQuote((previous) => (previous && previous.key === key ? null : previous))
      }, [])

      const openAsk = (connection) => {
        if (!connection) return
        const transcript = transcriptRef.current && transcriptRef.current.connectionId === connection.id
          ? transcriptRef.current
          : null
        const quote = buildTerminalQuote(t, connection, transcript, connectionHosts[connection.id])
        const key = `ask:${connection.id}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`
        try {
          if (typeof document !== 'undefined') {
            if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
              void document.exitFullscreen().catch(() => {})
            } else if (document.webkitFullscreenElement && typeof document.webkitExitFullscreen === 'function') {
              void document.webkitExitFullscreen()
            }
          }
        } catch { /* Fullscreen exit is best effort. */ }
        setSelectedTab(connection.id)
        setSelectedHostKey(connection.hostKey)
        setStatsOpen(false)
        setAskHostKey(connection.hostKey)
        setAskTargets((previous) => ({ ...previous, [connection.hostKey]: connection.id }))
        setAskPendingQuote({ hostKey: connection.hostKey, key, ...quote })
        setAskError(null)
        if (!askSessions[connection.hostKey] && askBusyKey !== connection.hostKey) {
          ensureAskSession(connection.hostKey).catch(() => {})
        }
      }

      const focusTerminalSoon = () => {
        requestAnimationFrame(() => {
          try { transcriptRef.current?.focus?.() } catch { /* Focus is best effort. */ }
        })
      }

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
            setSelectedHostKey(host.key)
            setStatsOpen(false)
            setAskHostKey(null)
            setAskPendingQuote(null)
            setAskError(null)
            setSelectedTab(existing.id)
            return { ok: true, existing: true }
          }
        }
        setConnectingKey(host.key)
        try {
          const payload = await source.post({ op: 'open', key: host.key, cols: 140, rows: 40 })
          setSelectedHostKey(host.key)
          setStatsOpen(false)
          setAskHostKey(null)
          setAskPendingQuote(null)
          setAskError(null)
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

      const closeConnection = async (connection) => {
        if (connection.state === 'running') {
          const confirmed = await askConfirm({
            title: t('connection.close'),
            message: t('connection.closeConfirm', { alias: connection.alias }),
            confirmLabel: t('action.close'),
            confirmTitle: t('connection.close'),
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
          setSelectedHostKey(connection.hostKey)
          setStatsOpen(false)
          setAskHostKey(null)
          setAskPendingQuote(null)
          setAskError(null)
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
          if (payload.key !== oldKey) {
            if (selectedHostKey === oldKey) setSelectedHostKey(payload.key)
            if (askHostKey === oldKey) {
              setAskHostKey(payload.key)
              setAskPendingQuote(null)
              setAskError(null)
            }
            setAskTargets((previous) => {
              if (!previous[oldKey]) return previous
              const next = { ...previous }
              next[payload.key] = next[oldKey]
              delete next[oldKey]
              return next
            })
            if (oldIds.has(selectedTab)) setSelectedTab('hosts')
          }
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
        setSelectedHostKey(payload.key)
        setSelectedTab('hosts')
        setStatsOpen(false)
        setAskHostKey(null)
        setAskPendingQuote(null)
        setAskError(null)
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
          if (selectedHostKey === host.key) {
            setSelectedHostKey(null)
            setSelectedTab('hosts')
            setStatsOpen(false)
          } else if (targetIds.has(selectedTab)) {
            setSelectedTab(fallback?.id ?? 'hosts')
          }
          if (askHostKey === host.key) {
            setAskHostKey(null)
            setAskPendingQuote(null)
            setAskError(null)
          }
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
            confirmLabel: t('action.close'),
            confirmTitle: t('connection.closeAll'),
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
            confirmLabel: t('action.close'),
            confirmTitle: t('connection.closeAll'),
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
      const selectedHost = selectedHostKey
        ? data.hosts.find((host) => host.key === selectedHostKey)
        : undefined
      const selectedConnection = selectedHost && selectedTab !== 'hosts'
        ? connections.find((connection) => connection.id === selectedTab && connection.hostKey === selectedHost.key)
        : undefined
      const hostConnections = selectedHost
        ? connections.filter((connection) => connection.hostKey === selectedHost.key)
        : []
      const askActive = Boolean(selectedHost && (askHostKey === selectedHost.key || !selectedConnection))
      const askSessionId = selectedHost ? askSessions[selectedHost.key] || '' : ''
      const askBusy = Boolean(selectedHost && askBusyKey === selectedHost.key)
      const askTargetConnection = (() => {
        if (!selectedHost) return undefined
        const targetId = askTargets[selectedHost.key] || ''
        return hostConnections.find((connection) => connection.id === targetId)
          || hostConnections.find((connection) => connection.id === selectedTab)
          || hostConnections.find((connection) => connection.state === 'running')
          || hostConnections[0]
      })()
      const askTargetLabel = askTargetConnection
        ? (connectionHosts[askTargetConnection.id] || askTargetConnection.alias)
        : selectedHost?.alias
      const askConnectionChoices = connections.map((connection) => {
        const stateText = connectionStateText(t, connection.state)
        const hostLabel = connectionHosts[connection.id] || connection.alias
        const label = hostLabel === connection.alias ? hostLabel : `${hostLabel} · ${connection.alias}`
        return {
          id: connection.id,
          label: connection.state === 'running' ? label : `${label} · ${stateText}`,
        }
      })
      const selectAskConnection = (connectionId) => {
        const connection = connections.find((item) => item.id === connectionId)
        if (!connection) return
        const targetHostKey = connection.hostKey
        setAskTargets((previous) => ({ ...previous, [targetHostKey]: connection.id }))
        setConnectionMenu(null)
        setSelectedTab(connection.id)
        if (selectedHost && selectedHost.key === targetHostKey) return
        setSelectedHostKey(targetHostKey)
        setStatsOpen(false)
        setAskHostKey(targetHostKey)
        setAskPendingQuote(null)
        setAskError(null)
        if (!askSessions[targetHostKey] && askBusyKey !== targetHostKey) {
          ensureAskSession(targetHostKey).catch(() => {})
        }
      }
      const openAskTab = () => {
        if (!selectedHost || askActive) return
        setAskHostKey(selectedHost.key)
        setAskPendingQuote(null)
        setAskError(null)
        const target = hostConnections.find((connection) => connection.id === askTargets[selectedHost.key])
          || hostConnections.find((connection) => connection.id === selectedTab)
          || hostConnections.find((connection) => connection.state === 'running')
          || hostConnections[0]
        if (target) {
          setAskTargets((previous) => ({ ...previous, [selectedHost.key]: target.id }))
        }
        if (!askSessions[selectedHost.key] && askBusyKey !== selectedHost.key) {
          ensureAskSession(selectedHost.key).catch(() => {})
        }
      }
      const startNewAskSession = (hostKey) => {
        if (!hostKey || askBusyKey === hostKey) return
        setAskPendingQuote(null)
        setAskError(null)
        void ensureAskSession(hostKey, true).catch(() => {})
      }
      const menuPoint = (event) => {
        const target = event?.currentTarget
        if (event?.type === 'click' && target && typeof target.getBoundingClientRect === 'function') {
          const rect = target.getBoundingClientRect()
          return { x: rect.left, y: rect.bottom + 4 }
        }
        return { x: Number(event?.clientX) || 8, y: Number(event?.clientY) || 8 }
      }
      const openConnectionMenu = (event, connection) => {
        event.preventDefault()
        setHostMenu(null)
        const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 1280
        const viewportHeight = typeof window !== 'undefined' ? window.innerHeight : 800
        const point = menuPoint(event)
        setConnectionMenu({
          connectionId: connection.id,
          x: Math.max(8, Math.min(point.x, viewportWidth - 208)),
          y: Math.max(8, Math.min(point.y, viewportHeight - 280)),
        })
      }
      const openHostMenu = (event, host) => {
        event.preventDefault()
        setConnectionMenu(null)
        const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 1280
        const viewportHeight = typeof window !== 'undefined' ? window.innerHeight : 800
        const point = menuPoint(event)
        setHostMenu({
          hostKey: host.key,
          x: Math.max(8, Math.min(point.x, viewportWidth - 208)),
          y: Math.max(8, Math.min(point.y, viewportHeight - 236)),
        })
      }
      const connectionTabs = hostConnections.map((connection) => {
        const label = connectionHosts[connection.id] || connection.alias
        const stateText = connectionStateText(t, connection.state)
        const title = label === connection.alias
          ? `${t('tab.connection', { alias: label })} — ${stateText}`
          : `${label} — ${stateText} · ${t('tab.connection', { alias: connection.alias })}`
        const mainButton = h('button', {
          type: 'button', className: 'dshssh-tabmain',
          'aria-current': !askActive && selectedTab === connection.id ? 'page' : undefined,
          'aria-label': `${label} — ${stateText}`,
          title,
          onClick: () => {
            if (askHostKey) {
              setAskHostKey(null)
              setAskPendingQuote(null)
              setAskError(null)
            }
            if (connection.id === selectedTab) {
              focusTerminalSoon()
              return
            }
            setSelectedTab(connection.id)
          },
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
          'data-active': !askActive && selectedTab === connection.id,
          'data-state': connection.state,
          onContextMenu: (event) => openConnectionMenu(event, connection),
        }, mainButton, closeButton)
      })
      const askTab = selectedHost && h('div', {
        key: `ask:${selectedHost.key}`,
        className: 'dshssh-tab',
        'data-active': askActive,
        'data-state': 'ask',
      }, h('button', {
        type: 'button', className: 'dshssh-tabmain',
        'aria-current': askActive ? 'page' : undefined,
        'aria-label': t('ask.menu'),
        title: t('ask.title'),
        onClick: openAskTab,
      }, h('span', { className: 'dshssh-tabdot', 'data-state': 'ask', 'aria-hidden': 'true' }),
      h('span', { className: 'dshssh-tablabel' }, t('ask.menu'))))
      const addTab = h('button', {
        type: 'button', className: 'dshssh-tab-add',
        'aria-label': t('connection.add'), title: t('connection.add'),
        onClick: () => {
          if (selectedHost) void connectHost(selectedHost, { forceNew: true })
        },
      }, h(IconPlus, { size: 14 }))
      const tabMenuConnection = selectedConnection || askTargetConnection || hostConnections[0]
      const tabMenu = tabMenuConnection && h('button', {
        type: 'button', className: 'dshssh-tab-more',
        title: t('connection.menu.label'),
        'aria-label': t('connection.menu.label'),
        'aria-haspopup': 'menu',
        onClick: (event) => openConnectionMenu(event, tabMenuConnection),
      }, h(IconMore, { size: 15 }))
      const tabs = selectedHost && h('div', {
        className: 'dshssh-tabs', role: 'group', 'aria-label': t('tab.label'),
      }, askTab, connectionTabs, addTab, tabMenu)

      const askBody = askSessionId
        ? h(EmbeddedAskSession, {
          key: `${selectedHost.key}:${askSessionId}`,
          hostKey: selectedHost.key,
          sessionId: askSessionId,
          t,
          sessionsService,
          conversationService,
          renderFactorySlot,
          SessionProvider,
          pendingQuote: askPendingQuote && askPendingQuote.hostKey === selectedHost.key
            ? askPendingQuote
            : null,
          onQuoteApplied: handleAskQuoteApplied,
          onSessionUnavailable: recoverAskSession,
        })
        : askBusy
          ? h('div', { className: 'dshssh-askplaceholder' }, t('ask.loading'))
          : h('div', { className: 'dshssh-askplaceholder' },
            h('div', { className: 'dshssh-askplaceholder-inner' },
              h('div', null, askError || t('ask.loading')),
              h('button', {
                type: 'button', className: 'dshssh-btn dshssh-btn-primary',
                onClick: () => {
                  if (selectedHost) {
                    void ensureAskSession(selectedHost.key).catch(() => {})
                  }
                },
              }, t('panel.retry'))))
      const askPane = askActive && h('div', { className: 'dshssh-askview' },
        h('div', { className: 'dshssh-askhead' },
          h('span', { className: 'dshssh-asktitle' },
            `${askTargetLabel} · ${t('ask.title')}`),
          h('label', { className: 'dshssh-asktargetpick' },
            h('span', { className: 'dshssh-asktargetlabel' }, t('ask.hostTab')),
            h('select', {
              className: 'dshssh-askselect',
              value: askTargetConnection?.id || '',
              disabled: askConnectionChoices.length === 0,
              title: askConnectionChoices.length === 0 ? t('ask.noOpenConnection') : t('ask.hostTabSelect'),
              'aria-label': askConnectionChoices.length === 0 ? t('ask.noOpenConnection') : t('ask.hostTabSelect'),
              onChange: (event) => selectAskConnection(event.target.value),
            },
            !askTargetConnection && h('option', { value: '' },
              askConnectionChoices.length === 0 ? t('ask.noOpenConnectionShort') : t('ask.hostTabPlaceholderShort')),
            askConnectionChoices.map((choice) => h('option', {
              key: choice.id,
              value: choice.id,
            }, choice.label)))),
          h('button', {
            type: 'button', className: 'dshssh-btn dshssh-btn-sm dshssh-btn-ghost',
            disabled: askBusy,
            title: t('ask.newSession'),
            'aria-label': t('ask.newSession'),
            onClick: () => startNewAskSession(selectedHost.key),
          }, t('ask.newSessionShort')),
          askSessionId && h('button', {
            type: 'button', className: 'dshssh-btn dshssh-btn-sm dshssh-btn-ghost',
            title: t('ask.openInDsh'),
            'aria-label': t('ask.openInDsh'),
            onClick: () => source.openSession(askSessionId),
          }, t('ask.openInDshShort'))),
        askError && askSessionId && h('div', { className: 'dshssh-error', role: 'alert' }, askError),
        h('div', { className: 'dshssh-asksession' }, askBody)
      )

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
      const statsPage = statsOpen && h(SshStatsPage, {
        t,
        stats: statsData,
        loading: statsLoading,
        error: statsError,
        period: statsPeriod,
        onPeriodChange: (period) => {
          setStatsPeriod(period)
          setSummaryMessage(null)
        },
        onRefresh: () => setStatsNonce((value) => value + 1),
        onSummary: (period) => summarizeSsh(period),
        summaryBusy,
        summaryMessage,
      })
      const fullscreenButton = h('button', {
        type: 'button', className: 'dshssh-btn dshssh-btn-ghost dshssh-headerfs',
        title: immersive ? t('panel.exitFullscreen') : t('panel.fullscreen'),
        'aria-label': immersive ? t('panel.exitFullscreen') : t('panel.fullscreen'),
        'data-active': immersive,
        onClick: () => void toggleImmersive(),
      }, immersive ? t('panel.exitFullscreenShort') : t('panel.fullscreen'))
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
          h('button', {
            type: 'button', className: 'dshssh-btn dshssh-btn-ghost dshssh-mobilehostsbtn',
            title: t('host.list'), 'aria-label': t('host.list'),
            'data-active': hostListOpen,
            onClick: () => setHostListOpen((value) => !value),
          }, t('host.listShort')),
          h('button', {
            type: 'button', className: 'dshssh-btn dshssh-btn-ghost',
            'aria-busy': refreshing,
            title: t('action.refresh'), 'aria-label': t('action.refresh'),
            onClick: () => void refresh(), disabled: refreshing,
          }, t('action.refresh')),
          h('button', {
            type: 'button', className: 'dshssh-btn dshssh-btn-ghost',
            'data-active': statsOpen,
            title: t('stats.title'), 'aria-label': t('stats.title'),
            onClick: () => {
              setConnectionMenu(null)
              setHostListOpen(false)
              if (statsOpen) setStatsOpen(false)
              else {
                setStatsOpen(true)
                setSummaryMessage(null)
              }
            },
          }, t('stats.open')),
          h('button', {
            type: 'button', className: 'dshssh-btn', onClick: openTotp,
            title: t('totp.addTitle'), 'aria-label': t('totp.addTitle'),
          }, t('totp.add')),
          h('button', {
            type: 'button', className: 'dshssh-btn dshssh-btn-primary', onClick: openAdhoc,
            title: t('action.add'), 'aria-label': t('action.add'),
          }, t('action.addShort'))),
        fullscreenButton)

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
          }, h(IconClose, { size: 13 }))),
        h('button', {
          type: 'button', className: 'dshssh-drawerclose',
          title: t('action.close'), 'aria-label': t('action.close'),
          onClick: () => setHostListOpen(false),
        }, h(IconClose, { size: 16 })))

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
            h('button', {
              type: 'button', className: 'dshssh-btn dshssh-btn-primary', onClick: openAdhoc,
              title: t('action.add'), 'aria-label': t('action.add'),
            },
              h(IconPlus, { size: 15 }), t('action.addShort'))))
      } else if (filtered.length === 0) {
        content = h('div', { className: 'dshssh-empty' },
          h('div', { className: 'dshssh-empty-title' }, t('panel.noMatch')),
          h('div', { className: 'dshssh-empty-actions' },
            h('button', {
              type: 'button', className: 'dshssh-btn', onClick: clearSearch,
              title: t('search.clear'), 'aria-label': t('search.clear'),
            }, t('search.clearShort'))))
      } else {
        const selectHost = (host) => {
          setSelectedHostKey(host.key)
          setSelectedTab('hosts')
          setHostListOpen(false)
          setStatsOpen(false)
          setConnectionMenu(null)
          setHostMenu(null)
          activateHostInsights(host.key)
        }
        content = h('div', { className: 'dshssh-list' },
          filtered.map((host) => {
            const hostConnections = connections
              .filter((connection) => connection.hostKey === host.key)
              .sort((left, right) => (right.createdAt ?? 0) - (left.createdAt ?? 0))
            const runningConnection = hostConnections.find((connection) => connection.state === 'running')
            const existingConnection = runningConnection ?? hostConnections[0]
            return h(HostListItem, {
              key: host.key,
              host,
              t,
              active: selectedHostKey === host.key,
              connecting: connectingKey === host.key,
              connectingAny: connectingKey !== null,
              existingConnection,
              connectionCount: hostConnections.length,
              onSelect: selectHost,
              onMenu: openHostMenu,
            })
          }))
      }

      const footer = h('div', { className: 'dshssh-footer' },
        h(UpdatedAt, { source, t }),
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
              onMouseDown: (event) => {
                event.preventDefault()
                event.stopPropagation()
                closeMenu()
              },
              onClick: (event) => {
                event.preventDefault()
                event.stopPropagation()
                closeMenu()
              },
              onContextMenu: (event) => {
                event.preventDefault()
                event.stopPropagation()
                closeMenu()
              },
            }),
            h('div', {
              className: 'dshssh-menu', role: 'menu',
              'aria-label': t('connection.menu.label'),
              style: { left: `${connectionMenu.x}px`, top: `${connectionMenu.y}px` },
              onKeyDown: (event) => handleMenuKeyDown(event, closeMenu),
            },
            h('button', {
              type: 'button', className: 'dshssh-menuitem', role: 'menuitem',
              autoFocus: true,
              title: t('ask.title'), 'aria-label': t('ask.title'),
              onClick: () => { closeMenu(); openAsk(menuConnection) },
            }, t('ask.menu')),
            h('div', { className: 'dshssh-menusep', 'aria-hidden': 'true' }),
            h('button', {
              type: 'button', className: 'dshssh-menuitem', role: 'menuitem',
              title: t('connection.menu.close'), 'aria-label': t('connection.menu.close'),
              onClick: () => { closeMenu(); void closeConnection(menuConnection) },
            }, t('connection.menu.closeShort')),
            h('div', { className: 'dshssh-menusep', 'aria-hidden': 'true' }),
            h('button', {
              type: 'button', className: 'dshssh-menuitem', role: 'menuitem',
              disabled: left.length === 0,
              title: t('connection.menu.closeLeft'), 'aria-label': t('connection.menu.closeLeft'),
              onClick: () => { closeMenu(); void closeManyConnections(left) },
            }, t('connection.menu.closeLeftShort')),
            h('button', {
              type: 'button', className: 'dshssh-menuitem', role: 'menuitem',
              disabled: right.length === 0,
              title: t('connection.menu.closeRight'), 'aria-label': t('connection.menu.closeRight'),
              onClick: () => { closeMenu(); void closeManyConnections(right) },
            }, t('connection.menu.closeRightShort')),
            h('button', {
              type: 'button', className: 'dshssh-menuitem', role: 'menuitem',
              disabled: others.length === 0,
              title: t('connection.menu.closeOthers'), 'aria-label': t('connection.menu.closeOthers'),
              onClick: () => { closeMenu(); void closeManyConnections(others) },
            }, t('connection.menu.closeOthersShort')),
            h('div', { className: 'dshssh-menusep', 'aria-hidden': 'true' }),
            h('button', {
              type: 'button', className: 'dshssh-menuitem', role: 'menuitem', 'data-tone': 'danger',
              title: t('connection.menu.closeAll'), 'aria-label': t('connection.menu.closeAll'),
              onClick: () => { closeMenu(); void closeManyConnections(hostConnections) },
            }, t('connection.menu.closeAllShort'))))
        }
      }

      let hostMenuNode = null
      if (hostMenu) {
        const menuHost = data.hosts.find((host) => host.key === hostMenu.hostKey)
        if (menuHost) {
          const menuHostConnections = data.connections.filter((connection) => connection.hostKey === menuHost.key)
          const closeConnectionsLabel = menuHostConnections.length > 0
            ? t('host.closeAllLabel', { alias: menuHost.alias, count: menuHostConnections.length })
            : t('host.closeConnection')
          const closeMenu = () => setHostMenu(null)
          hostMenuNode = h(React.Fragment, null,
            h('div', {
              className: 'dshssh-menubackdrop',
              onMouseDown: (event) => {
                event.preventDefault()
                event.stopPropagation()
                closeMenu()
              },
              onClick: (event) => {
                event.preventDefault()
                event.stopPropagation()
                closeMenu()
              },
              onContextMenu: (event) => {
                event.preventDefault()
                event.stopPropagation()
                closeMenu()
              },
            }),
            h('div', {
              className: 'dshssh-menu', role: 'menu',
              'aria-label': t('host.menu.label'),
              style: { left: `${hostMenu.x}px`, top: `${hostMenu.y}px` },
              onKeyDown: (event) => handleMenuKeyDown(event, closeMenu),
            },
            h('button', {
              type: 'button', className: 'dshssh-menuitem', role: 'menuitem',
              autoFocus: true,
              title: t('host.duplicateLabel', { alias: menuHost.alias }),
              'aria-label': t('host.duplicateLabel', { alias: menuHost.alias }),
              onClick: () => { closeMenu(); openCopy(menuHost) },
            }, t('host.duplicate')),
            menuHost.source !== 'adhoc' && h('button', {
              type: 'button', className: 'dshssh-menuitem', role: 'menuitem',
              title: t('host.editLabel', { alias: menuHost.alias }),
              'aria-label': t('host.editLabel', { alias: menuHost.alias }),
              onClick: () => { closeMenu(); openEdit(menuHost) },
            }, t('host.edit')),
            h('div', { className: 'dshssh-menusep', 'aria-hidden': 'true' }),
            h('button', {
              type: 'button', className: 'dshssh-menuitem', role: 'menuitem',
              disabled: menuHostConnections.length === 0,
              title: closeConnectionsLabel,
              'aria-label': closeConnectionsLabel,
              onClick: () => { closeMenu(); void closeAllHostConnections(menuHost) },
            }, t('host.closeConnectionShort')),
            h('div', { className: 'dshssh-menusep', 'aria-hidden': 'true' }),
            h('button', {
              type: 'button', className: 'dshssh-menuitem', role: 'menuitem', 'data-tone': 'danger',
              title: t('host.removeLabel', { alias: menuHost.alias }),
              'aria-label': t('host.removeLabel', { alias: menuHost.alias }),
              onClick: () => { closeMenu(); void removeHost(menuHost) },
            }, t('host.remove'))))
        }
      }

      const hostListPane = h('aside', {
        className: 'dshssh-hostlist',
        'data-open': hostListOpen ? 'true' : undefined,
      },
        toolbar,
        content)
      const detailPane = statsOpen
        ? h('section', { className: 'dshssh-detailpane' },
          h('div', { className: 'dshssh-detailbody', 'data-mode': 'stats' }, statsPage))
        : selectedHost
          ? h('section', { className: 'dshssh-detailpane' },
            tabs,
            h('div', {
              className: 'dshssh-detailbody',
              'data-mode': selectedConnection ? (askActive ? 'ask' : 'terminal') : 'ask',
            },
            selectedConnection
              ? h(React.Fragment, null,
                askPane,
                h('div', {
                  className: 'dshssh-termwrap',
                  style: askActive ? { display: 'none' } : undefined,
                }, h(ConnectionTerminal, {
                  key: selectedConnection.id,
                  connection: selectedConnection,
                  displayAlias: connectionHosts[selectedConnection.id] || selectedConnection.alias,
                  t,
                  apiPost: source.post,
                  theme,
                  transcriptRef,
                  onAsk: () => openAsk(selectedConnection),
                  onHostChange: updateConnectionHost,
                  onClose: (connection) => { void closeConnection(connection) },
                  onReconnect: (connection) => { void reconnect(connection) },
                  onRefresh: reloadConnections,
                })))
              : askPane))
          : h('section', { className: 'dshssh-detailpane' },
            h('div', { className: 'dshssh-detailbody', 'data-mode': 'empty' },
              h('div', { className: 'dshssh-empty' },
                h('div', { className: 'dshssh-empty-title' }, t('panel.selectHost')))))

      return h(React.Fragment, null,
        h('div', {
          className: 'dshssh-root',
          ref: rootRef,
          'data-immersive': immersive ? 'true' : undefined,
        },
          h('div', { className: 'dshssh-page' },
            header, totpBar, warnings,
            h('div', { className: 'dshssh-workspace' },
              hostListOpen && h('div', {
                className: 'dshssh-hostlistbackdrop',
                'aria-hidden': 'true',
                onClick: () => setHostListOpen(false),
              }),
              hostListPane,
              detailPane),
            footer,
            notice && h('div', { className: 'dshssh-action-error', role: 'alert' },
              h('span', { className: 'dshssh-action-error-text' }, notice.text),
              h('button', {
                type: 'button', className: 'dshssh-action-error-close',
                'aria-label': t('action.close'), title: t('action.close'),
                onClick: () => setNotice(null),
              }, h(IconClose, { size: 13 }))))),
        dialog,
        hostMenuNode,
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

        const readService = (name) => {
          try {
            return typeof ctx.get === 'function' ? ctx.get(name) : undefined
          } catch {
            return undefined
          }
        }
        let sessionsService = readService('sessions')
        let conversationService = readService('conversation')
        const getSessionsService = () => readService('sessions') ?? sessionsService
        const getConversationService = () => readService('conversation') ?? conversationService

        const source = createSshSource()
        source.openSession = (sessionId) => {
          const workspace = typeof ctx.get === 'function' ? ctx.get('uiWorkspace') : ctx.uiWorkspace
          if (workspace && typeof workspace.openSession === 'function') {
            try {
              workspace.openSession(sessionId)
              return
            } catch (error) {
              console.warn('dsh-ssh: openSession failed', error)
            }
          }
          try {
            if (typeof window !== 'undefined' && window.dispatchEvent) {
              window.dispatchEvent(new CustomEvent('dsh:open-session', { detail: { sessionId } }))
            }
          } catch {
            /* no navigation surface */
          }
        }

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
            children: {
              'dsh-ssh.ask-session': { kind: 'single', scope: 'session' },
            },
          }, (props) => h(Panel, {
            ...props,
            t,
            source,
            sessionsService: props.sessionsService ?? getSessionsService(),
            conversationService: props.conversationService ?? getConversationService(),
            getSessionsService,
            getConversationService,
          }))),
          'dsh-ssh: main panel',
        )

      },
    }
