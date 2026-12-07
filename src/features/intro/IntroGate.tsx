import { lazy, Suspense, useCallback, useState, type ReactNode } from 'react';
import { canShowIntro } from './introEligibility';
import { consumeIntroReplay, hasSeenIntro, markIntroSeen } from './introStorage';

// Pulls in three.js / @react-three/fiber: its own chunk, only fetched when actually shown.
const IntroOverlay = lazy(() => import('./IntroOverlay'));

function initialVisibility(): boolean {
  if (consumeIntroReplay()) return canShowIntro();
  if (hasSeenIntro()) return false;
  if (!canShowIntro()) {
    // Ineligible on this visit (reduced motion, no WebGL, slow connection): never ask again.
    markIntroSeen();
    return false;
  }
  return true;
}

/**
 * Shows the first-visit 3D intro over the homepage. `children` (the homepage) renders
 * underneath the whole time, so it's already on screen the instant the intro finishes — only
 * ever used on the index route; deep links never render this at all.
 */
export function IntroGate({ children }: { children: ReactNode }) {
  const [visible, setVisible] = useState(initialVisibility);

  const finish = useCallback(() => {
    markIntroSeen();
    setVisible(false);
  }, []);

  return (
    <>
      {children}
      {visible && (
        <Suspense fallback={null}>
          <IntroOverlay onFinish={finish} />
        </Suspense>
      )}
    </>
  );
}
