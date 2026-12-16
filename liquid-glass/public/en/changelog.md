# Changelog

Swan UI development updates by date, followed by the Liquid Glass UI release history.

## Swan UI · 2026-12-16

### Filters and workspaces

**Improved**

- Related actions now share Liquid Glass controls. The theme changes sooner, and glass cards use light or dark preview images until you open the live demo.
- Narrow results by stack, motion and licence. Change the card density, adjust the order of related works or bring back hidden items.
- Project boards, AI Studio and the editor now pair resource lists with previews. Navigation and common actions have been updated across accounts, community collections and the admin area.
- Open the editor in full screen. Upload and crop your avatar and cover, follow feedback conversations, and see sales, fees and demo payouts separately.

**Fixed**

- Site updates now use dates. Version numbers identify the original Liquid Glass UI releases.
- Restored submit buttons in account dialogs where they could disappear. The selected community tab stays in view on small screens.
- The sign-up checkbox now aligns with the first line of the agreement, even on narrow screens.

## Swan UI · 2026-12-15

### Swan UI 3.5 · Find and reuse components

**New**

- Try a Chinese phrase, a synonym or an alternate name to search across five languages. Filter by framework, motion and licence, or pick an image to find components with similar colours and layouts. The image stays in your browser.
- Try the new island booking page, print shop and radio dashboard on the public site. Each example lets you download the HTML source or copy an AI prompt. The 7,006 static previews in the local library are private by default.
- The editor previews runnable code as you type. Save cloud drafts, compare and restore versions, import or export ZIP files, capture a cover image and check view and copy counts. On the review page, submitted code runs only when a reviewer starts it.
- Group, reorder and annotate resources on a project board and share a read-only link. Select eligible items in your personal AI library to create prompts or ZIP files in the browser, on the command line or in VS Code. Exports keep author credits and licences, including those for Liquid Glass UI.
- Pin work to your profile, follow creators, comment, react, report content, browse public collections and join weekly challenges. Reviewers have a queue for final checks. You can reorder recommendations, hide or restore items and turn off personalisation in this browser.
- The separate demo site uses sample data for coupons, Pro renewals, partial and full refunds, creator earnings, payout reviews, reconciliation and CSV exports. Real payments remain disabled.

**Improved**

- The homepage now transfers under 0.8 MB, down from about 2.5 MB. The swan texture file is 93% smaller. Search results, community pages and website examples shift less as they load. Mobile filters are easier to read on first open, and the page-not-found message now supports all five languages.
- Recover your account, request deletion and track privacy and copyright requests. Email verification is available when the site has email enabled. Administrators can assign roles, review content quality, verify backups and check site health.

## Swan UI · 2026-12-14

### Interactive works open live

**Improved**

- The editor, remix, review and community detail views compile runnable source into a live preview automatically. Pause later builds when needed and resume with one click. Gallery cards still load lightweight covers.

### Preview components on a phone

**Fixed**

- [GlassCard](/en/docs/card.md) · Mobile previews use a portrait viewport with their own menus and dialogs. The weather and calendar cards now stack on narrow screens.

## Swan UI · 2026-12-13

### A new home for Swan UI

**Improved**

- Slide into the component gallery or explore websites and design flows. Liquid Glass UI links to its author and original repository.

### Read Swan UI documentation on the site

**Improved**

- Read the AI setup guide, search the resource index and browse the full documentation by chapter. Original files remain available to assistants.

### Use the published domain for AI tools

**Improved**

- The setup page uses your HTTPS domain after deployment. Local testing has its own switch.

### Connect your assistant to Swan UI

**Improved**

- [AI integration](/en/docs/ai.md) · Search across components, websites and design flows with the same MCP tools or HTTP API.

### Read long websites at full width

**Improved**

- Long websites fill the preview width. Scroll inside the preview to explore the page. Single scenes still fit the window.

### Fit the preview to your screen

**Improved**

- Website examples open directly in the preview. Fit the whole page, view it at actual size, or go full screen. Common scripts and fonts load locally.

### Preview components in the local library

**Improved**

- Browse live previews in the 21st grid. Open a card to try the component and switch to its original code. If a preview cannot run, the card shows a source excerpt when available.

## Liquid Glass UI · v3.4

### v3.4.13 — 2026-12-12

On a phone the frameworks stand in the page's own grid.

**Improved**

- [Installation](/en/docs/installation.md) · On a phone the frameworks on the Installation page now stand in the grid the landing page shows them in: React on a row of its own, the others two to a row, from rail to rail, with lines as thin as the rails and a rivet where the first and the last line meet them. The row of five of 3.4.12 made them too small to read. On a wider screen the row of five stays, each framework now in the middle of its column.

**Fixed**

- [GlassInput](/en/docs/input.md) · In the first example Subscribe goes under the field wherever the two do not fit side by side, not only on a phone: the example now asks its own width (`@container`), not the screen's. In a narrow column, such as its tile on the docs index, the field was squeezed to a few letters beside the button.

### v3.4.12 — 2026-12-12

A button's shadow no longer jumps as a pull begins.

**Improved**

- [Installation](/en/docs/installation.md) · On a phone the frameworks on the Installation page now stand in one row of five, their marks and their words a step smaller; they used to take three rows, two to a row.

**Fixed**

- [GlassButton](/en/docs/button.md) · Press a button, hold it and drag away: in the frame the pull began, its shadow grew at both sides at once, and shrank back in steps while the button was held and when it came to rest. The canvas takes more room in that frame, for the stretch, and the shadow fades out before the canvas's edge, so it moved out with it. The engine now knows which room is for the glass alone (`room` on a lens), and the shadow ends where it did before the pull. Button, Action Button and Button Group; a button that is not pulled draws what it drew, to the pixel.

### v3.4.11 — 2026-12-12

Vue, Svelte, Solid and Angular are coming.

**Improved**

- [Installation](/en/docs/installation.md) · The Installation page now says which frameworks the kit is for: React today, and Vue, Svelte, Solid and Angular marked as coming soon, each under its own logo; the same list stands at the top of the docs menu and on the landing page. They are the frameworks UI SDK has a package for; the engine that draws the glass is plain TypeScript and stays the same in each.

### v3.4.10 — 2026-12-12

Sweep's ring gathers before it leaves, and no longer bends the page while it waits.

**Improved**

- [sweepPage](/en/docs/sweep.md) · A ring from under a control (`from: 'center'`: Action Button's `sweep`, the Pay now button on this page) now gathers before it leaves, as the Center wave of Distortion Waves does and as a wave from an edge has done since 3.4.9: for a quarter of a second the page is drawn a little towards the control, and the ring leaves. That is its whole way in: the page is no longer leaned in while the work runs, in a picture of its own, nor struck when it is done, so nothing moves while the page waits and the wave begins as soon as the work is done, where it used to wait a second and a half at the least. The turn is lighter for it: measured as a phone runs it (the processor slowed six times), the ring on this page takes two pictures of the page where it took four or five, and 10 frames come late where 24 did. Only a page that a slide has already pulled in (`pullPage`, as on this site's landing page) keeps its lean and its blow, and its ring leaves at once, as before.

### v3.4.9 — 2026-12-12

Sweep's wave has a look for light pages.

**Improved**

- [sweepPage](/en/docs/sweep.md) · The wave now follows Distortion Waves as it stands today (its source of 10 December 2026), which draws a light surface differently: on a light page its colour is 40% fainter, the blur along its front lighter, the line at its edge and its particles near-black instead of white, and the near-white core behind the front is left out. The page's own colour decides, by the package's rule, as the wave leaves. On a dark page nothing changes, to the pixel; four colours of your own stay as they are on both. Measured against the package's preview frame by frame: the same numbers go to the shader in every frame, in both looks.
- [sweepPage](/en/docs/sweep.md) · A wave that comes from an edge of the screen (`top`, `bottom`, `left`, `right`) now gathers before it leaves, as Distortion Waves does: for half a second the page is drawn towards that edge, light gathers on it and particles run in to it, and then the front leaves. That is its whole way in: the page is no longer leaned in and struck first, so the wave begins as soon as the work is done. It now gathers and leaves along the whole of that edge, from one end to the other, where it used to leave from a part of it. A ring from under a control (`center`, Action Button, Slide to Confirm) keeps the lean and the blow and leaves at once, as before.

### v3.4.8 — 2026-12-11

The value of a Slider rolls on drums.

**Improved**

- [RangeSlider](/en/docs/slider.md) · The value beside the label no longer just changes: each digit turns on a drum to the new one, up for a larger value and down for a smaller one, keeps turning while the thumb is dragged and lands with a small bounce when it stops (the "Spinning counter" of Transitions.dev). It is a new file of the kit, `glass-counter.tsx` (`GlassCounter`), which the Slider installs with it; under reduced motion the number simply changes.
- [GlassTabs](/en/docs/tabs.md) · The figure in the first Tabs example rolls the same way, with `GlassCounter` in place of the digit swap of 3.4.7. The Tabs item installs the file too.

### v3.4.7 — 2026-12-11

Numbers change digit by digit.

**Improved**

- [GlassTabs](/en/docs/tabs.md) · In the first Tabs example the figure above the control no longer rolls: the digits that changed leave upward into a blur and the new ones rise in from below and settle with a small bounce, the last two a moment after the others (the "Number pop-in" of Transitions.dev). The example no longer imports `@number-flow/react`.
- The counts in the changelog filters change the same way.

### v3.4.6 — 2026-12-11

Menu opens the way an iOS 26 menu does: thrown towards its place, past it, and back.

**Improved**

- [GlassMenu](/en/docs/menu.md) · Menu has a new opening, in the same time as before. The button's glass used to pour towards the menu on one spring, tall and narrow first, while the items waited in their place. It is now thrown towards the menu as a pill and swells into it: the edge that faces the menu and the size run on springs of their own, so the edge by the button is carried along behind the body, the glass lands past the menu (about a seventh of the way along, a little across) and comes back, and takes the menu's own corners as it settles. The label goes at once, and the items come into focus under the glass a fifth larger than they are and settle to their size. The motion is the context menu of iOS 26, measured frame by frame on a screen recording and played over Menu's own time. Closing, the glass shrinks back into the button box to box. `MENU` has the new springs (`reach`, `size`, `reachAcross`, `sizeAcross`, `contentZoom`) in place of `lead` and `follow`, and `/menu-lab` has their sliders.

### v3.4.5 — 2026-12-11

One version everywhere, and the one in the header opens the changelog.

**Improved**

- The version under the name in the header is a link to the changelog.

**Fixed**

- The "What's new" row under the docs menu showed the version that last added a component (v3.2) while the header and the footer showed the current one. Every place now reads the same value.

### v3.4.4 — 2026-12-11

A picture of the page costs less to take.

**Improved**

- Taking a picture of the page reads fewer of each element's computed values: a box's four corners in one read, and only when something is drawn to them, and its `display`, `position` and fill once each. On a phone profile (the processor slowed six times) the script of a motion takes 16% less on Search and on Card and 9% less on Accordion, and fewer frames of Search and Accordion come late. What is drawn is the same, pixel for pixel.
- The kit's WebGL contexts no longer ask for a depth and a stencil buffer that nothing drew into: a little less GPU memory for every one of them (about 0.6 MB on the Button page and 10 MB on Carousel's, measured).

### v3.4.3 — 2026-12-11

Carousel is held back for more work.

**Removed**

- Carousel is taken off the site, the registry and the llms files while it is worked on. Its name stays in the docs menu with "Soon" beside it, and it comes back when it is ready.

### v3.4.2 — 2026-12-11

The name in the header is drawn with the hand of the logo.

**Improved**

- The name in the header is drawn with the hand of the OneMoreThink logo, where the logo has it: "Liquid Glass" stands where "more think" does, and under it, small and grey, the version and the word Beta.

### v3.4.1 — 2026-12-11

Glass reads the page behind it less often while the pointer moves.

**Improved**

- While only the pointer moved, every clear glass on the screen took its picture of the page again every 120 ms, for a hover that could change what lay behind it: with many glasses on a page, moving the mouse over an empty part of it took about a hundred pictures a second. Now only glass the pointer is near (or was near a moment ago) takes one; the rest keep the picture they have, which is the same page. On a page of every component, slowed four times, that is 38% fewer pictures, 19% fewer uploads and a third fewer long frames; the screens compared before and after (at rest, hovered, held, opened) are the same.
- [GlassSlideToConfirm](/en/docs/slide-to-confirm.md) · A thumb that moves no longer makes the browser lay the page out again on every frame: the track's box is read before the frame writes the thumb, not after.

### v3.4.0 — 2026-12-10

Fixes for Sweep and Button.

**Improved**

- [GlassButton](/en/docs/button.md) · Clear glass mirrors the page around it on its rim. When a neighbour took another colour, the rim took the new colours whole, on a single frame. It now goes over to them in about half a second, slowly out of the old colours and slowly into the new ones, as a breath (`MIRROR.fade` in `engine.ts`, in milliseconds; 0 is at once, as before). The two small pictures are mixed on the GPU apart from the glass, so the glass itself reads no more than it did, and a picture that shows nothing new starts nothing.

**Fixed**

