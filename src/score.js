// The score beside the ring (2.0.9): worked out from the counts shown next to it, so anyone can check it.
// score = translated text with no wording hint ÷ (translated + untranslated), counted in places on the page.
// Left out: unclear, broken and ignored text, including untranslated text you ignored (it is shown as its own slice of the ring).
// Format hints never lower it: they are checks on text that is already counted.
export function scoreOf({ okN = 0, badN = 0, wordOkN = 0 } = {}) {
  const judged = okN + badN;
  if (!judged) return null;
  const good = Math.max(0, okN - wordOkN);
  const pct = Math.round((good / judged) * 100);
  // 100% only when nothing is left to fix: a little leftover must not round up to 100%
  return pct === 100 && good < judged ? 99 : pct;
}
