/**
 * The ReAmplify logo files live in apps/web/public/brand (made from the owner's own artwork, see assets/brand).
 * They are shown as images, so a page can use them as often as it likes without the ids inside the SVG clashing.
 * The lockup is the mark with the name beside it, with the name in off-white for the site's black background.
 */
const LOCKUP_ASPECT = 4.2;

export function BrandLockup({ height = 30 }: { height?: number }) {
  return <img className="brand-logo" src="/brand/logo-lockup-dark.svg" alt="ReAmplify" width={Math.round(height * LOCKUP_ASPECT)} height={height} />;
}

/** The mark alone, for places where the name is already written next to it. */
export function BrandMark({ size = 28 }: { size?: number }) {
  return <img className="brand-mark" src="/brand/logo-mark.svg" alt="" width={size} height={size} aria-hidden="true" />;
}
