[Swan UI](../../README.en.md)　/　[简体中文](README.md) · **English**

# Step Scrubber

Drag the waveform to seek or select a chapter to jump to its start. The demo, *Tide Notes* (潮汐手记), divides a 60-second timeline into three equal chapters and opens paused at **0:27.4** in chapter two. It generates the waveform in code and runs a silent timer during playback.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../../docs/images/scrubber-dark.png">
    <img src="../../docs/images/scrubber.png" alt="The playhead is at 0:27.4 in 潮汐手记, with the second chapter, 潮起, highlighted">
  </picture>
  <br>
  <a href="../../docs/images/scrubber.png">Light theme on desktop</a> · <a href="../../docs/images/scrubber-dark.png">Dark theme on mobile</a>
</p>

## Run the demo

Import the `src` folder into Swan Studio and choose [index.tsx](src/index.tsx) as the entry point. The default export, `Demo`, takes no props. The example depends only on React and imports [style.css](src/style.css) from the same directory.

For a local preview, install the dependencies in the [development guide](../../docs/develop.en.md) and run this command from the repository root.

```sh
node tools/community.mjs preview step-scrubber
```

Open `build/step-scrubber.html` in a browser. To edit the demo in Swan Studio, import the accompanying `build/step-scrubber.swan.json`.

## Connect your own timeline

Keep the two files in `src` together. Import the named exports `StepScrubber` and `StepScrubberProps` from `index.tsx`. The component is controlled, so the parent maintains the clock and playback state.

| Prop | How to use it |
| --- | --- |
| `title` | The visible title also serves as the accessible name of the region. |
| `chapters` | Supply three names in playback order as a `readonly [string, string, string]` tuple. |
| `secondsPerChapter` | Use a positive integer. Total duration is three times this value. |
| `position` | Current time in seconds, in increments of 0.1. |
| `playing` | Whether playback is active. |
| `onSeek(seconds)` | Update the position to the requested time. Pause when the position reaches the end. |
| `onPlayingChange(playing)` | Apply the new playback state. When replaying from the end, the component calls `onSeek(0)` first. |

## Interaction checks

- Press Tab to visit the play button, slider and chapter buttons in order. On the slider, the arrow keys move by 0.1 seconds, Home and End jump to either end, and Space toggles playback.
- Let the demo reach 1:00. It should stop automatically. Press Play to start again from zero. While dragging or jumping between chapters, check that the time and active chapter stay in sync.
- Check dark mode and a 320 px viewport. With reduced motion enabled, buttons skip transitions and press scaling. In forced colors mode, the native slider is visible.

[Component design and review](../../docs/design.en.md) · [Component manifest](component.json) · [MIT license](../LICENSE)
