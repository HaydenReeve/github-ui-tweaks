import { headingLevel, STEP_PX } from './heading-level.js';

const indentBody = (body) => {
  let level = 0;
  for (const child of body.children) {
    const childLevel = headingLevel(child);
    let indent;
    if (childLevel) {
      level = childLevel;
      indent = Math.max(0, level - 2) * STEP_PX;
    } else {
      indent = Math.max(0, level - 1) * STEP_PX;
    }
    child.style.marginInlineStart = indent ? `${indent}px` : '';
  }
};

// Ranks each heading from the highest level in its body, so a body whose top heading is an H2 colours that H2 as
// rank 1. headings.css colours by rank.
const rankHeadings = (body) => {
  const headings = [...body.querySelectorAll('h1, h2, h3, h4, h5, h6')];
  const top = Math.min(...headings.map(headingLevel));
  for (const heading of headings) {
    const rank = String(headingLevel(heading) - top + 1);
    if (heading.dataset.headingRank !== rank) {
      heading.dataset.headingRank = rank;
    }
  }
};

let scheduled = false;
const indentAll = () => {
  scheduled = false;
  document.querySelectorAll('.markdown-body').forEach((body) => {
    indentBody(body);
    rankHeadings(body);
  });
};
const schedule = () => {
  if (!scheduled) {
    scheduled = true;
    requestAnimationFrame(indentAll);
  }
};

// GitHub renders bodies with React and changes pages with Turbo, so re-run whenever the DOM gains nodes. The script
// writes only styles and attributes, which a childList observer ignores, so it cannot retrigger itself.
new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true });
indentAll();
