import { useEffect, useRef, useState } from "react";
import { href } from "./router";
/**
 * The owner's split "View sample" button (ui/dist/sample-switch.*) for the app's own masthead: it opens into
 * Innovator (the recorded sample review) and Live Lab. Opens on hover with a mouse, on click or tap, and with the arrow keys.
 */
export function SampleSwitch() {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const first = useRef<HTMLAnchorElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => {
    const onDown = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !open) return;
      const inside = box.current?.contains(document.activeElement) ?? false;
      setOpen(false);
      if (inside) trigger.current?.focus({ preventScroll: true });
    };
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onDown, true); document.removeEventListener("keydown", onKey); clearTimeout(timer.current); };
  }, [open]);
  const later = () => { clearTimeout(timer.current); timer.current = window.setTimeout(() => { if (!box.current?.matches(":hover") && !box.current?.contains(document.activeElement)) setOpen(false); }, 160); };
  return (
    <div
      ref={box}
      className={open ? "ms-switch open" : "ms-switch"}
      onPointerEnter={(e) => { if (e.pointerType === "mouse") { clearTimeout(timer.current); setOpen(true); } }}
      onPointerLeave={(e) => { if (e.pointerType === "mouse") later(); }}
      onBlur={() => window.setTimeout(() => { if (!box.current?.contains(document.activeElement) && !box.current?.matches(":hover")) setOpen(false); }, 0)}
      onKeyDown={(e) => {
        if (!["ArrowLeft", "ArrowRight", "ArrowDown"].includes(e.key)) return;
        e.preventDefault();
        setOpen(true);
        window.setTimeout(() => (e.key === "ArrowRight" ? box.current?.querySelector<HTMLAnchorElement>("a:last-child") : first.current)?.focus(), 0);
      }}
    >
      <button ref={trigger} type="button" aria-expanded={open} aria-controls="ms-pair" tabIndex={open ? -1 : 0} onClick={(e) => { setOpen(true); if (e.detail === 0) window.setTimeout(() => first.current?.focus({ preventScroll: true }), 0); }}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="3" width="14" height="18" rx="3" /><path d="M9 8h6M9 12h6M9 16h4" /></svg>
        View sample
        <svg className="ms-fork" viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4" /></svg>
      </button>
      <div className="ms-pair" id="ms-pair" inert={!open}>
        <a ref={first} href={href("sample")} aria-label="Innovator sample" title="Innovator sample">
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="3" width="14" height="18" rx="3" /><path d="M9 8h6M9 12h6M9 16h4" /></svg>
          <span>Innovator</span>
        </a>
        <a href={href("lab")} aria-label="Live Evaluation Lab" title="Live Evaluation Lab">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8" /><ellipse cx="12" cy="12" rx="11" ry="4" transform="rotate(-36 12 12)" /><circle cx="19" cy="6" r="1.6" fill="currentColor" /></svg>
          <span>Live Lab</span>
        </a>
      </div>
    </div>
  );
}
