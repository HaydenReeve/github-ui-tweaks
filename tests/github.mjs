// A made-up GitHub for the tests: one repository's pull request list, one pull request's page, and the answers to
// the requests the extension makes. The markup has only what the extension reads and what puts a row on screen.
import { fileURLToPath } from 'node:url';
import { test as base, expect } from 'playwright/test';

const EXTENSION = fileURLToPath(new URL('../src', import.meta.url));
const REPO = '/acme/widgets';
export const LIST = `https://github.com${REPO}/pulls`;
export const PULL_REQUEST = `https://github.com${REPO}/pull/12`;
export const STACKS = `https://github.com${REPO}/stacks`;

// The open pull requests on the list's first page, in GitHub's order. The viewer is mona.
const ROWS = [
  { number: 12, title: 'Fix the crash', author: 'hubot', checks: 'octicon-x', labels: [{ name: 'bug' }] },
  { number: 11, title: 'Show search results', author: 'mona', checks: 'octicon-dot-fill', position: 3 },
  { number: 10, title: 'Tidy the build', author: 'hubot', review: 'Approved', labels: [{ name: 'chore' }] },
  { number: 9, title: 'Try a new logo', author: 'mona', draft: true },
  {
    number: 8,
    title: 'Query the index',
    author: 'mona',
    position: 2,
    comments: 3,
    linkedIssueCount: 1,
    linkedIssueUrl: `${REPO}/issues/1`,
  },
  { number: 7, title: 'Rename the menu', author: 'hubot', review: 'Changes requested' },
  { number: 6, title: 'Update the docs', author: 'hubot' },
  { number: 5, title: 'Translate the menu', author: 'hubot', assignee: 'hubot' },
];

const row = ({ number, title, author, checks, review, draft, position, assignee, comments = 0 }) => `
  <li>
    <h3><a data-testid="listitem-title-link" href="${REPO}/pull/${number}"><span><span>${title}</span></span></a></h3>
    <svg aria-label="${draft ? 'Draft' : 'Open'} pull request"></svg>
    <div><span class="leftMetadataText-x"><span>#${number}</span></span></div>
    <a data-testid="author-filter-link" href="${REPO}/pulls?q=is%3Apr+author%3A${author}">${author}</a>
    ${position ? `<button aria-label="Pull request stack, position ${position} of 3">${position}/3</button>` : ''}
    <div class="metadataReview-x">
      ${review ? `<a data-testid="review-decision-compact" aria-label="Filter by review: ${review}">${review}</a>` : '<span class="emptyPlaceholder-x">\u2014</span>'}
    </div>
    <div class="metadataStatus-x">
      ${checks ? `<button data-testid="checks-status-badge-button"><svg class="octicon ${checks}"></svg></button>` : ''}
    </div>
    <div class="metadataAssignees-x">
      ${assignee ? `<button aria-label="Filter by assignee ${assignee}"></button>` : ''}
    </div>
    <div><svg aria-label="${comments} comments"></svg>${comments}</div>
  </li>`;

const listPage = `<!doctype html>
  <meta name="user-login" content="mona">
  <style>
    ul { padding: 0 }
    li { display: flex; gap: 8px }
    svg { width: 16px; height: 16px }
  </style>
  <div class="listContainer-x">
    <div>
      <a href="${REPO}/pulls?q=is%3Apr+is%3Aopen">Open 9</a>
      <a href="${REPO}/pulls?q=is%3Apr+is%3Aclosed">Closed 2</a>
    </div>
    <ul>${ROWS.map(row).join('')}</ul>
  </div>`;

// GitHub's Overview tab: a centred row of the main column and the sidebar. GitHub wraps the headings of a rendered
// README and leaves those of a pull request's description bare, so this body has both.
const pullRequestPage = `<!doctype html>
  <style>
    :root {
      --fgColor-default: black; --fgColor-accent: blue; --fgColor-done: purple; --fgColor-sponsors: hotpink;
    }
    body { margin: 0; color: var(--fgColor-default) }
    .PageLayout-PageLayoutContent-x { display: flex; justify-content: center; gap: 48px }
    .content__x { flex: 1; max-width: 988px }
    .panel__x { width: 320px }
  </style>
  <div class="PageLayout-PageLayoutContent-x">
    <main class="content__x">
      <div class="markdown-body">
        <h1>Search</h1><p>Finds a widget by name.</p>
        <div class="markdown-heading"><h2>Index</h2></div><p>Holds every name.</p>
        <h3>Refresh</h3><p>Runs each night.</p>
      </div>
    </main>
    <aside class="panel__x">Reviewers</aside>
  </div>`;

