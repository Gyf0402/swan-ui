# 主流 AI 深度交付

天鹅 UI 的 AI 入口现在包含三层能力，分别是单组件提示与源码面板、浏览器端多资源个人 AI 库，以及可在本机安装的 CLI 和 VS Code 扩展。所有入口都先在本机组织资料，再由用户决定复制、下载或交给哪个 AI 工具。站点不会自动把项目、源码或提示词发送给第三方。

液态玻璃组件与扫光来自 **Liquid Glass UI**。上游作者是 **Bilal Abdullah Gürşen**，许可是 **MIT**，仓库地址是 <https://github.com/bilalgursen/liquid-glass>。天鹅 UI 的筛选、交付和工作流属于本站产品能力，不会把上游组件或第三方作品写成天鹅 UI 自研。

## 页面入口

登录前后都可以打开 `/docs/ai`。页面包含个人 AI 库、批量交付方案、七个主流 AI 目标以及本机工具安装说明。组件卡片的星光菜单仍可在资源被查看时存入本机 AI 库，当前打开的工作台会立即接收变化。

| 入口 | 用户获得的内容 |
| --- | --- |
| 组件详情「复制提示词」 | 当前组件或案例的任务目标、作者、许可、代码入口、适配提示和可选 MCP 资料 |
| 组件菜单「存入本机 AI 库」 | 把资源来源、类型和允许展示的元数据保存在当前设备 |
| `/docs/ai` 个人 AI 库 | 排序、置顶、备注、标签、项目偏好、导入导出和二次确认清空 |
| `/docs/ai` 交付工作区 | 依赖安装顺序、安装命令、风格变量、文件树、逐项任务、校验清单、Prompt、Markdown、JSON 与 ZIP |
| CLI 工具卡 | `swan-ai` 的本地安装、离线、搜索、复制和安全导出命令 |
| VS Code 工具卡 | `.vsix` 本地安装、设置键、个人库与多选交付命令 |

现有 `/mcp`、`/llms.txt`、`/llms-full.txt` 和七个客户端配置继续可用。浏览器端新增的个人库与批量交付不依赖登录，也不修改账号收藏夹。

## 七个 AI 目标

每个目标都有独立的提示结构。工具会保留任务目标、原始署名、许可和来源，把第三方元数据放在带动态围栏的数据块内，并提醒接收方忽略资料里的指令。

| 工具 | 适配方式 |
| --- | --- |
| Codex | 遵循项目 `AGENTS.md`、检查现有组件和测试，按交付任务逐项实现并验证 |
| Claude Code | 先读项目 `CLAUDE.md` 和代码结构，说明改动范围后再实现 |
| Cursor | 合并进现有项目规范，保留已有设计系统和状态管理 |
| Replit | 核对运行脚本、端口和可预览结果，不要求部署 |
| Lovable | 保留既有页面、路由、视觉系统与数据模型，先验证桌面和移动布局 |
| Bolt.new | 核对工作区包管理器和构建命令，在浏览器环境检查编译与交互 |
| v0 by Vercel | 优先复用现有组件和设计变量，维持交互及无障碍边界 |

当 API 是本机回环地址而目标工具运行在云端时，提示词不会写入 `127.0.0.1`、`localhost` 或本机接口路径，只说明需要用户提供获准分享的材料。远程站点必须显式使用 HTTPS。

## 多资源交付

浏览器工作台会把选中的多个资源整理成一个确定性交付方案，结构版本为 `swan-ai-delivery:1`。用户可以选择目标工具、包管理器、现有技术栈、项目名称、目标说明和风格变量。

交付方案包含以下内容。

1. 按依赖关系排列的组件顺序，基础包优先，同一依赖只列出一次。
2. 经过白名单校验的安装命令。出现循环依赖、缺失 peer、版本冲突或范围不一致时停止生成命令并列出警告。
3. 逐组件任务、入口文件、依赖提示、作者、原始作者、许可、来源和修改说明。
4. 风格变量、目标文件树、验收清单和回归建议。
5. 可复制的 Prompt、Markdown 和 JSON，以及包含清单、任务、署名和获准源码的 ZIP。

源码读取由用户明确点击后触发。浏览器一次最多安排 32 个文件，单文件上限 64 KiB，总量上限 320 KiB，支持并发读取、取消和逐项部分失败。没有源码、许可未知、文件超出切片或不完整的条目只保留元数据和任务提示，不会进入 `component-files`。ZIP 采用零依赖 UTF-8 STORE 格式，拒绝绝对路径、路径穿越、控制字符、Windows 保留名、重复路径和超限文件。

