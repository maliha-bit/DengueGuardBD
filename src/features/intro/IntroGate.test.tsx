import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hasSeenIntro, requestIntroReplay } from './introStorage';

// The real overlay pulls in three.js; stand in for it so these tests stay about IntroGate's
// show/hide logic, not the 3D scene (covered separately, and untestable without WebGL anyway).
vi.mock('./IntroOverlay', () => ({
  default: ({ onFinish }: { onFinish: () => void }) => (
    <div role="dialog" aria-label="intro-stub">
      <button onClick={onFinish}>Finish intro</button>
    </div>
  ),
}));

import { IntroGate } from './IntroGate';

/**
 * `canShowIntro()` can't be mocked here: `IntroGate` is also statically imported by
 * `src/app/routes.tsx`, which this project's global test setup (`preloadPages`) imports eagerly
 * for every test file, binding `IntroGate`'s `introEligibility` import before any per-file
 * `vi.mock` call could apply. Driving the real check through its actual inputs avoids that.
 */
function stubEligible(eligible: boolean) {
  if (!eligible) {
    // jsdom's canvas has no getContext support by default, so hasWebGL() is already false.
    return;
  }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
    {} as unknown as RenderingContext,
  );
}

describe('IntroGate', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows the intro over the homepage on first visit when eligible', async () => {
    stubEligible(true);
    render(
      <IntroGate>
        <div>Home content</div>
      </IntroGate>,
    );
    expect(screen.getByText('Home content')).toBeInTheDocument();
    expect(await screen.findByRole('dialog', { name: 'intro-stub' })).toBeInTheDocument();
  });

  it('never shows again once the intro has been seen', () => {
    stubEligible(true);
    localStorage.setItem('dg.introSeen', '1');
    render(
      <IntroGate>
        <div>Home content</div>
      </IntroGate>,
    );
    expect(screen.getByText('Home content')).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'intro-stub' })).not.toBeInTheDocument();
  });

  it('skips and remembers as seen when ineligible (e.g. reduced motion, no WebGL)', async () => {
    stubEligible(false);
    render(
      <IntroGate>
        <div>Home content</div>
      </IntroGate>,
    );
    expect(screen.getByText('Home content')).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'intro-stub' })).not.toBeInTheDocument();
    await waitFor(() => expect(hasSeenIntro()).toBe(true));
  });

  it('finishing the intro (Enter, Skip or auto-continue) hides it and marks it seen', async () => {
    stubEligible(true);
    const u = userEvent.setup();
    render(
      <IntroGate>
        <div>Home content</div>
      </IntroGate>,
    );
    await u.click(await screen.findByRole('button', { name: 'Finish intro' }));
    expect(screen.queryByRole('dialog', { name: 'intro-stub' })).not.toBeInTheDocument();
    expect(screen.getByText('Home content')).toBeInTheDocument();
    expect(hasSeenIntro()).toBe(true);
  });

  it('a queued replay shows the intro again even though it was already seen', async () => {
    stubEligible(true);
    localStorage.setItem('dg.introSeen', '1');
    requestIntroReplay();
    render(
      <IntroGate>
        <div>Home content</div>
      </IntroGate>,
    );
    expect(await screen.findByRole('dialog', { name: 'intro-stub' })).toBeInTheDocument();
  });

  it('a queued replay stays skipped when the device is ineligible', () => {
    stubEligible(false);
    localStorage.setItem('dg.introSeen', '1');
    requestIntroReplay();
    render(
      <IntroGate>
        <div>Home content</div>
      </IntroGate>,
    );
    expect(screen.queryByRole('dialog', { name: 'intro-stub' })).not.toBeInTheDocument();
  });
});
