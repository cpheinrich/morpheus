import type { ResearchLibraryBundle } from "./index.js";

export async function verifiedResearchLibraryBlob(
  identity: Pick<ResearchLibraryBundle, "bytes" | "sha256">,
  load: () => Promise<Blob>,
): Promise<Blob> {
  const blob = await load();
  if (blob.size !== identity.bytes) throw new Error("The downloaded byte count did not match the catalog.");
  if (await sha256(blob) !== identity.sha256) {
    throw new Error("The downloaded SHA-256 did not match the catalog.");
  }
  return blob;
}

async function sha256(blob: Blob): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** For verified, self-contained Docling HTML in a sandboxed srcdoc iframe. Does not sanitize input. */
export function prepareBookReaderHtml(html: string): string {
  const book = new DOMParser().parseFromString(html, "text/html");
  // A sandboxed blob URL cannot navigate to its own fragments in Chromium.
  // srcdoc + this base keeps existing #chapter links within the inert document.
  book.querySelectorAll("base").forEach((base) => base.remove());
  const base = book.createElement("base");
  base.href = "about:srcdoc";
  book.head.prepend(base);
  const style = book.createElement("style");
  style.textContent = `html {
  overflow-y: scroll !important;
  scrollbar-gutter: stable;
  scrollbar-width: auto !important;
  scrollbar-color: auto !important;
}
body { overflow: visible !important; }
html::-webkit-scrollbar { width: 14px; }
html::-webkit-scrollbar-track { background: #f4f1e9; }
html::-webkit-scrollbar-thumb {
  background: #5d625f;
  border: 3px solid #f4f1e9;
  border-radius: 8px;
  min-height: 32px;
}
@supports not selector(::-webkit-scrollbar) {
  html { scrollbar-color: #5d625f #f4f1e9 !important; }
}`;
  book.head.append(style);
  return `<!doctype html>\n${book.documentElement.outerHTML}`;
}
