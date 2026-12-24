import type { ReactNode } from "react";
import { MetalFx, isMetalFxSupported } from "metal-fx";
import { useReducedMotion } from "./useReducedMotion";

/**
 * A liquid-metal ring around one call-to-action button (metal-fx, MIT, on Paper Shaders, Apache-2.0).
 * Silver, because the site's one hue is violet and a rainbow preset would add colours. Pinned to the dark theme because the site has no light theme.
 * The ring is an overlay with pointer-events off, so the wrapped link keeps working. Without WebGL 2 the plain link is returned.
 * Under reduced motion the ring stays on screen but stops moving.
 * This file is loaded on demand, so pages that never show it do not download the effect.
 */
export default function MetalCta({ children }: { children: ReactNode }) {
  const reduced = useReducedMotion();
  if (!isMetalFxSupported()) return <>{children}</>;
  return (
    <MetalFx preset="silver" theme="dark" strength={0.85} innerShadow paused={reduced} normalizeHostStyles={false}>
      {children}
    </MetalFx>
  );
}
