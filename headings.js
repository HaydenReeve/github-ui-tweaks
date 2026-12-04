// Mirrors the vault's Heading Level Indent plugin at 20px a level: content under an Hn sits (n - 1) steps in, and the
// Hn itself one step left of its content, so H1 and H2 both sit flush. Content before the first heading stays flush.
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

let scheduled = false;
const indentAll = () => {
  scheduled = false;
  document.querySelectorAll('.markdown-body').forEach(indentBody);
};
const schedule = () => {
  if (!scheduled) {
    scheduled = true;
    requestAnimationFrame(indentAll);
  }
};

// GitHub renders bodies with React and navigates with Turbo, so re-run whenever the DOM gains nodes. The script writes
// only styles, which a childList observer ignores, so it cannot retrigger itself.
new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true });
indentAll();