- [sweepPage](/en/docs/sweep.md) · A Slide to Confirm that ends in a sweep: the light its thumb takes as it succeeds was cut off on a straight line a little above the thumb, at the edge of the box marked `data-sweep-keep`, and it showed on a dark page. The picture of the leaning page now fades out over that box's padding, so the light fades with it. A control with no box around it is drawn as it was.
- [GlassButton](/en/docs/button.md) · Two glass buttons one over the other, near enough to melt into one body (a press or a pull brings them there): the upper one's shadow stopped at a straight line between the two. Each now casts its shadow whole, on both sides of that line. Buttons side by side draw as they did.
- [GlassButton](/en/docs/button.md) · Glass beside a box that scrolls (a button next to a list, or next to a column of slides) went on mirroring what stood there before the scroll, until it was hovered or pressed: of several such buttons one showed the new colours and the others waited. The engine now listens for every glass that mirrors, whatever it is made of (a button, a Select or a menu's control, a Search field, a badge, a lens): each takes its picture of the surroundings again once the box has come to rest, none while it scrolls, and they all go over to the new colours together.
- The picture of the page that glass bends, and that a page leans in with before a Sweep, now rounds each corner of a box as the page does and sees a mask that is one gradient. A shape rounded on one side only (a dome, a bowl) no longer turns into a pill or a square while the page leans, and a progressive blur keeps its bands in place of one blurred box: both showed on a Carousel when the theme was switched. Boxes whose four corners are alike and given in px, and pages without such masks, are pictured pixel for pixel as before.
- The site's Docs panel: the line above llms.txt bent at both ends, because it was the top border of the rounded link under it. It is a straight line now.

## Liquid Glass UI · v3.2

### v3.2.13 — 2026-12-10

Checkbox: no stray pixels inside the box.

**Fixed**

- [Checkbox](/en/docs/checkbox.md) · On some screens and graphics cards a Checkbox showed a few dark pixels inside its box, on the diagonal towards its top left corner, checked or not. The shader of Checkbox, Switch and Slider asked for the direction of a slope that is flat exactly there, which has no answer, and some GPUs drew the pixel wrong. Those pixels are now drawn as the flat glass they are; every other pixel is unchanged.

### v3.2.12 — 2026-12-10

Glass shows a border one side at a time, as the page draws it.

**Fixed**

- The picture of the page that glass bends read only the top border of a box and drew it on all four sides. A box with only `border-top` came out as a frame, one with only a bottom, left or right border (a divider, a rail, an accent) had no line at all, and a CSS triangle came out as a square. Each side is now drawn in its own width, style and colour, cut on the mitre where two of them meet. A box whose four sides are alike is drawn exactly as before. Thanks to HEOJUNFO.

### v3.2.11 — 2026-12-09

Button Group: an item with `reveal` no longer opens and shuts by itself as the page loads.

**Fixed**

- [GlassButtonGroup](/en/docs/button-group.md) · On a page that sets `interpolate-size: allow-keywords` (this site does), an item with `reveal` opened to its word and shut again by itself as the page loaded, pushing the groups beside it: once the word was measured its width went from `auto` to a number, and with that setting the change is a transition. The word now keeps `interpolate-size: numeric-only` for itself, so a closed item stays closed from the first paint.

### v3.2.10 — 2026-12-09

The header no longer carries a Changelog link.

**Removed**

- Changelog is gone from the row of links in the header. It is still in the Docs panel, the phone menu, the sidebar of the docs and the footer.

### v3.2.9 — 2026-12-09

Slider: lensScale makes the held lens smaller.

**Improved**

- [RangeSlider](/en/docs/slider.md) · `RangeSlider` takes `lensScale`: the size of the lens while the thumb is held. 1, the default, is the lens it has always had; lower values, down to 0.57, open a smaller one for a tight toolbar or a sidebar, and its bend, rim and shadow shrink with it. The thumb at rest does not change.

### v3.2.8 — 2026-12-09

Tabs: the vertical example speaks Turkish on the Turkish page.

**Fixed**

- [GlassTabs](/en/docs/tabs.md) · The vertical example on the Tabs page had its tool names and their descriptions in English on the Turkish page too. They follow the page's language now.

### v3.2.7 — 2026-12-09

Tabs: the vertical example is on the page, and the billing switch example is gone.

**Improved**

- [GlassTabs](/en/docs/tabs.md) · The Tabs page shows the vertical example under Examples: a list of tools whose lens is dragged up and down.

**Removed**

- [GlassTabs](/en/docs/tabs.md) · The billing switch example under "Your own markup" is removed from the Tabs page. `GlassLens` itself is unchanged, and the steps for putting it on your own markup stay.

### v3.2.6 — 2026-12-09

Tabs and GlassLens support dragging in a vertical list.

**Improved**

- [GlassTabs](/en/docs/tabs.md) · `GlassLens` now follows vertical tab lists when given `orientation="vertical"`, when its container carries `aria-orientation="vertical"` or `data-orientation="vertical"`, or when its options stack in a column: dragging tracks the vertical axis, `touch-action` switches to `pan-x`, and native link drags on `<a role="tab">` items no longer cancel a drag. `GlassTabs` adds `orientation="vertical"` with stacked concentric corners and `ArrowUp` / `ArrowDown` support.

### v3.2.5 — 2026-12-09

Glass no longer shows what a closed details element hides.

**Fixed**

- The picture the glass takes of the page included what a closed `<details>` holds, and anything inside an element with `content-visibility: hidden`: the browser keeps boxes for them, but none of it is on screen. Glass over such a place, and a page that leans or turns, showed content the page did not. Of a closed `<details>` only its summary is drawn now, and an element with `content-visibility: hidden` is drawn without what is inside it.

### v3.2.4 — 2026-12-08

Date Reel: the Monday button of the example is purple.

**Improved**

- [GlassDateReel](/en/docs/date-reel.md) · In Date Reel's example, the tinted Monday, 9:00 button is purple instead of green.

### v3.2.3 — 2026-12-08

Date Reel: no dark box in the band on iPhone, and it follows a change of language without a reload.

**Fixed**

- [GlassDateReel](/en/docs/date-reel.md) · Date Reel read the page's language once, when it mounted: switched without a reload (the language switch in the footer), it kept the old month names and its AM/PM reel, or the lack of one, until the page was reloaded. It now follows `<html lang>` and hands the language to UI SDK, so the months, the clock and the AM/PM reel change with it, and the value stays.
- [GlassDateReel](/en/docs/date-reel.md) · On iPhone, a reel turned by the finger showed a dark box in the band, at the start of the reel, for as long as it turned. UI SDK selects the segment's text each time its value changes, and iOS draws that selection itself, ignoring the page's styles. A reel focused by a press now makes its field fully transparent, which iOS takes as a field with nothing to show; reached by the keyboard, it keeps its focus ring.

### v3.2.2 — 2026-12-08

Date Reel's page says what its clock is in each language: 24 hours in Turkish, with no AM/PM.

**Fixed**

- [GlassDateReel](/en/docs/date-reel.md) · Date Reel's page spoke of an AM/PM wheel as if every language had one. The wheels follow the page language's clock: in Turkish it is 24 hours and there is no AM/PM wheel, as there never was on the Turkish pages; AM/PM is only for a language with a 12 hour clock, such as English. The text of `hourCycle` and `locale` says so too.

### v3.2.1 — 2026-12-08

Components in the header is a link to the docs index, the footer logo goes to onemorethink.dev, and the README and the skill list Input and Date Reel.

**Improved**

- Components in the header no longer opens a panel: the set has outgrown it. It is a link to the docs index, whose grid shows every component live. The list stays in the sidebar and in the phone menu.

**Fixed**

- The OneMoreThink logo in the footer goes to onemorethink.dev, the studio's own site, instead of this site's home page.
- [AI integration](/en/docs/ai.md) · Input and Date Reel were missing from the table of the set in the README and from the skill's tables (which component for which need, and where to import it from). Both are there now.

### v3.2.0 — 2026-12-08

Date Reel: a date and time picker of wheels that glide on when flicked and land on an entry.

**New**

- [GlassDateReel](/en/docs/date-reel.md) · Date Reel is a date and time picker on UI SDK's Date Input: every segment is a wheel, and its input lies over it, so the keyboard, typing and the form are UI SDK's. Flick a wheel and it glides on and lands on an entry; drag it past its end and it stretches and comes back; tap an entry to turn it in. The band across the wheels is a flat fill, not glass. Its motion was measured frame by frame on Arc UI's Date reel (`DATE_REEL`).

## Liquid Glass UI · v3.1

### v3.1.7 — 2026-12-07

Install commands pin the shadcn CLI, and agents take only how an example calls a component.

**Fixed**

- [AI integration](/en/docs/ai.md) · Every install command runs `shadcn@4.24.1` instead of `shadcn@latest`, so the CLI an agent runs is one that was checked. The skill, llms.txt and the registry tell agents to copy an example's imports, props and composition, and to replace its text, data and links with the user's own. Thanks to 2KU77B0N3S, who reported both from a security scan of the skill.
- [GlassCard](/en/docs/card.md) · The examples no longer link to the project: Card's calendar shows two ordinary events, and Button's `asChild` example is a link to the docs.

### v3.1.6 — 2026-12-07

A new sponsor: Fatih Kadir Akın.

**New**

- Fatih Kadir Akın (@f) now sponsors Liquid Glass, shown by GitHub picture and name: under Individual sponsors on the Sponsors page, in the sponsor panel beside every docs page on wide screens, at the end of a docs page where the panel is not shown, and in the README on GitHub. Thank you.

### v3.1.5 — 2026-12-06

Input is frosted again, in Search's field glass; its example's button is blue and its field has no clear button.

**Improved**

- [GlassInput](/en/docs/input.md) · The first example's Subscribe button is tinted glass in Apple's system blue, so the field's call to action stands out, and its field has no clear button (`clearable={false}`): Subscribe is the one thing beside it to press.

**Fixed**

- [GlassInput](/en/docs/input.md) · The field is made of Search's field glass again (`tint` 0.74, 3.5 px of frost, its hairline edge and Card's shadow by default): in Button's glass it was clear inside, and text read poorly on a busy backdrop.

### v3.1.4 — 2026-12-06

Input has Button's glass; its message tells you when it shows, and on a phone the example's button makes room for it.

**Improved**

- [GlassInput](/en/docs/input.md) · The field is made of Button's glass now, as clear and as full of light as the GlassButton beside it (`tint` 0.6 and no frost by default, where it had Search's frosted field glass at 0.74 and 3.5 px), so a field and its button read as one material.
- [GlassInput](/en/docs/input.md) · GlassInputError takes `onShownChange`: it is called with `true` as the pill comes in and `false` as it starts to go, on the same frame. The pill floats and takes no room, so this is how what is below it makes room. The first example uses it: on a phone its Subscribe button goes under the field, in the middle, and moves down out of the message's way while it shows, its glass going with it.

### v3.1.3 — 2026-12-06

A toast that arrives in one place of the screen clears the toasts standing in another.

**Fixed**

- [GlassToaster](/en/docs/toast.md) · With two toasters on the page in different places (one at the top, one at the bottom), a toast arriving in one left the other's toasts on the screen, and both stood there at once. Now the newest news wins: as a toast arrives, the toasters standing elsewhere with a queue of their own are cleared, and their toasts leave as they always do. A stack in the same place, the swipe and an update to a toast that is already showing are as they were.

### v3.1.2 — 2026-12-06

The light on a Tabs lens and a Slide to Confirm thumb peaks sooner and fades faster.

**Improved**

- [GlassTabs](/en/docs/tabs.md) · The light a Tabs lens takes as it lands, and the one a Slide to Confirm thumb takes when the slide ends in success, now peak in about 75 ms and are gone in about 0.7 s, where they took some 200 ms to peak and 1.4 s to fade. They have a timing of their own (`GLOW_BRIEF` in `engine.ts`, asked for with `light(view, { brief: true })`); the light of a press on a button is as it was.

### v3.1.1 — 2026-12-06

Dialog is laid out as Apple lays out an alert.

**Improved**

- [GlassDialog](/en/docs/dialog.md) · The inside of the pane follows the Alerts page of Apple's Human Interface Guidelines, measured on its drawings: the title and the message 22 px in from the edge, the buttons 14 px, as 48 px capsules that share the row in one width with the main action trailing, and corners of 38 px that run with the buttons' own. Three answers, or two whose words need more than half the row, stack with the main action on top and Cancel at the bottom (`stack` on the footer decides it yourself). The main action is Apple's blue, and `destructive` is now Apple's red in words on the soft button, for an answer that destroys what the visitor did not set out to destroy. An alert is narrower (20rem), `GlassDialogIcon` puts an icon over the title, and Command-Period closes the pane as Escape does. The trash example now confirms with the main action and offers "Don't ask again", and a new example asks with three answers.

### v3.1.0 — 2026-12-06

Input: a field whose clear button is a droplet of it.

**New**

- [GlassInput](/en/docs/input.md) · Input is a text field of frosted glass on UI SDK's Input. Type in it and its clear button pinches off its end as a droplet; press it and the text goes, the caret stays, and the droplet melts back in. Submit a value that fails its check and the field shakes while `GlassInputError` rises in under it as a pill, then goes up and out two seconds later: Lué Studio's contact form, frame for frame. It takes a Field's label, text or an icon around the value (`start`, `end`), three sizes, and every native input prop.

## Liquid Glass UI · v3.0

### v3.0.22 — 2026-12-06

Sweep plays the wave alone; on a phone the footer puts Resources beside Docs.

**Improved**

- On a phone the footer no longer runs down one side: Resources sits beside Docs, and Components follows under them.

**Removed**

- [sweepPage](/en/docs/sweep.md) · The band is set aside as a look to choose, to come back later, made better: `look` is gone from `sweepPage` and from Action Button's `sweep`, and the example on the Sweep page no longer offers Wave and Band. What crosses the screen is the wave. The band still plays by itself where there is no WebGL2, and this site's theme switch keeps it.

### v3.0.21 — 2026-12-06

The first sponsor: ThriveOnDev, at Gold.

**New**

- ThriveOnDev is Liquid Glass's first sponsor, at the Gold tier. Its logo now stands on the Sponsors page, in the sponsor panel beside every docs page on wide screens, at the end of a docs page where the panel is not shown, and in the README on GitHub. Thank you.

### v3.0.20 — 2026-12-05

An icon in a Button Group shows its word; the light on a Tabs lens fades all the way out.

**Improved**

- [GlassButtonGroup](/en/docs/button-group.md) · An icon item can show its word: give it `reveal="Back"` and, under the pointer or the keyboard's focus, the word comes in beside the icon while the body grows to it and the bodies beside it make room. It goes again after. The change is `GlassReveal` of `glass-layer.tsx`, which the header of a Toast list now uses too. In the first example Back and Snooze do it, and Archive and Report do on a phone, where they are icons.
- [GlassToaster](/en/docs/toast.md) · The two buttons over an open list change between their word and their icon as a notification centre's do. The word and the icon lie one over the other at the button's leading edge and fade through each other while the button grows or shrinks to the one it shows, in 320 ms that begin as gently as they end. Before, what a button showed was built anew at every change, so it jumped to the other at once and only the padding moved.

**Fixed**

- [GlassTabs](/en/docs/tabs.md) · The soft light a lens takes as it lands no longer goes out in one step near its end. The lens was handed back to the flat highlight as soon as it had stopped moving, with some of the light still on it; it now stays until the light has faded.

### v3.0.19 — 2026-12-05

Slider, Switch and Checkbox no longer need three.js.

**Improved**

- [RangeSlider](/en/docs/slider.md) · Slider, Switch and Checkbox are now drawn in plain WebGL2, as the rest of the kit is. Their renderer no longer needs `three`: the install adds only UI SDK, and a project that used `three` for nothing else can remove it. The picture is the same: the shader is the one three.js built out of the old code, kept statement for statement, and the old and the new renderer were compared pixel by pixel.
- [Switch](/en/docs/switch.md) · Drawn in plain WebGL2 and without `three`, like Slider; it looks as it did.
- [Checkbox](/en/docs/checkbox.md) · Drawn in plain WebGL2 and without `three`, like Slider; it looks as it did.

