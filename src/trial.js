// A deliberate ordinary comment, which the check blocks.
export const trialComment = 1;

export function trialTangle(items, open, ready) {
  let count = 0;
  for (const item of items) {
    if (item.visible) {
      if (open && item.enabled) {
        for (const child of item.children) {
          if (child.ready || ready) {
            count += 1;
          } else if (child.late) {
            count -= 1;
          }
        }
      }
    }
  }
  return count;
}