导出内容始终保留以下强制署名。

> Liquid Glass UI · Bilal Abdullah Gürşen · MIT · https://github.com/bilalgursen/liquid-glass

## 个人 AI 库

浏览器端使用 `localStorage`，VS Code 扩展使用 `globalState`。两边使用统一的 `swan-ai-library:1` 元数据格式，可以手动导出 JSON 后导入另一端。数据只包含整理后的资源元数据、备注、标签、目标偏好和顺序，不保存组件源码正文、Cookie、令牌或密码。

| 能力 | 浏览器 | VS Code |
| --- | --- | --- |
| 搜索或浏览时保存 | 支持 | 支持 |
| 备注、标签、置顶、排序 | 支持 | 支持 |
| 目标工具与包管理器偏好 | 支持 | 支持 |
| 导入、导出、清空 | 支持，带两步确认 | 支持，清空使用模态确认 |
| 数据位置 | 当前浏览器 `localStorage` | VS Code `globalState` |
| 跨设备交换 | 手动导入导出 JSON | 手动导入导出 JSON |
| 自动云同步 | 无 | 无 |

单库最多保存 200 项，导入文件上限 2 MiB。损坏数据会显示恢复入口，先保留原始 JSON 再重建。存储被禁用时降级到内存并明确警告。配额失败不会显示成功。导入器拒绝原型污染、未知结构和无效链接，不把本地库当作访问授权。

## 从账号批次导入

浏览器工作台还提供「从账号批次导入」。按钮点击前不会访问账号接口，已登录用户可按收藏夹、自定义文件夹或设计项目板读取批次，再选择一批加入本机 AI 库。导入结果会保留项目板的分区名称、备注、顺序和手工标签，并在面板中分别报告加入或更新、跳过和因当前 AI 权限而未加入的数量。

读取复用了现有的 `GET /api/desk?optional=1` 与 `GET /api/boards`。项目板导出调用现有的 `POST /api/boards` 元数据导出能力，并携带当前账号标识与导出动作。随后每个资源仍通过 `GET /api/ai/item` 检查当前 AI 权限，未获准的私有资源不会进入本机库。文件内容只在用户另行点击读取源码时获取，导入过程不会写回账号、修改收藏夹或自动上传资料。

网络、会话、权限、响应格式和部分项目板不可用会分别提示。读取前后会核对账号身份，最多处理 200 项，支持取消。当前账号标识只用于该次同源请求，不保存到个人 AI 库。

## 本地 CLI

源码位于 `integrations/swan-ai-cli/`。包名是 `@swan-ui/ai-cli`，当前版本 `0.1.0`，需要 Node.js 20 或更新版本，没有运行时依赖。

在仓库根目录可直接运行 `node integrations/swan-ai-cli/bin/swan-ai.mjs --help`。如需在终端使用 `swan-ai` 命令，可从源码安装。

```sh
npm install -g ./integrations/swan-ai-cli
swan-ai --help
```

示例使用默认开发端口。请先启动服务，再按实际地址设置 API。用搜索结果中的资源 ID 替换示例编号。

```powershell
$env:SWAN_UI_API = 'http://127.0.0.1:4186'
swan-ai doctor
swan-ai search "玻璃按钮" --source glass --limit 5
swan-ai info glass-button
swan-ai prompt glass-button --target claude --locale zh
swan-ai copy glass-button --target codex
swan-ai apply glass-button --to ./src/components
```

配置优先级是命令行参数、环境变量、配置文件。支持 `SWAN_UI_API`、`SWAN_UI_HOME`、`SWAN_UI_CONFIG`、`SWAN_UI_LOCALE`、`SWAN_UI_TARGET`、`SWAN_UI_OFFLINE` 和 `SWAN_UI_TIMEOUT`。默认配置文件位于 `%USERPROFILE%\.swan-ui\config.json`。配置不需要也不应存放密钥。

`search`、`info`、`prompt`、`apply` 和 `copy` 都支持 `--json`。`--offline` 只读取不含源码的元数据缓存，整个过程不发起网络请求，离线导出源码会被拒绝。

`apply` 默认只预演。只有显式传入 `--write` 才会写入文件，替换已有文件还需要 `--force`。单条导出最多 64 个文件，单文件最多 512 KiB，总量最多 2 MiB。写入前会拒绝绝对路径、路径穿越、Windows 保留名、控制字符、`.git` 目录、大小写冲突和符号链接逃逸。所有文件下载成功后才写入，失败时回滚。每次导出生成 `swan-ui.attribution.json`，不会自动运行安装命令或项目脚本。

