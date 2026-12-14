/**
 * Mark: the bounds bar from the ruling, reduced to its two parts. The solid part is what evidence backs,
 * the hatched part is what is still unknown. It is the one idea the product is built on.
 */
export function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <svg className="logo-mark" width={size} height={size * 0.5} viewBox="0 0 40 20" aria-hidden="true" focusable="false">
      <defs>
        <pattern id="logo-hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="5" height="5" fill="var(--unknown-tint)" />
          <rect width="1.8" height="5" fill="var(--unknown)" />
        </pattern>
      </defs>
      <rect x="1" y="1" width="38" height="18" rx="2" fill="none" stroke="var(--ink)" strokeWidth="2" />
      <rect x="1" y="1" width="21" height="18" rx="2" fill="var(--accent)" />
      <rect x="22" y="1" width="17" height="18" rx="2" fill="url(#logo-hatch)" />
      <line x1="22" y1="1" x2="22" y2="19" stroke="var(--ink)" strokeWidth="2" />
    </svg>
  );
}