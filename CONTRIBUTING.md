# 和我们一起做天鹅 UI

首页、库与搜索、社区、工作台、后台、API、文案、翻译、案例和开发工具都欢迎贡献。你可以从一次实际使用中的不便开始。

## 先找到一个具体问题

- **小修直接提交。** 错字、坏链接、翻译修正、简单布局修复，在对应文件修改并说明如何复查即可。站点页脚的「改进本页」可以帮你定位文件。
- **新功能和跨页改动先提案。** 填写[站点与内容提案](https://github.com/ithtelab/swan-ui/issues/new?template=site.yml)，带上页面、目标用户、复现路径、预期变化和范围。影响 API、数据库、付费权限或审核流程时，先说明兼容和回退办法。
- **发现故障。** 使用[问题模板](https://github.com/ithtelab/swan-ui/issues/new?template=bug.yml)。含个人信息的反馈走站内私密渠道。不要在公开 Issue 中贴账号、日志原件或密钥。
- **新组件先立项。** 阅读[组件设计与验收](docs/design.md)，填写[组件提案](https://github.com/ithtelab/swan-ui/issues/new?template=component.yml)，在 PR 中关联本仓库开放的 Issue。修改现有组件不需要重新立项。
- **网站内容也可独立贡献。** 参照[内容指南](docs/content.md)直接编辑页面源码、文档与译文。只推荐外部作品时，提交一条公开来源记录，附作者、本人的说明和原始网址。

## 查重、认领与协作

先查[开放任务](https://github.com/ithtelab/swan-ui/issues?q=is%3Aissue+is%3Aopen)及[正在审阅的 PR](https://github.com/ithtelab/swan-ui/pulls)，再用公开目录检索工具。Node 24 即可运行查找和元数据检查，不需要账号。

```sh
node tools/community.mjs find "登录"
node tools/community.mjs find "slider"
node tools/community.mjs find "https://www.w3.org/WAI/ARIA/apg/patterns/slider/"
node tools/community.mjs check
```

| 遇到的情况 | 推荐做法 |
| --- | --- |
| 只有布局、颜色、尺寸或文案不同 | 给原实现补用法、参数或变体 |
| 相同用户任务，交互状态缺了一步 | 改进原页面及测试，保留原地址、组件 ID 和旧接口 |
| 同一外部资源的不同推广链接 | 纠正已有记录，保留一个公开原址 |
| 已有人在做 | 到原 Issue 说明能否分担移动布局、翻译、用例或复测 |
| 交互模型或用户目标确实不同 | 列出最接近的实现、缺口和独立验收条件，提出新方案 |

**认领方式** 在带 `ready` 的任务下留言，写明负责范围和第一步。维护者回复确认后，将 `ready` 换为 `claimed` 并指派认领人。无法指派的外部贡献者以公开确认评论为准。可以先开 Draft PR。连续 7 天没有进展时，维护者先询问，确认让出或再过 3 天没有回应后重新开放，保留原讨论和已完成的工作。

## 开发与提交

1. [Fork 仓库](https://github.com/ithtelab/swan-ui/fork)，克隆自己的 Fork。按[本地开发说明](docs/develop.md)启动合成数据站点。前端在 `liquid-glass` 用 pnpm，后端在 `prototype` 用 npm。
2. 从最新的 `main` 创建分支。一个 PR 解决一个用户问题，避免夹带格式化、依赖更新或无关页面。
3. 公共页面支持中、英、日、韩、土耳其语。改已有译文可只改正确的语言文件，新增界面文案须补齐五种语言。运营后台使用中文。沿用站内主题、控件、焦点和滚动条。不要直接覆盖上游玻璃引擎，参见[上游更新](deploy/上游更新.md)。
4. 交互改动用 320、390、768、1440 像素宽度复核。检查浅色、暗色、键盘、触屏、减少动态效果、加载失败和空结果。用合成数据附上前后截图。纯文字修改可只附路径和改前改后对照。
5. `git add` 只选择本次文件。运行以下适用检查，写清哪些未测。通过 Fork 发 PR 到 `ithtelab/swan-ui:main`。用 `Closes #123` 关联将要完成的任务，保留讨论则写 `Refs #123`，把示例编号换成真实编号。

```sh
node tools/repo-check.mjs
node tools/community.mjs check
node tools/community.mjs compile
node --test tools/*.test.mjs
pnpm --dir liquid-glass build
pnpm --dir liquid-glass exec tsc --noEmit
pnpm --dir liquid-glass exec tsc --noEmit -p ../tools/components.tsconfig.json
node liquid-glass/scripts/file-build.mjs
npm --prefix prototype test
```

`repo-check` 检查 Git 暂存内容与手册相对链接。请另用 `git diff --cached` 人工检查正文。不要上传环境文件、运行库、真实数据、私人截图、未获许可的素材或构建包。

## 贡献组件时

复制[章节进度条的目录结构](components/step-scrubber)，给新工程使用独立的短横线英文目录名。每个目录包含 `README.md`、`component.json` 和 `src/`。请用 [manifest 实例](components/step-scrubber/component.json)为起点，分类使用[站内分类键](liquid-glass/src/site/collection/classify.ts)，作者填公开署名。确认已阅读 [MIT](components/LICENSE) 和[设计规范](docs/design.md)。

```sh
node tools/community.mjs preview step-scrubber
```

打开生成的 `build/step-scrubber.html` 复查，或向工作台导入 `build/step-scrubber.swan.json`。预览由工作台编译器在受限 iframe 中运行，先阅读未知代码。只提交源文件。

仓库示例与公开目录分开审核。要在站点组件库上线，需在 PR 中明确提出，并一并补上五语标题、预览、来源、搜索词和相关组件。参考 [community.ts](liquid-glass/src/site/collection/community.ts)、[community-preview.tsx](liquid-glass/src/site/collection/community-preview.tsx) 和 [AI 目录](prototype/src/ai-catalog.mjs)。只有兼容、授权和审核确认后才接入站内，不自动执行所有投稿。

## 合并前由谁确认

- **自动检查** 核对文件、组件与来源元数据、同名或同址、入口重复、编译、类型、上游一致性、构建及测试。相似条目是人工复核提示。不会抓取投稿链接，也不会把私有线上数据拿来查重。
- **跨 PR 冲突** 新增组件必须关联开放提案。协作检查最多对照其他 12 个最早的开放 PR。若重复新增同一组件目录或同一路径的来源，后开的 PR 先暂停。普通文件交叉修改会提醒。人需继续核对同义需求、其他分支及不同地址指向同一项目的情况。
- **维护者审核** 由 [CODEOWNERS](.github/CODEOWNERS) 指定的维护者查看范围、截图、交互、来源、许可与测试。按反馈补交到原 PR，代码发生变化后重新审核。合并后由维护者另行决定发布与回滚。
- **授权边界** 投稿请阅读[仓库许可](LICENSE)和[第三方声明](THIRD_PARTY_NOTICES.md)。贡献者保留著作权。原创组件按 MIT 投稿，站点其他改动授权天鹅 UI 在本项目中使用、修改和分发。第三方内容要有明确来源及可分发依据。

如果只想提供设计意见，欢迎留一条带页面路径和期望结果的建议。无需提交代码，也无需接触站点管理权限。
