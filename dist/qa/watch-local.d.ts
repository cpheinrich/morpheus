import type { Firestore } from "@google-cloud/firestore";
import { type Cursor } from "./watch.js";
export declare function authorizedProject(manifest: unknown, requested: unknown): string;
export declare function verifiedAuthors(project: string, emails: string[]): Promise<string[]>;
type Mode = "running" | "paused" | "stopped";
type Registration = {
    owner: string;
    authors: string[];
    thread: string | null;
};
type Progress = {
    stationCursor?: number;
    stationFailure?: boolean;
    after: Cursor;
    pending: string[];
    checked?: number;
    failure?: boolean;
};
export declare function localFiles(project: string, home?: string): {
    dir: string;
    save: (name: string, data: unknown) => Promise<void>;
    registration: () => Promise<Registration>;
    progress: () => Promise<Progress>;
    mode: () => Promise<Mode>;
    exclusive<T>(body: () => Promise<T>): Promise<T>;
};
export type Local = ReturnType<typeof localFiles>;
export declare function register(db: Firestore, files: Local, authors: string[], thread: string | null): Promise<void>;
export declare function deliver(thread: string | null, message: string): void;
export declare function poll(db: Firestore, files: Local, project: string, send?: typeof deliver): Promise<void>;
export declare function listen(db: Firestore, files: Local, project: string, check: () => Promise<void>, station?: {
    root: string;
    owner: string;
}): Promise<void>;
export {};
