[English](README.en.md)

# 可调分栏

一边看插画，一边读手记。拖动分隔条可以给其中一侧留出更多空间。文字随之换行，两边各自滚动。也适合原文与译文、编辑器与预览等需要同时阅读两份内容的场景。

## 使用

```tsx
import { useState } from 'react'
import { SplitPane } from './src'

export default function Reader() {
  const [share, setShare] = useState(55)
  return (
    <SplitPane
      primaryLabel="原文"
      primary={<p>The tide was going out.</p>}
      secondaryLabel="译文"
      secondary={<p>潮水正在退去。</p>}
      value={share}
      onChange={setShare}
    />
  )
}
```

`src/index.tsx` 导出 `SplitPane` 和 `SplitPaneProps`，并引入 `./style.css`。默认导出的 `Demo` 自带海岸插画、手记和本地状态。只使用 React、浏览器的 Pointer Events 和 ResizeObserver。无需加载图片、字体或接口。

| 属性 | 类型 | 约定 |
| --- | --- | --- |
| `primary`、`secondary` | `ReactNode` | 必填，按阅读顺序放入两块内容。需要空态时由调用方提供提示。 |
| `primaryLabel`、`secondaryLabel` | `string` | 默认“主面板”和“副面板”。留空或全是空格时回退到默认名称。建议用简短且不同的名称。 |
| `value` | `number` | 必填，第一块在可用空间中的百分比。四舍五入到整数并限制在 25–75。非有限值按 50 显示，规范化本身不触发回调。 |
| `onChange` | `(percent: number) => void` | 必填，收到操作请求的整数百分比。拖动时跨到新刻度才请求，指针松开时不重复提交同一刻度。请及时将新值传回，显示始终以属性为准。 |
| `disabled` | `boolean` | 默认 `false`。禁用调整，保留内容区的滚动与交互。 |

分隔条占 44 CSS 像素，剩余空间按比例分配。组件内部宽度达到 600 CSS 像素时并排，低于 600 时上下排列。第一块在行首或上方。两侧在切换时保持挂载，浏览器会根据新内容高度限制滚动位置。可以在外层设 `--swp-height: 28rem` 调整内容区高度，默认 `clamp(23rem, 58vh, 32rem)`。

## 操作与复查

- Tab 聚焦分隔条。并排用左右键，堆叠用上下键。每次移动 1 个百分点，按住 Shift 移动 10 个。Home 和 End 分别到 25% 和 75%。从右向左排版时，左右键跟随分隔条的屏幕移动方向。
- 减号和加号每次将第一块缩小或放大 5 个百分点，到边界即止。均分回到 50%。禁用、已到对应边界或已均分时，相应按钮不可用。
- 拖动时按 Esc 或收到指针取消事件，请求恢复起始比例。切换到键盘、焦点离开、容器沿调整方向改变大小、外部改值或禁用时结束旧手势，不把旧位置写回。

在仓库根目录运行以下命令。

```sh
node tools/community.mjs check
node tools/community.mjs compile
node tools/community.mjs preview split-pane
```

打开 `build/split-pane.html`，或在天鹅 UI 工作台导入本目录的 `src/`，入口选 `index.tsx`。宽屏下初始插画占 55%，聚焦分隔条后按 Shift + 右键，应变成 65%。把手记滚到底，点均分，再缩窄容器，确认手记仍可读到末尾。堆叠时按 Home 后第一块为 25%，按下方向键为 26%。在工作台重新运行应回到 55%。再用触屏、明暗主题和减少动态效果复查。

### 断点与嵌套复查

- 把上面的 `Reader` 放在宽 `601.75px` 的容器中。扣除两侧各 `1px` 的边框，内部宽度为 `599.75px`，两块应上下排列。把容器调到 `602px` 应切换为左右并排，再缩到 `601.5px` 应恢复上下排列。
- 在宽 `580px` 的容器中渲染外层 `SplitPane`，把 `<div style={{ zoom: 0.9 }}><Reader /></div>` 放进它的 `primary`。外层分隔条应水平显示，上下拖动。内层分隔条和握把应竖直显示，鼠标指针提示左右调整。左右拖动内层分隔条时，只有内层占比变化。

## 来源与许可

linlibot 原创组件、SVG 插画与示例文字，采用 MIT 许可。
