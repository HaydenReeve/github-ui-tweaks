// Mirrors Obsidian's Heading Level Indent plugin at 20px a level. Content under an Hn sits (n - 1) steps in, and the
// Hn itself sits one step left of its content. H1 and H2 therefore both sit flush. Content before the first heading
// stays flush.
const STEP_PX = 20;
const HEADING_TAG = /^H([1-6])$/;

const headingLevel = (element) => {
  const heading = element.classList.contains('markdown-heading')
    ? element.querySelector(':scope > h1, :scope > h2, :scope > h3, :scope > h4, :scope > h5, :scope > h6')
    : element;
  const match = heading && HEADING_TAG.exec(heading.tagName);
  return match ? Number(match[1]) : 0;
};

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
