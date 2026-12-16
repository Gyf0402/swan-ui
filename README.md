<div align="center">
  <img src="liquid-glass/public/swan.svg" alt="" width="48" height="48">
  <h1>天鹅 UI · Swan UI</h1>
  <p>一起建设一个能搜索、动手试、查看实现、分享作品的界面设计网站。</p>
  <p><a href="https://github.com/ithtelab/swan-ui/issues?q=is%3Aissue+is%3Aopen+label%3Aready">认领站点任务</a> · <a href="CONTRIBUTING.md">如何贡献</a> · <a href="docs/content.md">改页面与内容</a> · <a href="docs/design.md">组件规范</a> · <a href="docs/develop.md">本地开发</a></p>
</div>

![天鹅 UI 公开版首页](docs/images/home.png)

**这里维护的是天鹅 UI 网站本身。** 可以从手机上一个难点的按钮、一段看不懂的说明开始，也可以一起改产品流程、搜索、社区、创作工具、运营后台和服务端。网站支持中文、英文、日文、韩文和土耳其文，运营后台使用中文。

## 你想改哪里？

| 我想做的事 | 从这些文件开始 |
| --- | --- |
| 改首页、导航与页脚 | [首页](liquid-glass/src/routes/%7B-%24locale%7D/index.tsx) · [首页文案](liquid-glass/src/site/home-copy.ts) · [导航](liquid-glass/src/site/header.tsx) · [页脚](liquid-glass/src/site/chrome.tsx) |
| 让组件更容易找到 | [组件库](liquid-glass/src/site/collection/gallery.tsx) · [搜索词](liquid-glass/src/site/collection/search-terms.ts) · [推荐](prototype/src/recommendations.mjs) |
| 改网站案例与设计流程 | [交互案例](liquid-glass/src/site/collection/showcase) · [流程内容](liquid-glass/src/site/collection/scenes.ts) · [编辑范例](docs/content.md) |
| 参与社区、工作台与创作者工具 | [社区](liquid-glass/src/site/space/community.tsx) · [工作台](liquid-glass/src/site/space/workspace.tsx) · [编辑器](liquid-glass/src/site/space/lab-editor.tsx) · [收益](liquid-glass/src/site/space/income.tsx) |
| 改运营后台与站点服务 | [后台导航](liquid-glass/src/site/ops/admin.tsx) · [统计](liquid-glass/src/site/ops/analytics.tsx) · [API](prototype/server.mjs) · [服务端模块](prototype/src) · [测试](prototype/tests) |
| 写文档、翻译或 AI 接入 | [文档源](liquid-glass/src/docs) · [AI 页面](liquid-glass/src/site/swan-ai.tsx) · [CLI 和 VS Code](integrations/README.md) |
| 贡献原创交互组件 | [提议组件](https://github.com/ithtelab/swan-ui/issues/new?template=component.yml) · [设计与验收](docs/design.md) · [章节进度条实例](components/step-scrubber) |

站点页脚的「改进本页」直接打开对应的源码。「一起建设天鹅 UI」回到这个仓库。修正一句文案可以直接使用 GitHub 的铅笔按钮，提交到自己的分支并创建 Pull Request。

## 在本机跑整站

准备 Git、Node.js 24.16 或同系列更新版本、npm 和 pnpm 10.8.1。首次参与请先 [Fork](https://github.com/ithtelab/swan-ui/fork)，下面的克隆地址可换成自己的 Fork。

```sh
git clone https://github.com/ithtelab/swan-ui.git
cd swan-ui
npm ci --prefix prototype --ignore-scripts --no-audit --no-fund
pnpm --dir liquid-glass install --frozen-lockfile --ignore-scripts
node tools/dev.mjs
```

打开 [首页](http://127.0.0.1:4173/)、[创作者工作台](http://127.0.0.1:4173/dashboard) 或 [运营后台](http://127.0.0.1:4173/admin)。前端支持热更新。两个角色使用临时合成数据，可分别在普通窗口和无痕窗口体验。进程重启会重置演示数据，无需云端账号、邮件、支付渠道或生产数据库。

[详细开发说明](docs/develop.md) · [发布构建](deploy/README.md) · [发布包检查](deploy/发布包检查.md)

## 减少重复工作

1. 在 [Issues](https://github.com/ithtelab/swan-ui/issues) 和 [正在审阅的 PR](https://github.com/ithtelab/swan-ui/pulls) 搜索功能词。也可在仓库根目录运行 `node tools/community.mjs find "登录"`，查站内内容、英文名、标签或公开原址。
2. 已有人在做时，优先提出可以分担的部分。大改动和新增组件先说明场景、与现有方案的区别、复验方法。小修复直接提 PR。
3. 维护者确认范围后标记认领。修改后附复验步骤和必要截图，关联任务，等待审核。**合并代码、收录推荐和部署网站是三个独立操作。**

## 公开范围与许可

仓库包含前台、创作工作台、管理后台、服务端、集成工具、测试与部署脚本。未附个人数据库、私有图库、付费组件快照、用户上传或宣传片。利用第三方资源需要另行确认展示与再分发授权。

**欢迎 Fork、本地运行、修改和提 PR。** 独立部署或商业使用整站请先获得授权。原创投稿组件使用 [MIT](components/LICENSE)，可保留署名和许可复用及商用。网站代码、品牌和第三方材料的具体范围见[许可说明](LICENSE)及[第三方声明](THIRD_PARTY_NOTICES.md)。

玻璃组件和扫光效果来自 [Liquid Glass UI](https://github.com/bilalgursen/liquid-glass) · Bilal Abdullah Gürşen · [MIT](liquid-glass/LICENSE)。[更新方式](deploy/上游更新.md)。