### v3.0.18 — 2026-12-05

Search loses its blue ring, the Action Button example is blue, and Toast's bottom example sits on the grid.

**New**

- [sweepPage](/en/docs/sweep.md) · `SWEEP.sink` (off by default, `tune: { sink: 1 }` for one turn): what was pressed goes in with the page once its sweep has begun, shrinking towards the point as the page beside it does, instead of being left as it is. A slide's pull before the sweep is not touched. The landing page's slide turns it on: its label, its spinner and its thumb are drawn in with the page. `SWEEP.beat` (ms, 0 by default) makes the blow wait once the work is done: what was pressed shows its success first, and the blow and the wave come as its light fades. The landing page waits 380 ms, and its slide is no longer kept in front of the wave (`under: null`): the wave crosses it as it crosses the page.

**Improved**

- [GlassActionButton](/en/docs/action-button.md) · The button of the first example is blue with white text, and what it sends across the page on a success is now the wave, in the same blue (`colors`), in place of the band.
- [GlassActionButton](/en/docs/action-button.md) · The swell at the end of an action is lit: as the success lands the button takes the light of a press at its middle, which holds a moment and fades as it spreads. It is the engine's rule for every button that swells by itself (GlassLayer's `pulse`), so nothing is set for it.
- [GlassSlideToConfirm](/en/docs/slide-to-confirm.md) · The thumb is lit as the slide ends in success: where it swells with the check it takes the light of a press, and on a white thumb, which cannot get brighter, the light spills around it.
- Glass that lands by itself is lit softly as it does, with the light of a choice: the lens of Tabs as it arrives on a tab, and an Accordion item as it opens. Nothing is set for it; menus and lists already light where they were pressed.
- [GlassToaster](/en/docs/toast.md) · The Types and promises example sends its toasts to the bottom of the screen, at its end.
- [GlassToaster](/en/docs/toast.md) · The example with messages at the bottom of the screen no longer has fields of colour behind it: like the other examples on the page, it sits on the fine grid on the page's own colour, centred on the button.
- Docs: with the Quick switch on, the Code tab of that example shows `tempo="quick"` on its component, which is what to write to get the same speed. Off, the code is the file as it is. The Button page no longer has the switch: nothing in its first example changes.

**Fixed**

- [GlassSearch](/en/docs/search.md) · The field no longer draws a blue ring around itself. The ring 3.0.16 added for the keyboard showed on every press as well, since a text field counts as focused by the keyboard however it was reached; the caret says where focus is, as before.
- [GlassActionButton](/en/docs/action-button.md) · A clear Action Button with `sweep` and `from: 'center'` no longer stays a pill of the page's colour in the middle of the band: the ring crosses clear glass as it crosses the page, so its colour shows in the button too. A filled button is kept in front of the ring, as before. `sweepPage` takes `under: null` for the same.

### v3.0.17 — 2026-12-04

Glass asks the GPU only for the pixels it shows, and the first sweep is made ready ahead.

**Improved**

- Every glass asks the GPU only for the pixels it shows. A glass was drawn over the whole of its canvas, which is larger than the glass itself (room for its shadow, or the whole track of a thumb). The draw is now cut to the glass and its shadow, and only that part is copied to the screen. On the landing page's slide that is about a third of the canvas; on the docs pages, from a fifth of it to most of it by component. Glass that melts into another, droplets and a button's halo are drawn whole, as before, and so are Card and Search. Nothing on the screen changes: on every docs page, walked and pressed, each draw cut this way was drawn once more in full, and every pixel outside the cut was empty. This is the GPU's work, which slowing the processor does not slow: what it gives on a phone has to be seen on a phone.
- [sweepPage](/en/docs/sweep.md) · The page's lean (`pullPage`, `sweepPage`, a toast's arrival) is drawn only where it shows. While a slide has only just been taken, the lean moves nothing by as much as a fifth of a pixel, and the whole screen was filled with an empty picture on every frame: those frames are no longer drawn, and the others are cut to as far out as the lean reaches. Where it does not show, the shader no longer reads the page's picture. What the first sweep needs (the lean's shader and its picture of the page, the wave's shaders) is made ahead, while the page is idle: `warmSweep()`, which `pullPage` calls by itself `SWEEP.warm` ms after it is called. On a phone slowed six times, the first pull of the landing page's slide stopped twice, for 67 to 83 ms, with ten shaders compiled in the middle of it; it now compiles none, and each of the two stops is a single dropped frame. Frame by frame nothing changes: the old shader and the new gave the same pixels on every frame compared, a slide's pull, a toast's arrival and the theme switch among them.

### v3.0.16 — 2026-12-04

Action Button says when it failed, Search shows its focus, and text clears its contrast.

**Improved**

- [GlassActionButton](/en/docs/action-button.md) · New `errorLabel`: after a failed action it takes the label's place until the next press, and screen readers hear it too. The failing example uses it, so a failure no longer passes in silence.

**Fixed**

- [GlassSearch](/en/docs/search.md) · The field shows a focus ring when it is reached by the keyboard. Until now only the caret said where focus was.
- [GlassTabs](/en/docs/tabs.md) · On a phone under 360px the first example takes the small size: its four large segments were cut off at both sides.
- Text that fell just short of 4.5:1 clears it: code comments in dark mode, the New, Improved and Fixed pills on a hovered or current row, faint text on the muted surface, and the grey captions of the examples on the light stage. The success label of the Sweep example is dark on its green, and the error toast in the Toast example says how to recover.
- Site: the section you are in is marked in the header by weight as well as colour; inline code wraps instead of running out of the changelog on a phone; a long table of contents scrolls inside its column; and on the docs index the name under each example no longer covers the example.

### v3.0.14 — 2026-12-04

The theme switch turns with fewer dropped frames.

**Improved**

- The theme switch in the header swaps the colours without working out the style of the whole page a second time. It held every transition off with a stylesheet while the theme changed, and taking that stylesheet away again, two frames into the turn, made the browser restyle every element on the page: on the docs index, about 5,700 of them, for about 100 ms on a phone slowed six times. The transitions the swap starts are now finished as soon as they are made, before a frame is drawn. There, the swap drops 2 frames where it dropped 3, on every press (in both languages); on lighter pages, such as the landing page, it drops as many as before, and the frame the colours change in can last a refresh or two longer. Nothing on the screen changes, frame by frame.

### v3.0.13 — 2026-12-04

Slide to Confirm: while the thumb moves, only the part of the track the glass reads is sent to the GPU.

**Improved**

- [GlassSlideToConfirm](/en/docs/slide-to-confirm.md) · While the thumb moves, the glass sends the GPU only the part of the track's picture it can read: what lies under the thumb, as far as it bends and blurs it. Until now the whole picture went up on every frame. On the landing page's slide, pulled on a phone slowed six times, the picture sent during a pull went from about 212 MB to about 82 MB, in as many uploads. Nothing on the screen changes, frame by frame, and every other glass is drawn as before: the engine does this only for glass that asks for it, as the slide now does.

### v3.0.12 — 2026-12-04

Checkbox no longer leaves a white dot behind when it is unchecked.

**Fixed**

- [Checkbox](/en/docs/checkbox.md) · Unchecked, the box no longer keeps a small white dot where the check began: the mark is drawn inside the box's clip and not at all once it has faded out. Thanks to Axyl1410 for the fix.

### v3.0.11 — 2026-12-04

Sweep: what the page does not show is not looked at.

**Improved**

- [sweepPage](/en/docs/sweep.md) · When a sweep looks for the page's own view transition names, as the turn starts and once the new page is there, it no longer goes inside an element that is not displayed: nothing in it is in the transition, whatever its name, and the browser had to work out a style for each of its elements, one by one, while the screen stood still. On a phone that is the docs' sidebar and their table of contents. Turning the landing page to the docs on a phone, 340 of 2,173 style lookups are gone, and the sweep's search for names takes a fifth to a half of the time it did (about 15 ms to 3–6 ms on a phone slowed six times, with the profiler on). The whole frozen frame is a few hundred milliseconds, so this is within its noise. Nothing on the screen changes, frame by frame.

### v3.0.10 — 2026-12-04

Slide to Confirm: one picture of the track a frame while the thumb moves.

**Improved**

- [GlassSlideToConfirm](/en/docs/slide-to-confirm.md) · While the clear thumb moves over a shimmering label, the glass takes one picture of the track a frame where it took two. The band of light is painted into that picture by hand, cut from a picture of the lit label, and that picture of the lit label was taken again on every frame, though the lit label never changes: only the band moves over it. It is now taken once and kept, and taken again only when the label's size, text, colour or font, the page's language or the theme changes, or a font loads. On the landing page's slide, pulled on a phone slowed six times, the pictures taken during a pull went from about 185 to about 110. Nothing on the screen changes, frame by frame.

### v3.0.9 — 2026-12-04

A Quick speed on Emil Kowalski's timings, to pick on every page that has it; keys skip the motion and a second finger changes nothing.

**Improved**

- [GlassPopover](/en/docs/popover.md) · A `tempo` prop: `quick` plays the same motion on Emil Kowalski's timings, `default` (left out) the speed each glass was made with. Select, Dropdown Menu, Popover, Menu and Search open in 250 ms and close in 200; Accordion's card opens in 300 ms and closes in 250; a changing label in Button and Button Group comes in over 250 ms on a strong ease-out. `setGlassTempo('quick')` sets it for the whole page, and a prop on one component wins over it. Each of these pages has a Default / Quick switch over its preview. Dialog and Action Button have no switch: they keep Emil Kowalski's way by default (the dialog's ease-out exit; the action button's label and check coming in over 250 ms on a strong ease-out, its swell after a success held that much shorter).
- [GlassActionButton](/en/docs/action-button.md) · `sweep` takes `tune`, numbers of `SWEEP` for that button's turn alone, as `sweepPage` does. The example plays the band from under the button (`look: 'band'`, `from: 'center'`) with the kit's settings, its palette turned orange.
- [GlassMenu](/en/docs/menu.md) · By default the glass opens and closes at Popover's time: in place about 590 ms after the press and back in 420 ms after the close (`MENU.open` 0.94, `close` 0.56; Glass HQ's 0.42 and 0.32 took about 260 and 240, quicker than any other surface).
- Select, Dropdown Menu, Popover and Menu open and shut at once from the keyboard (Enter, Space, an arrow, Escape, a choice made with Enter): a key is pressed many times a day, and motion would only make it feel slow. A pointer keeps the whole motion. Moving through a list with the arrows, the highlight is where focus is on the same frame, with no fade behind it.
- [GlassTabs](/en/docs/tabs.md) · Chosen with an arrow key, the lens is on the new option at once instead of travelling to it. A press or a drag keeps the travel. A second finger on the options no longer moves the lens or chooses for the first.
- [GlassSearch](/en/docs/search.md) · Once open, the field takes a new count of results at once: typing no longer makes it glide under every key. The height is written on the engine's frame, so the glass is never a frame behind it. The results no longer scroll the page once they reach their end.
- [GlassSlideToConfirm](/en/docs/slide-to-confirm.md) · A flick confirms: let go past halfway while the thumb still moves forward at 0.6 px per ms or more, and it confirms as if dragged to the end. A second finger no longer grabs the thumb, and lifting it no longer ends the drag.
- [Switch](/en/docs/switch.md) · A flick toggles it whichever side the knob is on, and a touch the browser takes for a scroll toggles nothing. A second finger no longer restarts the drag.
- [Switch](/en/docs/switch.md) · On the docs, the Speed choice above the previews is this switch, orange while Quick is on.
- [RangeSlider](/en/docs/slider.md) · A vertical swipe that starts on the slider scrolls the page again, and leaves the value as it found it. A second finger no longer makes the value jump.
- [GlassButton](/en/docs/button.md) · Under reduced motion a change fades over 150 ms instead of jumping, and a loading spinner breathes instead of standing still.
- [GlassMenu](/en/docs/menu.md) · A submenu grows out of the item that opened it instead of its own middle, and leaves in 100 ms (150 in).
- [GlassToaster](/en/docs/toast.md) · A toast swiped away carries on at the speed of the finger instead of stopping for a moment and speeding up again (the drawer curve, not an ease-in).
- A surface that opens writes its list's place, size, cut and focus on the list itself, as properties that are not inherited: a frame of its motion restyles the list alone, not every item and label inside it. The kit's glass no longer flashes grey on a tap, and the close buttons of Popover, Dialog and Toast keep still under reduced motion.

**Fixed**

- [GlassDialog](/en/docs/dialog.md) · The pane leaves on a strong ease-out instead of an ease-in, so it answers the close at once; still 150 ms.

### v3.0.7 — 2026-12-03

Toast: the frost behind the list's header has no edge.

**Improved**

- [GlassToaster](/en/docs/toast.md) · The row under an open list's header no longer frosts the page in a pill with round ends, which stood behind the name like a card. Its frost grows instead: from nothing 40 px past the row on either side (never past the edge of the screen: it is cut there) and 50 px above it, to twice the toasts' blur (`blur`) 143 px in from the sides and 120 px in from the top, and it ends 40 px under the row, under the first toast. It is four layers of backdrop blur, each more blurred than the one before it, so the page goes soft gradually instead of a blurred page fading in over a sharp one. The name and the buttons stay where they were, and the name takes the tone of the toasts' glass. The row draws no glass of its own any more: one canvas and its pictures of the page fewer while a list is open.
- [GlassToaster](/en/docs/toast.md) · The page leans in for a toast with a wider ring of blur around the place the toast will stand: 40 px of blur where it had 16 (`ARRIVE.haze`, tuned in the lab with the rest of the arrival). It is the toast's own: Sweep's lean, the landing page's slide and the theme switch keep 16.

### v3.0.6 — 2026-12-03

Sweep: the turn weighs less on the new page.

**Improved**

- [sweepPage](/en/docs/sweep.md) · While a sweep turns the page, the page's own view transition names are held off element by element: the elements that carry one are found as the turn starts and once the new page is there, and marked `data-sweep-unnamed`. A rule on every element did it before, and every element's style paid for it, the new page's too, while the browser held the screen still to put it up. On a phone slowed six times the frame the screen stands still in, between the blow and the wave, is about 80 ms shorter. Nothing on the screen changes, frame by frame.
- When the landing page's slide opens the docs index, only the tiles on the screen put their demo up while the sweep turns the page; the others come one at a time, from the top, once the wave is over and the browser is idle, or as soon as they come within a screen of the view, never before the tiles above them. Before, every demo was put up inside the view transition, and the wave dropped frames while the new page settled. On a phone slowed six times the screen stands still about 60% shorter between the blow and the wave, and the wave runs without a late frame (16 to 20 before). Opened any other way, the page puts every demo up at once, as before.

