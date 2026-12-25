// Benchmarks pr-list.js as the installed extension draws it. Run this file in the page, from DevTools or Claude in
// Chrome, on a repository's pull request list, then call `ghutBench.tabSwitch('Open')` once per sample and
// `ghutBench.summary()` for the medians. It watches from outside the extension, so it measures what the reader sees.
// The page cannot see the extension's requests or drawing steps. This file reads those from the extension's own timing
// marks.
//
// `ghutBench.load()` reports a full page load. Run it after the page has settled.
//
// One sample clicks a state tab and reports, in milliseconds after the click:
//   rows      GitHub's new rows replace the old ones, or its skeleton.
//   grouped   the extension has grouped them.
//   ungroups  times the list lost its grouping after the click.
//   bareFrames   painted frames in which the new rows stood ungrouped, or a row had no type column or status.
//   filled    GitHub has filled every row's review and checks.
//   header, status, types, threads, extra   the extension's last insertion of each kind.
//   settled   the last change of any kind inside the list.
//   moves, lastMove   frames in which position or width changed, for the list or for a tracked row once
//             the new rows are in.
//   shifts, cls, lastShift   layout shifts the browser reports, with the elements that moved.
//   groupings, requests, peak, lastRequest   the extension's regroupings, its requests, the most in flight at once,
//             and when the last one ended.
window.ghutBench = (() => {
  const TITLE_LINK = 'a[data-testid="listitem-title-link"]';
  const KINDS = {
    header: 'ghut-header',
    status: 'ghut-status',
    types: 'ghut-types',
    threads: 'ghut-threads',
    extra: 'ghut-extra',
  };
  const QUIET_MS = 1500;
  const TIMEOUT_MS = 12_000;
  const samples = [];

  // GitHub keeps the old list in the page, hidden, while it shows a skeleton.
  const listOf = () => {
    const list = document.querySelector(TITLE_LINK)?.closest('ul');
    return list?.getClientRects().length ? list : null;
  };
  // GitHub's own rows, without the extension's copies of stack members from other pages.
  const rowsKey = (list) =>
    [...(list?.querySelectorAll(`:scope > li:not(.ghut-extra) ${TITLE_LINK}`) ?? [])]
      .map((link) => link.getAttribute('href'))
      .join(' ');
  const describe = (node) =>
    node?.nodeType === 1
      ? `${node.tagName.toLowerCase()}.${[...node.classList]
          .slice(0, 2)
          .join('.')
          .replace(/[-_]+[A-Za-z0-9]{5,}/g, '')}`
      : 'gone';
  const rect = (node) => {
    const box = node?.getBoundingClientRect();
    return box ? [box.x, box.y, box.width].map(Math.round).join(',') : 'none';
  };

  // The extension's marks from `since`, in milliseconds on the page's clock: its groupings, and its requests with the
  // most in flight at once.
  const marksSince = (since) => {
    const marks = JSON.parse(document.documentElement.dataset.ghutMarks ?? '[]').filter(([, at]) => at >= since);
    let flying = 0;
    let peak = 0;
    for (const [name] of marks) {
      if (name.startsWith('> ')) peak = Math.max(peak, ++flying);
      if (name.startsWith('< ')) flying = Math.max(0, flying - 1);
    }
    const ends = marks.filter(([name]) => name.startsWith('< '));
    return {
      groupings: marks.filter(([name]) => name.startsWith('grouped')).length,
      firstGrouping: marks.filter(([name]) => name.startsWith('grouped')).map(([, at]) => Math.round(at - since))[0],
      requests: marks.filter(([name]) => name.startsWith('> ')).length,
      peak,
      lastRequest: ends.length ? Math.round(ends.at(-1)[1] - since) : undefined,
    };
  };

  // A full page load, on the page's own clock: when the page first painted, when the extension first grouped, and
  // every layout shift with the elements that moved.
  const load = async () => {
    const shifts = [];
    const observer = new PerformanceObserver((entries) => {
      for (const entry of entries.getEntries()) {
        shifts.push([
          Math.round(entry.startTime),
          Number(entry.value.toFixed(4)),
          entry.sources
            .slice(0, 3)
            .map((source) => describe(source.node))
            .join(' '),
        ]);
      }
    });
    observer.observe({ type: 'layout-shift', buffered: true });
    await new Promise((resolve) => {
      setTimeout(resolve, 300);
    });
    observer.disconnect();
    const paint = performance.getEntriesByType('paint').find((entry) => entry.name === 'first-contentful-paint');
    const marks = marksSince(0);
    return {
      firstPaint: Math.round(paint?.startTime ?? 0),
      ...marks,
      shifts,
      cls: Number(shifts.reduce((sum, shift) => sum + shift[1], 0).toFixed(4)),
      lastShift: shifts.at(-1)?.[0],
    };
  };

  // The extension's caches the page can reach. Its approvals and thread counts also live in the content script's
  // memory, which only a page reload clears.
  const clearCaches = () => {
    for (const storage of [sessionStorage, localStorage]) {
      Object.keys(storage)
        .filter((key) => /^ghut-(stacks|types|counts|approvals|threads|status)/.test(key))
        .forEach((key) => {
          storage.removeItem(key);
        });
    }
  };

  const tabSwitch = async (label, { cold = false } = {}) => {
    const tab = [...document.querySelectorAll('.ghut-tab')].find((link) => link.firstChild.textContent === label);
    if (!tab) throw new Error(`No ${label} tab`);
    if (document.visibilityState !== 'visible') throw new Error('The tab is hidden, so its frames do not run');
    if (cold) clearCaches();

    // The rows of the tab being left tell the old list from the new one.
    const before = rowsKey(listOf());
    const sample = { label, cold, ungroups: 0, bareFrames: 0, shifts: [] };
    let grouped = true;
    const last = {};
    let start = 0;
    let fresh = false;
    let lastChange = 0;
    const now = () => Math.round(performance.now() - start);
    const once = (name) => {
      sample[name] ??= now();
    };

    const shifts = new PerformanceObserver((entries) => {
      for (const entry of entries.getEntries()) {
        sample.shifts.push([
          Math.round(entry.startTime - start),
          Number(entry.value.toFixed(4)),
          entry.sources
            .slice(0, 3)
            .map((source) => describe(source.node))
            .join(' '),
        ]);
      }
    });
    const changes = new MutationObserver((records) => {
      const list = listOf();
      const groupedNow = list?.dataset.ghutGrouped !== undefined;
      if (grouped && !groupedNow) sample.ungroups++;
      grouped = groupedNow;
      if (!fresh && rowsKey(list) !== before) fresh = true;
      if (!fresh) return;
      lastChange = now();
      if (!list) return;
      once('rows');
      if (groupedNow) once('grouped');
      if (!list.querySelector('[class*="Skeleton"]')) once('filled');
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node.nodeType !== 1) continue;
          for (const [kind, className] of Object.entries(KINDS))
            if (node.classList.contains(className)) last[kind] = now();
        }
      }
    });

    // What each frame painted. The script reads it immediately after the paint. The reading then includes the
    // extension's own work in that frame. A row is found again every frame by its pull request, since GitHub replaces
    // its element.
    let tracked = null;
    let positions = '';
    let moves = 0;
    let running = true;
    const painted = new MessageChannel();
    const frame = () => {
      if (running) painted.port2.postMessage(null);
    };
    painted.port1.onmessage = () => {
      if (!running) return;
      const list = listOf();
      if (list) {
        const bare =
          fresh &&
          (list.dataset.ghutGrouped === undefined ||
            list.querySelector(':scope > li:not(.ghut-header):not(:has(.ghut-types, .ghut-status))'));
        if (bare) sample.bareFrames++;
        if (fresh) tracked ??= list.querySelector(TITLE_LINK)?.getAttribute('href');
        const title = tracked && list.querySelector(`${TITLE_LINK}[href="${tracked}"]`);
        const row = title?.closest('li');
        const next = [
          rect(list),
          rect(title),
          rect(row?.querySelector('[class*="metadataReview"]')),
          rect(row?.querySelector('[class*="metadataUtility"]')),
        ].join(' ');
        if (positions && next !== positions) {
          moves++;
          sample.lastMove = now();
        }
        positions = next;
      }
      requestAnimationFrame(frame);
    };

    shifts.observe({ type: 'layout-shift' });
    changes.observe(document.documentElement, { childList: true, subtree: true });
    start = performance.now();
    requestAnimationFrame(frame);
    tab.click();
    await new Promise((resolve) => {
      const check = setInterval(() => {
        // Type chips come last on a cold cache, after a gap longer than the quiet time.
        const typed = listOf()?.querySelector('.ghut-types');
        const done = sample.filled !== undefined && typed && now() - lastChange > QUIET_MS;
        if (done || now() > TIMEOUT_MS) {
          clearInterval(check);
          resolve();
        }
      }, 100);
    });
    running = false;
    painted.port1.close();
    shifts.disconnect();
    changes.disconnect();

    Object.assign(sample, last, marksSince(start), {
      settled: lastChange,
      moves,
      timedOut: now() > TIMEOUT_MS,
      cls: Number(sample.shifts.reduce((sum, shift) => sum + shift[1], 0).toFixed(4)),
      lastShift: sample.shifts.at(-1)?.[0],
      rowsShown: listOf()?.querySelectorAll(TITLE_LINK).length,
    });
    samples.push(sample);
    return sample;
  };

  const median = (values) => {
    const sorted = values.filter((value) => value !== undefined).sort((a, b) => a - b);
    return sorted.length ? sorted[Math.floor((sorted.length - 1) / 2)] : undefined;
  };

  // Median and range of each measure for each tab and cache state.
  const summary = () => {
    const groups = {};
    for (const sample of samples) {
      const group = `${sample.label}${sample.cold ? ' cold' : ''}`;
      groups[group] ??= [];
      groups[group].push(sample);
    }
    const measures = [
      'rows',
      'grouped',
      'ungroups',
      'bareFrames',
      'filled',
      'header',
      'extra',
      'types',
      'status',
      'threads',
      'settled',
      'moves',
      'lastMove',
      'cls',
      'lastShift',
      'groupings',
      'firstGrouping',
      'requests',
      'peak',
      'lastRequest',
    ];
    return Object.fromEntries(
      Object.entries(groups).map(([name, group]) => [
        name,
        {
          runs: group.length,
          ...Object.fromEntries(
            measures.map((measure) => {
              const values = group.map((sample) => sample[measure]).filter((value) => value !== undefined);
              return [
                measure,
                values.length ? `${median(values)} (${Math.min(...values)}-${Math.max(...values)})` : '-',
              ];
            }),
          ),
          shifts: `${median(group.map((sample) => sample.shifts.length))}`,
        },
      ]),
    );
  };

  return { tabSwitch, load, summary, samples, clearCaches };
})();
