import { Timestamp, type Firestore } from "@google-cloud/firestore";
import { z } from "zod";
export declare const uuid: z.ZodPipe<z.ZodGUID, z.ZodTransform<string, string>>;
export declare const projectId: z.ZodString;
export declare function eligible(key: string, data: unknown, authors: string[]): boolean;
export type Cursor = {
    seconds: number;
    nanoseconds: number;
    key?: string;
};
export declare function cursor(time: Timestamp, key?: string): Cursor;
export declare function page(db: Firestore, after: Cursor, authors: string[]): Promise<{
    ids: string[];
    after: Cursor;
}>;
export type Action = "offer" | "ack" | "wait" | "continue" | "done" | "recover";
type Request = {
    id: string;
    owner: string;
    action: Action;
    token?: string;
};
export declare function transition(db: Firestore, request: Request, authors: string[]): Promise<"full" | "pending" | {
    owner: string;
    token: string;
    state: "done" | "active" | "waiting" | "offered";
    updated: number;
} | "handled">;
export declare function wake(project: string, id: string, token: string): string;
export {};
