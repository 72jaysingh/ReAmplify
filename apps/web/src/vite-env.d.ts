/// <reference types="vite/client" />
declare module "*?url" { const url: string; export default url; }
declare module "mammoth/mammoth.browser" {
  export function extractRawText(input: { arrayBuffer: ArrayBuffer }): Promise<{ value: string; messages: unknown[] }>;
}
declare module "pdfjs-dist/legacy/build/pdf.min.mjs" { export * from "pdfjs-dist"; }
declare module "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url" { const url: string; export default url; }
