[天鹅 UI](../../README.md)　/　**简体中文** · [English](README.en.md)

# Step Scrubber · 章节进度条

把时间轴分成三个等长章节。拖动波形可以定位，点章节名可以直接跳到该章开头。示例《潮汐手记》共 60 秒，初始暂停在第二章的 0:27.4。波形由代码生成，播放时只推进计时器，全程静音。

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../../docs/images/scrubber-dark.png">
    <img src="../../docs/images/scrubber.png" alt="《潮汐手记》的播放头停在 0:27.4，第二章「潮起」已高亮">
  </picture>
  <br>
  <a href="../../docs/images/scrubber.png">浅色桌面</a> · <a href="../../docs/images/scrubber-dark.png">深色手机</a>
</p>

## 运行示例

在天鹅 UI 创作编辑器中导入 `src` 文件夹，选择 [index.tsx](src/index.tsx) 为入口。默认导出的 `Demo` 无需参数。项目只依赖 React，样式从同目录的 [style.css](src/style.css) 引入。

也可以按[本地开发指南](../../docs/develop.md)安装依赖后，在仓库根目录运行以下命令。

```sh
node tools/community.mjs preview step-scrubber
```

打开 `build/step-scrubber.html` 即可本地试用。要在创作编辑器继续修改，可导入同时生成的 `build/step-scrubber.swan.json`。

## 接入自己的时间轴

将 `src` 下的两个文件放在一起，从 `index.tsx` 具名导入 `StepScrubber` 和类型 `StepScrubberProps`。组件由外部控制，计时和播放状态由调用方维护。

| 属性 | 说明 |
| --- | --- |
| `title` | 标题，同时用作区域的无障碍名称 |
| `chapters` | 按时间排列的三个章节名，类型为 `readonly [string, string, string]` |
| `secondsPerChapter` | 每章的秒数，传入正整数。总时长为该值的三倍 |
| `position` | 当前秒数，支持十分之一秒 |
| `playing` | 当前是否正在播放 |
| `onSeek(seconds)` | 接收目标秒数，在此更新位置。到达终点时同步暂停 |
| `onPlayingChange(playing)` | 接收新的播放状态。重播时组件会先调用 `onSeek(0)` |

## 操作与检查

- 用 Tab 依次聚焦播放按钮、进度滑块和章节按钮。聚焦滑块后，方向键每次调整 0.1 秒，Home 和 End 跳到两端，空格切换播放与暂停。
- 播放到 1:00 时自动停止，再按播放从头开始。拖动和跳章时，当前章节与时间应同步更新。
- 切换系统深色模式或在 320 像素宽的窗口中检查布局。启用减少动态效果后按钮取消过渡和按压缩放。强制颜色模式使用原生滑块。

查看[组件设计与验收](../../docs/design.md) · [组件清单](component.json) · [MIT 许可](../LICENSE)
