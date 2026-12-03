/**
 * Scroll back to `y` after returning to a page. The page re-fetches its data
 * when it remounts, so it starts out short: keep trying until it's tall
 * enough, and stop as soon as the user scrolls themselves (or after 4s).
 * Returns a cancel function.
 */
export function restoreScroll(y) {
  const started = Date.now();
  let timer = null;
  const events = ['wheel', 'touchstart', 'keydown', 'mousedown'];
  const stop = () => {
    clearInterval(timer);
    events.forEach((e) => window.removeEventListener(e, stop));
  };
  timer = setInterval(() => {
    window.scrollTo({ top: y });
    if (Math.abs(window.scrollY - y) < 2 || Date.now() - started > 4000) stop();
  }, 100);
  events.forEach((e) => window.addEventListener(e, stop, { passive: true }));
  return stop;
}
