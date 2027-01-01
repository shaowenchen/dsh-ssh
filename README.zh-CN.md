# dsh-ssh

[English](./README.md) | 简体中文

在 DeepSeek Harness 左侧边栏打开 **SSH**，进入统一的 SSH 管理面板：浏览本机 OpenSSH 配置里的主机、搜索主机，并在面板内置终端里打开交互式登录。连接由插件统一持有，不隶属于任何对话会话；切换会话或离开面板都不会断开。同样的操作也通过 `ssh_manage` 工具提供给模型。

## 效果

### 插件

在侧边栏里管理 SSH 连接。

面板按最近使用顺序列出 OpenSSH 配置中的主机，并在内置终端中建立连接。连接由插件持有：切换会话或刷新页面后仍然保持。

![SSH 主机面板](docs/images/dsh-ssh-plugin.png)

## 安装

本仓库是 DeepSeek Harness 插件包，直接从 GitHub 安装或更新：

```sh
dsh plugin --profile web add github:shaowenchen/dsh-ssh
# 后续升级
dsh plugin --profile web update dsh-ssh
```

本地 `link:` / `file:` 安装已废弃。本地修改代码后必须先 commit 并 `git push` 到 GitHub，再执行 `dsh plugin --profile web update dsh-ssh`，让 profile 安装 GitHub 上已推送的提交，而不是链接本地工作目录。也可以在 Web UI 插件管理中使用同一个 GitHub 源安装。安装或更新后需要重启 `dsh web`（当前 profile 使用 `patchReload: startup`）。

要求：dsh `>=0.3.0-rc.1 <0.5.0`、Node `>=22`，以及本机 `ssh` 客户端。内置终端由 `@xterm/xterm` 打包进插件；连接使用 Web profile 的 subprocess PTY 服务。

## 功能

