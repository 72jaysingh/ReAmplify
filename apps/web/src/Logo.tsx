/**
 * The ReAmplify logo: the linked-citations mark (apps/web/public/brand/logo-mark.svg, from the landing design) with the name beside it.
 * Shown as an image, so a page can use it as often as it likes without ids inside the SVG clashing.
 */
export function BrandLockup({ height = 30 }: { height?: number }) {
  return (
    <span className="brand-lockup" style={{ fontSize: Math.round(height * 0.77) }}>
      <img className="brand-mark" src="/brand/logo-mark.svg" alt="" width={Math.round(height * 0.77)} height={height} aria-hidden="true" />
      <span>ReAmplify</span>
    </span>
  );
}
/** The mark alone, for places where the name is already written next to it. */
export function BrandMark({ size = 28 }: { size?: number }) {
  return <img className="brand-mark" src="/brand/logo-mark.svg" alt="" width={Math.round(size * 0.77)} height={size} aria-hidden="true" />;
}
