/** Whether the OS/browser asks for reduced motion. */
export function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/** Whether this browser can create a WebGL context at all. */
export function hasWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return !!(
      canvas.getContext('webgl2') ||
      canvas.getContext('webgl') ||
      canvas.getContext('experimental-webgl')
    );
  } catch {
    return false;
  }
}

interface NetworkInformationLike {
  saveData?: boolean;
  effectiveType?: string;
}

type NavigatorWithConnection = Navigator & {
  connection?: NetworkInformationLike;
  mozConnection?: NetworkInformationLike;
  webkitConnection?: NetworkInformationLike;
};

/** Whether the Network Information API reports data-saver mode or a 2G-class connection. */
export function isSlowConnection(): boolean {
  try {
    const nav = navigator as NavigatorWithConnection;
    const connection = nav.connection ?? nav.mozConnection ?? nav.webkitConnection;
    if (!connection) return false;
    if (connection.saveData) return true;
    return connection.effectiveType === '2g' || connection.effectiveType === 'slow-2g';
  } catch {
    return false;
  }
}

/** Whether the animated 3D intro is allowed to run at all on this device/connection. */
export function canShowIntro(): boolean {
  if (typeof window === 'undefined') return false;
  if (prefersReducedMotion()) return false;
  if (isSlowConnection()) return false;
  if (!hasWebGL()) return false;
  return true;
}
