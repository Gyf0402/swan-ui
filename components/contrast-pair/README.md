[天鹅 UI](../../README.md)　/　**简体中文** · [English](README.en.md)

# Contrast Pair · 配色对照卡

用于对比一对不透明 HEX 前景色与背景色在标题、正文和按钮中的实际可读性，实时计算 WCAG 2.1 对比度与 AA / AAA 达标状态，支持一键交换、还原、预设切换与分别复制色值。

![海岸蓝预览](../../docs/images/contrast-pair/desktop.png)

[手机浅色](../../docs/images/contrast-pair/mobile.png) · [手机深色](../../docs/images/contrast-pair/mobile-dark.png) · [桌面深色](../../docs/images/contrast-pair/desktop-dark.png)

海岸插画只使用所选的两种颜色。色样、标题、正文和示例按钮随输入更新。「查看行程」用于展示按钮文字，不会跳转。点击色块选色，点击色值右边的图标复制。用双箭头交换，用右上角的回转箭头还原。

## 运行示例

在天鹅 UI 创作编辑器中导入 `src` 文件夹，选择 [index.tsx](src/index.tsx) 为入口。默认导出的 `Demo` 无需参数，仅依赖 React，样式从同目录的 [style.css](src/style.css) 引入，无任何外部网络请求。

也可以在仓库根目录运行以下命令生成本地预览与工作台项目文件：

```sh
node tools/community.mjs preview contrast-pair
```

打开 `build/contrast-pair.html` 即可本地试用；如需在创作编辑器中继续修改，可导入同时生成的 `build/contrast-pair.swan.json`。

## 接入方式

将 `src/index.tsx` 与 `src/style.css` 放在同一目录，具名导入 `ContrastPair` 与 `ContrastPairProps`：

| 属性 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `title` | `string` | `'配色对照卡'` | 卡片标题，同时作为区域的无障碍名称 |
| `foreground` | `string` | — | 受控前景色（合法 3 位或 6 位不透明 HEX） |
| `background` | `string` | — | 受控背景色（合法 3 位或 6 位不透明 HEX） |
| `defaultForeground` | `string` | `'#000000'` | 非受控初始前景色，同时作为「还原默认」目标 |
| `defaultBackground` | `string` | `'#FFFFFF'` | 非受控初始背景色，同时作为「还原默认」目标 |
| `onChange` | `(value: ContrastPairValue) => void` | — | 前景或背景变为合法 HEX 时触发 |
| `presets` | `readonly ContrastPairPreset[]` | 内置 4 组预设 | 快捷配色预设列表，传 `[]` 可隐藏预设区 |
| `onCopyColor` | `(hex: string) => Promise<void> \| void` | 内置 `document.execCommand('copy')`（临时只读文本框，结束后恢复原按钮焦点） | 自定义复制回调，失败时会展示可重试提示 |
| `sampleHeading` | `string` | 内置标题 | 预览区标题示例文案 |
| `sampleBody` | `string` | 内置正文 | 预览区正文示例文案 |
| `sampleAction` | `string` | `'查看行程'` | 预览区按钮示例文案 |

## 操作与检查

- **合法与无效输入**：输入 3 位或 6 位不透明 HEX（如 `#fff`、`#0F172A`）后立即更新预览；输入非法字符时显示错误提示且保留上次有效预览，修正后可继续操作。
- **对比度校验**：白底黑字（`#000000` / `#FFFFFF`）显示 `21:1`，同色显示 `1:1`，交换前景与背景后比值保持不变。
- **复制与重试**：分别复制前景色与背景色，不读取剪贴板；复制失败时再次按该行右侧的重试按钮。
- **稳定可读与无障碍**：标签、输入框、焦点环与错误提示位于独立控制区，即使自定义前景与背景色相近仍可正常操作；所有状态同时提供文字与符号标识，支持明暗模式、键盘导航与 `prefers-reduced-motion: reduce`。

示例默认使用「海岸蓝」，另提供黑白、深海、青瓷与陶红。具名组件默认仍为黑字白底，内置四组预设。对比度按未取整的值判定，显示值最多保留两位小数。

原组件由 [zhuzhuc](https://github.com/zhuzhuc) 贡献。新版插画为内联 SVG，无需外部资源。色样交互参考 [HeroUI Color Swatch Picker](https://21st.dev/@hero_ui/components/heroui-color-swatch-picker) 和 [Cromia Swatches](https://21st.dev/@arikchakma/components/cromia-swatches)。

查看[组件设计与验收](../../docs/design.md) · [组件清单](component.json) · [MIT 许可](../LICENSE)
