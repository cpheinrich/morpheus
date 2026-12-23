type Phase = "created" | "claimed" | "blocked";
/** Enrollment belongs to this user and the entire linked checkout family. */
export declare function stationOutbox(common: string, home?: string): string;
/** Inspect the local queue without reading events, profiles or agent credentials. */
export declare function stationStatus(cwd: string, home?: string): Promise<string>;
/** Local handoff only. Repository contents never select a destination or command. */
export declare function publishTask(cwd: string, productDir: string, phase: Phase, task: string, title: string, offline?: boolean, home?: string): Promise<void>;
export {};