- **读取真正的 OpenSSH 配置。** 解析 `~/.ssh/config` 及递归 `Include` 文件，支持通配符、引号、`Host` 模式和否定模式。选项遵循 OpenSSH 优先级：单个标量选项以第一次出现的值为准，`IdentityFile` 这类多值选项按顺序累加。`Match` 块不执行求值，会统计并在面板顶部提示。只包含通配符的别名（如 `Host db*.internal`）不会被当成可连接主机列出。
- **主机浏览器。** SSH 面板采用铺满整个面板的左右分栏：左侧始终保留主机列表，右侧显示当前选中主机的洞察、连接和标签，不再进入单独的主机页，也没有外层页面留白。支持在左侧按别名、主机名、用户、端口、跳板机、标签和备注搜索；不提供筛选条，列表直接按最近使用时间排序，未使用过的主机排在后面并按别名排序。每行只展示别名、生效的用户/主机名/端口、连接状态和连接数，保持列表紧凑。右键主机行可以打开 **复制**、**编辑**、**关闭连接** 和 **移除** 菜单。窄屏、平板和触控设备下，主机列表会变成从顶部按钮打开的抽屉，右侧洞察/终端区域保持完整高度，顶部操作可横向滚动，输入控件和按钮会放大到适合触控的尺寸，避免移动浏览器聚焦时自动缩放。
- **插件级持久连接。** 每次进入 SSH 面板都会先显示左右分栏，左侧主机列表始终可见。点击左侧主机即直接打开其洞察页面，无需离开列表。点击 **+** 会直接在本机 PTY 中启动新的 `ssh` 连接，并在右侧打开 xterm 终端。连接不绑定任何对话会话：离开 SSH 面板、切换对话会话、刷新页面或切换主面板时，连接继续运行，输出缓存在 Host 端供重放；之后可从右侧标签或左侧主机列表重新打开。右侧固定把 **洞察** 标签放在第一个，后面是当前主机的每个连接标签，以及直接为当前主机新建连接的 **+** 标签（不需要重新选择主机，且始终新建终端，不会复用已有连接）；选择主机时默认显示洞察，点击连接标签切换到对应终端。连接标签上的 **X** 关闭该连接；右键标签可关闭当前、关闭左侧全部、关闭右侧全部、关闭其他连接和关闭当前主机的全部连接。连接标签会跟随当前 shell 提示符中的主机名（例如 `root@aliyun-bj-f-k8s-master-01:~#` 显示 `aliyun-bj-f-k8s-master-01`），因此嵌套 `ssh` 后会直接显示当前实际操作的主机；终端头部同时保留原配置主机作为上下文。终端头部的 **关闭当前连接** / **重新连接** 只管理当前连接，并显示远端退出码。默认最多同时保留 12 个连接，使用正常的 OpenSSH 配置、密钥、`ssh-agent` 和跳板机；需要密码的主机仍会在终端里正常提示。
- **面板全屏。** 顶部的 **全屏** 按钮会把整个 SSH 工作区展开到浏览器视口，覆盖主机列表、操作区、终端、洞察和统计页；点击 **退出全屏** 或按 Escape 返回。终端本身也保留独立的终端全屏按钮。
- **本地操作录制。** 交互式 SSH 连接默认以 JSON Lines 格式记录到 `~/.dsh/ssh-records/<alias>-<host hash>/<timestamp>-<connection>.jsonl`（可用 `recordDir` 改根目录，或用 `recordSessions: false` 关闭）。输入、输出事件带时间戳，终端头部显示 `REC` 标记，悬停可见记录路径。处于 password、passphrase、PIN、OTP、验证码等提示期间的输入会被抑制并记录为 `[redacted]`；私钥块替换为 `[redacted private key]`；输入和输出中常见的 password/token/API key 赋值以及 `sshpass -p` 的值也会被脱敏。目录和文件以仅当前用户可访问的权限创建（`0700`/`0600`）。
- **通过 Agent/CLI 做非交互登录测试。** `ssh_manage test`、HTTP API 和 CLI 执行 `ssh -o BatchMode=yes -o NumberOfPasswordPrompts=0 -o ConnectTimeout=… -- <destination> "echo DSH_SSH_OK"`，返回密钥/agent 认证是否成功，以及耗时、退出码和 stderr。不会提示输入密码，也不会询问是否信任主机密钥。
- **对代码更友好的复制粘贴。** 有选中内容时 `Ctrl/Cmd+C` 直接复制（没有选中时 Ctrl+C 仍是中断），`Ctrl/Cmd+Shift+C`、`Ctrl+Insert` 复制，`Ctrl/Cmd+Shift+V`、`Shift+Insert` 粘贴。粘贴文本会先统一换行符，再走 xterm 的 bracketed paste 处理；大段粘贴按顺序排队发送，避免 bracketed paste 标记和多字节字符被拆散乱序。浏览器自动触发的粘贴事件和 Linux 中键粘贴会被忽略，选中或复制后也会清空 xterm 隐藏输入框中的残留内容，只有通过终端右键菜单或显式粘贴快捷键才会插入文本。远程程序未启用 bracketed paste 时终端会给出提示（Vim 可先执行 `:set paste`）。
- **干净的 shell 提示符。** 普通 shell 屏幕下会丢弃 xterm 自动生成的终端应答（焦点、设备属性、颜色、光标位置、模式查询等），避免迟到的应答被回显进提示符并当作 shell 命令执行；全屏程序仍会收到这些应答。
- **置顶 TOTP 快捷复制。** 面板顶部有 **+TOTP**，支持直接填写 Base32 密钥或粘贴 `otpauth://totp/...` 链接。添加后项目显示在顶部置顶栏中，带名称、**复制** 按钮和移除按钮；界面不会显示验证码数字，点击 **复制** 时从 Host 获取当前验证码并写入剪贴板。密钥保存在 Host 端插件状态中，验证码也在 Host 端生成。
- **统计页面与分析。** 面板顶部的 **统计** 按钮会在右侧打开今天、本周、本月或全部周期的概览，左侧主机列表保持可见：主机/连接/TOTP 数量、录制会话/输入行/数据量汇总、活动趋势图、按主机聚合统计和最近会话。再次点击 **统计** 或选择主机即可离开统计。统计页的 **分析** 会按当前选择的时间区间生成操作摘要，创建或复用标题为 `ssh-daily` 的 DSH 会话（有工作区时附属于第一个工作区），把分析请求写入该会话并打开它。
- **在当前主机会话中查看洞察。** 选择主机后直接显示其洞察页面；右键终端或连接标签并选择 **洞察**，或直接点击 **洞察** 标签，可切换到当前主机的内嵌 DSH 会话；每台主机复用同一个标题为 `ssh-<alias>` 的会话。如果之前保存的会话已被删除，面板会自动为这台主机新建会话；洞察头部的 **新建会话** 按钮也可以随时主动新建一个对话。会话与主机绑定：`ssh_manage` 会自动解析该会话的主机，会话的提示词上下文也会告知 Agent 可以在这台主机上执行命令。因此例如直接问“有哪些 GPU 节点”，Agent 就可以在主机上执行所需命令并返回结果。洞察头部的 **主机标签** 选择器可以选择要操作的已打开连接标签；从终端或连接标签打开洞察时会自动带入来源标签，选择其他主机的连接标签时右侧会切换到那台主机的洞察会话。选中正在运行的连接标签后，`ssh_manage exec` 会把命令或脚本直接作为终端输入发送到这条连接，并把捕获的输出和退出码返回给 Agent；因为使用的是已经打开的终端，所以即使通过嵌套 `ssh` 跳转到了其他主机，也会在该标签当前所在的主机上执行。需要密码或持续交互输入的命令仍应直接在终端里运行。当前终端选中的文本（没有选区时使用最近的终端输出）会作为引用插入原生输入框，直接补充问题后发送即可。点击任意 SSH 连接标签或 **+** 即可切换到终端而不关闭连接；**在 DSH 中打开** 可在主会话视图中打开同一个洞察会话。
- **通过 Agent/CLI 执行远程命令。** `ssh_manage exec`、HTTP API 和 CLI 可以对单台主机执行一条非交互命令，支持超时和输出上限；输出受 `maxOutputBytes` 限制，Agent 执行时可随请求信号取消。
- **标签、备注和最近连接。** 通过 `dsh_ssh_plugin` 存储域按主机保存，重启后仍保留；标签和备注会显示在主机行上。存储服务不可用时回退到内存，并在页脚提示。
- **直接在 SSH 配置里添加与移除主机。** **添加主机** 会把一个新的 `Host` 块（`HostName`、`Port`、`User`）写入本机 OpenSSH 用户配置（`~/.ssh/config` 或配置的 `configFile`），插入到第一个已有 `Host`/`Match` 块之前，使其显式配置优先，并为每个被修改的文件保留 `.dsh-ssh.bak` 备份。**移除** 会从所有声明该别名的配置文件中删除它：共享的 `Host web backup` 行会保留其他模式和选项，只有单个主机的块则整块移除，同时关闭该主机的全部连接，并删除它的插件元数据（备注、标签、计数）。支持 `Include` 文件；如果某个 Host 块自身包含 `Include` 指令，会自动拒绝修改。若更早的全局选项会覆盖新主机，添加会回滚并给出说明。
- **复制和编辑主机。** **复制** 会打开可编辑的对话框，别名预填 `<alias>-copy`（若已存在则 `<alias>-copy2`，依次类推），并带入源主机的 HostName/Port/User；保存时会把源 Host 块的其他配置项（`ProxyJump`、`IdentityFile`、`ProxyCommand`、`ForwardAgent` 等）复制到新的 Host 块，并复制备注/标签元数据。**编辑** 会对已有主机打开同一个对话框，要求名称/别名非空，原地更新 Host 行及 HostName/Port/User，并保留其他选项。共享的 `Host` 行、多处声明以及包含 `Include` 的配置块会拒绝自动编辑，需手动修改。改名会关闭该主机已有的连接。
- **通过主机右键菜单关闭全部连接。** 右键主机行选择 **关闭连接**，确认后关闭并移除该主机的所有连接标签，不影响其他主机。只想关一个连接或关闭一侧/其他标签时，使用标签上的 **X** 或右键菜单。
- **配置提示。** 缺失的 Include、Include 循环、无效端口、被跳过的 `Match` 块和不可用别名会在面板顶部显示，也会通过模型工具返回。
- **模型工具 `ssh_manage`。** 动作：`list`、`get`、`test`、`exec`、`connect`。`connect` 打开一个插件级连接（返回连接 id），连接会出现在 SSH 面板里，不依赖也不改变任何对话会话；普通会话里 `get`/`test`/`exec`/`connect` 必须提供 `host`，而在绑定主机的 SSH 洞察会话中可以省略 `host`，自动使用该会话的主机；在已选中运行中连接标签的洞察会话里，`exec` 会把脚本作为终端输入在该连接上执行（与人输入相同），并返回捕获的输出和退出码；否则执行一条 BatchMode `ssh` 命令；`test` 始终使用 BatchMode。通过终端输入执行交互式命令时，可能会一直等待直到超时。
- **命令行。** `dsh-ssh list`、`test`、`exec`、`connect` 复用同一套解析和运行逻辑。

