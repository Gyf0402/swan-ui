[Swan UI](../../README.en.md)　/　[简体中文](README.md) · **English**

# Slide Navigator

Discrete slide preview and thumbnail navigation for proposals, portfolios, and decks. Keeps page counter, main stage, and active thumbnail in sync with previous/next controls, direct thumbnail selection, and scoped keyboard navigation.

## Run the Demo

Import the `src` folder into Swan Studio and select [index.tsx](src/index.tsx) as the entry point. The default `Demo` export requires no props, includes 6 original local layout slides, depends only on React, imports [style.css](src/style.css), and makes zero external network requests.

Or run from the repository root:

```sh
node tools/community.mjs preview slide-navigator
```

Open `build/slide-navigator.html` to preview locally, or import `build/slide-navigator.swan.json` into Swan Studio.

## Usage

Import `SlideNavigator`, `SlideNavigatorProps`, and `SlideItem` from `src/index.tsx`:

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `title` | `string` | `'演示文稿预览'` | Deck heading and accessible region label |
| `slides` | `readonly SlideItem[]` | Required | Slides array with stable `id`, `title`, and `content` (optional `subtitle`, `badge`, `thumbnail`) |
| `value` | `string` | — | Controlled active slide ID |
| `defaultValue` | `string` | First slide `id` | Initial uncontrolled slide ID |
| `onChange` | `(slideId: string) => void` | — | Called with the next slide's stable `id` |
| `emptyTitle` | `string` | Built-in text | Empty state heading |
| `emptyDescription` | `string` | Built-in text | Empty state description |

See [Design & Acceptance](../../docs/design.en.md) · [Manifest](component.json) · [MIT License](../LICENSE)
