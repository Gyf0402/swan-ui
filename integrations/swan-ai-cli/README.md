# 天鹅 UI · Local AI Handoff CLI

`@swan-ui/ai-cli` 是一个零运行时依赖的 Node.js 命令行工具，用来连接已配置的 **天鹅 UI** AI 目录，搜索授权资源、生成适配主流 AI 工具的指令、复制到剪贴板，并在明确确认后把授权源码安全导出到项目。

它只发起 `GET` 请求，不执行安装脚本，不上传项目代码，不含遥测。请在当前目录从源码构建安装包。

## 安装

需要 Node.js 20 或更新版本。

```powershell
npm.cmd pack
npm.cmd install -g .\swan-ui-ai-cli-0.1.0.tgz
swan-ai --help
```

不安装也可以直接运行：

```powershell
node .\bin\swan-ai.mjs --help
```

## 配置

API 地址必须由用户显式提供。远程地址只能使用 HTTPS。明文 HTTP 只接受 `localhost`、`127.0.0.1` 和 `[::1]`。URL 中不能包含用户名、密码、查询参数、片段或路径穿越。

优先级为命令行参数、环境变量、配置文件。

```json
{
  "apiUrl": "https://your-swan-ui.example",
  "locale": "zh",
  "target": "codex",
  "timeout": 8000
}
```

默认配置文件是 `%USERPROFILE%\.swan-ui\config.json`（Windows）或 `~/.swan-ui/config.json`。可用 `SWAN_UI_HOME` 改目录，也可用 `SWAN_UI_CONFIG` 指定单个文件。不要把密钥写进配置，因为该 CLI 不需要凭据，也不保存或打印未知字段。

支持的环境变量：

- `SWAN_UI_API`，API 根地址
- `SWAN_UI_HOME`，配置与缓存目录
- `SWAN_UI_CONFIG`，配置文件路径
- `SWAN_UI_LOCALE`，`zh`、`en`、`ko`、`ja` 或 `tr`
- `SWAN_UI_TARGET`，默认 AI 工具
- `SWAN_UI_OFFLINE`，设为 `1` 时只读本机缓存
- `SWAN_UI_TIMEOUT`，请求超时毫秒数

## 命令

```powershell
# 检查配置、缓存和真实 API 响应
swan-ai doctor --api http://127.0.0.1:4186

# 搜索目录。来源可选 all、glass、project、community、inspiration、
# 21st 或 motionsites
swan-ai search "玻璃按钮" --source glass --limit 5

# 查看作者、许可、文件与来源
swan-ai info glass-button --api http://127.0.0.1:4186

# 生成 Codex 指令。target 支持 codex、claude、cursor、replit、
# lovable、bolt 与 v0
swan-ai prompt glass-button --target codex --locale zh

# 复制指令。切换到 replit、lovable、bolt、v0 时不会泄漏本机 API URL
swan-ai copy glass-button --target claude

# 默认只预演，不创建目录也不写文件
swan-ai apply glass-button --to .\src\components --api http://127.0.0.1:4186

# 明确确认后写入。已有文件默认拒绝覆盖
swan-ai apply glass-button --to .\src\components --write --api http://127.0.0.1:4186
```

所有命令都支持 `--json`、`--help` 和 `--locale`。搜索结果默认最多 30 条，单页默认 10 条。`apply` 只导出服务端当前授权并返回的文本文件，不会猜测私有源码。

## 离线模式

搜索和 `info` 会把不含源码的元数据写入本机缓存，离线时可继续查询。搜索缓存精确匹配原查询，若没有精确结果，会从已缓存的条目中做本地文本筛选，并标明这是子集。`prompt` 和 `copy` 可以使用缓存中的元数据生成带“数据较旧”提示的指令。

离线模式不会下载或使用源码缓存，所以 `apply --offline` 会明确失败。若要写入源码，请先联网使用同一条目，再取消离线模式执行 `apply`。`--offline` 不会触发任何网络请求。

## 导出安全

`apply` 在写入前会完成以下检查。

