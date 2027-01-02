import type { Local } from "./watch-local.js";
declare function list(root: string, token?: string): unknown;
/** Read the paired client's existing feed without advancing its primary listener.
 * Only validated retrieval IDs enter the wake. Never copy station text into a prompt. */
export declare function stationUpdates(root: string, owner: string, previous: number | undefined, read?: typeof list): Promise<{
    newest: number;
    ids: string[];
}>;
export declare function coordinate(files: Local, root: string, owner: string, send: (thread: string | null, message: string) => void): Promise<void>;
export {};
