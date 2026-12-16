[天鹅 UI](https://github.com/ithtelab/swan-ui)　/　**简体中文** · [English](https://github.com/ithtelab/swan-ui/blob/main/integrations/README.en.md)

# 天鹅 UI 本地 AI 工具

公开仓库和部署 ZIP 提供两个工具的源码。命令行工具（CLI）支持终端搜索、提示词生成、授权源码导出和离线元数据查询。VS Code 扩展支持在编辑器内搜索、插入接入指南、只读查看源码和管理本机个人 AI 库。两者均无需云端账户。

## 从源码构建

建议使用与网站一致的 Node.js 24.16 或同系列更新版本和 npm。构建 VS Code 扩展还需要 Python 3.9 或更高版本。两个工具均无额外 npm 依赖。以下命令从源码根目录运行。Windows PowerShell 若限制运行 npm 脚本，可用 `npm.cmd`。Linux 可将 `python` 换成 `python3`。

### 命令行工具

```sh
cd integrations/swan-ai-cli
npm test
npm pack
cd ../..
```

`npm pack` 在 CLI 目录生成 `swan-ui-ai-cli-0.1.0.tgz`。第一行直接从源码查看帮助。需要全局使用 `swan-ai` 时再执行第二行。

```sh
node integrations/swan-ai-cli/bin/swan-ai.mjs --help
npm install --global ./integrations/swan-ai-cli/swan-ui-ai-cli-0.1.0.tgz
```

### VS Code 扩展

```sh
cd integrations/swan-ai-vscode
npm test
python -B -X utf8 build-vsix.py
python -B -X utf8 verify-vsix.py
cd ../..
```

脚本将 `.vsix` 和对应的 `.sha256` 写入扩展目录下的 `dist/`。验证脚本会核对扩展清单、本地化文本、源文件和校验值。使用 VS Code 1.88 或更高版本，通过命令面板中的“从 VSIX 安装”选择文件，也可以运行以下命令。

```sh
code --install-extension ./integrations/swan-ai-vscode/dist/swan-ui-ai-1.0.0.vsix
```

版本更新后按实际输出文件名安装。构建产物无需提交，重新打包网站时会自动排除。

## 连接站点

两个工具默认都不连接任何地址。配置可访问的天鹅 UI 站点后即可使用搜索与源码功能。使用完整仓库按[本地开发指南](https://github.com/ithtelab/swan-ui/blob/main/docs/develop.md)启动站点后，可将 API 地址设为 `http://127.0.0.1:4173`。

- [CLI](swan-ai-cli/README.md) 使用 `--api`、`SWAN_UI_API` 或用户主目录下的 `.swan-ui/config.json`。
- [VS Code 扩展](swan-ai-vscode/README.md) 使用设置 `swanUi.apiUrl`。

本机回环地址可以使用 HTTP，远程地址必须使用 HTTPS。浏览器和 VS Code 各自保存个人 AI 库，可通过 `swan-ai-library:1` JSON 文件手动导入导出。CLI 的离线缓存只保存元数据。更多使用说明见 [AI 交付](../deploy/AI交付.md)。