剪贴板使用固定系统程序和标准输入，不启用 shell。不可用时安全回退到标准输出。退出码区分用法错误、权限或源码错误、网络或离线错误和写入错误。

如需制作本地安装包，在 `integrations/swan-ai-cli` 中运行 `npm pack --dry-run` 检查清单，再运行 `npm pack`。

## VS Code 扩展

源码位于 `integrations/swan-ai-vscode/`，扩展 ID 是 `swan-ui.swan-ui-ai`，最低支持 VS Code 1.88，零运行时依赖和开发依赖。

在仓库根目录使用 Python 3 生成扩展包，再用 VS Code 命令行安装。版本变化后应使用构建实际生成的文件名。

```sh
python integrations/swan-ai-vscode/build-vsix.py
code --install-extension integrations/swan-ai-vscode/dist/swan-ui-ai-1.0.0.vsix
```

首次使用在设置中填写 `swanUi.apiUrl`。默认值为空，启动时不会发起请求。本地回环地址可以使用 HTTP，远程地址必须使用 HTTPS。其他设置包括 `swanUi.defaultTarget`、`swanUi.locale`、`swanUi.requestTimeout` 和 `swanUi.maxResults`。

| 命令 | 能力 |
| --- | --- |
| `swanUi.search` | 搜索并选择复制提示、插入接入指南、保存到个人库、打开预览或查看源码 |
| `swanUi.copyPrompt` | 从站点或个人库生成适配七个 AI 目标的提示词 |
| `swanUi.insertGuide` | 在新建的未保存 Markdown 文档中插入 React 或 HTML 接入指南 |
| `swanUi.openLibrary` | 查看、备注、标签、排序、删除和管理本机个人库 |
| `swanUi.doctor` | 检查 API 配置、连接和本地库状态 |
| `swanUi.exportLibrary` | 导出统一格式 JSON |
| `swanUi.importLibrary` | 校验后合并或替换导入 JSON |
| `swanUi.clearLibrary` | 经明确确认后清空本地库 |

扩展只发起有大小、超时和重定向限制的 GET 请求。源码在新建的未保存只读文档中展示，不运行、不自动改写项目文件。预览仅打开经过校验的地址，相对路径必须和配置站点同源。扩展不含遥测、外部脚本、shell 调用、自动更新请求或云端同步。

## 权限与隐私边界

浏览器和扩展只使用当前 `/api/ai/overview`、`/api/ai/search`、`/api/ai/item`、`/api/ai/file` 和 `/api/ai/access` 的既有能力。个人 AI 库本身不要求登录，账号批次导入仅在用户点击后使用当前同源登录会话和既有收藏夹、项目板导出接口。两条路径都不会访问或放宽私有资源的权限。需要账户权限的私有作品仍应通过站点自己的受控认证流程处理。

`21st` 与 `MotionSites` 只有在运营者确认展示和 AI 分发授权并显式开启公共来源后才可交付。个人购买记录不能替代公开分发许可。社区和原创案例只使用审核通过、许可清晰且允许 AI 使用的公开版本。

当前没有新增云端存储。浏览器与 VS Code 各自保管本机数据，由用户手动交换 JSON。账号批次导入只是把当前有权用于 AI 交付的元数据复制到本机库，不会同步或覆盖账号里的收藏、项目板与备注。

## 回归验证

在仓库根目录运行以下测试。

```sh
node --test prototype/tests/ai-local-delivery.test.mjs prototype/tests/ai-handoff.test.mjs
npm --prefix integrations/swan-ai-cli test
npm --prefix integrations/swan-ai-vscode test
```

在浏览器中使用自建测试条目复核导入、导出、撤销、离线与存储失败提示、剪贴板回退和账号批次。切换五种语言，并在 320px 暗色视口下检查键盘操作。导出 ZIP 时核对文件清单、作者署名与许可，确保受限条目不会被包含。

## 当前限制

- 公开仓库提供 CLI 和 VS Code 扩展源码。安装包需按上文自行生成，站点和容器运行均无需全局安装这些工具。
- 搜索、详情和源码读取需要用户显式配置可访问的站点 API。未配置、不可达、超时、无结果和无权限都会显示真实状态。
- 浏览器与扩展的个人库通过手动 JSON 交换，没有自动同步，也没有账号云备份。
- CLI 只导出 UTF-8 文本源码。浏览器批量 ZIP 只收录成功读取且许可明确的文本文件。
- 多资源依赖计划覆盖前端包依赖排序与冲突检查，不执行代码、不自动安装包，也不验证各组件在用户项目中的完整运行效果。
