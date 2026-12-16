[Swan UI](https://github.com/ithtelab/swan-ui/blob/main/README.en.md)　/　[简体中文](README.md) · **English**

# Local AI tools for Swan UI

The public repository and the deployment ZIP include the source for both tools. The command-line interface (CLI) lets you search the catalog, generate prompts, export source code you have permission to use, and look up cached metadata offline. The VS Code extension lets you search from the editor, insert integration instructions, browse source in a read-only view, and manage a personal AI library on your device. Neither tool requires a cloud account.

## Build from source

We recommend npm and the same Node.js version as the site, 24.16 or a later 24.x release. Building the VS Code extension also requires Python 3.9 or later. Both tools work without additional npm dependencies. Start in the root of the source tree. If PowerShell blocks npm scripts on Windows, use `npm.cmd`. On Linux, you can substitute `python3` for `python`.

### Command-line tool

```sh
cd integrations/swan-ai-cli
npm test
npm pack
cd ../..
```

`npm pack` creates `swan-ui-ai-cli-0.1.0.tgz` in the CLI directory. The first command below displays help directly from the source. Run the second only if you want to install `swan-ai` globally.

```sh
node integrations/swan-ai-cli/bin/swan-ai.mjs --help
npm install --global ./integrations/swan-ai-cli/swan-ui-ai-cli-0.1.0.tgz
```

### VS Code extension

```sh
cd integrations/swan-ai-vscode
npm test
python -B -X utf8 build-vsix.py
python -B -X utf8 verify-vsix.py
cd ../..
```

The build writes a `.vsix` package and its `.sha256` checksum to `dist/` in the extension directory. The verification script checks the manifest, translations, source files, and checksum. In VS Code 1.88 or later, choose **Extensions: Install from VSIX** in the Command Palette and select the package, or run the command below.

```sh
code --install-extension ./integrations/swan-ai-vscode/dist/swan-ui-ai-1.0.0.vsix
```

If the version changes, use the filenames printed by the build. Leave generated packages out of your commits. The site packaging script excludes them automatically.

## Connect to a site

Neither tool connects to a site by default. Configure a reachable Swan UI site to enable search and source access. If you started the site from the full repository using the [local development guide](https://github.com/ithtelab/swan-ui/blob/main/docs/develop.en.md), use `http://127.0.0.1:4173` as the API URL.

- For the [CLI](swan-ai-cli/README.md), use `--api`, `SWAN_UI_API`, or `.swan-ui/config.json` in your home directory.
- For the [VS Code extension](swan-ai-vscode/README.md), set `swanUi.apiUrl` in Settings.

Loopback addresses accept HTTP. Remote sites require HTTPS. The browser and VS Code each keep a separate personal AI library. To move entries between them, export and import a `swan-ai-library:1` JSON file manually. The CLI caches only metadata for offline use. See [AI handoff](../deploy/AI交付.md) for details in Chinese.
