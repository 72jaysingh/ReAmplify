import { api, workspaceHeaders } from "./api";
import { forgetWorkspace } from "./browserStore";
/**
 * Loads the scripts ported from the owner's UI export (public/ui/<name>.js, written by scripts/port-ui.mjs). Each registers a mount
 * function on window.ReAmplifyUI that runs against a shadow root and returns a function that stops it.
 */
type Mount = (root: ShadowRoot) => () => void;
declare global {
  interface Window {
    ReAmplifyUI?: Record<string, Mount>;
    /** The app's API helper, for page scripts: sends the workspace header and turns a failed response into an Error with the server's message. */
    ReAmplifyApi?: typeof api;
    ReAmplifyHeaders?: typeof workspaceHeaders;
    /** Drops this browser's workspace code, so the next visit starts a new workspace (used after the Data page deletes everything). */
    ReAmplifyForgetWorkspace?: typeof forgetWorkspace;
    /** Reads the text of a Word or PDF file in the browser, with the app's extractor. */
    ReAmplifyExtract?: (file: File) => Promise<{ text: string }>;
  }
}
window.ReAmplifyApi = api;
window.ReAmplifyHeaders = workspaceHeaders;
window.ReAmplifyForgetWorkspace = forgetWorkspace;
window.ReAmplifyExtract = async (file) => (await import("./extract")).extractFromFile(file);
const loaded = new Map<string, Promise<void>>();
export function loadScript(name: string): Promise<void> {
  if (window.ReAmplifyUI?.[name]) return Promise.resolve();
  let p = loaded.get(name);
  if (!p) {
    p = new Promise<void>((resolve, reject) => {
      const s = document.createElement("script");
      s.src = `/ui/${name}.js`;
      s.async = true;
      s.onload = () => (window.ReAmplifyUI?.[name] ? resolve() : reject(new Error(`ui script ${name} did not register`)));
      s.onerror = () => { loaded.delete(name); reject(new Error(`could not load ui script ${name}`)); };
      document.head.append(s);
    });
    loaded.set(name, p);
  }
  return p;
}
/** Resolves once every stylesheet linked in the root has loaded (or failed), because the scripts measure layout. */
export function stylesLoaded(root: ShadowRoot): Promise<void> {
  const links = [...root.querySelectorAll("link[rel=stylesheet]")] as HTMLLinkElement[];
  return Promise.all(links.map((l) => (l.sheet ? Promise.resolve() : new Promise<void>((r) => { l.addEventListener("load", () => r(), { once: true }); l.addEventListener("error", () => r(), { once: true }); })))).then(() => undefined);
}
