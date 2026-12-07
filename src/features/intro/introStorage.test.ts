import { beforeEach, describe, expect, it } from 'vitest';
import {
  consumeIntroReplay,
  hasSeenIntro,
  markIntroSeen,
  requestIntroReplay,
} from './introStorage';

describe('introStorage', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('has not seen the intro until it is marked seen', () => {
    expect(hasSeenIntro()).toBe(false);
    markIntroSeen();
    expect(hasSeenIntro()).toBe(true);
  });

  it('keeps the seen flag across repeated reads', () => {
    markIntroSeen();
    expect(hasSeenIntro()).toBe(true);
    expect(hasSeenIntro()).toBe(true);
  });

  it('a queued replay is consumed exactly once', () => {
    expect(consumeIntroReplay()).toBe(false);
    requestIntroReplay();
    expect(consumeIntroReplay()).toBe(true);
    expect(consumeIntroReplay()).toBe(false);
  });
});
