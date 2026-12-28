import { type Item, type Manager, type Store } from "./catalog.js";
export declare function localStore(config: Manager): {
    read: () => Promise<{
        items: {
            id: string;
            title: string;
            projects: string[] | "*";
            fields: {
                name: string;
                file: boolean;
                version: string;
                aliases?: string[] | undefined;
            }[];
            updated: number;
            readers?: string[] | "*" | undefined;
            pending?: "grant" | "activate" | "rotate" | "delete" | "restore" | undefined;
            deleted?: number | undefined;
        }[];
        etag: string;
        until: number;
    }>;
    base: string;
    request: (path: string, method?: string, body?: unknown) => Promise<any>;
};
export declare function loadFields(store: Store, items: Item[], who?: string): Promise<{
    entry: string | {
        file: string;
    };
    data: Buffer<ArrayBuffer>;
    aliases: string[] | undefined;
}[]>;
export declare function declared(items: Item[], names: string[]): {
    fields: {
        name: string;
        aliases: string[];
        file: boolean;
        version: string;
    }[];
    id: string;
    title: string;
    projects: string[] | "*";
    updated: number;
    readers?: string[] | "*" | undefined;
    pending?: "grant" | "activate" | "rotate" | "delete" | "restore" | undefined;
    deleted?: number | undefined;
}[];
export declare function managedCredentials(raw: unknown, action: string, args: string[], cwd: string): Promise<number>;
