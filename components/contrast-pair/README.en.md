[Swan UI](../../README.en.md)　/　[简体中文](README.md) · **English**

# Contrast Pair

Preview an opaque HEX foreground and background pair across headings, body text, and buttons, with live WCAG 2.1 contrast ratio, AA/AAA indicators, swap, reset, presets, and separate copy buttons.

![Blue coast preview](../../docs/images/contrast-pair/desktop.png)

[Mobile light](../../docs/images/contrast-pair/mobile.png) · [Mobile dark](../../docs/images/contrast-pair/mobile-dark.png) · [Desktop dark](../../docs/images/contrast-pair/desktop-dark.png)

The coastal illustration uses only the selected pair. The heading, body and sample button update together. The sample button illustrates contrast and does not navigate. Select a swatch to pick a color, or use the icon beside the HEX value to copy it. Use the paired arrows to swap colors and the curved arrow to reset.

## Run the Demo

Import the `src` folder into Swan Studio and select [index.tsx](src/index.tsx) as the entry point. The default `Demo` export requires no props, depends only on React, imports [style.css](src/style.css), and makes zero external network requests.

Or run from the repository root:

```sh
node tools/community.mjs preview contrast-pair
```

Open `build/contrast-pair.html` to preview locally, or import `build/contrast-pair.swan.json` into Swan Studio.

## Usage

Import `ContrastPair` and `ContrastPairProps` from `src/index.tsx`:

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `title` | `string` | `'配色对照卡'` | Card heading and accessible region label |
| `foreground` | `string` | — | Controlled foreground color (3- or 6-digit opaque HEX) |
| `background` | `string` | — | Controlled background color (3- or 6-digit opaque HEX) |
| `defaultForeground` | `string` | `'#000000'` | Initial uncontrolled foreground and reset target |
| `defaultBackground` | `string` | `'#FFFFFF'` | Initial uncontrolled background and reset target |
| `onChange` | `(value: ContrastPairValue) => void` | — | Called when a valid HEX color pair is committed |
| `presets` | `readonly ContrastPairPreset[]` | 4 built-in presets | Quick preset list; pass `[]` to hide |
| `onCopyColor` | `(hex: string) => Promise<void> \| void` | Built-in `document.execCommand('copy')` via a temporary read-only textarea (restores button focus) | Custom copy handler with retry feedback on failure |
| `sampleHeading` | `string` | Built-in text | Preview heading copy |
| `sampleBody` | `string` | Built-in text | Preview body copy |
| `sampleAction` | `string` | `'查看行程'` | Preview button copy |

The demo starts with a blue coastal palette and includes four other presets. The named component still defaults to black on white and four presets. Grades use the unrounded ratio. The displayed ratio uses up to two decimal places.

Original component by [zhuzhuc](https://github.com/zhuzhuc). The new illustration uses inline SVG without external assets. Swatch interaction references include [HeroUI Color Swatch Picker](https://21st.dev/@hero_ui/components/heroui-color-swatch-picker) and [Cromia Swatches](https://21st.dev/@arikchakma/components/cromia-swatches).

See [Design & Acceptance](../../docs/design.en.md) · [Manifest](component.json) · [MIT License](../LICENSE)
