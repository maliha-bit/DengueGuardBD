import { Component, type ReactNode } from 'react';

interface Props {
  onError: () => void;
  children: ReactNode;
}

/**
 * Safety net around the 3D canvas: if WebGL context creation throws at runtime despite passing
 * the eligibility check (driver quirks, context loss), fall through to the homepage instead of
 * crashing the app. Care must never be blocked by a rendering glitch.
 */
export class IntroErrorBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    this.props.onError();
  }

  render() {
    if (this.state.failed) return null;
    return this.props.children;
  }
}
