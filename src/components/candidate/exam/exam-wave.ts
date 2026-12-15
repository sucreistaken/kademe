/**
 * The half-second wave a question gets when the student reaches it from the card row (user 2026-12-15: a click on a
 * question waves that part for half a second). The look is `.exam-wave` (globals.css); this file starts and ends it,
 * and waits for the glide to the question to finish first.
 */

/** How long the wave lasts (the CSS animation says the same). */
export const WAVE_MS = 500;

/** How long to wait for the end of a glide before waving anyway (browsers without `scrollend`, or a glide that stopped short). */
export const WAVE_FALLBACK_MS = 400;

const running = new WeakMap<HTMLElement, number>();

/** Waves `box` now. A second call on the same box replays it: the class goes off and on again within one frame. */
export function playWave(box: HTMLElement): void {
  const was = running.get(box);
  if (was !== undefined) window.clearTimeout(was);
  box.classList.remove("exam-wave");
  // Reading the layout makes the browser see the class gone, so adding it again restarts the animation.
  void box.offsetWidth;
  box.classList.add("exam-wave");
  running.set(
    box,
    window.setTimeout(() => {
      box.classList.remove("exam-wave");
      running.delete(box);
    }, WAVE_MS),
  );
}

/**
 * Waves `box` once the glide that brings it into view has ended: at once when no glide is needed (`moves` false), else
 * on the scroller's `scrollend`, or after WAVE_FALLBACK_MS if that event never comes. Returns the cleanup that cancels
 * a wave not yet started.
 */
export function waveWhenSettled(box: HTMLElement, scroller: HTMLElement | Document, moves: boolean): () => void {
  if (!moves) {
    playWave(box);
    return () => undefined;
  }
  let started = false;
  let timer = 0;
  const stop = () => {
    scroller.removeEventListener("scrollend", start);
    window.clearTimeout(timer);
  };
  function start() {
    if (started) return;
    started = true;
    stop();
    playWave(box);
  }
  timer = window.setTimeout(start, WAVE_FALLBACK_MS);
  scroller.addEventListener("scrollend", start);
  return () => {
    started = true;
    stop();
  };
}
