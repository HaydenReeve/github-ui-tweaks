<p align="center">
  <img src="./assets/readme/hero.svg" width="100%" alt="GitHub UI Tweaks and three features, set as headings the extension indents and colours by level.">
</p>

# GitHub UI Tweaks

This browser extension makes GitHub read like a document. It indents and colours markdown by heading level, centres a pull request's main column, and groups a repository's pull request list by author and stack.

<p align="center">
  <img src="./assets/readme/pr-list.png" width="100%" alt="A pull request list grouped into author cards and a stack card, with type chips, status chips, and thread counters.">
</p>

<p align="center">
  <img src="./assets/readme/headings.png" width="75%" alt="A repository README with each heading in its level's colour and its content indented by level.">
</p>

## What It Changes

Each change follows GitHub's light and dark themes.

- **Headings.** Rendered markdown, such as pull request, issue, and comment bodies, indents by heading level. Content under an Hn steps in (n − 1) × 20px. Each heading from H2 down stands one step left of its content, and H1 stays flush. Each heading colour is a GitHub theme colour blended half and half with GitHub's text colour. From the top heading in each body down, they run blue, purple, pink, orange, yellow, then green.
- **Pull request pages.** The main column of a pull request's Overview tab centres on the page, with the sidebar to its right. Narrow windows keep GitHub's layout.
- **Pull request lists.** A repository's list regroups into one card per author when it has more than one, yours first, with lone pull requests before stack cards. A stack card lists every open member, including members from other pages. All, Open, Drafts, and Closed tabs replace Open and Closed, and drafts dim.

Each row in the list gains three marks:

- a **type chip** from the issue type of the one issue the pull request closes, or failing that from its `bug`, `enhancement`, or `chore` label,
- a **status chip** in the review column: Failing, Changes, Running, Approved, WIP, Review, Re-review after the author answers a changes request, or Re-approve after someone dismisses an approval,
- a **thread counter** on the comment icon, counting the unresolved review threads on each open pull request that isn't a draft.

Changes becomes Re-review once the author asks each reviewer who requested changes to review again. Re-approve stays after the author asks a reviewer whose approval someone dismissed to review again.

On someone else's pull request whose assignees are all other people, the status chip names whose turn it is instead of the step. It reads Author when the author is an assignee, and Others otherwise. Its tooltip lists the assignees.

## Install

The extension isn't in a store. Load it unpacked in a Chromium browser such as Edge or Chrome.

1. Clone this repository.
2. Open `edge://extensions` or `chrome://extensions`.
3. Turn on **Developer mode**.
4. Select **Load unpacked**.
5. Choose the clone's `src/` folder.
6. Open a pull request with headings in its description. The extension colours the headings, indents the content under them, and centres the main column.

After you pull a change, select **Reload** on the extension's card and refresh the page.

## How It Works

The extension needs no token and declares no API permissions. It runs on `github.com` and reads GitHub's page data with your signed-in session.

`pr-list.js` reads these routes on `github.com`:

- the pull request list and its deferred review and check status,
- the repository's `/stacks` page and each stack's own page,
- the closing issue each pull request links to,
- each pull request's `page_data/review_requests` and `page_data/threads`, for each reviewer's most recent review and the review threads,
- the newest page of a pull request's `page_data/timeline`, when a review request to a person is open and no completed review decides the chip.

The list script runs from the start of the page. It draws from its caches in the frame GitHub's rows arrive, then refreshes in the background. The extension keeps collapsed cards, stacks, issue types, statuses, approvals, thread counts, and tab counts in the browser's storage for `github.com`, under keys that start with `ghut-`. Nothing leaves your browser except requests to GitHub.

## Limits

This extension is unofficial, and GitHub does not endorse it.

The pull request list reads GitHub's internal routes. When GitHub changes one and grouping fails, the list falls back to GitHub's plain layout, and the console logs a `[GitHub UI Tweaks]` warning.

The timeline route gives the newest 25 events. When a reviewer's dismissed approval is older than those, the chip shows Review in place of Re-approve.

The centring matches GitHub's class names, such as `content__` and `constrainedHeader__`. When GitHub renames those components, the centring stops working.

## Development

Edit the files in `src/`, then reload the extension as in Install.

### Tests

The tests load the extension in a headless Chromium, open made-up GitHub pages, and check what the browser shows. They need Node.js 20 or later.

Set them up once, from the repository's root. On Linux, add `--with-deps` to the second command to install Chromium's system libraries too.

```sh
npm ci
npx playwright install chromium --no-shell
```

Then run them.

```sh
npx playwright test
```

`tests/github.mjs` holds the made-up pages and the answer to each request the extension makes. A request without an answer there fails the test, so add one when the extension reads a new route. The tests invent both the pages and the answers, so they can't notice when GitHub changes its markup or its internal routes.

### Benchmark

`tests/bench/pr-list.bench.js` measures the pull request list as the installed extension draws it.

1. Run the file in a pull request list's page, from DevTools.
2. Call `ghutBench.tabSwitch('Open')` once per sample, then `ghutBench.summary()` for the medians.
3. Call `ghutBench.load()` after a full page load.

It reports when the rows, groups, chips, and counters appear. It also reports how often the list loses its grouping, frames painted with bare rows, movements of a tracked row, layout shifts, and the extension's requests.

### Icon

`src/icons/icon.svg` is the icon's source: three headings stepping in by level, in the first three heading colours on GitHub's dark theme.

Chromium doesn't accept SVG extension icons, so the `icon-<size>.png` files are renders of the SVG at 16, 32, 48, and 128px. Render them again after editing the SVG, for example with `msedge --headless --screenshot`.

## Layout

The repository uses these folders.

- `src/` holds the extension. The browser loads this folder unpacked, so `manifest.json` stays at its root.
- `tests/` holds the unit tests, which `package.json` and `playwright.config.mjs` at the root set up.
- `tests/bench/` holds the benchmark, which runs in the page and isn't part of the extension.
- `assets/readme/` holds this README's images.
- `.githooks/` holds the leak guard hooks, described in its README.
- `.github/` holds the test, prose quality, issue prose, leak guard, and Dependabot merge workflows, the versions of the shared checks, and the pull request template. The shared checks in [`HaydenReeve/.github`](https://github.com/HaydenReeve/.github) read every pull request, and a leak, a failing unit test, or new text that breaks the prose rules blocks the merge.

## Licence

This project uses the MIT licence. See `LICENSE`.
