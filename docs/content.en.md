[Swan UI](../README.en.md)　/　[简体中文](content.md) · **English**

# Edit Swan UI content

For copy, translations, design notes and [external links](#suggest-an-external-link), follow the [contribution guide](../CONTRIBUTING.en.md). Check for duplicates. If there’s no match, open an issue with the scope and acceptance criteria. Comment with only `/claim` or `认领` on the open issue for automatic assignment. Start work as soon as you see your name under **Assignees**.

## Find the source file

Paths starting with `routes/`, `site/` and `docs/` below are relative to [liquid-glass/src](../liquid-glass/src/). The public routes in the table default to Simplified Chinese. Add `/en`, `/ko`, `/ja` or `/tr` for another language. The admin route `/admin` has no language prefix.

| Page | Where to edit |
| --- | --- |
| Home `/` | Change the `subtitle` or two-line `title` in `site/home-copy.ts`. The layout lives in `routes/{-$locale}/index.tsx`. For navigation, see `site/header.tsx` and `site/ui.ts`. |
| Docs `/docs/select` and releases `/changelog` | `docs/content.ts` defines the articles, examples and release notes. Find translations in `docs/zh/`, `docs/ko/` and `docs/ja/`. |
| Components `/components` | `site/collection/catalog.ts` brings the entries together. Edit descriptions, credits and sources for existing community examples in `site/collection/community.ts`. The preview and source imports live in `site/collection/community-preview.tsx`. |
| Inspiration `/inspiration/login` | Find `login` in `site/collection/scenes.ts` and edit `steps` in the order users take them. Check the illustrations in `site/collection/scene-preview.tsx` and the components listed in `related`. |
| Websites `/sites` | Edit the cards in `site/collection/showcase/manifest.ts`. The `projectHtml` function in `site/collection/showcase/source.ts` loads each example by ID. Guides and related examples live in `site/collection/site-series.ts`. |
| Community `/community` and admin `/admin` | Edit the community page in `site/space/community.tsx` and shared labels in `site/space/words.ts`. For editorial tools, see `site/ops/curation.tsx` and `site/ops/features.tsx`. |

For a new component, follow the [design guidelines](design.en.md) and include `component.json` in `components/<slug>/` at the repository root. Keep existing slugs and IDs stable so saved links and bookmarks continue to work.

## Edit a document or translation

Take the Select page. For a correction to the Chinese wording, replace the matching string in the `select` array in `docs/zh/controls.ts`. To add a usage paragraph, first add English and Turkish text to the `select` entry in `docs/content.ts`. Insert the Chinese, Korean and Japanese translations in the same position in each language’s `controls.ts`. The loader in `docs/translations.ts` checks counts and rejects empty strings. Read the result in context to catch lines that changed places.

Readers copy the demo source from `docs/demos/glass-select-basic.tsx`. To edit the translated label for “Standard”, look up `Standard` in `docs/example-labels.ts`. Its translations appear in Chinese, Korean and Japanese order. Preserve the option’s `value`, prop names and commands. Try selecting a delivery option on `/en/docs/select` and `/docs/select` to check that the example matches the instructions.

## Update a print in the demo shop

Open `/en/sites?project=site-atelier` and find “Tide Line No. 1” in `site/collection/showcase/folio.ts`. Edit `text.en.prints[0].note` to change the description. If you reorder the prints, keep the `prints` array in every language aligned with the illustrations in `artSvg`.

With the current prices, choose “Tide Line No. 1”, A3 and Matte black. One print costs ¥780 (460 + 140 + 180). Two in the bag should total ¥1,560. Try removing an item and clearing the bag. Press Esc and check that focus returns to the button that opened the bag. Keep the demo notice visible. The downloaded HTML should work offline without external scripts, real orders or charges. The separate membership and order demo lives in `prototype/src/demo-commerce.mjs` at the repository root.

## Suggest an external link

From the repository root, run `node tools/community.mjs find "keyword or URL"`. Once assigned, update the existing record or add one `content/sources/<slug>.json` per link. See the [slider proposal](../content/sources/wai-slider-pattern.json) for a real entry. The sample `print-size-guide.json` below is fictional. Replace its details with information you have verified.

```json
{
  "slug": "print-size-guide",
  "title": "Choosing a print size",
  "url": "https://example.org/print-size-guide",
  "author": "Example Studio",
  "kind": "article",
  "summary": "Compare A5, A3 and A2 prints in the same room to see how much wall space each framed print takes up.",
  "tags": ["prints", "size guide", "product preview"],
  "license": "link-only",
  "checked": "2026-12-16"
}
```

- Use exactly these nine fields. The `slug` must match the filename without `.json` and fit within 60 characters. Start with a lowercase letter. Use lowercase English letters and digits, with single hyphens between words.
- Choose `site`, `component`, `article` or `tool` for `kind`. Credit the original author and use the public HTTPS URL without tracking parameters. Set `checked` to the date you last opened and verified the resource, in `YYYY-MM-DD` format.
- Allow 2–72 characters for the title and 1–80 for the author. In 12–260 characters, describe one thing readers can do or learn, in your own words. Mention any sign-in or payment requirement. Choose 2–12 distinct tags people might search for, up to 40 characters each.
- Keep `license` set to `link-only`. Leave out third-party screenshots, code, fonts and full translations. For a separate contribution of code or assets you have permission to redistribute, document the source, credits and license, and keep the original copyright notices.

## What happens after a merge

**Merging a link proposal adds a record to the repository. It never fetches, bundles or automatically publishes the external work.** To suggest a feature, include the public links, why they belong together and a suggested order in your PR. Site editors can add candidates in the admin interface, submit them for review and schedule a feature.

The server handles curation in `prototype/src/curation.mjs` and scheduling in `prototype/src/editorial.mjs`. The homepage calls `/api/discover` through `site/space/discovery.ts`. Each deployment maintains its own submissions, picks and schedules. You can contribute without accessing or changing a private database. Keep databases, admin exports, account details and secrets out of your PR.

## Check your changes

Run the relevant checks from the repository root. Node.js 24 is enough to search and validate links. See [local development](develop.en.md) for setup and [contributing](../CONTRIBUTING.en.md) for the PR process.

| Change | Checks |
| --- | --- |
| Link or component proposal | `node tools/community.mjs check` |
| Pages, documentation or translations | `pnpm --dir liquid-glass build` and `pnpm --dir liquid-glass exec tsc --noEmit` |
| Full-page examples or the demo shop | Also run `node --test prototype/tests/showcase.test.mjs` |

Run `node tools/dev.mjs` to preview the site. Check line wrapping, keyboard controls, link destinations and the languages you changed at mobile and desktop widths. Link an open issue in this repository assigned to you in your PR. Include the page path, reason for the edit, test results and anything still untested. For visual changes, share before-and-after screenshots using sample data.