const PAGES = { [LIST]: listPage, [PULL_REQUEST]: pullRequestPage };
const AVATARS = ['mona', 'hubot'].map((login) => `https://github.com/${login}.png?size=40`);

// The stack's first pull request is on the list's second page.
const member = (stackPosition, number, title) => ({
  id: number,
  number,
  title,
  stackPosition,
  stackSize: 3,
  state: 'REPO_PULL_REQUEST_STATE_OPEN',
  author: { displayLogin: 'mona' },
  permalink: `${REPO}/pull/${number}`,
  commentCount: 0,
});
const stack = { number: 1, size: 3, unmergedCount: 3, baseRefName: 'main', url: `${REPO}/stacks/1` };
const pullRequests = [
  member(1, 4, 'Build the index'),
  member(2, 8, 'Query the index'),
  member(3, 11, 'Show search results'),
];

const listRoute = (openCount) => ({
  payload: { repoPullsDashboardContentRoute: { openCount, closedCount: 2, results: ROWS } },
});

const ANSWERS = {
  [`${REPO}/stacks`]: { payload: { repoStacksListRoute: { stacks: [{ url: `${STACKS}/1` }] } } },
  [`${REPO}/stacks/1`]: { payload: { repoStackDetailRoute: { stack, pullRequests } } },
  [`${REPO}/issues/1`]: {
    payload: {
      issueViewerRoute: { data: { repository: { issue: { issueType: { name: '2. Feature', color: 'BLUE' } } } } },
    },
  },
  [`${REPO}/pulls`]: listRoute(9),
  [`${REPO}/pulls?q=is:pr`]: listRoute(9),
  [`${REPO}/pulls?q=is:pr is:open draft:true`]: listRoute(1),
  [`${REPO}/pulls/_deferred?pr_ids[]=4`]: {
    payload: {
      repoPullsDashboardDeferredRoute: {
        results: [{ id: 4, reviewDecisionState: 'REPO_PULL_REQUEST_REVIEW_DECISION_APPROVED' }],
      },
    },
  },
};
for (const number of [4, ...ROWS.map((pr) => pr.number)]) {
  ANSWERS[`${REPO}/pull/${number}/page_data/review_requests`] = { completedReviews: [] };
  ANSWERS[`${REPO}/pull/${number}/page_data/threads`] = { threads: [] };
}
ANSWERS[`${REPO}/pull/7/page_data/review_requests`].completedReviews = [{ state: 'REVIEW_STATE_CHANGES_REQUESTED' }];
ANSWERS[`${REPO}/pull/6/page_data/review_requests`].completedReviews = [
  { state: 'REVIEW_STATE_DISMISSED', dismissedReviewState: 'REVIEW_STATE_APPROVED' },
];
ANSWERS[`${REPO}/pull/8/page_data/threads`].threads = [
  { id: 1, isResolved: false },
  { id: 2, isResolved: true },
  { id: 3, isResolved: false },
];

// A browser with the extension installed and nothing stored. This file supplies every answer, and a request or
// WebSocket without one fails the test. The browser can't look up any host, so nothing leaves the machine.
export const test = base.extend({
  context: async ({ playwright }, use) => {
    const context = await playwright.chromium.launchPersistentContext('', {
      channel: 'chromium',
      viewport: { width: 1800, height: 1000 },
      args: [
        `--disable-extensions-except=${EXTENSION}`,
        `--load-extension=${EXTENSION}`,
        '--host-resolver-rules=MAP * ~NOTFOUND',
      ],
    });
    const unexpected = [];
    // A route never sees a WebSocket that an extension opens.
    context.on('page', (page) => page.on('websocket', (socket) => unexpected.push(socket.url())));
    await context.route('**/*', (route) => {
      const url = route.request().url();
      const page = route.request().isNavigationRequest() && PAGES[url];
      if (page) return route.fulfill({ contentType: 'text/html; charset=utf-8', body: page });
      if (AVATARS.includes(url)) return route.fulfill({ path: `${EXTENSION}/icons/icon-48.png` });
      const answer = ANSWERS[decodeURIComponent(url).replace('https://github.com', '')];
      if (answer) return route.fulfill({ json: answer });
      unexpected.push(url);
      return route.abort();
    });
    await use(context);
    await context.close();
    expect(unexpected, 'The extension should request only what the tests answer').toEqual([]);
  },
});
