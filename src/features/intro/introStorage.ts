/**
 * First-visit state for the 3D intro, saved on this device. Reading or writing storage can throw
 * (private mode, quota, disabled storage); every call is wrapped so the intro degrades safely.
 */
const SEEN_KEY = 'dg.introSeen';
const REPLAY_KEY = 'dg.introReplay';

/** True once the intro has played (or been skipped as ineligible) on this device. */
export function hasSeenIntro(): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) === '1';
  } catch {
    // Storage unavailable: treat the intro as already seen so it never blocks the homepage.
    return true;
  }
}

/** Marks the intro as seen so it never shows again on this device. */
export function markIntroSeen(): void {
  try {
    localStorage.setItem(SEEN_KEY, '1');
  } catch {
    // Nothing to persist; the intro may show again next load, which is harmless.
  }
}

/**
 * Queues a one-off replay (Profile → Replay intro) for the next time the homepage mounts, then
 * sends the user there. Session-scoped so it never resurfaces on a later visit.
 */
export function requestIntroReplay(): void {
  try {
    sessionStorage.setItem(REPLAY_KEY, '1');
  } catch {
    // ignore
  }
}

/** Consumes a queued replay request, if any. Call once per homepage mount. */
export function consumeIntroReplay(): boolean {
  try {
    if (sessionStorage.getItem(REPLAY_KEY) === '1') {
      sessionStorage.removeItem(REPLAY_KEY);
      return true;
    }
  } catch {
    // ignore
  }
  return false;
}
