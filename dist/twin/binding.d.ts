import { z } from "zod";
declare const config: z.ZodObject<{
    curator: z.ZodDefault<z.ZodBoolean>;
    projectId: z.ZodString;
    projects: z.ZodArray<z.ZodString>;
}, z.core.$strict>;
export type Binding = z.infer<typeof config>;
export declare function binding(): Binding | undefined;
export declare function enrolled(cwd: string, config: Binding | undefined): boolean;
export {};
