import { type WebQaPhoto } from "./schema.js";
/** Re-encode only user-selected pixels. Discard filenames, EXIF and location. */
export declare function readPhoto(file: File): Promise<WebQaPhoto>;
export declare function dictate(endpoint: string, accountKey: string, signal: AbortSignal, ready: (stop: () => void) => void, stopped: () => void): Promise<string>;
