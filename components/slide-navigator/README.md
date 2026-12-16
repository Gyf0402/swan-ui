[天鹅 UI](../../README.md)　/　**简体中文** · [English](README.en.md)

# Slide Navigator · 演示文稿缩略图导航

用于提案、作品集与讲稿预览的离散页码导航组件。通过主画面、页码指示器与可滚动缩略图条联动，支持点击缩略图直达指定页、逐页切换以及组件内局部键盘导航。

## 运行示例

在天鹅 UI 创作编辑器中导入 `src` 文件夹，选择 [index.tsx](src/index.tsx) 为入口。默认导出的 `Demo` 无需参数，内置 6 页原创排版示例（封面、洞察、架构、规范、排期、结尾），仅依赖 React，样式从同目录的 [style.css](src/style.css) 引入，无任何外部网络请求。

也可以在仓库根目录运行以下命令生成本地预览与工作台项目文件：

```sh
node tools/community.mjs preview slide-navigator
```

打开 `build/slide-navigator.html` 即可本地试用；如需在创作编辑器中继续修改，可导入同时生成的 `build/slide-navigator.swan.json`。

## 接入方式

将 `src/index.tsx` 与 `src/style.css` 放在同一目录，具名导入 `SlideNavigator`、`SlideNavigatorProps` 与 `SlideItem`：

| 属性 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `title` | `string` | `'演示文稿预览'` | 演示文稿标题，同时作为区域的无障碍名称 |
| `slides` | `readonly SlideItem[]` | 必填 | 幻灯片数组，每项需包含稳定唯一的 `id`、`title` 与 `content`，可选 `subtitle`、`badge`、`thumbnail` |
| `value` | `string` | — | 受控当前页 ID |
| `defaultValue` | `string` | 第一页 `id` | 非受控初始页 ID |
| `onChange` | `(slideId: string) => void` | — | 切换页面时触发，返回目标页 `id` |
| `emptyTitle` | `string` | `'暂无可预览的幻灯片'` | 空数据时的提示标题 |
| `emptyDescription` | `string` | 内置说明 | 空数据时的补充说明 |

## 操作与检查

- **联动与键盘**：点击缩略图、上一页或下一页后，页码、主画面与当前页标记（`aria-current="step"`）保持一致；在主画面或缩略图列表聚焦时支持方向键及 `Home` / `End` 切换，不监听全局 `window` 键盘事件。
- **自动可见与边界**：跳至最后一页或任意页时，对应缩略图自动滚入可见区域；空数据展示空态说明，单页时禁用翻页按钮，删除当前页时自动回退至相邻有效页，超长标题自动换行或截断不撑破布局。
- **触屏与无障碍**：小屏缩略图条支持内部横向触摸滚动（`overscroll-behavior-x: contain`）且不带动整页横移；所有交互按钮满足 ≥ 44 × 44 CSS px 触控热区，支持明暗模式、`prefers-reduced-motion: reduce` 与读屏状态播报。

查看[组件设计与验收](../../docs/design.md) · [组件清单](component.json) · [MIT 许可](../LICENSE)
