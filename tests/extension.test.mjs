import { expect } from 'playwright/test';
import { LIST, PULL_REQUEST, STACKS, test } from './github.mjs';

const joinLines = (text) =>
  text
    .trim()
    .split(/\s*\n\s*/)
    .join(' | ');

// The author headers, stack headers, and pull request titles on screen, from top to bottom.
const readGroups = async (page) =>
  (
    await page.locator('ul > li').evaluateAll((items) =>
      items
        .filter((item) => item.checkVisibility())
        .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)
        // biome-ignore lint/performance/useDomNodeTextContent: textContent runs the lines of a row together
        .map((item) => (item.querySelector('h3') ?? item).innerText),
    )
  ).map(joinLines);

test("your pull requests come first, then each other author's, and each stack shares one card", async ({ page }) => {
  await page.goto(LIST);
  await expect
    .poll(() => readGroups(page))
    .toEqual([
      'mona | 4 pull requests',
      'Try a new logo',
      'Build the index | Stack #1 · 3 pull requests into main | 0 / 3 merged',
      'Show search results',
      'Query the index',
      'Build the index',
      'hubot | 5 pull requests',
      'Fix the crash',
      'Tidy the build',
      'Rename the menu',
      'Update the docs',
      'Translate the menu',
    ]);
});

test('each pull request shows its type, its status, and its unresolved threads', async ({ page }) => {
  await page.goto(LIST);
  // Each row ends with its comment count, then its unresolved threads if it has any.
  await expect
    .poll(async () => (await page.locator('ul > li:has(h3)').allInnerTexts()).map(joinLines))
    .toEqual([
      'Bug | Fix the crash | #12 | hubot | Failing | 0',
      'Show search results | #11 | mona | 3/3 | Running | 0',
      'Chore | Tidy the build | #10 | hubot | Approved | 0',
      'Try a new logo | #9 | mona | WIP | 0',
      'Feature | Query the index | #8 | mona | 2/3 | Review | 3 | 2',
      'Rename the menu | #7 | hubot | Changes | 0',
      'Update the docs | #6 | hubot | Re-approve | 0',
      'Translate the menu | #5 | hubot | Author | 0',
      'Build the index | #4· not in this list | mona | 1/3 | Approved | \u2014 | 0',
    ]);
});

test("All, Open, Drafts, and Closed tabs replace GitHub's two and count their pull requests", async ({ page }) => {
  await page.goto(LIST);
  await expect
    .poll(() =>
      page.locator('.listContainer-x a:not(ul a)').evaluateAll((links) =>
        links
          .filter((link) => link.checkVisibility())
          // biome-ignore lint/performance/useDomNodeTextContent: textContent includes the parts that GitHub hides
          .map((link) => `${link.innerText.replace(/\s+/, ' ')}: ${new URL(link.href).searchParams.get('q')}`),
      ),
    )
    .toEqual([
      'All 9: is:pr is:open',
      'Open 8: is:pr is:open draft:false',
      'Drafts 1: is:pr is:open draft:true',
      'Closed 2: is:pr is:closed',
    ]);
});

test("when GitHub's stacks fail to load, every listed pull request still shows under its author", async ({ page }) => {
  await page.route(STACKS, (route) => route.fulfill({ status: 500 }));
  // The list has the same rows before the failed answer arrives, so wait until every answer is in.
  await page.goto(LIST, { waitUntil: 'networkidle' });
  await expect
    .poll(() => readGroups(page))
    .toEqual([
      'mona | 3 pull requests',
      'Show search results',
      'Try a new logo',
      'Query the index',
      'hubot | 5 pull requests',
      'Fix the crash',
      'Tidy the build',
      'Rename the menu',
      'Update the docs',
      'Translate the menu',
    ]);
});

test('markdown steps in under each heading, and each heading level has its own colour', async ({ page }) => {
  await page.goto(PULL_REQUEST);
  const blocks = page.locator('.markdown-body :is(h1, h2, h3, p)');
  await expect
    .poll(() =>
      blocks.evaluateAll((elements) =>
        elements.map((element) => {
          const { left } = element.closest('.markdown-body').getBoundingClientRect();
          return `${element.textContent}: ${element.getBoundingClientRect().left - left}px`;
        }),
      ),
    )
    .toEqual([
      'Search: 0px',
      'Finds a widget by name.: 0px',
      'Index: 0px',
      'Holds every name.: 20px',
      'Refresh: 20px',
      'Runs each night.: 40px',
    ]);
  const colours = await blocks.evaluateAll((elements) => elements.map((element) => getComputedStyle(element).color));
  expect(new Set(colours).size, "Three heading colours and the text's").toBe(4);
});

test("a pull request's main column sits in the middle of the page", async ({ page }) => {
  await page.goto(PULL_REQUEST);
  // The column is 988px wide in a window of 1800px.
  await expect
    .poll(() =>
      page.locator('main').evaluate((column) => {
        const { left, right } = column.getBoundingClientRect();
        return { left, right: innerWidth - right };
      }),
    )
    .toEqual({ left: 406, right: 406 });
});

test('nothing leaves your browser except requests to GitHub', async ({ page }) => {
  const hosts = new Set();
  page.on('request', (request) => hosts.add(new URL(request.url()).host));
  page.on('websocket', (socket) => hosts.add(new URL(socket.url()).host));
  await page.goto(LIST, { waitUntil: 'networkidle' });
  await page.goto(PULL_REQUEST, { waitUntil: 'networkidle' });
  expect([...hosts]).toEqual(['github.com']);
});
