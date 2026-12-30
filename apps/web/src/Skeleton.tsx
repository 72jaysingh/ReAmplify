/** The page skeleton: the same markup and classes as the shell in index.html (its styles live there), shown while a page's styles load. */
export function Skeleton() {
  return (
    <>
      <div className="sk" aria-hidden="true">
        <div className="sk-head"><i className="sk-logo" /><i className="sk-nav" /><i className="sk-btn" /></div>
        <div className="sk-hero"><div><i className="sk-h1" /><i className="sk-h1 s" /><i className="sk-p" /><i className="sk-p" /><i className="sk-p w" /><div className="sk-row"><i className="sk-b" /><i className="sk-b l" /></div></div><i className="sk-art" /></div>
        <div className="sk-cards"><i /><i /></div>
      </div>
      <span className="sk-label" role="status">Loading ReAmplify</span>
    </>
  );
}
