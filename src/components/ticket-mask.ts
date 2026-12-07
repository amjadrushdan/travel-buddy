// Notches are real see-through cut-outs (CSS masks), so they look right over a cover photo
// as well as over the plain page. Each half is masked at the perforation's two ends.
export const MASK_TOP =
  "radial-gradient(circle at 0 100%, transparent 10px, #000 10.5px) left/51% 100% no-repeat, " +
  "radial-gradient(circle at 100% 100%, transparent 10px, #000 10.5px) right/51% 100% no-repeat";
export const MASK_BOTTOM =
  "radial-gradient(circle at 0 0, transparent 10px, #000 10.5px) left/51% 100% no-repeat, " +
  "radial-gradient(circle at 100% 0, transparent 10px, #000 10.5px) right/51% 100% no-repeat";
