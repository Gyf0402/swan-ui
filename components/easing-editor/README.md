# 缓动曲线编辑器 · EasingEditor

调整 CSS 三次贝塞尔时间函数。两个端点固定，横轴是经过的时间，纵轴是动画进度。纵坐标可以小于 0 或超过 1，适合调整进场、刹停和轻微回弹的手感。

## 试一下

在天鹅 UI 创作编辑器里**只导入 [src](src) 文件夹**，入口选 [index.tsx](src/index.tsx)。也可按[本地开发指南](../../docs/develop.md)安装锁定依赖，在仓库根目录运行 `node tools/community.mjs preview easing-editor`，打开 `build/easing-editor.html`。

1. 初始选中「回弹」，时间在 50%，缓动约 84.2%。选「线性」，两条轨道的圆点应对齐。
2. 拖动 1 号或 2 号圆点。拖动时按 Esc 撤销这次拖动。两点重合时先在坐标旁选控制点，再拖动或按方向键。
3. 聚焦「控制点 1」，按右键将 X 增加 0.01，按住 Shift 再按上键将 Y 增加 0.1。也可直接编辑坐标，回车或离开输入框提交，Esc 放弃草稿，空值恢复原值。
4. 拖动时间滑块检查任意时刻，点「试播」对照 1.2 秒的匀速和缓动。启用减少动态效果时保留手动取样和「看中点」。点「复制 CSS」复制时间函数，环境限制剪贴板时可选取代码手动复制。
5. 在工作台点「重新运行」，回到初始曲线和中点。

两条对照轨道的刻度表示起点和终点，刻度外的空间留给回弹。可用下面两组坐标复查，滑块停在指定时间时，匀速读数应等于时间，缓动读数应超出通常的 0% 到 100%。

| 坐标 | 时间 | 缓动进度 |
| --- | ---: | ---: |
| `[0, -0.5, 1, -0.5]` | 30% | −29.9% |
| `[0, 1.5, 1, 1.5]` | 70% | 129.9% |

## 在页面中使用

保留 [src](src) 里三个文件的相对路径。只依赖 React，入口会引入 [style.css](src/style.css)。组件和演示不请求外部资源。

```tsx
import { useState } from 'react'
import { EasingEditor, type Curve } from './src'

export function Timing() {
  const [curve, setCurve] = useState<Curve>([0.42, 0, 0.58, 1])
  return <EasingEditor label="抽屉进场" value={curve} onChange={setCurve} time={0.5} />
}
```

具名导出 `EasingEditor`、`EasingEditorProps`、`Curve`。默认导出 `Demo`，用于工作台预览，管理播放、取样时间和示例布局。

| 属性 | 类型和约定 |
| --- | --- |
| `value` | 必填的只读四元组 `[x1, y1, x2, y2]`。无单位，X 限于 0 至 1，Y 限于 -0.5 至 1.5，保留两位小数。非有限坐标按所在端点的 0 或 1 显示。 |
| `onChange` | 必填的 `(next: Curve) => void`。预设、坐标提交、方向键或拖动产生新值时通知。取消已移动的拖动会发回起始值。以父组件传回的值绘图，选择控制点本身不触发回调。 |
| `disabled` | 可选布尔值，默认 `false`。禁用参数编辑和复制按钮，保留代码可读。 |
| `time` | 可选数值，0 到 1 表示经过的时间比例，越界取最近边界。省略或非有限值时不显示取样点。 |
| `label` | 可选标题，默认「缓动曲线」。同页多实例可用不同标题。 |
| `children` | 可选的 `ReactNode`，放在坐标下方。调用方自行管理其内容和可用状态。 |

[curve.ts](src/curve.ts) 用二分查找确定给定时间所在的曲线参数，再读取对应纵坐标。输出可直接作为 `transition-timing-function` 或 `animation-timing-function` 的值。范围只适用于本编辑器，CSS 允许更大的纵坐标。

## 来源和许可

linlibot 原创，MIT。图形用 SVG 和 CSS 绘制，无第三方图片、字体或外部接口。
