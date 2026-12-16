# 天鹅 UI 服务端

[项目首页](../README.md) · [本地开发](../docs/develop.md) · [English](#swan-ui-server)

`prototype/` 是天鹅 UI 的 Node.js 服务端，负责 API、SQLite 数据读写和构建后的页面分发。页面布局、交互和文案在[前端](../liquid-glass/README.md)。

| 想改哪里 | 从这里开始 |
| --- | --- |
| 接口与登录 | [HTTP 入口和会话](server.mjs) |
| 创作者工作台 | [收藏与足迹](src/desk.mjs) · [投稿与审核](src/studio.mjs) |
| 站点运营 | [角色与配置](src/operations.mjs) · [资源可见性](src/publication.mjs) |

按[开发指南](../docs/develop.md)安装依赖后，在**仓库根目录**运行 `node tools/dev.mjs`。打开[工作台](http://127.0.0.1:4173/dashboard)或[后台](http://127.0.0.1:4173/admin)，点击演示按钮体验对应角色。

[演示脚本](demo/)在系统临时目录创建独立数据库。请只使用合成数据。修改服务端或示例数据后，按 `Ctrl+C` 停止并重新运行开发命令。重启会重置数据。提交前可在[测试目录](tests/)查找对应的回归测试。

---

## Swan UI server

[Project home](../README.en.md) · [Local development](../docs/develop.en.md) · [简体中文](#天鹅-ui-服务端)

`prototype/` contains the Node.js server for Swan UI. It handles API requests, reads and writes SQLite data, and serves built pages. Layouts, interactions, and copy live in the [frontend](../liquid-glass/README.md#swan-ui-frontend).

| Area | Start here |
| --- | --- |
| API and sign-in | [HTTP entry point and sessions](server.mjs) |
| Creator dashboard | [Saved items and history](src/desk.mjs) · [Submissions and reviews](src/studio.mjs) |
| Site operations | [Roles and settings](src/operations.mjs) · [Resource visibility](src/publication.mjs) |

Follow the [setup guide](../docs/develop.en.md), then run `node tools/dev.mjs` from the **repository root**. Choose the demo button on the [creator dashboard](http://127.0.0.1:4173/dashboard) or [admin panel](http://127.0.0.1:4173/admin) to try each role.

The [demo scripts](demo/) create an isolated database in the system’s temporary directory. Use synthetic data only. After editing the server or sample data, press `Ctrl+C` and rerun the development command. Each restart resets the data. Check the [test suite](tests/) for related regression tests before submitting changes.
