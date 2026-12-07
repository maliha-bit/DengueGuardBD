import { afterEach, describe, expect, it, vi } from 'vitest';
import { canShowIntro, hasWebGL, isSlowConnection, prefersReducedMotion } from './introEligibility';

describe('introEligibility', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    Object.defineProperty(window.navigator, 'connection', {
      value: undefined,
      configurable: true,
    });
  });

  it('reads prefers-reduced-motion from matchMedia', () => {
    const original = window.matchMedia;
    window.matchMedia = (query: string) =>
      ({ matches: query.includes('prefers-reduced-motion') }) as MediaQueryList;
    expect(prefersReducedMotion()).toBe(true);
    window.matchMedia = original;
  });

  it('jsdom has no WebGL context, so hasWebGL is false', () => {
    expect(hasWebGL()).toBe(false);
  });

  it('is not a slow connection when the Network Information API is unavailable', () => {
    expect(isSlowConnection()).toBe(false);
  });

  it('treats data-saver mode as a slow connection', () => {
    Object.defineProperty(window.navigator, 'connection', {
      value: { saveData: true, effectiveType: '4g' },
      configurable: true,
    });
    expect(isSlowConnection()).toBe(true);
  });

  it('treats a 2G-class effective type as a slow connection', () => {
    Object.defineProperty(window.navigator, 'connection', {
      value: { saveData: false, effectiveType: '2g' },
      configurable: true,
    });
    expect(isSlowConnection()).toBe(true);
  });

  it('does not treat a fast connection as slow', () => {
    Object.defineProperty(window.navigator, 'connection', {
      value: { saveData: false, effectiveType: '4g' },
      configurable: true,
    });
    expect(isSlowConnection()).toBe(false);
  });

  it('canShowIntro is false in jsdom because there is no WebGL', () => {
    expect(canShowIntro()).toBe(false);
  });
});
