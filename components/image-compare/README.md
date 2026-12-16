[天鹅 UI](../../README.md)　/　**简体中文**

# Image Compare · 前后对比滑块

在同一画布中叠加「改前」和「改后」两层视图，支持拖动分隔手柄、点击轨道任意位置或使用键盘方向键对比细节。示例使用代码绘制的纯本地 SVG 界面改版对照图，无需外部图片或网络请求。

## 运行示例

在天鹅 UI 创作编辑器中导入 `src` 文件夹，选择 [index.tsx](src/index.tsx) 为入口。默认导出的 `Demo` 无需参数，样式从同目录的 [style.css](src/style.css) 引入。

也可以在仓库根目录运行以下命令生成本地预览：

```sh
node tools/community.mjs preview image-compare
```

打开生成的 `build/image-compare.html` 即可试用，或将 `build/image-compare.swan.json` 导入工作台。

## 接入自己的内容

从 `index.tsx` 具名导入 `ImageCompare` 和类型 `ImageCompareProps`。组件同时支持受控（传 `value` 与 `onChange`）与非受控（传 `defaultValue`）模式。

| 属性 | 说明 |
| --- | --- |
| `before` | 前层内容（水平模式位于左侧，垂直模式位于上方），支持图片或任意 `ReactNode` |
| `after` | 后层内容（水平模式位于右侧，垂直模式位于下方） |
| `beforeLabel` | 前层角标文字，默认 `'改前'`；传空字符串可隐藏 |
| `afterLabel` | 后层角标文字，默认 `'改后'`；传空字符串可隐藏 |
| `label` | 滑块控件的无障碍名称，默认 `'前后对比滑块'` |
| `value` | 受控比例，范围 `0`–`100`（超界值自动钳制） |
| `defaultValue` | 非受控初始比例，默认 `50` |
| `orientation` | `'horizontal'`（左右对比，默认）或 `'vertical'`（上下对比） |
| `disabled` | 是否禁用拖拽与键盘调节，默认 `false` |
| `aspectRatio` | 画布宽高比 CSS 值，默认 `'16 / 10'` |
| `onChange(value)` | 比例变化时触发，参数为 `0`–`100` 的整数 |

## 操作与检查

- 拖动圆形手柄或点击画布任意位置可立即移动分界线；手机端手柄与演示底栏按钮的触控热区均不小于 `44 × 44` CSS px。
- 在 `0%` 或 `100%` 端点处，分隔线贴合画布边缘，圆形手柄与焦点环完整保留在画布安全边距内；从端点按住手柄开始拖动不会跳值。
- 拖动期间会锁定当前活动指针并忽略额外手指按下；若手势被取消或失去指针捕获，释放后可立即重新拖动。
- Tab 聚焦分隔手柄后，`ArrowLeft` / `ArrowRight`（垂直模式为 `ArrowUp` / `ArrowDown`）每次微调 `1%`，按住 `Shift` 步进 `10%`，`Home` / `End` 跳至 `0%` / `100%`。
- 切换系统浅色/深色模式、系统「减少动态效果」与 `320`–`1440` 像素宽度时，标签、对比度和按钮布局保持清晰不重叠。

查看[组件设计与验收](../../docs/design.md) · [组件清单](component.json) · [MIT 许可](../LICENSE)
