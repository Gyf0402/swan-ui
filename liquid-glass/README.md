# 天鹅 UI 前端

[项目首页](../README.md) · [本地开发](../docs/develop.md) · [English](#swan-ui-frontend)

`liquid-glass/` 保留了上游项目的目录名，包含天鹅 UI 的页面、交互组件和多语言文档。账号、投稿审核和权限由[服务端](../prototype/README.md)处理。

| 想改哪里 | 从这里开始 |
| --- | --- |
| 首页与导航 | [文案](src/site/home-copy.ts) · [样式](src/site/home.css) · [导航栏](src/site/header.tsx) |
| 组件库与网站案例 | [组件列表](src/site/collection/gallery.tsx) · [原创案例](src/site/collection/showcase/) |
| 创作与运营 | [工作台](src/site/space/workspace.tsx) · [代码编辑器](src/site/space/lab-editor.tsx) · [后台](src/site/ops/admin.tsx) |

按[开发指南](../docs/develop.md)安装依赖后，在**仓库根目录**运行 `node tools/dev.mjs`。打开[本地首页](http://127.0.0.1:4173/)，保存前端改动即可预览。演示账号使用临时合成数据。

部分玻璃控件来自 Bilal Abdullah Gürşen 的 [Liquid Glass UI](https://github.com/bilalgursen/liquid-glass)。修改时请保留原署名和 [MIT 许可](LICENSE)。同步上游前请阅读[更新说明](../deploy/上游更新.md)。

---

## Swan UI frontend

[Project home](../README.en.md) · [Local development](../docs/develop.en.md) · [简体中文](#天鹅-ui-前端)

`liquid-glass/` keeps the upstream project’s name and contains Swan UI’s pages, interactive components, and multilingual docs. The [server](../prototype/README.md#swan-ui-server) handles accounts, submission reviews, and permissions.

| Area | Start here |
| --- | --- |
| Home and navigation | [Copy](src/site/home-copy.ts) · [Styles](src/site/home.css) · [Header](src/site/header.tsx) |
| Components and sites | [Gallery](src/site/collection/gallery.tsx) · [Original site examples](src/site/collection/showcase/) |
| Creation and administration | [Dashboard](src/site/space/workspace.tsx) · [Code editor](src/site/space/lab-editor.tsx) · [Admin panel](src/site/ops/admin.tsx) |

Follow the [setup guide](../docs/develop.en.md), then run `node tools/dev.mjs` from the **repository root**. Open the [local homepage](http://127.0.0.1:4173/en/) and save a frontend change to see it update. Demo accounts use temporary sample data.

Some glass controls come from [Liquid Glass UI](https://github.com/bilalgursen/liquid-glass) by Bilal Abdullah Gürşen. Keep the original credits and [MIT license](LICENSE). Read the [update guide](../deploy/上游更新.md) before syncing upstream.
