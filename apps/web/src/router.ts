import { useEffect, useState } from "react";

/** Minimal hash router: "#/a/b/c" becomes ["a", "b", "c"]. */
export function useRoute(): string[] {
  // The address after # is the route. A page opened at a real path such as /sample (the pre-rendered pages) uses that path when there is no #.
  const read = () => {
    const fromHash = window.location.hash.replace(/^#\/?/, "");
    const raw = fromHash || (window.location.hash === "" ? window.location.pathname.replace(/^\/+|\/+$/g, "") : "");
    return raw.split("/").filter(Boolean).map(decodeURIComponent);
  };
  const [route, setRoute] = useState<string[]>(read);
  useEffect(() => {
    const on = () => setRoute(read());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return route;
}

export function go(...parts: string[]): void {
  window.location.hash = "/" + parts.map(encodeURIComponent).join("/");
}

export const href = (...parts: string[]) => "#/" + parts.map(encodeURIComponent).join("/");