## 使用

1. 在左侧边栏打开 **SSH**。面板以左右分栏打开：左侧是主机列表，右侧是当前选中主机的洞察或连接标签。
2. 在左侧搜索从 `~/.ssh/config` 读取到的主机；最近使用过的主机排在最前面。
3. 点击左侧主机直接打开右侧的洞察页面。点击已有连接标签，或标签栏里的 **+** 新建连接并打开终端标签。
4. 右键主机行使用 **关闭连接** 关闭该主机的全部连接；关闭单个标签用 **X**，右键标签可按左侧/右侧/其他/全部关闭。
5. 右键主机行使用 **复制**、**编辑** 和 **移除** 修改本机 SSH 配置里的 Host 块并关闭连接；使用 **添加主机** 新建主机。
6. 点击 **统计** 在右侧查看统计，左侧主机列表保持可见。可以自由切换其他页面；连接会一直保留，直到主动关闭或 Host 进程重启。

面板会在挂载、窗口获得焦点、写操作之后以及可见时每 5 秒刷新一次，所以修改 `~/.ssh/config` 或在别处新建的连接都会自动出现，无需重启 DSH。**刷新** 会立即重新读取文件。

### 配置

当前版本没有由 schema 驱动的设置页；可以在 `cordis.patch.yml` 的插件行里写这些可选字段：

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

