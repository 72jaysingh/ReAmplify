import { Children, isValidElement, type ReactElement, type ReactNode } from "react";
import { LEGAL } from "./config";

interface SecProps {
  id: string;
  title: string;
  children: ReactNode;
}

/** One numbered section of a legal document. */
export function Sec({ id, title, children }: SecProps) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="legal-sec">
      <h2 id={`${id}-h`}>{title}</h2>
      {children}
    </section>
  );
}

/** Page layout for a legal document: title, version line, review status, contents list, then the sections. */
export function LegalDoc({ title, summary, children }: { title: string; summary: string; children: ReactNode }) {
  const sections = Children.toArray(children).filter((c): c is ReactElement<SecProps> => isValidElement(c) && (c.type as unknown) === Sec);
  return (
    <article className="legal">
      <h1>{title}</h1>
      <p className="small muted">
        {LEGAL.product} by {LEGAL.team} · Version {LEGAL.documentVersion} · Last updated {LEGAL.lastUpdated}
      </p>
      {!LEGAL.reviewedByLawyer && (
        <div className="notice warn" role="note">
          These documents have not yet been reviewed by a lawyer. They were prepared from the text of the laws and regulators' guidance, and may contain mistakes.
        </div>
      )}
      <p className="lede">{summary}</p>
      <nav aria-label="Contents" className="toc card">
        <h2 className="label" style={{ margin: 0 }}>Contents</h2>
        <ol>
          {sections.map((s) => (
            <li key={s.props.id}>
              <a href={`#${s.props.id}`} onClick={(e) => { e.preventDefault(); document.getElementById(s.props.id)?.scrollIntoView({ block: "start" }); }}>{s.props.title}</a>
            </li>
          ))}
        </ol>
      </nav>
      {sections.map((s, i) => (
        <Sec key={s.props.id} id={s.props.id} title={`${i + 1}. ${s.props.title}`}>
          {s.props.children}
        </Sec>
      ))}
    </article>
  );
}
