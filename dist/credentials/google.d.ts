import { z } from "zod";
export declare class CredentialsError extends Error {
}
declare const schema: z.ZodObject<{
    provider: z.ZodLiteral<"google-secret-manager">;
    project: z.ZodString;
    credentials: z.ZodArray<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        file: z.ZodString;
    }, z.core.$strict>]>>;
}, z.core.$strict>;
type Config = z.infer<typeof schema>;
type Binding = Config["credentials"][number];
export declare function googlePointer([project, ...names]: string[]): Config;
export declare function validate(entry: Binding, data: Buffer): void;
export declare function runChild(values: {
    entry: Binding;
    data: Buffer;
    aliases?: string[];
}[], command: string[], cwd: string, clear?: string[]): Promise<number>;
export declare function googleCredentials(value: unknown, action: string, args: string[], cwd: string): number | Promise<number>;
export {};
