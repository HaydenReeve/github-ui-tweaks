// Mirrors Obsidian's Heading Level Indent plugin at 20px a level. Content under an Hn sits (n - 1) steps in, and the
// Hn itself sits one step left of its content. H1 and H2 therefore both sit flush. Content before the first heading
// stays flush.
export const STEP_PX = 20;
const HEADING_TAG = /^H([1-6])$/;

export const headingLevel = (element) => {
  const heading = element.classList.contains('markdown-heading')
    ? element.querySelector(':scope > h1, :scope > h2, :scope > h3, :scope > h4, :scope > h5, :scope > h6')
    : element;
  const match = heading && HEADING_TAG.exec(heading.tagName);
  return match ? Number(match[1]) : 0;
};
