# 本地开发全站

使用 Node.js 24 和 pnpm 10.8.1。在仓库根目录安装两套依赖，再启动开发服务。

```sh
npm ci --prefix prototype
pnpm --dir liquid-glass install --frozen-lockfile
node tools/dev.mjs
```

以后只需运行最后一行。用浏览器打开 [首页](http://127.0.0.1:4173/)，保留地址中的 `127.0.0.1`。端口 4173 已占用时启动会停止，以免打开错误的服务。

## 一起改页面

| 页面 | 修改位置 | 验证方法 |
| --- | --- | --- |
| [首页](http://127.0.0.1:4173/) | [路由](../liquid-glass/src/routes/)，[首页文案](../liquid-glass/src/site/home-copy.ts)，[样式](../liquid-glass/src/site/home.css) | 改一处文案或样式，保存后看浏览器更新 |
| [组件库](http://127.0.0.1:4173/components) | [组件列表和详情](../liquid-glass/src/site/collection/)，[基础组件](../liquid-glass/src/components/liquid-glass/) | 试用筛选，打开详情，在预览中操作组件 |
| [社区](http://127.0.0.1:4173/community) | [社区和工作台](../liquid-glass/src/site/space/) | 打开模拟作品，看作者主页和收藏夹 |
| [会员工作台](http://127.0.0.1:4173/dashboard) | [工作台入口](../liquid-glass/src/site/space/workspace.tsx) | 点「体验创作者工作台」，查看收藏、投稿和模拟订单 |
| [管理后台](http://127.0.0.1:4173/admin) | [运营模块](../liquid-glass/src/site/ops/) | 点「以演示站长身份体验」，查看待审作品或调整公告 |

同一浏览器的标签页共用登录状态。要同时对照两个身份，可用普通窗口登录创作者，隐私窗口登录站长。改动 [服务端](../prototype/src/) 或 [模拟数据](../prototype/demo/) 后，按 Ctrl+C 停止，再运行 `node tools/dev.mjs`。

## 演示数据和构建预览

前端和临时接口都只监听本机。账号、订单、作品和统计均为模拟数据。每次启动创建独立的系统临时目录，正常停止时清理。无需填写密码、配置部署环境变量或导入数据库。请勿输入真实资料。原有本地账号、私有资源库和线上站点均保持独立。第三方资源列表为空属于正常现象。

开发时 Vite 按需渲染页面，默认只显示预置统计。要核对静态页面、访问统计或构建后的交互，可在仓库根目录运行以下命令。

```sh
pnpm --dir liquid-glass build
node prototype/demo/admin.mjs
```

打开 [构建预览](http://127.0.0.1:4196/)。此模式读取已有构建结果，改动前端后需要重新构建并重启。两种模式的演示账号彼此独立，切换模式后请重新点演示按钮。
