import { Component, Suspense, type ReactNode } from "react";

/** Wraps a lazily loaded piece. While it loads, and if it fails to load or throws, the plain `fallback` is shown and the rest of the page is unaffected. */
class Boundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch(error: unknown) {
    console.warn("A visual effect could not load, so the plain version is shown.", error);
  }
  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/** `fallback` is what shows if the piece cannot load. `loading` is what shows while it loads, and defaults to `fallback`. */
export function Lazy({ fallback, loading, children }: { fallback: ReactNode; loading?: ReactNode; children: ReactNode }) {
  return (
    <Boundary fallback={fallback}>
      <Suspense fallback={loading ?? fallback}>{children}</Suspense>
    </Boundary>
  );
}
