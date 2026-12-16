[Swan UI](../../README.en.md)　/　[简体中文](README.md) · **English**

# Contrast Pair

Preview an opaque HEX foreground and background pair across headings, body text, and buttons, with live WCAG 2.1 contrast ratio, AA/AAA indicators, swap, reset, presets, and separate copy buttons.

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
| `sampleAction` | `string` | `'主要操作按钮'` | Preview button copy |

See [Design & Acceptance](../../docs/design.en.md) · [Manifest](component.json) · [MIT License](../LICENSE)
