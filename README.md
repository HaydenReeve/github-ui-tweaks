# GitHub UI Tweaks

This browser extension makes GitHub's pages easier to read. It indents and colours markdown by heading level, centres a pull request's page, and groups a repository's pull request list by author and stack.

It is an unofficial extension, and GitHub does not endorse it. It reads GitHub's own pages and internal routes, so a change on GitHub's side can stop a feature working until the extension catches up.

## Features

Each feature lives in its own file in `src/`.

| File | Effect |
| --- | --- |
| `headings.js` | Indents rendered markdown, such as pull request, issue, and comment bodies, by heading level. Content under an Hn is indented (n − 1) × 20px, and each heading is one step left of its content. |
| `headings.css` | Colours headings with GitHub's own theme colours, each mixed half and half with GitHub's text colour for a pastel tone. The colours start from the highest heading level in each body: blue, purple, pink, orange, yellow, then green. A body whose top heading is an H2 colours its H2s blue. |
| `pr-centre.css` | Centres the main column of a pull request's Overview tab, with the sidebar to its right, and moves the title and tabs to match. Windows too narrow for the shift keep GitHub's layout. |
| `pr-list.js` | Reworks a repository's pull request list into one card per author, yours first, with lone pull requests before stack cards. A stack card lists every open member, copying in members from other pages. Each row gains a type chip, a status chip, and a counter of unresolved review threads. The list dims drafts, and All, Open, Drafts, and Closed tabs replace Open and Closed. |
| `pr-list.css` | Styles the pull request list: a 1,600px column, the author and stack cards, the chips, the thread counters, and the tabs. |

The type chip comes from the issue the pull request closes, or failing that from the `bug`, `enhancement`, and `chore` labels. The status chip fills the review column and reads Failing, Changes, Running, Approved, WIP, Review, or Re-approve. Re-approve means someone dismissed the pull request's approval.

## Install

The extension isn't in a store, so you load it unpacked in a Chromium browser such as Edge or Chrome.

1. Clone this repository.
2. Open `edge://extensions` or `chrome://extensions`.
3. Turn on **Developer mode**.
4. Select **Load unpacked**.
5. Choose the clone's `src/` folder.
6. Open a pull request. The extension colours headings, indents content under them, and centres the main column.

After you pull a change or edit a file, select **Reload** on the extension's card and refresh the page.

## How It Works

The extension asks for no permissions and needs no token, because it reads GitHub's page data with your signed-in session.

`pr-list.js` reads these routes on `github.com`:

- the pull request list and its deferred review and check status,
- the repository's `/stacks` and `/stack/<number>` pages,
- the closing issue each pull request links to,
- each pull request's `page_data/review_requests` and `page_data/threads`, for each reviewer's most recent review and the review threads.

These are GitHub's internal routes. When one changes, the list falls back to GitHub's plain layout, and the console logs a `[GitHub UI Tweaks]` warning.

The list runs from the start of the page, draws everything from its caches in the frame GitHub's rows arrive, and then refreshes behind. The extension keeps collapsed cards, stacks, issue types, statuses, approvals, and thread counts in the browser's local storage for `github.com`, under keys that start with `ghut-`. Nothing leaves your browser except requests to GitHub.

`pr-centre.css` matches GitHub's class-name prefixes, such as `content__` and `constrainedHeader__`. When GitHub renames those components, the centring stops working.

## Benchmark

`tests/bench/pr-list.bench.js` measures the pull request list as the installed extension draws it.

1. Run the file in a pull request list's page, from DevTools.
2. Call `ghutBench.tabSwitch('Open')` once per sample, then `ghutBench.summary()` for the medians.
3. Call `ghutBench.load()` after a full page load.

It reports when the rows, groups, chips, and counters appear. It also reports how often the list loses its grouping, frames painted with bare rows, movements of a tracked row, layout shifts, and the extension's requests.

## Icon

`src/icons/icon.svg` is the icon's source: three headings stepping in by level, in the first three heading colours on GitHub's dark theme.

Extensions accept only PNG icons, so the `icon-<size>.png` files are renders of the SVG at 16, 32, 48, and 128px. Render them again after editing the SVG, for example with `msedge --headless --screenshot`.

## Layout

The repository uses these folders.

- `src/` holds the extension. The browser loads this folder unpacked, so `manifest.json` stays at its root.
- `tests/bench/` holds the benchmark, which runs in the page and isn't part of the extension.
- `.githooks/` holds the leak guard hooks, described in its README.

## Licence

MIT. See `LICENSE`.
