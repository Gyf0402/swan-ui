# 工作台编译子进程

[English](README.en.md)

这个 Node.js 子进程把虚拟项目编译为浏览器模块和样式，只通过标准输入和标准输出通信，不监听端口。默认的 `swan-api` 只提供健康检查。需要联调时，`swan-pilot` 会在本机演练中启动编译器，使用合成数据验证预览流程。

## 安装与验证

在仓库根目录用 Node.js 24 运行以下命令。保留当前平台的 esbuild 可选依赖。

```sh
npm --prefix backend/services/compiler ci --ignore-scripts --no-audit --no-fund
npm --prefix backend/services/compiler test
```

单独运行 `node backend/services/compiler/main.mjs` 时，进程会等待标准输入，直到收到 EOF。调用方应直接启动 Node.js，避免 npm 将脚本信息写入协议流。只传入启动所需的系统环境，不传业务凭证。esbuild 按需启动本机二进制，运行时无需安装模块、访问网络或读取业务文件。

## 用实际多文件编辑器复查

以上命令只验证独立的 v1 样本，不要求安装站点。完整编辑器有独立的[项目适配器](studio-child.mjs)，保留原有编译诊断、执行预算和运行库。先按[整站联调指南](../../../docs/backend/site.md)安装站点依赖和构建，再从仓库根目录运行以下命令。

```sh
node --test backend/services/compiler/studio-protocol.test.mjs backend/tools/fixture/studio-process.test.mjs tools/pilot/site/studio.test.mjs
node backend/tools/fixture/run.mjs --check-site
python -B -X utf8 -u tools/pilot/site/verify-studio.py
```

[调度方](../../tools/fixture/studio-process.mjs)将入口和虚拟文件发送给固定程序。单独的标准管道帧使用版本、随机任务 ID 和项目，返回同 ID 结果或失败标识。帧上限为输入 384 KiB、输出 8 MiB，另受工作台原有数量与字符上限约束。禁止将账号、Cookie、授权或数据库配置写入帧。最多并行两个进程和两个排队项，等待与执行共享 15 秒预算。用户取消只结束自己的等待，其他等待者可复用同一编译。超过期限或遇到错误帧时终止相应子进程，不回退到主进程编译。

在临时联调站中，Go 仍将工作台请求转发给原业务服务。该服务在发出和交付时验证身份或发布资格。编译器只产出文本，演练脚本仅在浏览器的受控 iframe 内运行固定合成作品。V8 堆参数只是进程内的限制，生产使用仍需独立低权限账号、文件系统、网络出口和资源限额。参阅[预览隔离要求](../../../docs/backend/preview-isolation.md)。

## 管道和限制

- 编译协议 v1 每行传输一个 UTF-8 JSON 对象，以 LF 结束。每次请求使用新的 `requestId` 和正整数 `revision`。标准输出只有按完成顺序返回的 `result` 帧。不要把管道内容写入日志。可在[协议测试](compiler.test.mjs)中查看请求和响应样例。
- `studio` 接受 `compile` 与 `cancel`。取消只匹配同类型、同 ID、同版本的在途任务，不回执，也不再发送该任务的结果。重复的在途请求只处理一次。快照编译和可关联的无效编译请求返回 `unavailable`。无法关联的输入、无效版本、损坏或超长的行直接丢弃。
- 子进程最多同时接收两项任务，满员返回 `busy`。`deadlineMs` 是绝对 Unix 毫秒时间。超过请求截止时间或本地 30 秒上限时返回 `timeout`。取消和超时会请求停止原生构建并丢弃迟到结果。同步解析可能推迟计时器，因此调用方还需限制等待时间并回收无响应的进程。
- 每行输入最多 2 MiB，输出最多 4 MiB，均不含 LF。每次最多提交 128 个虚拟文件，正文合计最多 1 MiB UTF-8，每个脚本转译后最多 10 万个词法单元。文件名必须是协议允许的相对路径，忽略大小写后仍须唯一。入口精确匹配文件名，`dependencies` 为空数组。

[Go 客户端](../../apps/api/internal/compiler/client.go)每次发送一个 `Main.tsx` 文件，同时处理一项编译，最多再排队两项。每次调用的 5 秒上限包含排队时间。

## 产物边界

入口支持 TSX、TS、JSX 和 JS。相对静态导入仅从本次提交中解析，可导入本地 JSON 和 CSS。先用 esbuild 转换单文件，再用 Acorn 检查生成的 JS，阻止动态导入与 `require` 触发文件系统通配搜索。最后通过虚拟模块插件在内存中打包。禁止外部资源和 CSS 的 `url()` 导入。

`artifact.code` 是单个浏览器 ESM 模块，`artifact.styles` 包含已导入的样式。只保留 `react`、`react/jsx-runtime`、`react-dom` 和 `react-dom/client` 的外部运行时引用。诊断只含分类、虚拟路径、从 1 开始的行列和固定提示。服务不执行投稿或产物。编译通过的文本仍不可信，预览环境须独立提供运行库、浏览器隔离和网络限制。当前未提供快照、HTML 入口、类型检查或预览页面。
