[天鹅 UI](../../README.md)　/　**简体中文** · [English](README.en.md)

# SeatPicker · 剧场选座器

给小剧场或放映厅按排选座。示例「弦乐之夜」中，舞台前有五排座位，中间留出过道，C 排已满。初始选中 B3，每人最多选两座。场地和座位数据均为虚构，重跑即恢复初始选择，不联网、不锁座，也不下单。

## 运行示例

在天鹅 UI 创作编辑器里导入 `src/` 文件夹，选择 [index.tsx](src/index.tsx) 为入口。默认导出的 `Demo` 无需参数。

也可以按[本地开发指南](../../docs/develop.md)安装依赖后，在仓库根目录运行 `node tools/community.mjs preview seat-picker`。用浏览器打开 `build/seat-picker.html` 即可试用。要在创作编辑器里继续改，可导入同时生成的 `build/seat-picker.swan.json`。

## 操作与检查

- 按 Tab 进入座位表，起点是 B3。向右跨过过道到 B4，再向下跳过已满的 C 排，到达 D4。
- 按空格选中 D4。此时已选两座，试选 D5 会保留原来的选择。回到 D4 按回车取消，就能改选 D5。
- 左右键沿当前排移动。上下键去该方向上有空位的最近一排，优先同列，缺位时找最近的列，距离相同取左侧。Home 和 End 去本排首尾可用座位。方向键在边界停下。
- 也可以直接点按座位。勾号表示已选，叉号表示已占，达到上限后其余空座显示虚线边框。底部列出已选座号，点「清空」可重选。

## 使用自己的座位表

保留 `src/` 下四个文件的相对位置。组件只依赖 React，入口会引入 [style.css](src/style.css)。同一入口还导出 `SeatPickerProps`、`Seat` 和 `SeatRows` 类型。

```tsx
import { useState } from 'react'
import { SeatPicker } from './src'

const rows = [
  [{ id: 'A1' }, null, { id: 'A2', occupied: true }],
  [{ id: 'B1' }, null, { id: 'B2', label: 'B区2' }],
]

export function Example() {
  const [ids, setIds] = useState<string[]>([])
  return (
    <SeatPicker title="午间音乐会" rows={rows} selectedIds={ids}
      onChange={setIds} limit={2} />
  )
}
```

| 属性 | 类型与行为 |
| --- | --- |
| `title`、`subtitle?` | 字符串。演出名称必填，场地和时间可选。 |
| `rows` | `SeatRows`，从舞台近端开始的二维数组。每座有唯一的非空字符串 `id`，可传简短的字符串 `label`（默认显示 ID）和布尔值 `occupied`（默认 `false`）。用 `null` 保留缺位，整列留空形成过道。 |
| `selectedIds` | `readonly string[]`，由父组件控制。传入 `[]` 即可重置。 |
| `onChange` | `(ids: string[]) => void`，选择、取消或清空时给出新数组。父组件更新传值后界面同步。仅移动焦点不触发回调。 |
| `limit?` | 数字，默认 2。小数向下取整，负数和非有限值按 0 处理。调低上限保留原选择，可取消或清空。 |
| `disabled?` | 布尔值，默认 `false`。开启后只展示，不能选择或清空。 |
| `locale?` | 提示语言可选 `zh`（默认）、`en`、`ja`、`ko`、`tr`。标题和座号由调用方提供。 |

重复座位 ID 只展示第一次出现的位置。重复选择只计一次，已占或不存在的 ID 不计入选择。更新排布时请传入新数组。每排座位较多时，可在座位表内横向滚动。

## 验证父组件更新

- 聚焦 B3，父组件传入新座位表，在同一排交换 B3 和 B4。焦点应跟随 B3，按空格只切换 B3。焦点在另一个实例或输入框时，重排不应抢走焦点。
- 已选 B3 和 B4 时将 `limit` 从 2 降为 1。提示需取消两座才能换座。取消一座后恰好达到上限，再取消一座就能换座。
- 将 `limit` 降为 0 后不再显示选座快捷键提示。已有选择可以逐个取消或清空，空座不能新增。

界面、图形和演示数据均为本示例原创，按 [MIT 许可](../LICENSE) 提供。查看[组件设计与验收](../../docs/design.md) · [组件清单](component.json)。