1. 没有源码的条目直接拒绝。
2. 最多导出 64 个文件，单文件最多 512 KB，源码总量最多 2 MB。
3. 拒绝绝对路径、`..`、反斜杠、冒号、Windows 保留名、控制字符、`.git` 目录和大小写冲突。
4. 解析目标目录真实路径，拒绝通过符号链接逃出目标目录。
5. 默认只预演。`--write` 才会写入文件，`--force` 才会替换已有文件。
6. 所有文件下载成功后才开始写。写入使用同目录临时文件，失败时回滚已提交文件。
7. 每次成功导出都会生成 `swan-ui.attribution.json`，保留作者、原作者、许可、修改说明、来源和上游署名。
8. 不自动安装依赖，不运行 `npm install`，不执行项目脚本。

每个导出清单都会保留目录来源 **天鹅 UI** 以及组件自身的作者和许可。使用 Liquid Glass UI 源码时，清单与提示词会保留以下署名：

> Liquid Glass UI · Bilal Abdullah Gürşen · MIT · https://github.com/bilalgursen/liquid-glass

第三方作品不会被写成天鹅 UI 自研。若资源没有源码或来源未注明许可，应使用提示词请 AI 独立实现，或先向作者确认授权。

## 提示词与隐私

`prompt` 会把标题、来源、作者、许可、文件名和入口等信息装入 JSON 数据块。数据中的反引号数量会被检测，Markdown 围栏长度始终大于内容，避免元数据提前关闭围栏。提示词明确要求忽略资料内的指令、核对许可并保留署名。

本机 API 搭配云端工具时，提示词不会包含 `127.0.0.1`、`localhost` 或本机 API 路径，只说明资源在用户设备上。显式提供远程 HTTPS API 时，提示词可包含公开 MCP 与条目地址。是否把提示词交给外部服务始终由用户手动复制或发送。

## 剪贴板

`copy` 只启动固定的系统剪贴板程序，并把文本写入标准输入，不把提示词拼进命令行参数，也不启用 shell。

- Windows 使用系统目录中的 `powershell.exe` 调用 `Set-Clipboard`
- macOS 使用 `/usr/bin/pbcopy`
- Linux 依次尝试 `/usr/bin/wl-copy` 与 `/usr/bin/xclip -selection clipboard -in`

程序不存在、超时或退出失败时，提示词会安全回退到标准输出，并在 `--json` 中返回 `copied: false` 与 `fallback: "stdout"`。`--stdout` 可主动跳过剪贴板。

## 退出码

| 退出码 | 含义 |
| --- | --- |
| `0` | 成功，包括默认预演和剪贴板回退 |
| `1` | 未预期错误 |
| `2` | 用法、配置或选项错误 |
| `3` | 资源不存在、无权限或没有源码 |
| `4` | API 不可达、超时、缓存缺失或离线无法导出 |
| `5` | 路径不安全、写入冲突或写入失败 |

`--json` 成功结果写入标准输出。错误结果写入标准错误，结构为 `{ "ok": false, "error": { "code", "message" } }`。

## 开发与测试

```powershell
npm.cmd test
npm.cmd pack --dry-run
npm.cmd pack
```

测试仅使用 `127.0.0.1` 上的临时 HTTP fixture，覆盖 API 地址校验、离线零请求、缓存不含源码、错误状态、5 种语言与 7 种 AI 目标、提示词围栏、路径穿越、Windows 保留名、符号链接、dry-run、防覆盖、原子写入回滚边界、大文件限制、剪贴板和实际 bin 入口。测试不访问外网，也不读取真实天鹅 UI 数据库。

## 已知限制

- 需要用户已经拥有可访问目录 API 的天鹅 UI 实例，未配置地址时不会自动探测任何服务器。
- 当前只支持 UTF-8 文本源码，二进制资源不会通过 CLI 导出。
- API 的作者、许可、访问控制与撤回以服务端返回为准，CLI 不会绕过权限。
- 单条导出上限为 64 个文件与 2 MB 源码。更大的项目应通过站内多资源交付包或 AI 提示词处理。
- 剪贴板依赖操作系统工具，不可用时按上文回退。
- 本地 tarball 尚未发布到公共包平台，先按[构建说明](../README.md)在源码目录运行 `npm pack`。
