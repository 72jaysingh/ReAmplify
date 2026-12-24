import { useRef, useState, type ReactNode } from "react";
import { DistortionWave } from "distortion-waves";

/**
 * The recorded sample as one gesture: the problem statement is the first view, and a wave carries it into the recorded ruling.
 * distortion-waves (MIT) pictures both views from the page's own markup, so they must be same-origin text, gradients and fonts, which they are.
 * Under reduced motion, or without WebGL 2, the library crossfades instead. This file is loaded on demand.
 * The view that is not showing is inert (no focus, no clicks) and hidden from assistive technology, because the wave keeps both in the page.
 */
export default function RulingWave({ problem, ruling }: { problem: string; ruling: ReactNode }) {
  const [revealed, setRevealed] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <DistortionWave
      className="wave-card"
      type="vertical"
      palette="#a78bfa"
      revealed={revealed}
      source={button}
      revealedContent={<div className="rv" inert={!revealed} aria-hidden={!revealed}>{ruling}</div>}
      overlay={
        <div className="wave-actions">
          <button ref={button} type="button" className={revealed ? "btn small secondary" : "btn"} onClick={() => setRevealed((v) => !v)}>
            {revealed ? "Back to the problem" : "Show the recorded ruling"}
          </button>
        </div>
      }
    >
      <div className="rv problem" inert={revealed} aria-hidden={revealed}>
        <div>
          <div className="label">The problem, written by the team</div>
          <p className="problem-text">{problem}</p>
          <p className="small muted">A ruling was recorded for exactly this sentence. Press the button and it arrives on a wave.</p>
        </div>
      </div>
    </DistortionWave>
  );
}
