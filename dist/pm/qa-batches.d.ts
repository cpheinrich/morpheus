import { QaBatch } from "./schema.js";
export declare function parseQaBatches(values: string[]): import("zod").ZodSafeParseResult<{
    id: string;
    reference: string;
    project: string;
    platform: "ios" | "macos" | "web" | "tvos";
}[]>;
export declare function linkQaBatch(productDir: string, id: string, input: QaBatch): Promise<boolean>;
export declare function lookupQaBatch(root: string, productDir: string, uuid: string): Promise<{
    id: string;
    claims: import("./claim.js").Claim[];
    items: {
        id: string;
        title: string;
        status: "backlog" | "in-progress" | "blocked" | "review" | "shipped" | "dropped";
        priority: "P0" | "P1" | "P2" | "P3";
        owner: "agent" | "human";
        prs: number[];
        issues: number[];
        issuesToKeepOpen: number[];
        created: string;
        updated: string;
        tags?: string[] | undefined;
        qaBatches?: {
            id: string;
            reference: string;
            project: string;
            platform: "ios" | "macos" | "web" | "tvos";
        }[] | undefined;
        goal?: string | undefined;
        acceptance?: string | undefined;
        needs?: string | undefined;
    }[];
    worklogs: string[];
    issues: import("./parse.js").ParseIssue[];
}>;
