[Swan UI](README.en.md)　/　[简体中文](CONTRIBUTING.md) · **English**

# Contribute to Swan UI

Start with something that got in your way while using the site. We welcome improvements to the homepage, gallery, search, community, creator dashboard, admin panel, APIs, copy, translations, examples, and developer tools.

## Choose a starting point

- **Small fixes** can go straight to a pull request (PR). For a typo, broken link, translation correction, or minor layout fix, edit the relevant file and describe how to check the result. **Improve this page** in the site footer takes you to the source.
- **New features and changes across pages** start with a [site or content proposal](https://github.com/ithtelab/swan-ui/issues/new?template=site.yml). Include the page, intended audience, steps to reproduce the problem, expected result, and scope. Explain compatibility and rollback plans for changes to APIs, databases, paid access, or moderation.
- **Bug reports** go through the [bug template](https://github.com/ithtelab/swan-ui/issues/new?template=bug.yml). Use the site’s private feedback channel for personal information. Keep account details, raw logs, and secrets out of public issues.
- **New components** need a proposal. Read the [design and acceptance criteria](docs/design.en.md), fill out the [component proposal](https://github.com/ithtelab/swan-ui/issues/new?template=component.yml), and link the open issue in your PR. Changes to existing components can skip this step.
- **Content contributions** can stand on their own. Follow the [content guide](docs/content.en.md) to edit page source, docs, or translations. To recommend an external project, submit one public source record with the author, a description in your own words, and the original URL.

## Check for duplicates and coordinate work

Search [open issues](https://github.com/ithtelab/swan-ui/issues?q=is%3Aissue+is%3Aopen) and [open PRs](https://github.com/ithtelab/swan-ui/pulls), then search the public catalog locally. Search and metadata checks only need Node.js 24.16 or a later 24.x release. No account is required.

```sh
node tools/community.mjs find "登录"
node tools/community.mjs find "slider"
node tools/community.mjs find "https://www.w3.org/WAI/ARIA/apg/patterns/slider/"
node tools/community.mjs check
```

| What you found | Suggested next step |
| --- | --- |
| Only the layout, colors, size, or wording differs | Add usage notes, options, or a variant to the existing implementation |
| An interaction is missing a state for the same user task | Improve the existing page and tests, preserving the URL, component ID, and existing API |
| Several tracking links point to one resource | Correct the existing record and keep one public source URL |
| Someone is already working on it | Offer to help with mobile layout, translation, test cases, or verification on the original issue |
| The interaction model or user goal is different | Propose a new approach and describe the closest match, the gap, and specific acceptance criteria |

**To claim an issue**, comment on one labeled `ready`. Describe your scope and first step. Once a maintainer confirms, they replace `ready` with `claimed` and assign the issue. If GitHub cannot assign you, the maintainer’s public confirmation counts. You can open a draft PR early.

After seven days without progress, a maintainer will check in. If you step aside or another three days pass without a reply, they will reopen the task for others and preserve the discussion and work so far.

## Develop and submit a change

1. [Fork the repository](https://github.com/ithtelab/swan-ui/fork), clone your fork, and follow the [local development guide](docs/develop.en.md) to install the locked dependencies and start the demo. Use pnpm for the frontend in `liquid-glass` and npm for the backend in `prototype`.
2. Branch from the latest `main`. Keep each PR focused on one user problem and leave unrelated formatting, dependency updates, and pages out.
3. Public pages support Chinese, English, Japanese, Korean, and Turkish. A translation correction can touch just the affected language. Provide all five translations for new interface text. The admin panel uses Chinese. Follow the site’s theme, control, focus, and scrollbar conventions. Use the [upstream update guide](deploy/上游更新.md) when working on the glass engine.
4. Check interaction changes at 320, 390, 768, and 1440 pixels wide. Try light and dark themes, keyboard, touch, reduced motion, load failures, and empty results. Include before-and-after screenshots using sample data. For text-only edits, the path and a before-and-after comparison are enough.
5. Stage only the relevant files with `git add`. Run the applicable checks below and say what remains untested. Open a PR from your fork against `ithtelab/swan-ui:main`. A maintainer reviews it before merging. We prefer Simplified Chinese for commit messages and PR descriptions. English is welcome, and maintainers will prepare a Chinese summary at merge time.

In the [PR description](.github/pull_request_template.md), use `Closes #123` to close an issue on merge or `Refs #123` to keep it open. Replace the example number with the actual issue number. Each new component needs an open issue in this repository. The proposal’s `slug` should match the component directory name. The coordination check examines at most the first 12 distinct issue references. For multiple new components, open separate PRs or link a proposal with a matching `slug` for each.

### Run checks from the repository root

```sh
node tools/repo-check.mjs
node tools/community.mjs check
node tools/community.mjs compile
node --test tools/*.test.mjs
pnpm --dir liquid-glass build
pnpm --dir liquid-glass exec tsc --noEmit
pnpm --dir liquid-glass exec tsc --noEmit -p ../tools/components.tsconfig.json
node liquid-glass/scripts/file-build.mjs
npm --prefix prototype test
```

`repo-check` checks the Git index, including relative links in the handbooks. Review the staged content yourself with `git diff --cached`. Keep environment files, runtime databases, personal data, private screenshots, unlicensed assets, and build artifacts out of the PR.

## Contribute a component

Follow the [step scrubber’s directory structure](components/step-scrubber). Choose a unique lowercase, hyphenated English directory name. Include `README.md`, `component.json`, and `src/` at the top level. An English guide in `README.en.md` is optional. Start with the [sample manifest](components/step-scrubber/component.json), select a [category key](liquid-glass/src/site/collection/classify.ts), and use a public author credit. Review the [MIT license](components/LICENSE) and [design guidelines](docs/design.en.md).

```sh
node tools/community.mjs preview step-scrubber
```

Open the generated `build/step-scrubber.html` or import `build/step-scrubber.swan.json` into the workspace. The workspace compiler runs the preview in a sandboxed iframe. Review unfamiliar code first. Commit only the source files.

Repository examples and public gallery listings receive separate reviews. To request a listing, say so in your PR and include titles in all five languages, a preview, attribution, search terms, and related components. See [community.ts](liquid-glass/src/site/collection/community.ts), [community-preview.tsx](liquid-glass/src/site/collection/community-preview.tsx), and the [AI catalog](prototype/src/ai-catalog.mjs). Site integration requires compatibility, licensing, and review checks. Submissions do not run on the site automatically.

## Review and merge

- **Automated checks** in the [workflow](.github/workflows/contributions.yml) cover files, component and source metadata, compilation, types, upstream consistency, builds, and tests. The [catalog tool](tools/community.mjs) rejects duplicate normalized identifiers, names, titles, or canonical source URLs. It also rejects matching component entry code after normalizing line endings and trimming outer whitespace. Similar results are flagged for human review. The tool works locally without fetching submitted URLs or reading private site data.
- **Overlapping PRs** are compared by the [coordination check](tools/pull-request.mjs) against up to 12 of the oldest other open PRs. If two PRs add the same `components/<slug>/` directory or the same `content/sources/*.json` path, the newer PR fails the check and the older one receives a warning. Other overlapping file edits only generate warnings. Coordinate with the other contributor and keep one addition. Check for equivalent requests, branches outside the comparison, and different URLs for the same project yourself.
- **Who reviews PRs?** [ithtelab](https://github.com/ithtelab) is the [site maintainer](.github/CODEOWNERS). The maintainer uses Codex to inspect changes, verify sources and licensing, run tests, resolve conflicts and integrate PRs. Reviews and merges use the maintainer’s GitHub account. Push revisions to the same PR for another review.
- **Merge policy**　Contributor PRs need maintainer approval, passing checks and resolved discussions. The maintainer’s own changes must also pass the checks. Changes to licensing, real payments, user data handling or production deployment require a separate decision by the site owner. Merging does not deploy the site.
- **Permissions** are described in the [repository license](LICENSE) and [third-party notices](THIRD_PARTY_NOTICES.md). You retain your copyright. Submit original components under MIT. Contributions to licensed directories follow the applicable license. For other work, you allow Swan UI to use, modify, host, and distribute it as part of the project and its public repository. Include attribution and evidence of redistribution rights for third-party material.

Design feedback is welcome on its own. Share the page path and the result you expected. You can do this without writing code or getting admin access.
