import type { ResearchLibraryBundle } from "./index.js";
export declare function verifiedResearchLibraryBlob(identity: Pick<ResearchLibraryBundle, "bytes" | "sha256">, load: () => Promise<Blob>): Promise<Blob>;
/** For verified, self-contained Docling HTML in a sandboxed srcdoc iframe. Does not sanitize input. */
export declare function prepareBookReaderHtml(html: string): string;
