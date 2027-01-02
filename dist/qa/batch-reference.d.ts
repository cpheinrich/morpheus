import { z } from "zod";
/** Match Screen QA's first two UUID groups. Live storage and retries keep the full UUID. */
export declare function qaBatchReference(uuid: string): string;
export declare const QaBatchId: z.ZodUUID;
export declare function receiptMatches(b: {
    id: string;
    reference: string;
}): boolean;
export declare const QaBatch: z.ZodObject<{
    id: z.ZodUUID;
    reference: z.ZodString;
    project: z.ZodString;
    platform: z.ZodEnum<{
        ios: "ios";
        macos: "macos";
        web: "web";
        tvos: "tvos";
    }>;
}, z.core.$strict>;
export type QaBatch = z.infer<typeof QaBatch>;