### v3.0.5 — 2026-12-03

The landing page: the slide pulls no colour behind it.

**Improved**

- The slide on the landing page no longer pulls a blue fill behind its thumb: the track stays bare and the glass bends the label as it passes. It is `fill={false}` of Slide to Confirm; the success still takes its colour.

### v3.0.4 — 2026-12-03

Sweep: the page turns behind a wave.

**Improved**

- [GlassButton](/en/docs/button.md) · A label or an icon that changes inside a glass button now changes as it does in Action Button: plain text comes in letter by letter, each letter out of a blur and the dark, and an icon rises in as one piece out of a soft blur. Button and Button Group do it by themselves (Save → Saved needs nothing from you); nothing plays for what was there from the start, or under reduced motion. It is `GlassSwap` of `glass-layer.tsx`, exported for a changing label of your own inside glass.
- [sweepPage](/en/docs/sweep.md) · What crosses the screen once the page has been struck is now a wave: it bends and blurs the page along its front, throws particles ahead and leaves its colour on the edges of the screen, and the new page is live right behind it. It is Jakub Antalik's Distortion Waves (libraries.dev/waves, MIT), its timeline and shader taken whole into the kit as `glass-wave-model.ts` and `glass-wave-renderer.ts`. Every `sweepPage` call plays it, `from` any side or `center` and in your `colors`, and so do Action Button's `sweep` and the slide on this site's landing page; the lean and the blow before it are as they were. The wave's own numbers go in `SWEEP.wave`. The band that came before is still there, in the kit's palette, in Mono or in any colours of yours: `look: 'band'` on a call (or `SWEEP.look` for the whole app, and on Action Button's `sweep`), and the example on the Sweep page plays both. It plays by itself where there is no WebGL2. This site's theme switch keeps the band. The example at the top of the Sweep page is now an Action Button with `sweep`: the wave opens from under the button, which swells and turns green as its success lands.

### v3.0.3 — 2026-12-03

Slide to Confirm: the end confirms by itself.

**Fixed**

- [GlassSlideToConfirm](/en/docs/slide-to-confirm.md) · A thumb carried to the end of the track now confirms there, without waiting for the finger to lift. On some devices a touch that reached the end never sent its release, and the slide, this site's landing page among them, stayed at the end unconfirmed. Letting go past `threshold` confirms as before. The track no longer stretches past its end under a finger.

### v3.0.2 — 2026-12-03

The landing page: its turn moves as it did before.

**Improved**

- The ring that the landing page's slide ends in moves as it did in 3.0.0 again: a narrow colour on the edges of the screen that goes sooner, the band and the ripple as the kit has them. It keeps the kit's own palette.

**Fixed**

- Sweep: a ring that opens from a slide no longer leaves the shape of the slide's track clear of its colour. The track has drawn in around the thumb by then, so the ring comes out from under the thumb alone.

### v3.0.1 — 2026-12-03

The landing page: its turn in the kit's own colours.

**Improved**

- The ring that the landing page's slide ends in is drawn in the kit's own palette now, not in four colours of the page's own. Its colour reaches further in from the edges of the screen and stays there longer, its band is tighter and brighter, and the ripple out of the slide runs longer.

### v3.0.0 — 2026-12-03

Sweep: a page turns behind a band of colour.

**New**

- [sweepPage](/en/docs/sweep.md) · Sweep is the turn of this site's landing page, now yours: `sweepPage()` in `glass-sweep.ts`. The page leans in while the work runs and is struck further in when it is done; a band of colour crosses the screen, and the next page is there behind it. You choose where the band comes from (`from`: a side of the screen, or `center`, a ring from under the control) and what it is coloured with (`colors`: four of your own, or the kit's palette), for one call or for the whole app on `SWEEP`. The page leans in towards the place the band comes from, so the bend and the light are one thing. A band given colours is a front with a wake: a pale line at the front, the brightest colour right behind it, a wake that deepens towards where it came from, and specks of light in it; the four are read from the back of the wake to its front (deep, vivid, light, pale), and `SWEEP.wake = 0` makes it a crest like the palette's. The docs page has both to try: choose a side, start from one of six sets of colours or change each of the four, play, and copy the call. `pullPage()` lets the page lean in while a Slide to Confirm is still being pulled. What was pressed takes no second press until the turn is over. It needs no package, brings its own CSS, and plays nothing under reduced motion, without WebGL or without view transitions.
- [sweepPage](/en/docs/sweep.md) · One turn can differ from the rest: `sweepPage` takes `tune`, any of `SWEEP`'s numbers for that call alone. Two of them are for such a turn and off by default: `soft`, which lets the old page run into the new one under the band instead of being cut along the crest, and `dusk`, which darkens the page a little while it leans in. A lean that goes all the way in while it waits (`hold` no less than `strike`) softens and brings the band up to strength as it goes. However far the lean reaches, it stays under whatever is marked `data-sweep-above` (`above`).

**Improved**

- [GlassActionButton](/en/docs/action-button.md) · Action Button takes `sweep`, for the one action that changes everything on the screen (Publish, Pay, Sign in). The page leans in towards where the band will come from while the action runs, the button showing its pending label and spinner meanwhile; on the success a band of colour crosses the screen, and behind it the button has landed and the page is the next one. It is Sweep called from the button: `onAction` is the work, `sweep.change` what turns the page, `from` and `colors` as on Sweep. Where no sweep can play the button behaves as before. The page's lean now follows the control it leaves alone, so a button whose label grows while the page leans in is never covered.
- This site's landing page turns with it. The slide draws the page in a fifth of the way as it is pulled, not all of it, so that the lean has somewhere left to go; when the slide ends a ring opens from where it ended, in four warm colours, and leaves its colour on the edges of the screen for a moment as it passes. It is Sweep with `from: 'center'`, `colors` and three numbers of its own (`edge`, `tones`, `linger`) given to that one call. Its styles left the site's stylesheet for the kit's file.
- This site's theme switch turns the theme behind a band: it is glimm's "Toggle the theme" demo (glimm.dev, MIT), played by Sweep with that demo's numbers and its two palettes, one on the way to dark and one on the way to light. With reduced motion on, the theme changes at once, as before.

**Fixed**