| 字段 | 默认值 | 含义 |
|---|---|---|
| `configFile` | `~/.ssh/config` | OpenSSH 用户配置文件；`DSH_SSH_CONFIG` 环境变量优先级更高。 |
| `connectTimeoutSec` | `8` | 连通性测试超时，同时作为 SSH `ConnectTimeout`。 |
| `execTimeoutSec` | `30` | 非交互远程命令的默认超时。 |
| `maxOutputBytes` | `65536` | stdout、stderr 各自的保留上限。 |
| `terminalBufferBytes` | `524288` | 每个连接在 Host 内存中保留的输出重放缓冲。 |
| `maxConnections` | `12` | 插件级连接的最大保留数量（运行中或已退出，直到关闭）。 |
| `sshBinary` | `ssh` | 本机 SSH 可执行文件。 |
| `recordSessions` | `true` | 是否将交互式连接输入输出录制到本地 JSONL 文件。 |
| `recordDir` | `~/.dsh/ssh-records` | 每台主机会话录制的根目录。 |

## HTTP API

需要认证的接口地址为 `/api/dsh.ssh`。

- `GET /api/dsh.ssh` 返回 `{ ok, hosts, warnings, files, configFile, config, storage, generatedAt, connections }`。
- `GET /api/dsh.ssh?stream=<connectionId>` 返回长连接 `application/x-ndjson` 流：首帧是带重放缓冲的 `snapshot`，之后是 `output`、`exit`、`closed` 或 `overflow` 帧。
- `GET /api/dsh.ssh?totp=1` 返回当前 TOTP 项目的验证码和周期信息（不会返回密钥）。
- `GET /api/dsh.ssh?stats=today|week|month|all` 返回所选周期的 SSH 聚合统计和录制趋势。
- `POST /api/dsh.ssh`，通过 `op` 指定操作：
  - `setPref` `{ key, tags?, note? }`
  - `addTotp` `{ label?, secret }` —— 添加置顶 TOTP，`secret` 支持 Base32 或 `otpauth://totp/...`
  - `removeTotp` `{ id }` —— 移除一个 TOTP 项目
  - `summarizePeriods` —— 创建/复用 `ssh-daily` 会话并写入今天、本周、本月总结
  - `summarizePeriod` `{ period: "today|week|month|all" }` —— 写入单个周期总结
  - `ensureAsk` `{ key, fresh? }` —— 创建或复用该主机的 DSH 洞察会话（`ssh-<alias>`），不发送提示词
  - `setAskConnection` `{ key, connectionId? }` —— 选择洞察使用的已打开连接标签，`ssh_manage exec` 会把脚本发送到该终端并捕获输出
  - `addHost` `{ name?, hostname, user?, port? }` —— 向本机 SSH 配置写入 Host 块
  - `cloneHost` `{ key, name?, hostname, user?, port? }` —— 复制一个 Host 块生成新 Host 块
  - `updateHost` `{ key, name?, hostname, user?, port? }` —— 原地更新已有 Host 块
  - `removeHost` `{ key }` —— 从本机 SSH 配置移除主机并关闭其连接
  - `test` `{ key }`
  - `exec` `{ key, command, timeoutSec? }`
  - `open` `{ key, cols?, rows? }` —— 启动插件级连接并返回 `{ connection, snapshot }`
  - `connection.write` `{ id, data, session?, sessionOrder?, seq? }` —— 可选的排序元数据，让浏览器并发写入按顺序生效
  - `connection.resize` `{ id, cols, rows }`
  - `connection.close` `{ id }`
  - `connection.closeHost` `{ key }` —— 关闭某台主机的全部连接
  - `connection.closeMany` `{ ids }` —— 关闭任意一组连接（标签右键菜单使用）
  - `refresh`

