[天鹅 UI](../README.md)　/　**简体中文** · [English](content.en.md)

# 一起编辑天鹅 UI

文案、译文、设计分析和[外部链接](#推荐外部链接)都按[贡献指南](../CONTRIBUTING.md)认领。先查重，没有对应任务就新建 Issue，写清范围和验收步骤。在开放的 Issue 下单独评论 `/claim` 或 `认领`，系统会自动指派。在 **Assignees** 里看到自己即可动工。

## 从页面找到源文件

下文的 `routes/`、`site/` 和 `docs/` 都从 [liquid-glass/src](../liquid-glass/src/) 起算。前台页面默认使用简体中文，其他语言在路径前加 `/en`、`/ko`、`/ja` 或 `/tr`。后台 `/admin` 没有语言前缀。

| 页面 | 从哪里改 |
| --- | --- |
| 首页 `/` | 在 `site/home-copy.ts` 修改各语言的 `subtitle` 或两行 `title`。页面结构在 `routes/{-$locale}/index.tsx`，导航在 `site/header.tsx` 和 `site/ui.ts`。 |
| 文档 `/docs/select` 与更新日志 `/changelog` | `docs/content.ts` 定义正文、示例和版本记录。译文按语言放在 `docs/zh/`、`docs/ko/`、`docs/ja/`。 |
| 组件库 `/components` | `site/collection/catalog.ts` 汇总条目。已有社区示例的摘要、作者和来源在 `site/collection/community.ts`，预览与源码由 `site/collection/community-preview.tsx` 引入。 |
| 灵感 `/inspiration/login` | 在 `site/collection/scenes.ts` 找到 `login`，按操作顺序改 `steps`。核对 `site/collection/scene-preview.tsx` 的配图和 `related` 指向的组件。 |
| 网站案例 `/sites` | `site/collection/showcase/manifest.ts` 管理卡片，`site/collection/showcase/source.ts` 中的 `projectHtml` 按 ID 加载示例。`site/collection/site-series.ts` 管理导览和相关推荐。 |
| 社区 `/community` 与后台 `/admin` | 社区界面在 `site/space/community.tsx`，常用文案在 `site/space/words.ts`。后台选编和专题界面分别在 `site/ops/curation.tsx`、`site/ops/features.tsx`。 |

新组件按[设计规范](design.md)提交到仓库根目录的 `components/<slug>/`，随附 `component.json`。修改既有内容时保留原有 slug 和 ID，避免旧链接和收藏失效。

## 改一段文档或译文

以“选择器”为例。在 `docs/zh/controls.ts` 找到 `select` 数组，只纠正中文时原位替换对应句子即可。若新增一段用法，先在 `docs/content.ts` 的 `select` 条目补上英文和土耳其文，再在中、韩、日三份 `controls.ts` 的相同位置补译文。`docs/translations.ts` 按顺序填入译文，会检查数量和空值。即使数量没变，也要逐段检查有无错位。

交互示例在 `docs/demos/glass-select-basic.tsx`。读者复制的是这份源码。要改“标准配送”，在 `docs/example-labels.ts` 找到 `Standard`，按中、韩、日顺序修改对应译文。保留代码中的 `value`、属性名和命令。打开 `/docs/select` 与 `/en/docs/select`，试选一项，核对说明与实际行为。

## 改一件商店展品

打开 `/sites?project=site-atelier`，在 `site/collection/showcase/folio.ts` 查找“潮线 No. 1”。修改 `text.zh.prints[0].note` 可更新作品介绍。调整商品顺序时，保持各语言的 `prints` 与 `artSvg` 索引一致。

用现有价格验算一次。选“潮线 No. 1”、A3 和哑黑框，单价应为 ¥780（460 + 140 + 180），购物袋中两件应为 ¥1,560。再试移除、清空和按 Esc 关闭购物袋，确认焦点回到打开它的按钮。保留演示提示，下载的 HTML 应能离线运行，无外部脚本、真实订单或扣款。站内会员和订单演示另见仓库根目录下的 `prototype/src/demo-commerce.mjs`。

## 推荐外部链接

先从仓库根目录运行 `node tools/community.mjs find "关键词或链接"` 查重。获指派后，已有条目在原记录上更正。新推荐每条一个 `content/sources/<slug>.json`，可参考[滑块交互指南提案](../content/sources/wai-slider-pattern.json)。下面是虚构样例 `print-size-guide.json`，提交前替换为实际核对过的信息。

```json
{
  "slug": "print-size-guide",
  "title": "版画尺寸选择指南",
  "url": "https://example.org/print-size-guide",
  "author": "示例工作室",
  "kind": "article",
  "summary": "把 A5、A3 和 A2 版画放入同一房间，帮助读者比较装裱后的占墙比例。",
  "tags": ["版画", "尺寸选择", "商品预览"],
  "license": "link-only",
  "checked": "2026-12-16"
}
```

- 保留示例中的九个字段。`slug` 与文件名去掉 `.json` 后的部分一致，最多 60 个字符。以小写英文字母开头，使用小写字母和数字，词间用单个短横线连接。
- `kind` 选 `site`、`component`、`article` 或 `tool`。写明原作者，使用去掉跟踪参数的公开 HTTPS 原址。`checked` 填最后一次打开并核对内容的日期，格式为 `YYYY-MM-DD`。
- 标题用 2 至 72 个字符，作者名用 1 至 80 个字符。用自己的话在 12 至 260 个字符内写出一个可以验证的操作或收获。若需要登录或付费，请在摘要中说明。选 2 至 12 个读者会搜的标签，每个最多 40 个字符，避免重复。
- `license` 固定为 `link-only`，只推荐链接。请勿附带第三方截图、源码、字体或整篇译文。提交可分发的素材或代码时，另附来源、署名和许可依据，保留原有版权声明。

## 合并与发布

**合并链接提案只会在仓库中保留这条记录，不会抓取或打包外部资源，也不会自动上架。** 若建议加入专题，请在 PR 中附上公开链接、推荐理由和建议顺序。站点编辑可在后台加入候选池、整理送审，再安排推荐或专题。

选编与排期逻辑分别在 `prototype/src/curation.mjs` 和 `prototype/src/editorial.mjs`。首页通过 `site/space/discovery.ts` 读取 `/api/discover`。每个部署独立维护作品、推荐和排期。贡献者无需访问或修改私有数据库，请勿提交数据库、后台导出、账号信息或密钥。

## 提交前验证

从仓库根目录运行与改动相关的检查。只做链接查重和校验时，使用 Node.js 24 即可。安装依赖与启动完整演示站见[本地开发](develop.md)，提交步骤见[贡献指南](../CONTRIBUTING.md)。

| 改动 | 检查 |
| --- | --- |
| 链接或组件提案 | `node tools/community.mjs check` |
| 站点页面、文档或翻译 | `pnpm --dir liquid-glass build` 和 `pnpm --dir liquid-glass exec tsc --noEmit` |
| 整页案例或商店 | 加跑 `node --test prototype/tests/showcase.test.mjs` |

运行 `node tools/dev.mjs` 预览站点。检查手机和桌面宽度下的换行、键盘操作、链接去向和所改语言。PR 须关联本仓库仍开放且指派给你的 Issue，写明页面路径、改动理由、验证结果及尚未覆盖的情况。涉及视觉变化时附上用模拟数据制作的前后对比图。
