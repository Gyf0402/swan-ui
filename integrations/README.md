# 天鹅 UI 本地 AI 工具

公开仓库和部署 ZIP 提供两个工具的源码。CLI 支持终端搜索、提示词生成、源码导出和离线元数据查询。VS Code 扩展支持编辑器内搜索、插入接入指南、只读查看源码和管理本机个人 AI 库。两者均无需云端账户。

## 从源码构建

建议使用与网站一致的 Node.js 24，另备 npm 和 Python 3.9 或更高版本。两个工具均无额外 npm 依赖。在仓库根目录运行以下命令，Windows PowerShell 若限制运行 npm 脚本，可用 `npm.cmd`。Linux 可将 `python` 换成 `python3`。

### 命令行工具

```sh
cd integrations/swan-ai-cli
npm test
npm pack
cd ../..
```

`npm pack` 在 CLI 目录生成 `swan-ui-ai-cli-0.1.0.tgz`。可以直接用 Node 运行源码，也可以安装刚构建的包。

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

两个工具默认都不连接任何地址。配置可访问的天鹅 UI 站点后即可使用搜索与源码功能。

- [CLI](swan-ai-cli/README.md) 使用 `--api`、`SWAN_UI_API` 或用户主目录下的 `.swan-ui/config.json`。
- [VS Code 扩展](swan-ai-vscode/README.md) 使用设置 `swanUi.apiUrl`。

本机回环地址可以使用 HTTP，远程地址必须使用 HTTPS。个人库保存在当前设备，两个工具之间可通过 `swan-ai-library:1` JSON 手动导入导出。更多使用说明见[AI 交付](../deploy/AI交付.md)。
