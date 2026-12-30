// Reworks a repo's pull request list. It adds author cards with stack cards inside, a type chip before each title, and
// a status in the review column. It shows unresolved threads on the comment icon, and adds All, Open, Drafts, and
// Closed tabs. GitHub's React list owns its rows. The script never moves them. Instead, it writes each row's order and
// card edges into its own stylesheet, keyed by PR number. It adds only its own headers, chips, and rows for stack
// members missing from the list.
//
// For speed, grouping and status read GitHub's own rows. The script also caches everything a request answers. Each pass
// draws the cached stacks, types, statuses, approvals, and thread counts in the frame the rows arrive. It then
// refreshes them behind and redraws only what changed. The script runs from document start. A page load therefore
// groups before it paints.
//
// Content scripts share one global scope. The script therefore keeps its names inside this function.
(() => {
  const LIST_PATH = /^\/([^/]+)\/([^/]+)\/pulls(?:\/(?!_)[^?#]*)?$/;
  const JSON_REQUEST = {
    headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest', 'GitHub-Verified-Fetch': 'true' },
  };
  const FRESH_MS = 60_000;
  const FACT_FRESH_MS = 5 * 60_000;
  const TYPE_CACHE_MS = 6 * 60 * 60_000;
  const TYPE_KEPT_MS = 30 * 24 * 60 * 60_000;
  const STORE_KEPT = 500;
  const REQUESTS_AT_ONCE = 8;
  const COLLAPSED_KEY = 'ghut-collapsed';
  const MARKS_KEPT = 400;
  const THREADS_PAGE = 40;
  const THREAD_PAGES = 10;
  const BORDER = 'var(--borderColor-default)';
  const TITLE_LINK = 'a[data-testid="listitem-title-link"]';
  const OWN_ROWS = '.ghut-header, .ghut-extra';
  const OPEN = 'REPO_PULL_REQUEST_STATE_OPEN';

  // Octicon paths, from https://github.com/primer/octicons under the MIT licence.
  //
  // <!-- vale off --> <!-- The MIT notice must stay word for word. -->
  // Copyright (c) 2026 GitHub Inc.
  //
  // Permission is hereby granted, free of charge, to any person obtaining a copy
  // of this software and associated documentation files (the "Software"), to deal
  // in the Software without restriction, including without limitation the rights
  // to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
  // copies of the Software, and to permit persons to whom the Software is
  // furnished to do so, subject to the following conditions:
  //
  // The above copyright notice and this permission notice shall be included in all
  // copies or substantial portions of the Software.
  //
  // THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
  // IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
  // FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
  // AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
  // LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
  // OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
  // SOFTWARE.
  // <!-- vale on -->
  const PATHS = {
    stack:
      'M7.122.392a1.75 1.75 0 0 1 1.756 0l5.003 2.902c.83.481.83 1.68 0 2.162L8.878 8.358a1.75 1.75 0 0 1-1.756 0L2.119 5.456a1.25 1.25 0 0 1 0-2.162ZM8.125 1.69a.248.248 0 0 0-.25 0l-4.63 2.685 4.63 2.685a.248.248 0 0 0 .25 0l4.63-2.685ZM1.601 7.789a.75.75 0 0 1 1.025-.273l5.249 3.044a.248.248 0 0 0 .25 0l5.249-3.044a.75.75 0 0 1 .752 1.298l-5.248 3.044a1.75 1.75 0 0 1-1.756 0L1.874 8.814A.75.75 0 0 1 1.6 7.789Zm0 3.5a.75.75 0 0 1 1.025-.273l5.249 3.044a.248.248 0 0 0 .25 0l5.249-3.044a.75.75 0 0 1 .752 1.298l-5.248 3.044a1.75 1.75 0 0 1-1.756 0l-5.248-3.044a.75.75 0 0 1-.273-1.025Z',
    chevron:
      'M12.78 5.22a.749.749 0 0 1 0 1.06l-4.25 4.25a.749.749 0 0 1-1.06 0L3.22 6.28a.749.749 0 1 1 1.06-1.06L8 8.939l3.72-3.719a.749.749 0 0 1 1.06 0Z',
    check:
      'M13.78 4.22a.75.75 0 0 1 0 1.06l-7.25 7.25a.75.75 0 0 1-1.06 0L2.22 9.28a.751.751 0 0 1 .018-1.042.751.751 0 0 1 1.042-.018L6 10.94l6.72-6.72a.75.75 0 0 1 1.06 0Z',
    x: 'M3.72 3.72a.75.75 0 0 1 1.06 0L8 6.94l3.22-3.22a.749.749 0 0 1 1.275.326.749.749 0 0 1-.215.734L9.06 8l3.22 3.22a.749.749 0 0 1-.326 1.275.749.749 0 0 1-.734-.215L8 9.06l-3.22 3.22a.751.751 0 0 1-1.042-.018.751.751 0 0 1-.018-1.042L6.94 8 3.72 4.78a.75.75 0 0 1 0-1.06Z',
    dot: 'M8 4a4 4 0 1 1 0 8 4 4 0 0 1 0-8Z',
    eye: 'M8 2c1.981 0 3.671.992 4.933 2.078 1.27 1.091 2.187 2.345 2.637 3.023a1.62 1.62 0 0 1 0 1.798c-.45.678-1.367 1.932-2.637 3.023C11.67 13.008 9.981 14 8 14c-1.981 0-3.671-.992-4.933-2.078C1.797 10.83.88 9.576.43 8.898a1.62 1.62 0 0 1 0-1.798c.45-.677 1.367-1.931 2.637-3.022C4.33 2.992 6.019 2 8 2ZM1.679 7.932a.12.12 0 0 0 0 .136c.411.622 1.241 1.75 2.366 2.717C5.176 11.758 6.527 12.5 8 12.5c1.473 0 2.825-.742 3.955-1.715 1.124-.967 1.954-2.096 2.366-2.717a.12.12 0 0 0 0-.136c-.412-.621-1.242-1.75-2.366-2.717C10.824 4.242 9.473 3.5 8 3.5c-1.473 0-2.825.742-3.955 1.715-1.124.967-1.954 2.096-2.366 2.717ZM8 10a2 2 0 1 1-.001-3.999A2 2 0 0 1 8 10Z',
    fileDiff:
      'M1 1.75C1 .784 1.784 0 2.75 0h7.586c.464 0 .909.184 1.237.513l2.914 2.914c.329.328.513.773.513 1.237v9.586A1.75 1.75 0 0 1 13.25 16H2.75A1.75 1.75 0 0 1 1 14.25Zm1.75-.25a.25.25 0 0 0-.25.25v12.5c0 .138.112.25.25.25h10.5a.25.25 0 0 0 .25-.25V4.664a.25.25 0 0 0-.073-.177l-2.914-2.914a.25.25 0 0 0-.177-.073ZM8 3.25a.75.75 0 0 1 .75.75v1.5h1.5a.75.75 0 0 1 0 1.5h-1.5v1.5a.75.75 0 0 1-1.5 0V7h-1.5a.75.75 0 0 1 0-1.5h1.5V4A.75.75 0 0 1 8 3.25Zm-3 8a.75.75 0 0 1 .75-.75h4.5a.75.75 0 0 1 0 1.5h-4.5a.75.75 0 0 1-.75-.75Z',
    history:
      'm.427 1.927 1.215 1.215a8.002 8.002 0 1 1-1.6 5.685.75.75 0 1 1 1.493-.154 6.5 6.5 0 1 0 1.18-4.458l1.358 1.358A.25.25 0 0 1 3.896 6H.25A.25.25 0 0 1 0 5.75V2.104a.25.25 0 0 1 .427-.177ZM7.75 4a.75.75 0 0 1 .75.75v2.992l2.028.812a.75.75 0 0 1-.557 1.392l-2.5-1A.751.751 0 0 1 7 8.25v-3.5A.75.75 0 0 1 7.75 4Z',
    pencil:
      'M11.013 1.427a1.75 1.75 0 0 1 2.474 0l1.086 1.086a1.75 1.75 0 0 1 0 2.474l-8.61 8.61c-.21.21-.47.364-.756.445l-3.251.93a.75.75 0 0 1-.927-.928l.929-3.25c.081-.286.235-.547.445-.758l8.61-8.61Zm.176 4.823L9.75 4.81l-6.286 6.287a.253.253 0 0 0-.064.108l-.558 1.953 1.953-.558a.249.249 0 0 0 .108-.064Zm1.238-3.763a.25.25 0 0 0-.354 0L10.811 3.75l1.439 1.44 1.263-1.263a.25.25 0 0 0 0-.354Z',
    person:
      'M10.561 8.073a6.005 6.005 0 0 1 3.432 5.142.75.75 0 1 1-1.498.07 4.5 4.5 0 0 0-8.99 0 .75.75 0 0 1-1.498-.07 6.004 6.004 0 0 1 3.431-5.142 3.999 3.999 0 1 1 5.123 0ZM10.5 5a2.5 2.5 0 1 0-5 0 2.5 2.5 0 0 0 5 0Z',
  };
  const svg = (path) =>
    `<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="${path}"/></svg>`;
  const STATUS_ICONS = {
    review: 'eye',
    reapprove: 'history',
    changes: 'fileDiff',
    failed: 'x',
    pending: 'dot',
    approved: 'check',
    draft: 'pencil',
    author: 'person',
    assignee: 'person',
  };
  const CHECK_ICONS = {
    SUCCESS: ['octicon-check', 'var(--fgColor-success)', PATHS.check],
    FAILURE: ['octicon-x', 'var(--fgColor-danger)', PATHS.x],
    PENDING: ['octicon-dot-fill', 'var(--fgColor-attention)', PATHS.dot],
  };

  // GitHub's own storage use can fill the quota, and another tab can leave a value the script cannot read.
  const readJson = (storage, key, fallback) => {
    try {
      const value = JSON.parse(storage.getItem(key));
      return value && typeof value === 'object' ? value : fallback;
    } catch {
      return fallback;
    }
  };
  const writeJson = (storage, key, value) => {
    try {
      storage.setItem(key, JSON.stringify(value));
    } catch (error) {
      console.warn('[GitHub UI Tweaks] Could not save', key, error);
    }
  };

  // Returns the signed-in user's login.
  const viewer = () => document.querySelector('meta[name="user-login"]')?.content;

  // Entries in local storage, which a new tab draws from at once. A changed entry moves to the end. The oldest
  // therefore go first once there are more than STORE_KEPT. The store saves a burst of changes once, over whatever
  // other tabs have saved.
  const store = (key) => {
    const entries = readJson(localStorage, key, {});
    let saving = false;
    return {
      get: (id) => entries[id],
      set: (id, value) => {
        delete entries[id];
        entries[id] = value;
        for (const old of Object.keys(entries).slice(0, -STORE_KEPT)) delete entries[old];
        if (saving) return;
        saving = true;
        setTimeout(() => {
          saving = false;
          const merged = { ...readJson(localStorage, key, {}), ...entries };
          writeJson(localStorage, key, Object.fromEntries(Object.entries(merged).slice(-STORE_KEPT)));
        });
      },
    };
  };

  // Timings for the benchmark in tests/bench/, which reads them from the page: each request's start and end, and each
  // drawing step.
  const marks = [];
  const markTime = (name) => {
    marks.push([name, Math.round(performance.now())]);
    if (marks.length > MARKS_KEPT) marks.shift();
    if (document.documentElement) document.documentElement.dataset.ghutMarks = JSON.stringify(marks);
  };

  const getJson = async (path) => {
    const name = path.replace(/\?.*/, '');
    markTime(`> ${name}`);
    try {
      const response = await fetch(path, JSON_REQUEST);
      if (!response.ok)
        throw Object.assign(new Error(`${path} returned ${response.status}`), { status: response.status });
      return await response.json();
    } finally {
      markTime(`< ${name}`);
    }
  };
  const getPayload = async (path) => (await getJson(path)).payload;

  // Runs at most `limit` of the tasks at once.
  const pooled = async (tasks, limit) => {
    const queue = [...tasks];
    await Promise.all(
      Array.from({ length: limit }, async () => {
        while (queue.length) await queue.shift()();
      }),
    );
  };

  // The repo's open stacks, from GitHub's own stack pages. A repo without stacks has none, and a stack that closes
  // between requests is left out. Any other failure rejects, so a bad answer never replaces a good one. Fields that
  // change with every request are left out, so two answers differ only when a stack does.
  const fetchStacks = async (repo) => {
    const missing = (fallback) => (error) => {
      if (error.status === 404) return fallback;
      throw error;
    };
    const list = await getPayload(`/${repo}/stacks`).then((p) => p.repoStacksListRoute?.stacks ?? [], missing([]));
    const details = await Promise.all(
      list.map((s) => getPayload(new URL(s.url, location.origin).pathname).catch(missing(null))),
    );
    return details
      .map((detail) => detail?.repoStackDetailRoute)
      .filter((route) => route?.stack && route.pullRequests?.length)
      .map(({ stack, pullRequests }) => {
        const bottom = pullRequests.find((pr) => pr.stackPosition === 1) ?? pullRequests[0];
        const steady = pullRequests.map(({ commitHeadShaChannel, isReadByCurrentUser, ...pr }) => pr);
        return { ...stack, title: bottom.title, author: bottom.author?.displayLogin, pullRequests: steady };
      });
  };

  // Returns the last stacks at once. The list then groups in the frame its rows arrive. The stacks are this page's own
  // last answer, or else the one kept in local storage. An answer older than a minute refreshes behind, one request per
  // repo at a time, and `onChange` runs when the refresh differs. A failed refresh keeps the last stacks and waits a
  // minute.
  const stackAnswers = new Map();
  const stackRefreshes = new Map();
  const loadStacks = (repo, onChange) => {
    const key = `ghut-stacks:${repo}`;
    const last = stackAnswers.get(repo) ?? readJson(localStorage, key, null);
    const stacks = last?.stacks ?? [];
    if (Date.now() - (last?.at ?? 0) > FRESH_MS && !stackRefreshes.has(repo)) {
      stackRefreshes.set(
        repo,
        fetchStacks(repo)
          .then(
            (fresh) => {
              stackAnswers.set(repo, { at: Date.now(), stacks: fresh });
              writeJson(localStorage, key, stackAnswers.get(repo));
              return fresh;
            },
            (error) => {
              console.warn('[GitHub UI Tweaks] The stacks did not refresh:', error);
              stackAnswers.set(repo, { at: Date.now(), stacks });
              return stacks;
            },
          )
          .finally(() => stackRefreshes.delete(repo)),
      );
    }
    stackRefreshes.get(repo)?.then((fresh) => {
      if (JSON.stringify(fresh) !== JSON.stringify(stacks)) onChange();
    });
    return stacks;
  };

  const stacksByNumber = (stacks) => {
    const byNumber = new Map();
    for (const stack of stacks) {
      for (const pr of stack.pullRequests) byNumber.set(pr.number, { stack, position: pr.stackPosition });
    }
    return byNumber;
  };

  // What GitHub's row shows: number, author, assignees, draft, open, review, and checks. GitHub fills review and checks
  // a moment after the row and shows skeletons until then. The status therefore follows on a later pass.
  const CHECK_STATES = { 'octicon-check': 'SUCCESS', 'octicon-x': 'FAILURE', 'octicon-dot-fill': 'PENDING' };
  const readRow = (row) => {
    const number = Number(/\/pull\/(\d+)$/.exec(row.querySelector(TITLE_LINK)?.getAttribute('href'))?.[1]);
    if (!Number.isFinite(number)) return null;
    const authorLink = row.querySelector('a[data-testid="author-filter-link"]');
    const login = /author:([^+&\s]+)/.exec(decodeURIComponent(authorLink?.getAttribute('href') ?? ''))?.[1];
    const stateLabel = row.querySelector('svg[aria-label$="pull request"]')?.getAttribute('aria-label') ?? '';
    const review = row
      .querySelector('[data-testid="review-decision-compact"]')
      ?.getAttribute('aria-label')
      ?.replace(/^Filter by review:\s*/, '')
      .toUpperCase()
      .replace(/\s+/g, '_');
    const checkClass = [...(row.querySelector('[data-testid="checks-status-badge-button"] svg')?.classList ?? [])].find(
      (name) => CHECK_STATES[name],
    );
    return {
      number,
      login,
      name: authorLink?.textContent.replace(/\s*\([^)]*\)$/, '') || login,
      assignees: [...row.querySelectorAll('[class*="metadataAssignees"] [aria-label^="Filter by assignee "]')].map(
        (button) => button.getAttribute('aria-label').replace('Filter by assignee ', ''),
      ),
      isDraft: stateLabel.startsWith('Draft'),
      open: /^(Open|Draft)/.test(stateLabel),
      review,
      ci: CHECK_STATES[checkClass],
      loading: Boolean(row.querySelector('[class*="Skeleton"]')),
    };
  };

  // The same fields for a stack member missing from the list. They come from its stack page and the deferred status
  // endpoint.
  const fromData = (pr, status) => ({
    number: pr.number,
    login: pr.author?.displayLogin,
    name: pr.author?.displayName ?? pr.author?.displayLogin,
    assignees: (pr.assignees ?? []).map((assignee) => assignee.login),
    isDraft: Boolean(pr.isDraft),
    open: pr.state === OPEN,
    review: status?.reviewDecisionState?.replace('REPO_PULL_REQUEST_REVIEW_DECISION_', ''),
    ci: status?.statusCheckRollup?.state?.replace('REPO_PULL_REQUEST_STATUS_CHECK_STATE_', ''),
    checks: status?.statusCheckRollup,
  });

  // Review and check status for pull requests outside the list, by pull request id. The script keeps the last
  // answers. Their rows therefore draw with a status at once.
  const statusKey = (repo) => `ghut-status:${repo}`;
  const loadStatus = async (repo, pullRequests) => {
    const query = new URLSearchParams();
    pullRequests.forEach((pr) => {
      query.append('pr_ids[]', pr.id);
    });
    const { results } = (await getPayload(`/${repo}/pulls/_deferred?${query}`)).repoPullsDashboardDeferredRoute;
    const kept = store(statusKey(repo));
    results.forEach((status) => {
      kept.set(status.id, status);
    });
    return Object.fromEntries(results.map((status) => [status.id, status]));
  };

  // Reads each reviewer's most recent review from the pull request's own page data and returns CHANGES, APPROVED,
  // LAPSED (an approval GitHub dismissed), or NONE. CHANGES wins over the rest. Asking a reviewer to review again
  // moves them from the completed reviews to the pending requests, which drops their changes request.
  const fetchApproval = async (repo, number) => {
    const { completedReviews = [] } = await getJson(`/${repo}/pull/${number}/page_data/review_requests`);
    const has = (state, dismissed) =>
      completedReviews.some(
        (review) =>
          review.state === `REVIEW_STATE_${state}` &&
          (!dismissed || review.dismissedReviewState === `REVIEW_STATE_${dismissed}`),
      );
    if (has('CHANGES_REQUESTED')) return 'CHANGES';
    if (has('APPROVED')) return 'APPROVED';
    return has('DISMISSED', 'APPROVED') ? 'LAPSED' : 'NONE';
  };

  // Unresolved review threads on a pull request, from its own page data. The route gives THREADS_PAGE threads at a
  // time, each page starting after the last thread of the one before.
  const fetchOpenThreads = async (repo, number) => {
    let open = 0;
    let after = '';
    for (let page = 0; page < THREAD_PAGES; page++) {
      const { threads = [] } = await getJson(`/${repo}/pull/${number}/page_data/threads${after}`);
      open += threads.filter((thread) => !thread.isResolved).length;
      if (threads.length < THREADS_PAGE) break;
      after = `?after=${encodeURIComponent(threads.at(-1).id)}`;
    }
    return open;
  };

  // Requests for a pull request's own page data share one queue, so at most REQUESTS_AT_ONCE run however the rows
  // arrive.
  const asks = [];
  let asking = 0;
  const runAsks = () => {
    while (asking < REQUESTS_AT_ONCE && asks.length) {
      asking++;
      asks
        .shift()()
        .finally(() => {
          asking--;
          runAsks();
        });
    }
  };

  // A fact about a pull request from its own page data. The script keeps the last answer. The next page therefore
  // draws it at once.
  // With `ask` set, a pull request this page has not asked about in the last five minutes is asked again, and a
  // changed answer redraws the chips.
  const pageFact = (name, fetchFact) => {
    const answers = store(`ghut-${name}`);
    const askedAt = {};
    return (repo, number, ask) => {
      const id = `${repo}#${number}`;
      if (ask && Date.now() - (askedAt[id] ?? 0) > FACT_FRESH_MS) {
        askedAt[id] = Date.now();
        asks.push(() =>
          fetchFact(repo, number).then(
            (answer) => {
              if (answer === answers.get(id)) return;
              answers.set(id, answer);
              schedule();
            },
            (error) => console.warn(`[GitHub UI Tweaks] #${number} has no ${name}:`, error),
          ),
        );
        runAsks();
      }
      return answers.get(id);
    };
  };
  const approvalOf = pageFact('approvals', fetchApproval);
  const openThreadsOf = pageFact('threads', fetchOpenThreads);

  // Only open pull requests get a status. Closed ones keep GitHub's review column. GitHub gives a review decision only
  // where the base branch requires reviews. The reviewers' most recent reviews decide between Approved, Re-approve, and
  // Review when GitHub's decision isn't an approval or a changes request.
  const STATUSES = {
    failed: ['Failing', 'Checks failing'],
    changes: ['Changes', 'Changes requested'],
    pending: ['Running', 'Checks running'],
    approved: ['Approved', 'Approved'],
    draft: ['WIP', 'Draft in progress'],
    reapprove: ['Re-approve', 'Approval dismissed, awaiting re-approval'],
    review: ['Review', 'Awaiting review'],
    author: ['Author'],
    assignee: ['Others'],
  };
  const statusOf = (info) => {
    if (!info.open) return null;
    if (info.ci === 'FAILURE' || info.ci === 'ERROR') return 'failed';
    // GitHub keeps CHANGES_REQUESTED in the review decision after a re-request, so confirm it against the reviews.
    if (
      info.review === 'CHANGES_REQUESTED' &&
      (approvalOf(layout.repo, info.number, !info.loading) ?? 'CHANGES') === 'CHANGES'
    )
      return 'changes';
    if (info.ci === 'PENDING' || info.ci === 'EXPECTED') return 'pending';
    if (info.review === 'APPROVED') return 'approved';
    if (info.isDraft) return 'draft';
    const approval = approvalOf(layout.repo, info.number, !info.loading);
    if (approval === 'APPROVED' && !info.review) return 'approved';
    return approval === 'LAPSED' ? 'reapprove' : 'review';
  };

  // When someone else's pull request is assigned only to others, the turn is theirs whatever the step: the author's, or
  // others'.
  const turnOf = (info) => {
    const me = viewer();
    if (!info.open || !me || info.login === me || !info.assignees.length || info.assignees.includes(me)) return null;
    return info.assignees.includes(info.login) ? 'author' : 'assignee';
  };

  // The type comes from the issue the pull request closes. Only without one do labels named after a type stand in, so
  // a pull request can show several types or none. Each pull request's types are kept for a month, drawn at once, and
  // checked again after six hours.
  const LABEL_TYPES = {
    bug: { name: 'Bug', color: 'RED' },
    enhancement: { name: 'Enhancement', color: 'GREEN' },
    chore: { name: 'Chore', color: 'YELLOW' },
  };

  const typeCaches = new Map();
  const typeCache = (repo) => {
    if (typeCaches.has(repo)) return typeCaches.get(repo);
    const key = `ghut-types:${repo}`;
    const entries = readJson(localStorage, key, {});
    const cache = {
      get: (number) => entries[number]?.types,
      fresh: (number) => Date.now() - (entries[number]?.at ?? 0) < TYPE_CACHE_MS,
      set: (number, types) => {
        entries[number] = { at: Date.now(), types };
      },
      save: () =>
        writeJson(
          localStorage,
          key,
          Object.fromEntries(Object.entries(entries).filter(([, entry]) => Date.now() - entry?.at < TYPE_KEPT_MS)),
        ),
    };
    typeCaches.set(repo, cache);
    return cache;
  };

  // When a pull request closes one issue, GitHub links straight to that issue's page data. With several issues, it
  // doesn't give a link, and labels decide.
  const resolveTypes = async (pr) => {
    if (pr.linkedIssueCount === 1 && pr.linkedIssueUrl) {
      const issue = await getPayload(pr.linkedIssueUrl).then(
        (p) => p.issueViewerRoute?.data?.repository?.issue,
        () => null,
      );
      // Type names carry a sort prefix, such as `2. Bug`.
      if (issue?.issueType?.name) {
        return [{ name: issue.issueType.name.replace(/^\d+\.\s*/, ''), color: issue.issueType.color }];
      }
    }
    return (pr.labels ?? []).map((label) => LABEL_TYPES[label.name.toLowerCase()]).filter(Boolean);
  };

  // The list's own data, for labels and closing issues: the copy GitHub embedded in the page when it covers these
  // rows, or else a request for it.
  const listData = async (numbers) => {
    try {
      const embedded = document.querySelector('script[data-target="react-app.embeddedData"]');
      const results = JSON.parse(embedded?.textContent ?? 'null')?.payload?.repoPullsDashboardContentRoute?.results;
      if (results && numbers.every((n) => results.some((pr) => pr.number === n))) return results;
    } catch {
      // A copy the script cannot read means a request instead.
    }
    return (await getPayload(location.pathname + location.search)).repoPullsDashboardContentRoute.results;
  };

  // Resolves into `types` the types the cache lacks or last checked over six hours ago, for listed pull requests and
  // stack members outside the list, and says whether it resolved any.
  const loadTypes = async (cache, types, numbers, extras) => {
    const missing = numbers.filter((n) => !cache.fresh(n));
    const data = extras.filter((pr) => !cache.fresh(pr.number));
    if (missing.length) data.push(...(await listData(missing)).filter((pr) => missing.includes(pr.number)));
    try {
      await pooled(
        data.map((pr) => async () => {
          const resolved = await resolveTypes(pr);
          types.set(pr.number, resolved);
          cache.set(pr.number, resolved);
        }),
        REQUESTS_AT_ONCE,
      );
    } finally {
      if (data.length) cache.save();
    }
    return data.length > 0;
  };

  const collapsed = () => new Set(readJson(localStorage, COLLAPSED_KEY, []));
  const toggleCollapsed = (key) => {
    const keys = collapsed();
    if (!keys.delete(key)) keys.add(key);
    writeJson(localStorage, COLLAPSED_KEY, [...keys]);
  };

  const element = (tag, className, text) => {
    const node = document.createElement(tag);
    node.className = className;
    if (text) node.textContent = text;
    return node;
  };

  const icon = (className, path) => {
    const node = element('span', className);
    node.innerHTML = svg(path);
    return node;
  };

  // Type chips lead the row in a fixed-width column. The column is there from the first pass, before any type is
  // known. The title therefore never moves when the chips arrive.
  const addTypes = (row, types = []) => {
    const heading = row.querySelector(TITLE_LINK)?.closest('h3, h4');
    if (!heading) return;
    const names = types.map((type) => `${type.name}:${type.color}`).join(',');
    let chips = row.querySelector('.ghut-types');
    if (chips?.dataset.types === names) return;
    if (!chips) {
      chips = element('span', 'ghut-types');
      heading.before(chips);
    }
    chips.dataset.types = names;
    chips.replaceChildren(
      ...types.map((type) => {
        const chip = element('span', 'ghut-type', type.name);
        chip.style.setProperty(
          '--ghut-colour',
          `var(--display-${type.color?.toLowerCase()}-fgColor, var(--fgColor-muted))`,
        );
        return chip;
      }),
    );
  };

  // The status takes over GitHub's review column, directly after the stack column. While GitHub fills in the row's
  // review and checks, the chip keeps the last status it showed for the pull request, then follows what GitHub gives.
  const lastKinds = store('ghut-kinds');
  const addStatus = (row, info) => {
    const cell = row.querySelector('[class*="metadataReview"]');
    if (!cell) return;
    const id = `${layout.repo}#${info.number}`;
    // The row shows its assignees from the start. A turn therefore skips the memory.
    const turn = turnOf(info);
    let kind = turn ?? statusOf(info);
    const last = lastKinds.get(id);
    if (!turn && info.loading) {
      if (kind && STATUSES[last]) kind = last;
    } else if (!turn && info.loading === false && kind && last !== kind) {
      // Only a row GitHub has filled is remembered. A stack member outside the list may have no status yet.
      lastKinds.set(id, kind);
    }
    const [text, description] = STATUSES[kind] ?? [];
    const title = turn ? `Assigned to ${info.assignees.join(', ')}` : description;
    const current = cell.querySelector(':scope > .ghut-status');
    if (current?.dataset.kind === (kind ?? undefined) && current?.title === title) return;
    current?.remove();
    if (!kind) return;
    const chip = icon(`ghut-status ghut-status-${kind}`, PATHS[STATUS_ICONS[kind]]);
    chip.append(element('span', 'ghut-status-text', text));
    chip.dataset.kind = kind;
    chip.title = title;
    cell.append(chip);
  };

  // Unresolved review threads on an open pull request that is out of draft, as a counter on the corner of the row's
  // comment icon.
  const addThreads = (row, info) => {
    const cell = row.querySelector('svg[aria-label$=" comments"]')?.parentElement;
    if (!cell) return;
    const count = (info.open && !info.isDraft && openThreadsOf(layout.repo, info.number, !info.loading)) || 0;
    const current = cell.querySelector(':scope > .ghut-threads');
    if (Number(current?.textContent ?? 0) === count) return;
    current?.remove();
    if (!count) return;
    const counter = element('span', 'ghut-threads', String(count));
    counter.title = `${count} unresolved ${count === 1 ? 'thread' : 'threads'}`;
    cell.append(counter);
  };

  const rowSelector = (number) => `ul[data-ghut-grouped] > li:has(${TITLE_LINK}[href$="/pull/${number}"])`;

  // The items are headers and rows in display order. Only the visible ones decide where an author card or a stack card
  // closes, so collapsing a group moves the closing edge to the item above it.
  let layout = null;
  const rowStyle = document.createElement('style');

  const writeLayout = () => {
    if (!rowStyle.isConnected) (document.head ?? document.documentElement).append(rowStyle);
    if (!layout) {
      rowStyle.textContent = '';
      return;
    }
    const keys = collapsed();
    const visible = layout.items.filter((item) => !item.keys.some((key) => keys.has(key)));
    const lastInAuthor = new Set();
    const lastInStack = new Set();
    visible.forEach((item, i) => {
      const next = visible[i + 1];
      if (item.authorKey && next?.authorKey !== item.authorKey) lastInAuthor.add(item);
      if (item.kind === 'row' && next?.stackKey !== item.stackKey) lastInStack.add(item);
    });

    const rules = [];
    for (const item of layout.items) {
      const shown = visible.includes(item);
      if (item.kind === 'header') {
        item.node.style.display = shown ? '' : 'none';
        item.node.setAttribute('aria-expanded', String(!keys.has(item.key)));
        item.node.classList.toggle('ghut-author-last', lastInAuthor.has(item));
        continue;
      }
      const selector = rowSelector(item.number);
      let css = `order:${item.order};`;
      if (!shown) css += 'display:none;';
      if (item.authorKey) css += `border-inline:1px solid ${BORDER};`;
      if (lastInAuthor.has(item)) css += `border-bottom:1px solid ${BORDER};border-radius:0 0 6px 6px;`;
      if (item.isDraft) {
        css += 'opacity:.55;';
        rules.push(`${selector}:hover{opacity:1}`);
      }
      if (item.stackKey) {
        const last = lastInStack.has(item);
        css += `isolation:isolate;padding-inline:12px;${last ? 'padding-bottom:8px;' : ''}`;
        if (!lastInAuthor.has(item)) css += 'border-bottom:0;';
        const edge = last ? 'border-radius:0 0 6px 6px;' : 'border-bottom-color:var(--borderColor-muted);';
        // The card replaces GitHub's own ::before, its unread bar, so the card draws that bar on its inner edge.
        rules.push(
          `${selector}::before{content:"";position:absolute;inset:0 12px ${last ? '8px' : '0'};width:auto;` +
            `z-index:-1;background:color-mix(in srgb,var(--bgColor-muted) 55%,transparent);border:1px solid ${BORDER};` +
            `border-top:0;${edge}}`,
        );
        rules.push(
          `${selector}[class*="unreadBorder"]::before{box-shadow:inset 3px 0 0 var(--bgColor-accent-emphasis)}`,
        );
      } else {
        css += 'padding-inline-end:12px;';
      }
      rules.push(`${selector}{${css}}`);
    }
    rowStyle.textContent = rules.join('\n');
  };

  const header = (className, key, parts) => {
    const node = element('li', `ghut-header ${className}`);
    const toggle = element('button', 'ghut-toggle');
    toggle.type = 'button';
    toggle.innerHTML = svg(PATHS.chevron);
    const inner = element('div', 'ghut-header-inner');
    inner.append(toggle, ...parts);
    node.append(inner);
    node.addEventListener('click', (event) => {
      if (event.target.closest('a')) return;
      toggleCollapsed(key);
      writeLayout();
    });
    return node;
  };

  const stackHeader = (repo, stack) => {
    const title = element('a', 'ghut-stack-title', stack.title);
    title.href = stack.url;
    const size = stack.size ?? stack.pullRequests.length;
    const merged = size - (stack.unmergedCount ?? size);
    const progress = element('span', 'ghut-stack-progress');
    for (let i = 0; i < size; i++) progress.append(element('span', i < merged ? 'merged' : ''));
    const pullRequests = size === 1 ? 'pull request' : 'pull requests';
    return header('ghut-stack-header', `${repo}#${stack.number}`, [
      icon('ghut-stack-icon', PATHS.stack),
      title,
      element('span', 'ghut-meta', `Stack #${stack.number} · ${size} ${pullRequests} into ${stack.baseRefName}`),
      progress,
      element('span', 'ghut-meta', `${merged} / ${size} merged`),
    ]);
  };

  const authorHeader = (repo, author, count) => {
    const avatar = element('img', '');
    avatar.src = `https://github.com/${author.login}.png?size=40`;
    avatar.alt = '';
    return header('ghut-author-header', `${repo}@${author.login}`, [
      avatar,
      element('span', 'ghut-author-name', author.name),
      element('span', 'ghut-meta', `${count} ${count === 1 ? 'pull request' : 'pull requests'}`),
    ]);
  };

  // React writes a value such as `4/6` as separate text nodes, so this swaps all the element's own text at once.
  const replaceText = (parent, text) => {
    [...parent.childNodes]
      .filter((child) => child.nodeType === Node.TEXT_NODE)
      .forEach((child) => {
        child.remove();
      });
    parent.append(text);
  };

  const placeholder = (list) =>
    list.querySelector('[class*="emptyPlaceholder"]')?.cloneNode(true) ?? element('span', '', '—');

  // Draws an open stack member that this list leaves out, either on another page or filtered out. The new row is a copy
  // of one of GitHub's rows with every field rewritten. Its columns therefore line up. Its checkbox is off, because
  // GitHub's bulk actions cannot see it. A field the copy lacks stays as it is.
  const extraRow = (list, repo, pr, info) => {
    const rows = [...list.children].filter((row) => !row.matches(OWN_ROWS));
    const template = rows.find((row) => row.querySelector('[aria-label^="Pull request stack"]')) ?? rows[0];
    const node = template.cloneNode(true);
    for (const child of [node, ...node.querySelectorAll('*')]) {
      for (const name of [
        'id',
        'for',
        'aria-labelledby',
        'aria-describedby',
        'data-hovercard-url',
        'data-hovercard-type',
      ]) {
        child.removeAttribute(name);
      }
    }
    node.classList.remove(...[...node.classList].filter((name) => name.startsWith('unreadBorder')));
    node.classList.add('ghut-extra');
    node.setAttribute('aria-label', pr.title);
    node.querySelectorAll('.ghut-types, .ghut-status, .ghut-threads').forEach((chip) => {
      chip.remove();
    });

    const link = node.querySelector(TITLE_LINK);
    link.href = pr.permalink;
    (link.querySelector('span span') ?? link).textContent = pr.title;
    node.querySelector('[class*="trailingBadgesContainer"]')?.replaceChildren();

    const checkbox = node.querySelector('input[type="checkbox"]');
    if (checkbox) {
      checkbox.checked = false;
      checkbox.disabled = true;
      checkbox.setAttribute('aria-label', `Not in this list: ${pr.title}`);
    }

    const stateLabel = pr.isDraft ? 'Draft pull request' : 'Open pull request';
    const stateIcon = list.querySelector(`:scope > li:not(.ghut-extra) svg[aria-label="${stateLabel}"]`);
    if (stateIcon) node.querySelector('svg[aria-label$="pull request"]')?.replaceWith(stateIcon.cloneNode(true));

    const number = node.querySelector('[class*="leftMetadataText"]');
    if (number?.firstElementChild) number.firstElementChild.textContent = `#${pr.number}`;
    const author = node.querySelector('a[data-testid="author-filter-link"]');
    if (author) {
      author.textContent = info.name;
      author.href = `/${repo}/pulls?q=${encodeURIComponent(`is:pr author:${info.login}`)}`;
      author.setAttribute('aria-label', `Filter by author ${info.name}`);
    }
    number?.parentElement.append(element('span', 'ghut-meta ghut-extra-note', '· not in this list'));

    const stackButton = node.querySelector('[aria-label^="Pull request stack"]');
    if (stackButton) {
      stackButton.setAttribute('aria-label', `Pull request stack, position ${pr.stackPosition} of ${pr.stackSize}`);
      replaceText(stackButton, `${pr.stackPosition}/${pr.stackSize}`);
    }
    node.querySelector('[class*="metadataReview"]')?.replaceChildren(placeholder(list));

    const cell = node.querySelector('[class*="metadataStatus"]');
    const button = cell?.querySelector('button');
    const [iconClass, colour, path] = CHECK_ICONS[info.ci] ?? [];
    if (button && path) {
      const count = `${info.checks.successCount}/${info.checks.totalCount}`;
      button.setAttribute('aria-label', `${count} checks passing`);
      const label = button.querySelector('[class*="Button-Label"]');
      if (label) label.textContent = count;
      const mark = button.querySelector('svg');
      if (mark)
        mark.outerHTML = svg(path).replace('<svg ', `<svg class="octicon ${iconClass}" style="color:${colour}" `);
    } else {
      cell?.replaceChildren(placeholder(list));
    }

    const comments = node.querySelector('svg[aria-label$=" comments"]');
    if (comments) {
      comments.setAttribute('aria-label', `${pr.commentCount} comments`);
      replaceText(comments.parentElement, ` ${pr.commentCount}`);
    }
    node.querySelector('[class*="metadataAssignees"]')?.replaceChildren(
      ...(pr.assignees ?? []).map((assignee) => {
        const avatar = element('img', 'ghut-avatar');
        avatar.src = assignee.avatarUrl;
        avatar.alt = assignee.login;
        return avatar;
      }),
    );
    return node;
  };

  // GitHub re-renders rows, which drops the chips. Every pass therefore puts back what is missing and follows GitHub's
  // review and checks as they arrive. Thread counters come after every status. The statuses' requests therefore go
  // first.
  const addAllChips = (list) => {
    if (layout?.list !== list) return;
    if (layout.extrasWait && !list.querySelector(`:scope > li:not(${OWN_ROWS}) [class*="Skeleton"]`))
      layout.drawExtras();
    const rows = [];
    for (const row of list.children) {
      if (row.matches('.ghut-header')) continue;
      const info = row.matches('.ghut-extra') ? layout.extras.get(row) : readRow(row);
      if (!info) continue;
      addTypes(row, layout.types.get(info.number));
      addStatus(row, info);
      rows.push([row, info]);
    }
    for (const [row, info] of rows) addThreads(row, info);
  };

  const clearList = (list) => {
    list.querySelectorAll(`:scope > :is(${OWN_ROWS}), .ghut-types, .ghut-status, .ghut-threads`).forEach((node) => {
      node.remove();
    });
    delete list.dataset.ghutGrouped;
    delete list.dataset.ghutAuthors;
  };

  // Units in list order: an unstacked pull request, or a whole stack at its first listed member. Outside a closed view,
  // a stack also takes its open members that are not in the list.
  const buildUnits = (rows, stacks, fillStacks) => {
    const listed = new Map(rows.map((info) => [info.number, info]));
    const units = [];
    const seen = new Set();
    for (const info of rows) {
      const stacked = stacks.get(info.number);
      if (!stacked) {
        units.push({ author: info.login, members: [{ number: info.number }] });
        continue;
      }
      if (seen.has(stacked.stack.number)) continue;
      seen.add(stacked.stack.number);
      const members = stacked.stack.pullRequests
        .filter((pr) => listed.has(pr.number) || (fillStacks && pr.state === OPEN))
        .sort((a, b) => b.stackPosition - a.stackPosition)
        .map((pr) => (listed.has(pr.number) ? { number: pr.number } : { number: pr.number, extra: pr }));
      units.push({ author: stacked.stack.author ?? info.login, stack: stacked.stack, members });
    }
    return units;
  };

  // GitHub's own rows, by their links: cheap enough to check on every change to the page.
  const rowsKey = (list) =>
    [...list.querySelectorAll(`:scope > li:not(.ghut-extra) ${TITLE_LINK}`)]
      .map((link) => link.getAttribute('href'))
      .join(' ');

  // Each new set of rows starts a pass. A pass that outlives its list, or is overtaken by a newer pass, stops.
  let generation = 0;

  const groupList = () => {
    const match = LIST_PATH.exec(location.pathname);
    // The wide column holds from a list page's first frame, before its rows arrive.
    document.documentElement?.toggleAttribute('data-ghut-list', Boolean(match));
    const list = match && document.querySelector(TITLE_LINK)?.closest('ul');
    if (!list) {
      document.querySelectorAll('ul[data-ghut-signature]').forEach((stale) => {
        clearList(stale);
        delete stale.dataset.ghutSignature;
        delete stale.dataset.ghutRows;
      });
      if (layout) {
        layout = null;
        writeLayout();
      }
      return;
    }
    list.dataset.ghutRows = rowsKey(list);
    const repo = `${match[1]}/${match[2]}`;
    addTabs(repo, list);
    const rows = [...list.children]
      .filter((row) => !row.matches(OWN_ROWS))
      .map(readRow)
      .filter(Boolean);
    const numbers = rows.map((info) => info.number);
    // Only new rows, or a row whose state or author GitHub has since filled in, regroup the list. A new address over
    // the old rows changes nothing until GitHub swaps them.
    const signature = `${repo}:${rows.map((info) => [info.number, info.open, info.isDraft, info.login]).join(';')}`;
    if (list.dataset.ghutSignature === signature) {
      addAllChips(list);
      return;
    }
    list.dataset.ghutSignature = signature;
    const run = ++generation;
    const current = () => run === generation && list.isConnected && list.dataset.ghutSignature === signature;

    // A stack refresh that differs regroups the list.
    const regroup = () => {
      if (current()) {
        delete list.dataset.ghutSignature;
        schedule();
      }
    };
    // A step that fails leaves GitHub's own list. New rows or new stacks try again.
    try {
      drawGroups(list, repo, rows, numbers, current, regroup);
    } catch (error) {
      console.warn('[GitHub UI Tweaks] The pull request list could not be grouped:', error);
      clearList(list);
      layout = null;
      writeLayout();
    }
  };

  const drawGroups = (list, repo, rows, numbers, current, regroup) => {
    const stacks = stacksByNumber(loadStacks(repo, regroup));
    // A list with an open pull request fills its stacks; a list of closed ones shows only what it lists.
    const units = buildUnits(
      rows,
      stacks,
      rows.some((info) => info.open),
    );
    const me = viewer();
    const authors = [...new Set(units.map((unit) => unit.author))].sort((a, b) => (b === me) - (a === me));
    const byAuthor = authors.length > 1;
    const names = new Map(rows.map((info) => [info.login, info.name]));
    const items = [];
    const extras = new Map();
    const extraData = [];
    let order = 0;
    const add = (node, item) => {
      if (node) {
        node.style.order = item.order;
        list.append(node);
      }
      items.push({ ...item, node });
    };
    // The old grouping goes and the new one is drawn in the same frame. The list therefore never shows ungrouped.
    clearList(list);
    for (const login of authors) {
      // Lone pull requests first, then stacks, each in list order.
      const own = units.filter((unit) => unit.author === login).sort((a, b) => Boolean(a.stack) - Boolean(b.stack));
      const authorKey = byAuthor ? `${repo}@${login}` : null;
      const keys = authorKey ? [authorKey] : [];
      if (byAuthor) {
        const name =
          names.get(login) ??
          own.flatMap((u) => u.members).find((m) => m.extra?.author?.displayLogin === login)?.extra.author
            .displayName ??
          login;
        const count = own.reduce((sum, unit) => sum + unit.members.length, 0);
        add(authorHeader(repo, { login, name }, count), {
          kind: 'header',
          key: authorKey,
          keys: [],
          authorKey,
          order: order++,
        });
      }
      for (const unit of own) {
        if (!unit.stack) {
          const { isDraft } = rows.find((info) => info.number === unit.members[0].number);
          add(null, { kind: 'row', number: unit.members[0].number, keys, authorKey, isDraft, order: order++ });
          continue;
        }
        const stackKey = `${repo}#${unit.stack.number}`;
        const node = stackHeader(repo, unit.stack);
        node.classList.toggle('ghut-in-author', byAuthor);
        add(node, { kind: 'header', key: stackKey, keys, authorKey, order: order++ });
        for (const member of unit.members) {
          const isDraft = member.extra
            ? Boolean(member.extra.isDraft)
            : rows.find((i) => i.number === member.number).isDraft;
          if (member.extra) extraData.push(member.extra);
          add(null, {
            kind: 'row',
            number: member.number,
            extra: member.extra,
            stackKey,
            keys: [...keys, stackKey],
            authorKey,
            isDraft,
            order: order++,
          });
        }
      }
    }

    // Stack members missing from the list are drawn at once, with the last status kept for each. A copy of
    // a row GitHub is still filling has no checks to rewrite, so `extrasWait` draws them again once the rows fill.
    let statuses = readJson(localStorage, statusKey(repo), {});
    const drawExtras = () => {
      extras.forEach((_info, node) => {
        node.remove();
      });
      extras.clear();
      for (const item of items.filter((i) => i.extra)) {
        const info = fromData(item.extra, statuses[item.extra.id]);
        try {
          const node = extraRow(list, repo, item.extra, info);
          node.style.order = item.order;
          list.append(node);
          extras.set(node, info);
        } catch (error) {
          console.warn(`[GitHub UI Tweaks] Could not draw #${item.number} in its stack:`, error);
        }
      }
      layout.extrasWait = Boolean(
        extras.size && list.querySelector(`:scope > li:not(${OWN_ROWS}) [class*="Skeleton"]`),
      );
    };

    // Types the cache holds are drawn at once, and the rest follow.
    const typeStore = typeCache(repo);
    const types = new Map();
    for (const number of [...numbers, ...extraData.map((pr) => pr.number)]) {
      const cached = typeStore.get(number);
      if (cached) types.set(number, cached);
    }

    list.dataset.ghutGrouped = '';
    if (byAuthor) list.dataset.ghutAuthors = '';
    layout = { list, repo, items, extras, types, drawExtras, extrasWait: false };
    drawExtras();
    writeLayout();
    addAllChips(list);
    markTime(`grouped ${numbers.length}`);

    if (extraData.length) {
      loadStatus(repo, extraData).then(
        (fresh) => {
          const changed = extraData.some((pr) => JSON.stringify(fresh[pr.id]) !== JSON.stringify(statuses[pr.id]));
          if (!current() || !changed) return;
          statuses = fresh;
          drawExtras();
          addAllChips(list);
          markTime('extras');
        },
        (error) => console.warn('[GitHub UI Tweaks] Stack members outside the list have no status:', error),
      );
    }
    loadTypes(typeStore, types, numbers, extraData).then(
      (added) => {
        if (!current() || !added) return;
        addAllChips(list);
        markTime('types');
      },
      (error) => {
        if (current()) console.warn('[GitHub UI Tweaks] The pull request list has no types:', error);
      },
    );
  };

  // State tabs that replace GitHub's Open and Closed. All is every open pull request, Open leaves drafts to the Drafts
  // tab, and Closed holds closed and merged. Each tab keeps the rest of the query, such as an author or label filter,
  // and swaps only the state qualifiers.
  const STATE_TOKEN = /^-?(?:(?:is|state):(?:open|closed|merged|unmerged|draft)|draft:(?:true|false))$/i;
  const TABS = [
    { label: 'All', tokens: ['is:open'] },
    { label: 'Open', tokens: ['is:open', 'draft:false'] },
    { label: 'Drafts', tokens: ['is:open', 'draft:true'] },
    { label: 'Closed', tokens: ['is:closed'] },
  ];

  const filterInput = () => document.getElementById('repo-pulls-dashboard-filter-input');

  const splitQuery = (query) => {
    const tokens = query.trim().split(/\s+/).filter(Boolean);
    return {
      base: tokens.filter((token) => !STATE_TOKEN.test(token)),
      state: tokens
        .filter((token) => STATE_TOKEN.test(token))
        .map((token) => token.toLowerCase().replace(/^state:/, 'is:')),
    };
  };

  // A query with no state, which lists everything ever opened, matches no tab.
  const activeTab = (state) => {
    if (state.includes('is:closed') || state.includes('is:merged')) return 'Closed';
    if (state.includes('draft:true') || state.includes('is:draft')) return 'Drafts';
    if (state.includes('draft:false')) return 'Open';
    return state.includes('is:open') ? 'All' : null;
  };

  // Counts are kept for the session, so moving between tabs shows the last ones at once. Counts older than a minute
  // are asked for again.
  const countsKey = (repo, base) => `ghut-counts:${repo}|${base.join(' ')}`;
  const loadCounts = async (repo, base) => {
    const route = (tokens) =>
      getPayload(`/${repo}/pulls?q=${encodeURIComponent([...base, ...tokens].join(' '))}`).then(
        (payload) => payload.repoPullsDashboardContentRoute,
      );
    const [all, drafts] = await Promise.all([route([]), route(['is:open', 'draft:true'])]);
    const counts = {
      All: all.openCount,
      Open: all.openCount - drafts.openCount,
      Drafts: drafts.openCount,
      Closed: all.closedCount,
    };
    writeJson(sessionStorage, countsKey(repo, base), { at: Date.now(), counts });
    return counts;
  };

  // Runs the tab's query through GitHub's own filter box. The list then updates in place. A modified click follows the
  // link, and so does any click the filter box cannot take.
  const runQuery = (event, query) => {
    const input = filterInput();
    if (!input || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    try {
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value').set.call(input, query);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
      event.preventDefault();
    } catch (error) {
      console.warn('[GitHub UI Tweaks] The filter box did not take the tab, so the link loads instead:', error);
    }
  };

  // GitHub's Open and Closed links, as the smallest element around both that has no rows inside. GitHub nests them
  // differently after an in-page navigation. The script therefore finds them by their queries and not by layout.
  const stateLinks = (repo, list) => {
    const links = [
      ...(list.closest('[class*="listContainer"]')?.querySelectorAll(`a[href^="/${repo}/pulls?"]`) ?? []),
    ].filter((link) => !list.contains(link));
    const has = (word) => links.find((link) => new URL(link.href).searchParams.get('q')?.includes(word));
    const open = has('open');
    const closed = has('closed');
    let holder = open;
    while (holder && closed && !holder.contains(closed)) holder = holder.parentElement;
    return holder && closed && !holder.contains(list) ? holder : null;
  };

  // The tabs follow the query GitHub has applied, which is usually the URL's query. A view such as Assigned to me
  // doesn't have one in its URL. There, the tabs read the filter box when the view loads. Typing in the box therefore
  // changes nothing until GitHub runs the search.
  const addTabs = (repo, list) => {
    const container = list.closest('[class*="listContainer"]');
    const view = location.pathname + location.search;
    const existing = container?.querySelector('.ghut-tabs');
    if (existing?.dataset.view === view) return;
    const states = stateLinks(repo, list);
    if (!states) return;
    existing?.remove();
    states.dataset.ghutReplaced = '';

    const query = new URLSearchParams(location.search).get('q') ?? filterInput()?.value ?? 'is:pr is:open';
    const { base, state } = splitQuery(query);
    const active = activeTab(state);
    const tabs = element('nav', 'ghut-tabs');
    tabs.dataset.view = view;
    tabs.setAttribute('aria-label', 'Pull request state');
    const counters = {};
    for (const tab of TABS) {
      const tabQuery = [...base, ...tab.tokens].join(' ');
      const link = element('a', 'ghut-tab', tab.label);
      link.href = `/${repo}/pulls?q=${encodeURIComponent(tabQuery)}`;
      if (tab.label === active) link.setAttribute('aria-current', 'page');
      link.addEventListener('click', (event) => runQuery(event, tabQuery));
      counters[tab.label] = element('span', 'ghut-tab-count');
      link.append(counters[tab.label]);
      tabs.append(link);
    }
    states.after(tabs);
    const show = (counts) =>
      TABS.forEach(({ label }) => {
        counters[label].textContent = counts[label]?.toLocaleString() ?? '';
      });
    const cached = readJson(sessionStorage, countsKey(repo, base), null);
    if (cached) show(cached.counts);
    if (Date.now() - (cached?.at ?? 0) > FRESH_MS) {
      loadCounts(repo, base)
        .then(show)
        .catch((error) => console.warn('[GitHub UI Tweaks] The state tabs have no counts:', error));
    }
  };

  let scheduled = false;
  const schedule = () => {
    if (!scheduled) {
      scheduled = true;
      requestAnimationFrame(() => {
        scheduled = false;
        groupList();
      });
    }
  };

  // GitHub swaps rows with React and changes pages without reloading. New rows are grouped at once, before the frame
  // that would paint them bare. Every other change waits for the next frame, and the signature check stops the script's
  // own insertions from regrouping the list.
  new MutationObserver(() => {
    const list = LIST_PATH.test(location.pathname) && document.querySelector(TITLE_LINK)?.closest('ul');
    if (list && list.dataset.ghutRows !== rowsKey(list)) groupList();
    else schedule();
  }).observe(document, { childList: true, subtree: true });
  groupList();
})();
