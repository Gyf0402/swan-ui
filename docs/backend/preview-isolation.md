[天鹅 UI](../../README.md)　/　[共创指南](../../CONTRIBUTING.md)　/　**简体中文** · [English](preview-isolation.en.md)

# 预览隔离的本机演练

[任务 #180](https://github.com/ithtelab/swan-ui/issues/180) 只验证固定样例的浏览器行为。**编译成功后，未审作品仍须由审核员明确启动。** 打开审核页时不创建预览帧。作者编辑自己的作品时保留自动预览。公开演练独立于[现有工作台](../../liquid-glass/src/site/space/lab-frame.tsx)和[运行库](../../prototype/src/studio-runtime.mjs)，与 [Go 服务](../../backend/README.md)分开运行。[传输协议](https://github.com/ithtelab/swan-ui/issues/177)另行验证。

## 复测与回退

使用 Python Playwright 及配套 Chromium、Node.js 24 和已按锁文件安装依赖的 `prototype`，从仓库根目录运行。系统需允许 Chromium 启用沙盒，并允许绑定下列两个回环地址。

```sh
python tools/pilot/preview-isolation/run.py
node --test prototype/tests/preview-security.test.mjs prototype/tests/compile-studio.test.mjs
```

[演练脚本](../../tools/pilot/preview-isolation/run.py)不接受参数。每次启动全新浏览器上下文，在 `127.0.0.1` 和 `127.0.0.2` 的临时端口分别提供[主站样例](../../tools/pilot/preview-isolation/host.html)和[合成组件](../../tools/pilot/preview-isolation/preview.html)。只放行这两个来源的三个固定文档路径。不读取投稿、账户、外部网址或磁盘工程。成功时打印 `PASS Chromium` 和版本号。断言失败时以非零状态退出。

正常退出或抛出异常时，脚本关闭上下文、浏览器和两个监听服务，等待服务线程结束。浏览器临时配置由 Playwright 清理。脚本不写截图或项目文件。回退时停止运行脚本并撤回演练目录与两份文档即可，无需调整站点配置。

## 浏览器实际检查

| 场景 | 通过条件 |
| --- | --- |
| 会话与启动 | 主站收到合成的 HttpOnly Cookie。审核页等到点击才发起预览请求，作者页自动启动。预览服务收到的每个请求都没有 Cookie、Authorization 和 Referer。 |
| 沙盒与资源 | 帧只允许 `allow-scripts`，使用 `no-referrer`。文档地址属于独立预览来源，`self.origin` 为 `"null"`。核对响应 CSP 和本次脚本 nonce。内嵌数据图片解码成功，两个回环样例分别触发 `img-src` 和 `connect-src` 拦截，未进入网络路由。 |
| 修订与窗口 | 等待 r2 时，r1 帧禁止交互。用普通 `postMessage` 检查来源、窗口、频道、任务、修订、令牌与消息类型。旧窗口即使发送本次的就绪通知也不能推进状态。当前帧有效通知抵达后只保留 r2。 |
| 失败和恢复 | 用浏览器时钟推进 12 秒等待期，另测主动取消、按钮子元素超过两个和权限拒绝。每次都有可见提示，清除帧后可重试同一修订。无权限时重试仍不创建帧，恢复合成授权后成功。 |
| 卸载 | 在仍有任务时卸载，核对计时器和消息监听数量从各一项降至零。再推进一个等待期，确认只剩主文档。 |

本机复测使用 Windows、Python 3.12.10、Playwright 1.60.0、Chromium 148.0.7778.96 和 Node.js 24.16.0。演练通过，原有回归 6 项通过。另在独立临时目录中复测正常结束和主动抛出异常，两次结束后目录均为空。

## 上线阻断项

[编译线程](../pilot/54.md)负责调度和转换，共享进程权限。[隔离帧](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/iframe)与 CSP 约束浏览器功能。[消息校验](https://developer.mozilla.org/en-US/docs/Web/API/Window/postMessage)保护[编辑器的修订状态](../pilot/59.md)。页面计时器可能延迟，元素计数只模拟业务配额。**以下各项仍需在独立执行环境验证，完成前不得据此放行真实投稿。**

- **站点凭证与授权**　预览使用与主站不共享 Cookie 的独立站点，不转发登录凭证、密钥或会话。服务端在执行前和交付结果前复核权限。帧令牌只用于关联任务。
- **业务库和文件系统**　以独立低权限身份执行，不提供业务库连接、访问凭证、宿主机目录或控制套接字。只读挂载本任务必要输入，按任务限制临时空间并在结束时清理。
- **网络出口**　由系统网络策略默认拒绝外联、内网和元数据访问。仅通过受控渠道提供登记资源。浏览器请求过滤只能验证本次页面请求。
- **资源硬限制**　由容器或操作系统限制整棵进程树的 [CPU 和内存](https://docs.docker.com/engine/containers/resource_constraints/)以及进程数。另设外部截止时间，实测超限、取消和崩溃后能否终止全部子进程、释放配额并清除临时文件。