修改持久化状态的操作会在返回操作结果的同时返回最新的 `snapshot`。

## 命令行

```sh
dsh-ssh list [--query TEXT] [--json] [--config FILE]
dsh-ssh test <alias> [--timeout SEC] [--json]
dsh-ssh exec <alias> [--timeout SEC] -- <remote command>
dsh-ssh connect <alias> [--run]
```

CLI 使用同一份配置和同样的 BatchMode 运行逻辑。`connect <alias>` 打印本地 `ssh` 命令；加 `--run` 会直接在前台启动它。

## 安全与限制

- **不处理密码。** 交互式密码提示由终端负责；测试和远程命令统一使用 `BatchMode=yes`，需要输入时直接失败。
- **主机密钥校验遵循 OpenSSH。** 插件不会修改 `known_hosts`，也不会自动信任新主机密钥；测试和执行命令继承用户的 `StrictHostKeyChecking` / `UserKnownHostsFile` 配置。
- **交互式终端不受沙箱限制。** 点击 **+** 通过 Host 的 subprocess PTY 启动 `ssh`，因为需要读取用户密钥和 agent。这是用户主动发起的登录，以 Host 用户权限运行，不经过沙箱限制。连接在主动关闭、插件卸载或 Host 进程重启时结束。
- **连接输出有上限。** 每个连接在内存中保留最近 `terminalBufferBytes` 字节的输出用于重放，更早的输出会被标记为已截断。连接不会跨 Host 重启保留。
- **不执行 `Match` 块求值。** 其选项会被忽略并给出提示；`Host` 模式、`Include`、先到先得优先级和多值选项均已支持。
- **暂不支持 SFTP 文件传输和端口转发管理。** 可以使用交互式 ssh 中的 `scp`、`sftp`、`-L` 等；面板提供远程命令执行和交互式登录。
- **远程命令是真实执行的。** `ssh_manage exec` 会通过本机 `ssh` 在远程主机上执行模型要求的命令；正常的 Harness 工具审批策略仍然生效。

## 开发

```sh
npm install
npm run build
node --test --test-force-exit test/*.test.mjs
```

`src/client.js` 是浏览器端源码；`scripts/build-client.mjs` 会把它和 `@xterm/xterm` 及其样式一起打包成 DSH 模块加载器使用的 `lib/client.js`。测试覆盖配置解析、Include 展开与循环、Host 匹配、先到先得优先级、安全的配置添加/移除与回滚、状态规范化、快照合并、参数构造、BatchMode 执行、连接生命周期、输出流、连接数限制、超时和输出截断。

## 许可证

MIT
