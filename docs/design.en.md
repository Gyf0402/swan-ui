[Swan UI](../README.en.md)　/　[简体中文](design.md) · **English**

# Swan UI component design and review

These rules cover new and updated components under `components/<slug>/`. **Every applicable requirement must pass before merge. Values marked as references are adjustable.** Loading and retry checks, for example, apply only to components with asynchronous actions.

Start with the [Step Scrubber guide](../components/step-scrubber/README.en.md) and [runnable example](../components/step-scrubber/src/index.tsx). Select chapter three. The timestamp, playhead and highlighted chapter should change together. This one action tests the layout, feedback and component API.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="images/scrubber-dark.png">
    <img src="images/scrubber.png" alt="Step Scrubber paused at 0:27.4 with chapter two, 潮起, highlighted below the waveform">
  </picture>
  <br>
  <a href="images/scrubber.png">Light theme on desktop</a> · <a href="images/scrubber-dark.png">Dark theme on mobile</a>
</p>

## Make the example easy to run

1. Put [component.json](../components/step-scrubber/component.json) and `README.md` in `components/<slug>/`. Match the manifest’s `slug` to the directory name. Describe the problem, when to use the component, a minimal example, dependencies, sources and license. Explain how to migrate if you change an existing API.
2. Import `./style.css` in `src/index.tsx`. Use the manifest’s `name` for the named component export and export its `<Name>Props` type. Provide a default `Demo` export that works without props. Keep sample data, demo timers and the backdrop in the example so consumers can use the component on its own.
3. Document prop types, units, defaults, ranges and when callbacks fire. For a controlled component, the supplied value determines what the user sees. Step Scrubber takes `position` in seconds and calls `onSeek(seconds)` to request a change. Check the readout after dragging, selecting a chapter and pressing an arrow key.
4. In Swan Studio, choose **Import folder** and select **only the component’s `src/` folder**. Confirm that `index.tsx` is the entry point. The example must work immediately and return to its initial state on rerun. The preview transpiles TypeScript, so run a separate type check before submitting.

Use UTF-8 text. An import can contain up to **12 files** and **96,000 UTF-16 code units** of combined file content. The serialized project must fit within **128,000 UTF-16 code units**. Use relative imports within the package and only the preinstalled modules allowed by the repository. Use synthetic local data. The demo must make **zero external requests**, including requests for fonts, images and APIs.

## Make the main action easy to find

| Area | Acceptance criteria | Site reference |
| --- | --- | --- |
| Hierarchy | Emphasize at most one primary action per group. Make the title, current value and result distinguishable. Align icons with their labels. | Leave 8 px within groups and 16 or 24 px between groups. Use an 18 px radius on panels and 10 px on inputs. |
| Typography | Inherit the host font or use a system font with a Chinese fallback. Let line heights and containers grow as text scales. | Captions 12 px, controls 13 px, body 15 px and section headings 22 px. Prefer rem units and a body line height of 1.5–1.7. |
| Touch targets | Standalone buttons need a touch target of at least 44 × 44 CSS px. Adjacent targets must stay separate. | Standard desktop buttons and fields have a minimum height of 36 px. Touch inputs use 16 px text. |
| Contrast | Normal text needs at least 4.5:1 against its actual background. Essential control boundaries, icons and focus rings need at least 3:1 against adjacent colors. Add text or shape cues for selection, warnings and errors. | Pair dark ink with an off-white surface in light mode and dim the surface in dark mode. Use blue for links, selections and key data. |

Choose a palette that suits the component. Glass effects are optional. Some controls on the site come from [Liquid Glass UI](https://github.com/bilalgursen/liquid-glass) by Bilal Abdullah Gürşen, licensed under MIT. When using upstream code, identify the source and changes and retain its copyright and license text. For translucent surfaces, measure contrast at the least legible spot on both light and dark backgrounds. Content and actions must remain usable with blur or WebGL disabled.

## Test the component on another page

- **Style isolation.** Scope selectors to the `.swan-<slug>` root class and prefix animation names. Avoid global rules for `html`, `body`, `:root` and bare element selectors. You can define `--swan-<slug>-*` properties on the component root. Provide fallbacks for host theme variables so the standalone preview works without site styles.
- **Themes and widths.** Test both themes at 320, 390, 768 and 1440 CSS px. Try a 320 px sidebar on a wide page and check the layout at 200% browser zoom. Allow text to wrap and keep the last item of every overlay reachable. Confine necessary horizontal scrolling, such as a wide table, to the component.
- **Languages.** Try Chinese and labels twice their usual length. Preserve key values and action names. Check each supported English, Japanese, Korean and Turkish translation. If you support right-to-left layouts, set `dir="rtl"` and verify alignment, reading order and arrow keys. Prefer logical properties and values such as `padding-inline` and `text-align: start`.
- **Multiple instances.** Render two copies on the same page. Interacting with one must leave the other’s state and focus handling intact. Keep IDs for labels, descriptions and overlays unique across instances.

## Review the interaction

| Scenario | What to verify |
| --- | --- |
| First render and empty data | The first frame shows what the component does. An empty list explains why and what to do next. Boundary values, long input and omitted values never produce a blank view, `NaN` or out-of-range options. |
| Pointer and touch | Show default, hover, pressed, selected and disabled states. Disabled controls cannot trigger actions. Make hover information available on focus or tap. Provide tap and keyboard alternatives for dragging. |
| Keyboard and screen readers | Prefer native controls. Name icon buttons and hide decorative graphics from screen readers. Tab follows reading order. Keep focus rings fully visible and at least 2 px thick. Enter and Space activate buttons. Arrow keys adjust sliders. |
| Overlays | Move focus to a suitable element on open. Keep Tab within a modal. Escape closes only the top layer and returns focus to the trigger. |
| Async actions and forms | Show progress and prevent repeat submissions. Confirm success. On failure, preserve input, explain the problem and allow correction or retry. Associate errors with fields and announce asynchronous results to screen readers. |
| Motion | With `prefers-reduced-motion: reduce`, remove unnecessary movement, scaling and loops while keeping immediate feedback. Logic must work without animation end events. The reference duration for press and hover transitions is 150–200 ms. |
| Repeated use | Repeat an action 10 times. Results should match the input with no duplicate callbacks or console errors. Stop idle updates after playback or interaction ends. Clean up timers, animation frames, listeners and observers on unmount. |

## PR checklist

Authors record actual results in the PR. Reviewers repeat the same steps. Name the device or simulation method and flag any untested or inapplicable checks. Before adding or editing a component, [check for duplicates](../CONTRIBUTING.en.md) and find or open an issue. Comment with only `/claim` or `认领`. Start work as soon as you see your name under **Assignees**. Your PR must link an open issue in this repository assigned to you. For a new component, link its proposal.

- [ ] Run `node tools/community.mjs check` from the repository root. Verify the manifest, entry point, dependencies, attribution and license.
- [ ] Import `src/` in Swan Studio and rerun the demo. Include the shortest steps to reproduce the interaction and its expected result.
- [ ] Attach desktop and mobile screenshots covering both themes. Include before and after views when changing an existing design.
- [ ] Check long text, keyboard, touch, focus, reduced motion and relevant error states.

To reproduce the Step Scrubber check, leave playback paused and select chapter three. The readout should show 0:40.0. Focus the slider and press Home. The readout should return to 0:00.0 and chapter one should become current.
