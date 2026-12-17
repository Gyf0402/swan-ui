[天鹅 UI](../../README.md)　/　**简体中文** · [English](static-release.en.md)

# 前端静态资源独立更新与回退演练

本演练用于验证在不重启核心 API 服务的前提下，通过「先传内容哈希资源、再原子切换 HTML 入口」的方式完成前端版本更新与快速回退。所有演练均在本地临时目录与 `127.0.0.1` 随机回环端口中完成，不改动真实发布目录、Caddy 配置或 DNS。

## 演练结构

- [release-store.mjs](../../tools/pilot/static-release/release-store.mjs)：生成合成 A / B 两版微型静态资源（HTML、内容哈希 CSS / 入口 JS / 懒加载模块 JS），实现原子发布、完整性校验、版本保留回退以及本地回环路由服务。
- [static-release.test.mjs](../../tools/pilot/static-release/static-release.test.mjs)：基于 `node:test` 的单命令端到端演练，包含 `try / finally` 自动关闭服务与清理临时目录。

## 发布与回退顺序

1. **先校验后上传**：发布前核对清单中的文件完整性、字节数、SHA-256 校验值以及 HTML/JS 引用的所有 `/assets/*` 路径；缺文件或校验不符直接拒绝切换。
2. **不可变哈希资产只增不覆写**：将 B 版内容哈希文件写入共享 `assets/` 目录，保留旧版本哈希文件且拒绝以不同内容覆盖已有哈希文件。
3. **原子切换入口**：写入版本目录后，通过临时文件重命名原子更新 `current.json` 指针，同时在 `history` 中保留可回滚版本。
4. **无重启回退**：执行 `rollback()` 前再次校验目标版本的 HTML 与资产哈希，原子切回后 A / B 两版存量标签页仍可正常读取各自哈希模块。

## 路由与缓存边界

演练只使用脚本生成的微型文件和单个发布进程。先核对预期 HTML 摘要，已发布的版本号不能复用。回退只接受历史记录中的版本。登录后的页面也从静态目录加载公开哈希文件，测试从实际返回的 HTML 读取入口，再跟随脚本里的延迟模块地址，核对切换前后的内容。核心服务由本机固定响应模拟。

| 路径范围 | 处理方 | `Cache-Control` | 说明 |
| --- | --- | --- | --- |
| `/assets/*` | 静态资产目录 | `public, max-age=31536000, immutable` | 内容哈希不可变，支持普通与 `gzip` 响应（带 `Vary: Accept-Encoding`） |
| `/`、`/index.html` | 当前版本入口 | `no-cache, must-revalidate` | 始终指向当前原子指针，支持 `gzip` |
| `/api/*`、`/mcp`、`/downloads/private/*`、`/dashboard`、`/admin` | 核心服务透传 | `private, no-store` | 禁止 CDN 共享缓存，前端更新与回退期间不重启 |

## 单命令复验

从仓库根目录执行：

```sh
node --test "tools/pilot/static-release/*.test.mjs"
```