- [sweepPage](/en/docs/sweep.md) · A band centred on a control near a side of a tall screen changed its width along a line; it now runs on evenly. An icon drawn for the first time was missing from the picture of a page that leans in (Sweep, and a toast's arrival); the picture is taken again as soon as the icon is there.

## Liquid Glass UI · v2.4

### v2.4.8 — 2026-12-03

Toast: at the top right, and the same stack at the bottom.

**Improved**

- [GlassToaster](/en/docs/toast.md) · Toasts now arrive at the top right of the screen: `GlassToaster` stands at `side="top"` and `align="end"` unless you say otherwise (it stood at the middle of the bottom edge; `side="bottom" align="center"` keeps it there).
- [GlassToaster](/en/docs/toast.md) · A stack at the bottom of the screen now looks as it does at the top: the newest toast on top and the ones behind it showing 10 px under it, where they used to show over it. The pile stands on its place, so the newest is lifted by the ones under it and nothing reaches past the gap to the edge. Opened, the list reads downwards too, under its header: the newest first, the rest below. The header follows the list as toasts come and go and stays where it was while a list is cleared, a toast on its way out keeps its place, and Show less folds into an arrow that points down, towards the pile.
- [GlassToaster](/en/docs/toast.md) · The header of an open list now stands on a row that frosts the page behind it, with the blur the toasts and Dialog's pane have (10.25 px, set by `blur`): a row 44 px tall with round ends and nothing else of glass, no tint, no line, no bend, no light and no shadow. The list's name reads on it over text and colour, in the tone of the page.
- The Save Children band above the header now stands on the landing page only; the docs, the changelog and the sponsors page begin with the header.

**Fixed**

- [GlassToaster](/en/docs/toast.md) · On a page that sets `interpolate-size: allow-keywords` (this site does), the toasts behind the newest were measured as tall as the newest: after a one-line toast arrived, the two-line toasts behind it stood cut to its height in the open list, their text against the edge, and a short toast behind a tall one stood too tall. UI SDK measures a toast by setting its height to `auto` for a moment; with that setting the toast's height began a transition towards `auto`, and what was read was the height it started from. The stack now keeps `interpolate-size: numeric-only` for itself, so every toast is measured at its own height.

### v2.4.7 — 2026-12-03

The landing page: nothing of the old page stays behind the band.

**New**

- [GlassToaster](/en/docs/toast.md) · `leanPage`, the lean alone in `glass-gather.ts`, can go further and can ripple. `lean()` takes up to 2 (1 is as far as a toast draws the page in), and `ripple(along, strength)` places the crest of the ripple yourself: how far out of the point it is, as a share of the field, and how strong. A toast's own lean is as it was.

**Improved**

- The turn has new numbers, tuned by hand. The slide draws the page in, late in the pull and soft around the slide, and the page no longer stands still once the slide has ended: it goes on leaning in for the second and a half it waits, is struck further in when the docs are there (a sixth of a second), and as the band comes a ripple leaves the slide through the landing page. The page is let go over 1.2 s while the band crosses in 1.7 s. The band is wider and brighter, and its ends trail further behind its middle.

**Fixed**

- After the band had crossed, the landing page's text could stay on the docs for about half a second, unbending as it faded. The turn ends once the band's front has left the screen, while the page's lean, which is a picture of the landing page, was kept until the page had been let go: only the turn's cut kept the docs clear of it. It showed whenever the page was let go over longer than the band takes to cross, as it now is. The lean ends with the turn now: when the band has crossed, on a press, a scroll or a key that ends it early, and when the docs arrive late.

### v2.4.6 — 2026-12-03

Slide to Confirm: the label shimmers.

**Improved**

- [GlassSlideToConfirm](/en/docs/slide-to-confirm.md) · The label of the slide is now dim, and a band of light crosses it from left to right every two seconds (motion-primitives' Text Shimmer at its defaults: light grey to black on a light page, grey to white on a dark one). It shimmers at rest and goes on while the thumb is dragged: the clear glass bends the band with the label it passes, and the fill covers both behind the thumb, where the label is written on it as before. It stops once the track has drawn in around the thumb, and does not run on an error, on a disabled slide, while the slide is out of view, or with reduced motion (the label is then plain, as it was). The reference moves a gradient clipped to the text, which a browser paints again on every frame; here the lit label lies under a mask shaped like the band, and the two move against each other, so only two transforms are animated, which a browser can run without painting anything again. The glass's picture of the track cannot see a mask, so the band is painted into it by hand, and that picture is taken on every frame while the glass is held clear over the label. No new dependency. `shimmer={false}` leaves the label plain.

### v2.4.5 — 2026-12-03

Toast: a toast no longer widens the page on a phone.

**Fixed**

- [GlassToaster](/en/docs/toast.md) · On an iPhone a toast made the page wider than the screen for as long as it stood there: the toast came out wider than it should, and the picture the page leans in with sat a few pixels off the page under it. The toast's glass kept its canvas's width to steps of 128 px, as glass that grows sideways does, and the columns it had to spare reached past the right edge of the screen (17 px on a screen 375 px wide). iOS counts that into the width of the page, even from what is pinned to the viewport. A toast keeps its width, so its canvas now ends 8 px past it (GlassLayer's `slack` takes `fixedWidth` for glass like this), which is also that much less to draw. The stack is its own layout too (`contain: layout`): a toast that lands a little larger than its size, or is swiped off to the side, is no part of the page's width either.

### v2.4.4 — 2026-12-03

Toast: a toast goes where it stands.

**Improved**

- [GlassToaster](/en/docs/toast.md) · A toast that is closed no longer shrinks as it fades. It goes where it stands, as a notification does when its cross is pressed: within a seventh of a second what it says blurs away (10 px, and already a fifth of that on the first frame), and the glass fades as it grows to 103% of its size, so the page shows sharp through it before it has gone. The cross in its corner is gone on that first frame. Every toast goes this way: closed from its corner or with one of its buttons, left by itself, or cleared with the list; one that is swiped away does too, on its way off to the side. With reduced motion it only fades.

### v2.4.3 — 2026-12-02

The landing page: the page leans in as the slide is pulled.

**Improved**

- The landing page no longer waits for the slide to reach the end before it leans in. The page is drawn in towards the slide as the thumb is pulled, further the further it goes, and goes back with the thumb when it is let go early; at the end of the track the turn takes the lean from where the slide left it. One picture of the page is taken for a pull, as the thumb first moves. The slide is left out of that picture now: its spinner, which turns unseen all the time, had the picture taken again every 120 ms while the page waited for the docs.

### v2.4.2 — 2026-12-02

Sponsors: a page, and a place for them in the docs.

**New**

- Liquid Glass can now be sponsored through GitHub Sponsors, and the site says where a sponsor stands. The new Sponsors page lists the three tiers (Platinum, Gold, Silver) with what each one gets and who holds it; every docs page carries a sponsor panel beside it on wide screens and closes with the sponsors' logos and a line on who makes the kit. The repository has a Sponsor button (`.github/FUNDING.yml`) and a Sponsors section in its README.

### v2.4.1 — 2026-12-02

The landing page: the slide turns the page behind a band.

**New**

- [GlassToaster](/en/docs/toast.md) · `glass-gather.ts`, the page effect that comes with Toast, has a second way in. `leanPage(point)` is the lean alone, with no ripple after it, held for as long and as far as its caller says (`lean(0…1)`, `still()`, `end()`): for a page that waits on something it was asked for. Both it and `gatherPage` take `keep`, an element left as it is, live, while the page leans in around it: what was pressed, when it is glass (glass is in no picture of the page).

**Improved**

- Sliding the landing page's slide to the end now turns the page instead of swapping it. While the docs load, the page leans in towards the slide; then a band of colour comes down the screen and the docs are there behind it, with the landing page still ahead of it. The swap is a view transition (the View Transitions API): both pages are the browser's own pictures, the old one cut to what is still ahead of the band, and the docs take presses as soon as the band's front has left the screen. A press, a scroll or a key ends it at once. The motion is glimm's (glimm.dev, MIT), with its numbers; its ripple under the band is left out, because a picture the browser holds cannot be bent. Under reduced motion, without WebGL, or in a browser without view transitions the page turns as it did before.

### v2.4.0 — 2026-12-02

Toast.

**New**

- [GlassToaster](/en/docs/toast.md) · Toast: news that arrives on the page. The page around where a toast will stand leans in towards it for a third of a second, the toast comes up out of it on the spring Dialog's pane rises on, and a ripple runs out as the page lets go. Toasts pile up behind the newest one; a press opens the pile into a list under a header of two glass buttons, Show less and a cross that opens into Clear, as a notification centre has them. They are swiped away with the glass following the finger, and carry their type's icon, an action and a close button in the corner. The lean is ported from glimm's page effect and moves a picture of the page, so it runs wherever WebGL2 does; `gather={false}` leaves the page still. The queue, the timers, the swipe, the keyboard and the announcements come from UI SDK.

## Liquid Glass UI · v2.3

### v2.3.8 — 2026-12-02

Select, Dropdown Menu, Popover and Menu: no picture of the page while it scrolls.

**Fixed**

- The glass of a control that opens (Select, Dropdown Menu, Popover, Menu, a Button Group's menu) no longer pictures the page again while the page scrolls. 2.3.3 said so, but this glass still took a new picture of what lies behind it every 120 ms for as long as the scroll lasted, though it rides along with the page and nothing behind it changes. Now it takes none during the scroll and one once the scroll has ended, in the same queue as every other glass on the page: one at a time. A box that scrolls by itself elsewhere on the page is as before.

### v2.3.7 — 2026-12-02

A page on building a whole screen, Hugeicons in the examples, and an install that brings everything.

**New**

- [Building a screen](/en/docs/layout.md) · A new page, Building a screen, for the case no component page covers: many controls at once, in an editor or a dashboard. It says where the glass goes (the controls, not the panels), gives every row one height (40 or 48 px, and the `size` that makes it), asks for icons on toolbar actions, sets one scale of gaps (and why glass buttons stay 8 px apart) and tells Select, Dropdown Menu, Menu, Popover and Dialog apart in a line each. It shows a toolbar done well and done badly, and ends with a list to check before you finish: a mistake and its fix on each line. The skill ships the page as a reference and `llms.txt` points to it, so an assistant asked for a whole interface reads it first.

**Improved**

- The examples and the site now use Hugeicons in place of lucide-react: an icon is written `<HugeiconsIcon icon={PlayIcon} />`, from `@hugeicons/react` and `@hugeicons/core-free-icons`. The kit itself still ships no icons and takes any inline SVG; copy an example and it now asks for these two packages.

**Fixed**

- [Installation](/en/docs/installation.md) · The command that installs everything (`/r/liquid-glass.json`) now does: it left out the slider, the switch and the checkbox, and every component imported from its own file (Select, Dropdown Menu, Popover, Menu, Search, Dialog, Accordion). The item is now built from the list of components, so a new one joins it by itself.

### v2.3.6 — 2026-12-02

Tabs: the label's colour is cut to the lens.

**Improved**

- [GlassTabs](/en/docs/tabs.md) · A label now changes colour at the edge of the lens, not over time. Wherever the lens covers a label it reads in the selected colour, while the glass is clear too, and everywhere else in its own: a label the lens is half over is two colours, split along the glass. Before, the label the lens left faded over 0.2 s and labels under the clear lens stayed in their unselected colour. With GlassLens on your own markup the same holds wherever the selected colour reads on the track at least as well as the label's own; a dark label on a white pill over a dark track keeps its own colour under clear glass, as before.

### v2.3.5 — 2026-12-01

Card: no line on light glass, a white rim on dark.

**Improved**

- [GlassCard](/en/docs/card.md) · Card's edge is retuned. Light glass loses its line: the 0.5 px black hairline at 8% is gone, and the shadow alone sets the card off the page. Dark glass draws a brighter one, white at 45% and about 1 px wide in place of 8% at 0.5 px, with a faint dark outline on its very edge. The tint, the frost and the shadow are as they were. `optics.borderAlpha` sets your own line, on both.

### v2.3.4 — 2026-12-01

Accordion: pills that open into cards.

**Improved**

- [GlassAccordion](/en/docs/accordion.md) · Accordion is now a list of glass pills that each expand into a card: the pill grows in width and height over 0.45 s while the others make room, its label leaves and the content rises in. `GlassAccordionPrevious` and `GlassAccordionNext` step from card to card without closing one, `GlassAccordionClose` or Escape hands the card back to its pill, and focus follows the card. The items now go inside `GlassAccordionList`. The motion and the behaviour are those of Chánh Đại's Apple Accordion (MIT), on UI SDK's accordion and the kit's engine.
- [GlassAccordion](/en/docs/accordion.md) · The block of tiles that part is still here, as `variant="tiles"`. Unchanged otherwise: add the prop to an accordion you already have to keep it as it was.

### v2.3.3 — 2026-12-01

Accordion runs smoothly on a phone.

**Improved**

- Glass with no light of its own (Card, Dialog's pane, Accordion's tiles) no longer takes a picture of what surrounds it for a reflection it never shows. It took one each time it was measured: a walk of the page for nothing.
- Scrolling a page no longer makes the glass on it picture the page again. Clear glass (Button, Dialog, Select, Dropdown Menu, Popover, Menu, Search, Button Group) took a new picture of what lies behind it every 120 ms for as long as the page scrolled, though it rides along with the page and nothing behind it changes. Now it takes none while the page scrolls and one once the scroll has ended, one glass at a time; a box that scrolls elsewhere on the page (a code block) is nothing to a button's glass at all.
- [GlassButton](/en/docs/button.md) · For a spring of your own on a host's size: GlassLayer's `slack` also takes `{ x, y }`, room one way alone for glass that only travels that way, and the engine has `drive(step)`, which steps your spring at the start of each frame, so the glass is drawn as its host is on that same frame.

**Fixed**

- [GlassAccordion](/en/docs/accordion.md) · Accordion no longer hitches on a mid-range phone. A tap made every tile picture the page behind it again at once, the tiles did it several more times after they had come to rest, and a tile whose answer wrapped to more lines ran out of its picture half way and took another. Now nothing is pictured while the tiles move: a tile reads the picture it has, with room above and below only and twice as much of it, a sticky header nearby no longer counts as the page having moved, and once every tile is at rest they take their new pictures one at a time. Its canvas grows in steps instead of on every frame, and scrolling past an accordion draws nothing. On a phone-sized page with the processor slowed six times, four toggles went from 84 pictures of the page to 16, all of them after the motion, and from 11 frames later than 34 ms to 1. The motion and the look are unchanged.
- [GlassAccordion](/en/docs/accordion.md) · A tile's glass is drawn on the frame its tile changes. The springs ran on a loop of their own, after the glass had drawn, so the glass showed the height and the corners of the frame before: for a moment it was shorter than its opening tile and taller than its closing one. They now run on the engine's frame, before it draws.

### v2.3.2 — 2026-12-01

Tabs: the glass opens where you press.

**Improved**

- [GlassTabs](/en/docs/tabs.md) · Press and hold another option and glass appears there, under the pointer: it grows out of the press, already clear, while the selected highlight fades. Let go and it settles as the new selection; drag it first and it follows the pointer. A press that is cancelled lets the glass go back into the point it grew from, and the highlight returns. Before, the glass opened over the selected option, away from the press. A quick click still sends the lens travelling, and GlassLens does the same for your own options, in a column too.

### v2.3.1 — 2026-12-01

Accordion opens without a stutter.

**Improved**

- [GlassButton](/en/docs/button.md) · GlassLayer takes `slack` and `except`. `slack` (px) is for glass you move or resize over a still page: its picture of the page is taken that much wider, and the glass reads from it for as long as it stays inside. `except` is a CSS selector of elements left out of what the glass bends, for glass that moves alongside it.

**Fixed**

- [GlassAccordion](/en/docs/accordion.md) · Accordion no longer stutters as it opens and closes. Every tile pictured the whole page behind it again on each frame of the spring, four tiles at a time. Now a tile takes that picture once, a little wider than itself, and reads from it while it moves; it takes another only when it comes to rest or travels past it. The motion and the look are unchanged.

### v2.3.0 — 2026-12-01

Accordion.

**New**

- [GlassAccordion](/en/docs/accordion.md) · Accordion: a block of glass tiles that part to let one open. The tile steps 10 px away from its neighbours and its corners round, with the corners that face it; its height opens on a spring that goes a little past its size, and sinks as far under it when it closes, while the answer clears from a blur. The tiles wear the glass of Dialog's pane. One item or several open, `bounce={false}` for a height that only settles, and `hiddenUntilFound` so find in page can open an answer. The open items, the keyboard, the headings and ARIA come from UI SDK.

**Improved**

- [GlassButton](/en/docs/button.md) · The example on the Button page shows `tint` in five steps, 0, 0.25, 0.5, 0.75 and 1, each over a flat disc of its own. It showed only the two ends.
- [GlassCard](/en/docs/card.md) · A glass whose corners differ keeps each its own. The glass took the top left corner for all four; now `rounded-t-3xl` on a Card, or any radius set corner by corner, is drawn as it is written.
- [GlassCard](/en/docs/card.md) · Card's glass is whiter on a light page: its tint covers 85% in place of 60%, so what is on the card reads over any colour behind it. The dark card keeps its 62% grey, and a `tint` of yours still applies to both.

**Fixed**

- [GlassButton](/en/docs/button.md) · The `tint` of clear glass covers it to its edge when the glass lies on a picture. Over a photo or a coloured block, the rim took what was under the glass for a neighbour and mirrored it over the tint, so only the middle looked tinted. The rim now mirrors what differs from what the glass lies on: a neighbour beside it shows as before, and glass on a plain page has not changed.

## Liquid Glass UI · v2.2

### v2.2.2 — 2026-12-01

Button Group is a toolbar, and Dialog can ask a question.

**Improved**

- [GlassButtonGroup](/en/docs/button-group.md) · Button Group is now a toolbar, on UI SDK. Tab stops in it once, on the item focused last; the arrow keys move between its items (up and down in a vertical group), Home and End go to the ends. Nested groups share that one tab stop. A disabled item stays reachable with the arrow keys and does nothing when pressed, and `disabled` on the group does the same for all of them; `loop={false}` stops the arrow keys from wrapping. The glass has not changed. Button Group now needs `@ui-sdk/core` and `@ui-sdk/react`: the install command adds them.
- [GlassDialog](/en/docs/dialog.md) · Dialog can be an alert dialog. `alert` on `GlassDialog` is for a question that must be answered: a press outside does not close it, focus starts on the first Close part, and screen readers hear an `alertdialog`. `createConfirm()` asks it from code, `if (await ask()) remove()`, and `variant="destructive"` on a Close part paints the answer that deletes red. The pane and its glass are the same.

**Fixed**

- [GlassButtonGroup](/en/docs/button-group.md) · The separator of a horizontal group is drawn again. Its height was a share of a row that has no height of its own, which came to nothing; it is now half an item tall, in each size.

### v2.2.1 — 2026-11-30

A new glass for Card, and one for everything that opens over the page.

**Improved**

- [GlassCard](/en/docs/card.md) · Card has a new default glass, tuned in the lab beside Glisse's (MIT). The tint is lighter: 60% white on a light page and 62% of a dark grey (rgb(40 40 40)) on a dark one, in place of 70% white and black. The frost is 3 px in place of 5, what shows through is 1.5 times as vivid, and the rim's bend stays close to the edge instead of reaching half way in. The 1.3 px white line gives way to a 0.5 px hairline at 8%, black on light glass and white on dark. `tint` and `blur` still set your own, and a `tint` of yours applies to both themes.
- [GlassDialog](/en/docs/dialog.md) · Everything that opens over the page wears one glass, tuned over a page of text: Dialog's pane, the list of a Select, a Dropdown Menu, a Popover, and a Menu with its submenus. A 10 px frost in place of 5 lets the lines behind sit back, so what is on the surface reads; 11% of the sharp page still shows through it. The tint is 60%, white on a light page and black on a dark one, what shows through is 1.5 times as vivid, and the bend stays close to the edge. The line at the edge is 0.3 px: black at 8% on light glass, white at 79% on dark. The controls these surfaces open from keep Button's glass, and `tint`, `blur` and `optics` on `GlassDialogContent` still set your own.
- [GlassSearch](/en/docs/search.md) · Search's rim is a button's: the faint white line it drew just inside its edge, under the rim light, is gone, so the light on its rim is as thin as on a Button. The dark hairline on its very edge stays.
- [GlassCard](/en/docs/card.md) · `GlassOptics` has a third way to bend, `bendMode: 'bezel'`: straight in from the rim, as light bends through a rounded bezel, by Glisse's own formula (github.com/0kzh/glisse, MIT). `bendDepth` is then the bevel's width as a share of half the glass, `refraction` how far it bends, and `zoom` and `rimShine` come with it; a bevel as wide as half the glass makes a lens. No component uses it by default. `optics.dark.tintColor` gives dark glass a tint colour of its own.

### v2.2.0 — 2026-11-30

Dialog.

**New**

- [GlassDialog](/en/docs/dialog.md) · Dialog: a pane of glass that rises over the whole page. The page dims and waits; the pane comes up in the middle of the screen in Card's frosted glass, a little past its size, then settled, and sinks back faster than it came. It comes with a title, a description, a footer and Close parts, forms that close it once they are valid (`method="dialog"`), `inline` to keep it inside a frame, and a controller to open it from a menu item or from code. The inert page, the focus trap, Escape, the outside press and ARIA come from UI SDK.

## Liquid Glass UI · v2.1

### v2.1.2 — 2026-11-28

Search: the field says when its results are closed.

**Fixed**

- [GlassSearch](/en/docs/search.md) · The field told screen readers its results were open at all times (`aria-expanded="true"`), also when it was empty or after Escape had emptied it. It now follows the glass: `true` while the results show, `false` when the field has closed over them.

### v2.1.1 — 2026-11-28

Search: an example with other things to find.

**Improved**

- [GlassSearch](/en/docs/search.md) · The example looks in other content: the people are companions of the Prophet (Bilal ibn Rabah, Muadh ibn Jabal, Musab ibn Umayr, Umar ibn al-Khattab), the apps are Quran, Prayer times and Qibla next to Calendar, Maps and Notes, and the files and actions follow them.

### v2.1.0 — 2026-11-28

Search: one field that looks in several layers.

**New**

- [GlassSearch](/en/docs/search.md) · Search (`GlassSearch`): a search field that looks in several layers at once. Left empty under focus or the pointer, it pulls its end back and lets its layers out as a string of droplets that grow, spread and let go of each other; typed in, they melt back, the best match completes the text and the field grows down into its results, with the layers that answered as chips. A layer can answer later (`search`), and its results join the list when they arrive. Behaviour is UI SDK's Command.

**Improved**

- `GlassLayer` draws a row of droplets: with more than one `data-glass-drop` child they bud off the body's end as a chain, each to the place its own element has (four at most), and tells each element where its droplet is (`--glass-drop-x`, `--glass-drop-size`, `--glass-drop-out`) so its content rides with the glass. `restHeight` shades glass that grows as if it were still the height it has at rest, so its rim, bend and shadow stay the same size. `optics.outlineAlpha` (with `outlineColor` and `outlineWidth`) draws a hairline on the very edge of clear glass, outside the rim line.

## Liquid Glass UI · v2.0

### v2.0.9 — 2026-11-28

A shorter landing page: slide the glass to open the docs.

**Improved**

- The landing page holds one glass now: a Slide to Confirm in the hero, the page's call to action, opens the docs. The components are a line of names under it, each one its page; the live tiles moved to the docs index.

### v2.0.8 — 2026-11-28

The sitemap lists the pages, and only the pages.

**Fixed**

- The sitemap also listed the anchors and filters of the changelog and the Markdown files, which search engines read as copies of the same page. It now holds one address per page.

### v2.0.7 — 2026-11-28

Every page opens at its own address, with no redirect on the way.

**Fixed**

- A page such as /docs/button used to send the browser on to /docs/button/ before it opened. It now opens where it is, so an old onemorethink.dev link arrives in one step instead of two.
- An address that does not exist showed the home page. It now shows the "Page not found" page.

### v2.0.6 — 2026-11-28

Search engines find the site at its new address.

**Improved**

- Every page says which address it lives at when it is shared, and the home page tells search engines the name of the site, the code it documents and who publishes it.

### v2.0.5 — 2026-11-27

The site moved to liquidglass.onemorethink.dev.

**Improved**

- Docs, install commands, the registry and the llms files now use liquidglass.onemorethink.dev. The old onemorethink.dev addresses for the docs, the registry and the llms files redirect to the same page here; onemorethink.dev itself is now the OneMoreThink page.
- The header carries the name as text, "Liquid" light and "Glass" heavy. The drawn logo stays in the footer.

**Removed**

- The brand page is gone; its address redirects to the home page.

### v2.0.4 — 2026-11-25

Card: the rows behind it run edge to edge.

**Improved**

- [GlassCard](/en/docs/card.md) · In the Card example the rows of colour run from one side of the stage to the other, with no padding at the sides, and fade in at both ends through an SVG mask instead of a progressive blur.

### v2.0.3 — 2026-11-25

Card: far less to paint, upload and copy on every frame.

**Improved**

- [GlassCard](/en/docs/card.md) · A Card kept room under its glass for a drop shadow it does not cast (its shadow is CSS): close to half of its canvas was empty, and was still painted, uploaded, shaded and copied on every frame. Glass that casts no shadow now keeps no room for one. The rows that went were all empty.
- [GlassCard](/en/docs/card.md) · Glass frosted all over never reads the page at full size: every reading is a few mip levels up. The page is now painted that much smaller to begin with (a quarter or a sixteenth of the pixels), so there is that much less to paint, upload and build mipmaps from, which counts most on a phone. A 176 px live card on a double-density screen sent 256,000 pixels of the page to the GPU on every frame and now sends 11,000. Against the full picture the glass differs by 3 levels in 255 at most.

### v2.0.2 — 2026-11-25

The engine does less: nothing at rest, and far less for the GPU.

**Improved**

- [GlassCard](/en/docs/card.md) · The frost of a Card is 32 readings of the page for every pixel of the glass, most of what the GPU does for it. On large frosted glass (a canvas of about 0.3 megapixels or more, so mostly on high-density screens) the frost is now worked out first, into a picture a half or a third of the size, and the glass reads it; along the rim it is still worked out in full. Measured on one GPU, that is about a fifth less GPU time on a 0.36 megapixel card and three quarters less on a 1.9 megapixel one. The two pictures differ by 5 levels in 255 at most; smaller cards are drawn exactly as before.
- The engine asks nothing of the GPU for a frame that would come out as the one already on the canvas, sends only the uniforms that changed, and writes a new picture of the page into the texture it has instead of having one allocated each time. The canvases those pictures are painted on are kept per size, no longer resized for every glass in turn.
- [GlassSelect](/en/docs/select.md) · The control of a surface that opens keeps its picture of the page while the page scrolls under it, as a Button does, instead of painting the page again on every frame of a scroll. Reading the page for any glass also leaves out sooner what lies outside it.

**Fixed**

- [GlassMenu](/en/docs/menu.md) · A Menu or a Popover that was shut asked the engine for a new frame on every frame, for as long as it was on the page: the loop never stopped, and the browser went through a whole frame of its own each time with nothing moving. It now says once that it has landed, and the page is still again.
- [GlassBadge](/en/docs/badge.md) · Once its glass has drawn, a Badge hides its plain CSS look, but the marquee in that look kept running unseen. It ran on the main thread, so on every frame of anything else on the page the browser worked out all of the page's layers again: several milliseconds a frame, on every page with a Badge. The hidden marquee now stops; without WebGL2 it runs as before.
- [RangeSlider](/en/docs/slider.md) · Slider, Switch and Checkbox share one WebGL canvas, and it was resized to each control before that control was drawn: with controls of different sizes on screen, every control got a new drawing buffer on every frame, the costliest call on such a page by far. The canvas now only grows, and each control is drawn into a corner of it.
- The site, the README and the introduction said one WebGL2 shader draws every component. Slider, Switch and Checkbox are drawn by a renderer of their own, built on three.js, so the line now reads "React components drawn in WebGL2", and the introduction says which components that renderer draws.

### v2.0.1 — 2026-11-25

Button: an example with every prop side by side.

**Improved**

- [GlassButton](/en/docs/button.md) · The Examples section is back on this page with one example, "Every prop, side by side": one row per prop (`material`, `tint`, `size`, `icon`, `pull`), with clear and tinted buttons of different colours next to each other, close enough to melt into one another when you pull one.

### v2.0.0 — 2026-11-24

Buttons melt into each other as they come near.

**Improved**

- [GlassButton](/en/docs/button.md) · Cohesion: two buttons that come near each other melt into one body, as two drops of liquid do (the fusion of Liquid Glass Studio, MIT). Within reach the sides that face each other lean out, nearer still a bridge forms between them, and it thins and lets go as they part, whatever brings them together: a pull, a swell, the layout. Each glass keeps its own canvas and draws its side of the bridge; across it the two share their bevel, bend, tint and shadow, so the line where they meet does not show. Joined, hold one and part of the light of the press runs on into the other (a little of it by default, `light` in `COHESION`). Pull the round button towards the wide one in the "Hold and drag" example to see it. The engine does it for every button (`COHESION` in `engine.ts`); a card, a menu or a lens never melts.

**Fixed**

- [GlassButton](/en/docs/button.md) · The rim of clear glass mirrors a picture of what lies around it, taken now and then. Taken while a neighbour was still lit by a press (or swollen), it could keep that light on the rim after it had gone, until the pointer came back over the glass. While anything on the page moves or is lit, the glass now keeps the picture it has, and takes a new one at once when all is still.

## Liquid Glass UI · v1.7

### v1.7.4 — 2026-11-24

No magenta line as a Menu opens in Safari.

**Fixed**

- [GlassMenu](/en/docs/menu.md) · Menu: in Safari on iPhone, a thin magenta line could show down the right side of the list for a frame or two as it came into focus. The list comes out of a blur while the glass, still smaller than the list, cuts it to its own shape, and WebKit draws a blur of under about a pixel and a half on a list cut that way with that line. The blur now ends at two device pixels instead of thinning to nothing. A Dropdown Menu with `over` brings its list in the same way, and its blur ends there too.

### v1.7.3 — 2026-11-24

A Menu out of a button group, and no line where the glass leaves its control.

**Improved**

- [GlassMenu](/en/docs/menu.md) · Menu opens out of a button group: `GlassMenuTrigger asChild` puts the trigger on an item of a GlassButtonGroup, and the whole group's glass grows into the menu. The three dots of the Button Group example are now a Menu.
- [GlassMenu](/en/docs/menu.md) · The Menu page and its tile on the landing page now open with the menu button itself: the three dots that grow into a menu with a submenu. The four buttons that open to four sides moved down to "On any side".
- Select, Dropdown Menu, Popover and Menu: on the way out the content fades sooner, ahead of the glass. Popover and an over-the-control Dropdown Menu take it in 0.12 s instead of 0.24 s, Select and Dropdown Menu no longer keep it until the glass is nearly back in: it is gone in 0.07 s, and Menu no longer waits for the glass to shrink: its content is gone in 0.12 s.
- [GlassMenu](/en/docs/menu.md) · Menu: the moment its glass is a button again, the button swells once as under a hover and lets go, as Select, Dropdown Menu and Popover already did.
- Docs: a component changed since the last one was added now says so with an Updated pill beside its name, in the sidebar and on its page.

**Fixed**

- [GlassMenu](/en/docs/menu.md) · Menu, Select, Dropdown Menu and Popover: while the glass was on its way out of its control or back in, a thin dark line could show across it at the edge of the control, and the control's own box could look lighter than the rest. The glass is drawn there by two canvases, the control's and the surface's, that meet at the control's edge: each was cut at the same line, so both were half drawn along it and the page showed through, and the light of the press lit the control's side alone. The control's canvas now reaches a pixel under the surface's, and the surface's takes the same light.

### v1.7.2 — 2026-11-24

Controls that open something: hold, pull, let go.

**Improved**

- Select, Dropdown Menu, Popover and Menu: the control that opens the surface is now held like a button. Press and hold it and it stays shut: it swells, lights up and, dragged, comes after the pointer and stretches as any button does (`PULL` in `engine.ts`). The surface opens when you let go on the control, and its opening starts from wherever the pull has the glass at that moment. Let go away from the control and nothing opens. Before, a mouse press opened a menu or a list at once, so there was nothing to hold. A press on an open control still closes it at once, and touch and the keyboard are as they were. Choosing an item by pressing the control, dragging to the item and letting go is gone.
- The light of a press now follows one rule, kept in the engine. A button is lit by the flash of a press (`GLOW` in `engine.ts`): light comes up where the press lands, stays for a moment even on a quick click, then fades as it spreads; Space and Enter start it at the centre. Button, Action Button and Button Group take it now, as the controls of Select, Dropdown Menu, Popover and Menu do. A surface is lit by the soft light of 1.7.1 alone (`LIGHT`), where the press lands and for as long as it is held: Card, and the list or the menu a control opens. A surface that holds choices also lights up around a choice pressed in it, with a wide, soft light that stays inside the glass: the lists of Select, Dropdown Menu and Popover had it, and a Menu, its submenus and any card with rows take it now, from the engine. On every surface a control opens, the soft light is now measured from the surface itself, so it lands where the press does; before, it was measured from the control and mostly missed. The press that opens a Menu lights its button and fades there, without widening over the menu. A view tells the engine that it is a button (`button: true`); everything else is a surface.
- Pulled glass now draws its own stretch. Before, the whole picture was pulled out of shape with the button: the round ends went oval and what showed through the glass stretched with it. Now the glass stays a pill with round ends, as long and as thin as the pull makes it, and bends what really lies behind it, which stays where it is. A round button becomes a short pill. Button, Action Button, Button Group and the controls of Select, Dropdown Menu, Popover and Menu all do. The label still stretches with the button. A frame of a pull costs what it did (measured: 0.5 to 0.7 ms either way).

### v1.7.1 — 2026-11-24

Glass lights up where it is pressed.

**Improved**

- Glass now lights up from within where it is pressed. Press a control and the light comes up where the press landed and stays there for as long as you hold; Space and Enter light the middle. Let go and it sinks back. The light follows nothing, and a pointer that only rests on the glass lights nothing. The light is white laid over the glass, strongest where the press landed and gone at its radius, and it never leaves the glass. Button, Action Button, Button Group, Badge, Slide to Confirm, Card, Slider, Switch and Checkbox take it, and the Tabs lens while it is held. Select, Dropdown Menu, Popover and Menu take it too, and keep the light of their own on top of it: the press that opens one lights it where it landed. On the first three that light widens with the surface as it opens; on Menu it stays where it is and fades. Its numbers are `LIGHT` in `engine.ts`; `on: false` there turns it off. The light is that of Glass HQ's liquid-glass (MIT).

### v1.7.0 — 2026-11-24

Menu.

**New**

- [GlassMenu](/en/docs/menu.md) · Menu: a menu its button grows into. The button's own glass pours towards where the menu lies (below, above or beside it), the edge that faces the menu ahead of the rest, and runs the same way back to close; a close turned round half way carries on from where it is. It comes with submenus, checkbox and radio items, groups with a label and shortcuts. Keyboard, typeahead, focus, positioning and ARIA come from UI SDK. The motion is that of Glass HQ's liquid-glass (MIT), ported onto the kit's own engine.

**Improved**

- [GlassMenu](/en/docs/menu.md) · `GlassPopup` has a third way out: `useGlassPopup({ opening: 'grow' })` grows a control's glass into the surface it opens, wherever that surface lies. One shape on one spring, drawn by one canvas once the label has gone, and the page behind is read once per opening. Its numbers are `MENU` in `engine.ts`. Select, Dropdown Menu and Popover keep their own motion.

## Liquid Glass UI · v1.6

### v1.6.13 — 2026-11-24

Reflections: softer, stronger, closer to the rim.

**Improved**

- What the rim of clear glass mirrors of its neighbours has been retuned. A neighbour now shows more strongly just inside the rim, as a soft wash of its colour rather than a picture of itself. The wash is shallower (about half as deep) and fades evenly inwards. The rim also looks less far, so a neighbour has to be nearer to show. The values are `MIRROR` in `engine.ts`.

### v1.6.12 — 2026-11-24

Buttons: hold one and pull.

**Improved**

- [GlassButton](/en/docs/button.md) · A new `pull` prop on Button and GlassLayer. A pointer that holds the glass and drags away pulls it after itself: it follows a little way through a rubber band, stretches along the pull and thins across it, and swings back like gel when let go. Small glass (up to 72 px) follows from the point it was pressed at, larger glass once the pointer is past its edge. It is for buttons, and on by default on all of them: Button, Action Button and Button Group (`pull={false}` on Button or GlassLayer keeps one in its place). No other glass is pulled. The engine does it; its numbers are `PULL` in `engine.ts`, and `on: false` there turns it off everywhere. The motion is that of Glass HQ's liquid-glass (MIT), ported onto the kit's engine.

### v1.6.11 — 2026-11-24

Dropdown Menu: icons come back with the label, the list stays inside the glass.

**Improved**

- [GlassDropdownMenu](/en/docs/dropdown-menu.md) · The light of the press that opens a surface spills past its edge as a much fainter glow, on every popup.
- [GlassDropdownMenu](/en/docs/dropdown-menu.md) · With `over`, the content no longer leaves the surface empty and white while it goes back in: it shrinks with the glass and fades over 0.24 s, nearly to the end.

**Fixed**

- [GlassDropdownMenu](/en/docs/dropdown-menu.md) · With `over`, an icon on the control (the three dots of a Button Group, an icon beside a label) now comes back with the letters, out of the same blur and dark, instead of fading in on its own ahead of them.
- [GlassDropdownMenu](/en/docs/dropdown-menu.md) · With `over`, the list no longer has its corners cut off while the surface is still round: it shrinks a little more until it fits inside the glass.

### v1.6.10 — 2026-11-24

Action Button: a whole end after the merge.

**Fixed**

- [GlassActionButton](/en/docs/action-button.md) · With the pointer on the button, its end was cut off in a straight line for a few frames just after the droplet melted in: the swell that greets the merge pushed the droplet, not yet fully in, past the edge of the glass's canvas. The swell now waits until the two are one body, and the canvas makes room whenever the glass swells past it.

### v1.6.9 — 2026-11-24

Action Button: it answers when the action lands.

**Improved**

- [GlassActionButton](/en/docs/action-button.md) · The moment the action succeeds, the glass swells as it does under a hover and a press together. It stays swollen until the new label and the check are in, waits a moment, then settles. The label and the check stretch with it as it swells, a little more in height than in width, and are even again while it waits. GlassLayer has a new `pulse` prop for it: change its value and the glass answers once (`pulseHold` sets how long it stays swollen), and content with `scale: var(--glass-bend, 1)` follows it.
- [GlassActionButton](/en/docs/action-button.md) · The glass also swells once, as it does under the pointer, when the droplet melts in and when it splits off again.
- [GlassActionButton](/en/docs/action-button.md) · Merged, the spinner and the check sit by the label as an icon in a button does: close after the text, with a little less room on their side than on the label's (20 px to 24 px on the large size). The merged button is narrower for it.

**Fixed**

- [GlassActionButton](/en/docs/action-button.md) · As the droplet melts in, the button's end no longer grows taller than the rest for a moment and shrinks back: the bridge now only fills the dip between the droplet and the body.
- [GlassActionButton](/en/docs/action-button.md) · The blur of a label changing letter by letter is no longer cut off in a box around the text: it has room on every side and fades out softly.

### v1.6.8 — 2026-11-23

Popover and Dropdown Menu: a softer close.

**Improved**

- [GlassActionButton](/en/docs/action-button.md) · The label now changes letter by letter as the state changes, each letter coming out of a blur and the dark. A label that is not plain text rises in as one piece, as before.
- [GlassPopover](/en/docs/popover.md) · Closing is no longer the opening played backwards. The content fades first, then the surface slides back into the button and slows as it lands, with no throw and no flash at the end, and the button's label comes back letter by letter. A press on a Close part now lights the surface where it lands, and the light goes into the button with it.
- [GlassPopover](/en/docs/popover.md) · The popover now opens around its button and comes up into place from below. `over="edge"` on `GlassPopoverContent` brings back the opening from the button's edge, and the new `from` prop on `GlassPopover` picks the way: `from="top"` brings back the drop from above.
- [GlassDropdownMenu](/en/docs/dropdown-menu.md) · With `over="center"`, the menu closes the same softer way and the button's label comes back letter by letter. `over="edge"` is new: the menu grows from the button's own edge. The new `from` prop picks whether it comes down from above (the default) or up from below.

**Fixed**

- [GlassDropdownMenu](/en/docs/dropdown-menu.md) · The soft close now ends still: once the surface is back in, the button no longer swells and settles for a moment. It showed most on a small button, such as the three dots of a Button Group. Popover closes the same way.

**Removed**

- The stage that stood in for the Examples sections on the component pages is gone, heading included. The pages now show only what is there.

### v1.6.7 — 2026-11-23

Action Button: no twitch after the merge.

**Fixed**

- [GlassActionButton](/en/docs/action-button.md) · With the pointer still on the button, its end no longer jumps out and back for a moment just after the droplet has melted in.

### v1.6.6 — 2026-11-23

A brand page.

**New**

- The new Brand page (linked in the footer) holds the logo and its symbol as SVG and PNG, the clear space and smallest sizes, the logo on the site's colours, the palette, the type and what not to do with the logo.

### v1.6.5 — 2026-11-23

The site moved to onemorethink.dev.

**Improved**

- Docs, install commands, the registry and the llms files now use onemorethink.dev. The old address redirects to the same page.

### v1.6.4 — 2026-11-23

A new logo.

**Improved**

- The header, the phone menu and the footer now carry the new logo in place of the written name, and the browser tab shows its hand.

### v1.6.3 — 2026-11-23

Dropdown Menu: it can open around its button.

**New**

- [GlassDropdownMenu](/en/docs/dropdown-menu.md) · With `over="center"`, the button or Button Group unfolds into the menu and the menu settles around it, the way Popover opens. The examples now use it. Without the prop, the opening has not changed.

### v1.6.2 — 2026-11-23

Popover: the content and the glass move as one.

**Improved**

- [GlassPopover](/en/docs/popover.md) · The content now follows the width and the height of the glass, so it takes the glass's swing instead of resting inside it while it still moves. It fades up gradually as it comes into focus, and closing is quicker.

### v1.6.1 — 2026-11-23

Select and Dropdown Menu: no square behind the control as it opens.

**Fixed**

- [GlassSelect](/en/docs/select.md) · Opening a Select no longer shows a faint square around its control. While the list swells out, the control's glass and the list's are two canvases that meet along the control's box; they overlapped by a pixel, and by more while the control was still swollen from the hover, so the shadow there was drawn twice. They now meet on one line and draw in the same space.
- [GlassDropdownMenu](/en/docs/dropdown-menu.md) · The same square is gone from Dropdown Menu, and from a Button Group that opens one.

### v1.6.0 — 2026-11-23

Popover.

**New**

- [GlassPopover](/en/docs/popover.md) · Popover: a small surface its button unfolds into, right where the button is. It grows from the button's edge, thrown a little way by its own weight, and settles with the content coming into focus inside. The button, the card and the light are Select's. Positioning, focus, Escape and ARIA come from UI SDK.

**Improved**

- [GlassPopover](/en/docs/popover.md) · `GlassPopup` has a second way out: `useGlassPopup({ opening: 'morph' })` turns any control into the surface it opens, for a menu of your own. Popover is built on it; Select and Dropdown Menu keep their stretch.
- [GlassPopover](/en/docs/popover.md) · Popover answers its own closing: as the surface comes back in, the button swells, lights up and is thrown the other way before it settles. The light reaches the label and the content too.

## Liquid Glass UI · v1.5

### v1.5.12 — 2026-11-23

Action Button: start over without a jump.

**Improved**

- [GlassActionButton](/en/docs/action-button.md) · A new `resetKey` prop returns the button to idle whenever its value changes: the droplet splits off again and the label morphs back, from a success or in the middle of an action (whose result is then dropped). "Start over" in the preview uses it; it used to rebuild the button, which snapped back to its first shape.

### v1.5.11 — 2026-11-23

Slide to Confirm: the check waits for the track, and the thumb greets it.

**Improved**

- [GlassSlideToConfirm](/en/docs/slide-to-confirm.md) · A success now shows only once the track has drawn in around the thumb, however soon `onConfirm` settles: the glass takes its colour and the icon turns into the check then, not while the track is still moving. As the check appears the thumb swells and settles, on the same springs a button swells with under the pointer. On a bare track (`fill={false}`) the landed thumb keeps its clear-glass icon colour until the lens is half frosted over, so the icon never sits dark on dark glass.

### v1.5.10 — 2026-11-23

Slide to Confirm is introduced by the alarm.

**Improved**

- [GlassSlideToConfirm](/en/docs/slide-to-confirm.md) · The alarm (your own clock, a Snooze button and a bare slide whose thumb mirrors it) is now the preview at the top of the page and the component's tile on the home page. The short "Send" track with its fill and pending action moves to the Examples.

**Fixed**

- [GlassSlideToConfirm](/en/docs/slide-to-confirm.md) · The thumb's shadow is no longer cut off at the sides: the glass now has room for all of it, at every size. And after a theme switch the thumb re-reads its colours, so a held thumb no longer shows the old theme's page through it.

**Removed**

- The version pill beside the wordmark in the header. The version still sits in the footer and on the changelog.

### v1.5.9 — 2026-11-23

Slide to Confirm: the mirror is yours to turn on, and the track can go bare.

**Improved**

- [GlassSlideToConfirm](/en/docs/slide-to-confirm.md) · The thumb's rim no longer mirrors the page around the track unless you ask: the new `mirror` prop turns it on, and a colourful neighbour then lights the rim that faces it while the thumb is held, with the icon inside glowing. `fill={false}` leaves the track bare, with no fill behind the thumb. A new example shows both: an alarm with your own clock, a plain orange Snooze button and a bare slide whose thumb mirrors it.
- [GlassSlideToConfirm](/en/docs/slide-to-confirm.md) · The Examples section is back on this page, with the alarm as its one example; the full-width payment and the coloured fills are gone.

**Fixed**

- [GlassSlideToConfirm](/en/docs/slide-to-confirm.md) · When `onConfirm` settles at once, the icon no longer disappears and comes back before the check. The success now starts as the thumb lands, and a custom `icon` swaps straight to the check: it shrinks, blurs and fades while the check comes in the same way reversed.

### v1.5.8 — 2026-11-23

A clear badge mirrors what is around it.

**Improved**

- [GlassBadge](/en/docs/badge.md) · A clear badge (`tint` at 0.6 or below) now mirrors its surroundings on its rim, as clear buttons do; a badge in its own colour looks the same as before. The first example is now a plain outlined card with one orange badge on its corner.

### v1.5.7 — 2026-11-23

Clear glass mirrors what is around it.

**Improved**

- The rim of clear glass now mirrors its surroundings. A neighbour of another colour than the surface the glass sits on shows on the rim that faces it: an orange button above a clear control lights its top edge orange, as a soft crescent that is deepest where the neighbour is nearest and thins out round the sides. Tinted glass, and a lens frosted over at rest (the Tabs lens, the Slide to Confirm thumb), mirror nothing until they turn clear. For this the engine takes a small picture of the page around each clear glass, and only when the glass is measured again: nothing extra runs at rest, on scroll or while the cursor moves. `optics.mirror` scales the reflection; 0 turns it off.
- [GlassButtonGroup](/en/docs/button-group.md) · In the first example Snooze stands apart, in clear glass: it bends the grid behind it, and its rim mirrors the white glass on either side.

**Fixed**

- The blue edge every glass carried on its far side is gone. It was a fixed colour that came from nowhere on the page, and it stood out most on a dark one. That side of the rim light is now plain white; on clear glass it takes the colour of what is around the glass.

### v1.5.6 — 2026-11-23

One frame loop, however often a list opens.

**Fixed**

- Opening and closing a Select, a Dropdown Menu or the menu on a Button Group no longer slows the page down. Each time a list went back into its control, the engine started a second frame loop beside the one already running. On a page where some glass never rests (a Badge), those loops never ended, so every open and close made each frame do more work: interactions grew slower and the fans louder. The engine now keeps to one loop, whatever wakes it.

### v1.5.5 — 2026-11-23

One card on a phone.

**Fixed**

- [GlassCard](/en/docs/card.md) · The first example shows one card where two do not fit side by side, centred on the two rows of colour. On a phone the cards used to stack, and the rows ran through the gap between them.

### v1.5.4 — 2026-11-23

A choice lights its own spot.

**Improved**

- [GlassSelect](/en/docs/select.md) · Choosing an option lights the glass around that option only, and the light leaves with the list: a list on its way back into the button is no longer lit whole. Pressing the button to close the list lights the button alone. Dropdown Menu gets the same.

### v1.5.3 — 2026-11-23

A press lets light into the glass.

**Improved**

- [GlassSelect](/en/docs/select.md) · Pressing the button lets light into the glass where the press lands. The light paints nothing: it brightens the glass's own colour; it lights the glass around that spot evenly, the near end of the list included, stays inside the button but spills a little past the edge of the open list, spreads and fades. Opened from the keyboard, it starts at the button's centre. The press that opens the list carries its light into it: the light grows with the list until it covers it whole, then fades. Presses that land before the last light has faded add up, so it grows brighter the more you press. Choosing an option lights the list where it lands, more softly. Dropdown Menu does the same. The list is now one surface from start to finish: it leaves the button already wearing the card's glass and the card's shadow, instead of the button's glass turning into a card once the neck lets go.
- [GlassSelect](/en/docs/select.md) · The list closes faster, and the bridge between the button and the list is thinner. Dropdown Menu gets the same.

### v1.5.2 — 2026-11-22

Lighter on every frame.

**Improved**

- Scrolling costs far less. A clear glass that scrolls with the page keeps its picture of what lies behind it instead of reading the page again on every frame; it reads it again when a sticky or fixed element reaches it. If a script moves what lies behind as the page scrolls (parallax), `live` on Card or GlassLayer keeps the glass in step.
- Less work per frame for every component, with the same picture: a frame that would come out exactly as the one on screen is not drawn, a cursor moving far from a glass no longer redraws it, pixels outside the glass leave the shader early, an empty front layer is no longer uploaded, a hover or a state change no longer uploads a picture that came out the same, and colours are resolved once.

**Fixed**

- [GlassSelect](/en/docs/select.md) · Opening no longer stutters. The page behind the glass is uploaded once per opening instead of on every frame, the popup measures the page once per frame instead of after each of its own style writes, and it no longer reads its colours and sizes again while the list comes in. The drawing loop also stops once the motion has died out, where it used to run for seconds after. Closing is lighter too: it uploaded the page some twenty times as the button settled, and now does so once, when the motion ends. Dropdown Menu gets the same.
- Slider, Switch and Checkbox now rest. Their drawing loop used to run on every frame for as long as the page was open, and three.js's own frame loop with it; both now stop when nothing moves and start again on a press, a key, a theme change or a cursor that changes their light. A cursor moving far from a control no longer redraws it.

### v1.5.1 — 2026-11-22

Behaviour from UI SDK.

**Improved**

- Button, Tabs, Slider, Switch and Checkbox now take their behaviour (keyboard, focus, forms, ARIA) from UI SDK, as Select and Dropdown Menu do. They look and move as before, but now need `@ui-sdk/core` and `@ui-sdk/react`; the install command adds them.
- [GlassButton](/en/docs/button.md) · Return a Promise from `onClick` and the button stays pending until it settles: no second press, and screen readers are told.
- Tabs, Slider, Switch and Checkbox take a `name` and submit with the form around them.

### v1.5.0 — 2026-11-22

Button Group and Dropdown Menu.

**New**

- [GlassDropdownMenu](/en/docs/dropdown-menu.md) · Dropdown Menu: a list of actions that swells out of its button as one body of glass, with Select's stretch. Wrap a Button Group in it and the list pours out of the whole group, in its colour. Keyboard, focus and ARIA come from UI SDK.
- [GlassButtonGroup](/en/docs/button-group.md) · Button Group: related actions share one body of glass, side by side or stacked, with separators and text; nest groups to set some apart. It wears Button's glass, tinted white unless you colour it, in three sizes.

**Improved**

- [GlassSelect](/en/docs/select.md) · The button now swells under the pointer and grows when pressed, as Button does. The neck thins more slowly before it snaps, and the snap no longer throws the button or the list out of place. The bridge no longer raises a ridge on the far edge of a small control, and small controls get a tighter bridge of their own. The label sways with the glass, and once the list is back inside, the button swells as if hovered and lets go.

**Fixed**

- Less work per frame. Moving the mouse no longer re-uploads every visible glass's textures on each frame: only the light is shaded again. A `live` Card reads the page behind it about 60 times a second instead of on every frame of a 120 Hz display, and skips the upload when the picture is the same. The look is unchanged.

## Liquid Glass UI · v1.4

### v1.4.2 — 2026-11-22

Slide to Confirm gets a short, chunky size.

**Improved**

- [GlassSlideToConfirm](/en/docs/slide-to-confirm.md) · New `xl` size: a 96 px track with an 88 px thumb, made for narrow widths.

### v1.4.1 — 2026-11-22

Select wears Button and Card glass.

**Improved**

- [GlassSelect](/en/docs/select.md) · The button now has Button's glass. The open list has Card's frost with no light of its own, a thin line at the edge and a soft shadow beneath. The stretch between them stays. GlassPopup gets the same look.

### v1.4.0 — 2026-11-22

Select: a list that stretches out of its button.

**New**

- [GlassSelect](/en/docs/select.md) · Select: the list swells out of the whole button as one body of glass, a neck stretches between them and snaps, and closing plays the same motion backwards. Keyboard, focus and ARIA come from UI SDK.
- [GlassSelect](/en/docs/select.md) · GlassPopup, the building block behind it: put the same stretch on your own menu or popover.

## Liquid Glass UI · v1.3

### v1.3.12 — 2026-11-22

Examples are held back.

**Removed**

- The Examples sections on the component pages are held back for now; a quiet stage with a fine grid stands in their place.

### v1.3.11 — 2026-11-22

The wordmark reads LiquidGlass Interfaces.

**Improved**

- The header and footer wordmark gains "Interfaces", set light like "Liquid".

### v1.3.10 — 2026-11-19

Dark text on a light badge.

**Fixed**

- [GlassBadge](/en/docs/badge.md) · A `text-*` class on the badge now always wins over its built-in white. Dark text on a light badge stayed white before: the Live badge in the examples was white on white.

### v1.3.9 — 2026-11-19

Shorter URLs, without the glass- prefix.

**Improved**

- Component pages and registry items lose the `glass-` prefix: `/docs/button`, `/r/button.json`. The old addresses redirect.
- [GlassTabs](/en/docs/tabs.md) · The icons example uses the plain lens, with no colour of its own.

### v1.3.8 — 2026-11-19

Your colour on Slider, Switch and Checkbox.

**Improved**

- [RangeSlider](/en/docs/slider.md) · A `color` prop for the filled part of the track. The examples are now the slider in a few colours, nothing else.
- [Switch](/en/docs/switch.md) · A `color` prop for the track while on. The examples are now the switch in a few colours, nothing else.
- [Checkbox](/en/docs/checkbox.md) · A `color` prop for the box while checked. The examples are now the checkbox in a few colours, nothing else.

### v1.3.7 — 2026-11-19

Badges in more colours.

**Improved**

- [GlassBadge](/en/docs/badge.md) · Three more examples: a palette of six colours, a rose sale badge on a product and an orange badge on a dock item.

### v1.3.6 — 2026-11-19

Glass sees hairlines.

**Improved**

- [GlassButton](/en/docs/button.md) · The Play example is fully clear (`tint={0}`): only the bent grid shows through.

**Fixed**

- Clear glass now bends 1 px lines behind it (dividers, grid lines). They were left out of the picture, so the glass looked filled over a fine grid.

### v1.3.5 — 2026-11-19

One light for every glass.

**Improved**

- The rim light leans towards the cursor on Tabs, Badge, Slider, Switch and Checkbox too, as it does on Button. Card stays unlit.

### v1.3.4 — 2026-11-19

Widgets made of Card.

**Improved**

- [GlassCard](/en/docs/card.md) · A new example in place of the notification: an activity ring, a battery list and a now-playing card over a still wallpaper of plain CSS. It scales down to fit a phone.

### v1.3.3 — 2026-11-19

More examples, and news that only means new components.

**Improved**

- No gradients in the examples any more. Backdrops are flat colour and plain DOM: discs under the scrim, ruled lines behind the square corners, a grid drawn cell by cell on the Button page, solid tiles and bands behind the badges, and a stepped edge blur on the Card rows.
- [GlassBadge](/en/docs/badge.md) · Three examples: your own colours, clearer glass over a colourful backdrop (`tint`, `speed`, a wider badge), and a badge inline next to a label.
- [RangeSlider](/en/docs/slider.md) · Examples for the four sizes, a range of its own with `min`, `max` and `step`, icons, and clear glass at rest.
- [Switch](/en/docs/switch.md) · Examples: a settings list with a disabled switch, the three sizes and the label on either side.
- [Checkbox](/en/docs/checkbox.md) · Examples: a list of choices with descriptions, both shapes in three sizes and a disabled box.
- Versions have two levels. A version (v1.3) is announced when it adds a component; the fixes and refinements after it are its patch releases (v1.3.1, v1.3.2…), folded under it in the changelog. The site shows the version, the New pill marks only the components of the latest one, and the Updated pill is gone.

### v1.3.2 — 2026-11-19

Numbers roll to their new value.

**Improved**

- [GlassTabs](/en/docs/tabs.md) · In the Tabs examples the figure above the control rolls to its new value with NumberFlow instead of swapping. The examples now import `@number-flow/react`; the component itself still needs no package.
- The counts in the changelog filters animate as the filters change.

### v1.3.1 — 2026-11-19

Bigger, clearer examples.

**Improved**

- The examples for Button, Action Button, Tabs, Badge, Slide to Confirm and Card show the component at a larger size in a scene of its own, with no boxed card around it. What sits behind the clear glass is plain CSS and text: no pictures, no SVG.

### v1.3.0 — 2026-11-19

Slider, Switch and Checkbox are back.

**New**

- [RangeSlider](/en/docs/slider.md) · The range slider of the first previews: a glass pill that opens into a wide lens while held.
- [Switch](/en/docs/switch.md) · The switch of the first previews: its knob swells into clear glass as it crosses the track.
- [Checkbox](/en/docs/checkbox.md) · The checkbox of the first previews: always under a cap of clear glass.

## Liquid Glass UI · v1.2

### v1.2.2 — 2026-11-19

A softer, deeper shadow under Card.

**Improved**

- [GlassCard](/en/docs/card.md) · In the example, the rows of colour blur progressively as they reach either end, and the shadow is no longer cut off.
- Page titles, landing headings and the wordmark are set in Cal Sans.

**Fixed**

- [GlassCard](/en/docs/card.md) · Card's drop shadow is two soft layers (16.5 px and 26.4 px down, 8% black each), the same at every card size.

**Removed**

- The number and verb tags ("01 · Press") on the component tiles, the docs pages and the header menu.

### v1.2.1 — 2026-11-19

Flat resting pill for Tabs.

**Fixed**

- [GlassTabs](/en/docs/tabs.md) · The resting pill has no shadow, like a plain shadcn tab; the examples are back to their first versions.

### v1.2.0 — 2026-11-19

Card brings back its radial rim.

**Improved**

- [GlassCard](/en/docs/card.md) · Card's glass is the first card's again: the rim pulls what is behind towards the centre, deep and wide, and a 5 px frost blurs the bent picture, under a 70% tint (white on a light page, black on a dark one) and a 1.3 px white line. It is drawn by the WebGL glass, so it now looks the same in Safari, Firefox and on phones. Your `tint`, `blur` and `optics` still override it.

## Liquid Glass UI · v1.1

### v1.1.4 — 2026-11-19

A glass thumb for Slide to Confirm.

**Improved**

- [GlassSlideToConfirm](/en/docs/slide-to-confirm.md) · The thumb is drawn by the same glass as Button in every state, not only while it moves: frosted white glass with the chevron at rest and with the spinner while pending, and glass in the fill's colour with the check once it succeeds. Without WebGL2 or with reduced motion it stays a flat white disc.

### v1.1.3 — 2026-11-18

A new look for Card.

**New**

- [GlassCard](/en/docs/card.md) · GlassOptics: `dark` gives dark glass its own tint and rim line.

**Improved**

- [GlassCard](/en/docs/card.md) · Card has a new default glass: a lighter 3.5 px frost with more vivid colour, a 68% white tint on light pages and 79% black on dark ones, a hairline of white at the rim, and a tighter bend with a slight colour split. The face carries no light or shadow. Your `tint`, `blur` and `optics` still override it.

### v1.1.2 — 2026-11-18

Shorter names in the docs, and a site built on shadcn/ui that works with a keyboard, a screen reader and a phone.

**Improved**

- The docs say Button, Action Button, Tabs, Badge, Slide to Confirm and Card. The site is Liquid Glass already; the prefix stays in the code (`GlassButton`).
- The site chrome is shadcn/ui in the site's own look: the header menus, the phone menu, the Preview / Code and package-manager tabs, the release filters and the props tables.

**Fixed**

- Keyboard: Tab from an open header menu goes into it, the tabs answer the arrow keys, and the phone menu keeps focus inside and gives it back when it closes.
- Screen readers: only the page you are on is announced as current, landmarks on Turkish pages have Turkish names, and copying says "Copied".
- Small grey text, release labels and code comments reach 4.5:1 contrast in both themes.
- Phones: the install command wraps instead of hiding its end, the release filters move to a second row, and the component picker no longer zooms the page on iOS.
- With reduced motion, arrows no longer slide and chevrons flip without turning.

### v1.1.1 — 2026-11-18

The tabs lens takes the corners of your options.

**Fixed**

- [GlassTabs](/en/docs/tabs.md) · GlassLens takes its corners from the highlight: rectangular options (`rounded-lg`) get a rounded-rectangle lens instead of a pill, its corners grow as it swells, and between options of different sizes they travel with the size. GlassTabs keeps its pill.

### v1.1.0 — 2026-11-18

GlassCard is back, a 64 px glass button, and a quieter site.

**New**

- [GlassCard](/en/docs/card.md) · GlassCard: a card of frosted glass that holds your content. As on the 0.x card, its face blurs (`blur`, 5 px) and tints (`tint`, 60%) what is behind, its rim bends it, and it stays still under the pointer. Rebuilt on the shared engine, so it works in every browser with WebGL2.

**Improved**

- [GlassCard](/en/docs/card.md) · GlassLayer: `blur` frosts what clear glass shows, and `swell={false}` keeps the glass still under the pointer. GlassCard uses both; every other glass looks as before.
- [GlassButton](/en/docs/button.md) · `size="xl"`: a 64 px glass button for the one action a page is about.
- [GlassButton](/en/docs/button.md) · The clear-glass example is a larger button on a quiet grid and nothing else: the lines bending at its rim are what you see first.
- [GlassButton](/en/docs/button.md) · The square-corners example sits on fine diagonal lines instead of a blue grid, so the Press demo keeps the site’s only grid.
- The home page is quiet again: neutral stages, no light effects, and colour only inside the demos, where the glass bends it.
- The language switch moved to the footer, so the header keeps only what gets you around.
- Release notes: filters show how many changes each kind has, and a pill in the sidebar now means something (New for this minor line, Updated for the latest release).

**Fixed**

- On phones the menu opened as a thin strip under the bar; it fills the screen again. The "What's new" row on component pages fits phones, and at tablet widths the version badge no longer sits under the menu.
- Versions and dates in the release notes are easier to read.

## Liquid Glass UI · v1.0

### v1.0.1 — 2026-11-18

A centred arrow in the action droplet.

**Fixed**

- [GlassActionButton](/en/docs/action-button.md) · The arrow sits optically centred in the droplet.

### v1.0.0 — 2026-11-18

Five components, one verb each, drawn by one zero-dependency WebGL2 engine.

**New**

- [GlassButton](/en/docs/button.md) · A clear or tinted glass button that swells under the pointer.
- [GlassActionButton](/en/docs/action-button.md) · An async action whose arrow droplet melts into the body when pressed.
- [GlassTabs](/en/docs/tabs.md) · The selection travels between options as a lens (GlassLens included).
- [GlassBadge](/en/docs/badge.md) · A badge whose text flows through the glass.
- [GlassSlideToConfirm](/en/docs/slide-to-confirm.md) · Drag a glass thumb to the end to run one deliberate action.
- [Installation](/en/docs/installation.md) · A shadcn registry: one command copies the exact files into components/liquid-glass/.
- [AI integration](/en/docs/ai.md) · llms.txt, Markdown for every page and an agent skill, generated from the same docs.
- Bilingual documentation (English and Turkish) with release notes.

**Improved**

- The engine is shared: one WebGL2 context draws every glass surface and sleeps when nothing moves.

**Removed**

- GlassCard, the slider and the form controls of the 0.x previews. The kit is now five components.

## Liquid Glass UI · v0.3

### v0.3.0 — 2026-11-01

Browser support notes and a lighter GlassCard on phones.

**Improved**

- GlassCard renders fewer frames on mobile and documents which browsers get the glass.

## Liquid Glass UI · v0.2

### v0.2.3 — 2026-10-30

Live weather and calendar cards.

**New**

- Weather and GitHub calendar examples behind the glass card.

**Improved**

- Card shadow and a fixed tint per theme.

### v0.2.2 — 2026-10-30

Glass cards rest by default.

**Improved**

- Cards are static until hovered; only the colour pills behind them loop.

### v0.2.1 — 2026-10-30

Rim light follows the cursor.

**Improved**

- The card rim lights up toward the pointer.

**Fixed**

- Removed the blue bounce from the rim light.

### v0.2.0 — 2026-10-30

Glass that refracts the live page.

**New**

- GlassCard with live DOM refraction: the page behind is painted into the lens.

## Liquid Glass UI · v0.1

### v0.1.0 — 2026-10-30

First preview.

**New**

- A liquid glass slider and a set of glass form controls.
- Hosting on Cloudflare Pages.
