import { z } from "zod";
export declare const projectId: z.ZodString;
export declare const slug: z.ZodString;
export declare const key: z.ZodString;
export declare const managerSchema: z.ZodObject<{
    provider: z.ZodLiteral<"hq-secrets">;
    project: z.ZodString;
    manager: z.ZodString;
    consumer: z.ZodString;
    account: z.ZodOptional<z.ZodUnion<readonly [z.ZodEmail, z.ZodLiteral<"active">]>>;
    names: z.ZodOptional<z.ZodArray<z.ZodString>>;
}, z.core.$strict>;
export type Manager = z.infer<typeof managerSchema>;
export declare const readers: z.ZodUnion<readonly [z.ZodLiteral<"*">, z.ZodArray<z.ZodEmail>]>;
export declare const item: z.ZodObject<{
    readers: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<"*">, z.ZodArray<z.ZodEmail>]>>;
    id: z.ZodUUID;
    title: z.ZodString;
    projects: z.ZodUnion<readonly [z.ZodLiteral<"*">, z.ZodArray<z.ZodString>]>;
    fields: z.ZodArray<z.ZodObject<{
        name: z.ZodString;
        aliases: z.ZodOptional<z.ZodArray<z.ZodString>>;
        file: z.ZodBoolean;
        version: z.ZodString;
    }, z.core.$strict>>;
    updated: z.ZodNumber;
    pending: z.ZodOptional<z.ZodEnum<{
        grant: "grant";
        activate: "activate";
        rotate: "rotate";
        delete: "delete";
        restore: "restore";
    }>>;
    deleted: z.ZodOptional<z.ZodNumber>;
}, z.core.$strict>;
export type Item = z.infer<typeof item>;
export declare function namesOf(field: Item["fields"][number]): string[];
export declare const catalog: z.ZodArray<z.ZodObject<{
    readers: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<"*">, z.ZodArray<z.ZodEmail>]>>;
    id: z.ZodUUID;
    title: z.ZodString;
    projects: z.ZodUnion<readonly [z.ZodLiteral<"*">, z.ZodArray<z.ZodString>]>;
    fields: z.ZodArray<z.ZodObject<{
        name: z.ZodString;
        aliases: z.ZodOptional<z.ZodArray<z.ZodString>>;
        file: z.ZodBoolean;
        version: z.ZodString;
    }, z.core.$strict>>;
    updated: z.ZodNumber;
    pending: z.ZodOptional<z.ZodEnum<{
        grant: "grant";
        activate: "activate";
        rotate: "rotate";
        delete: "delete";
        restore: "restore";
    }>>;
    deleted: z.ZodOptional<z.ZodNumber>;
}, z.core.$strict>>;
export declare const week: number;
export declare const prefix: (manager: string) => string;
export declare const canUse: (i: Item, account?: string) => boolean;
export declare const applies: (i: Item, project: string) => boolean;
export declare class MissingResource extends Error {
}
export declare class Denied extends Error {
    readonly status: number;
    constructor(status: number);
}
export declare class Failed extends Error {
    readonly status: number;
    constructor(status: number);
}
export declare function googleStore(project: string, manager: string, token: string): {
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
export type Store = ReturnType<typeof googleStore>;
