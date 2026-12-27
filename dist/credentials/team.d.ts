import { z } from "zod";
import { type Item, type Store } from "./catalog.js";
export declare const teamSchema: z.ZodObject<{
    actor: z.ZodEmail;
    admins: z.ZodArray<z.ZodEmail>;
}, z.core.$strict>;
export type Team = z.infer<typeof teamSchema>;
export declare function validateAudience(team: Team | undefined, value: Item["readers"]): boolean;
export declare function applyReaders(store: Store, entry: Item, team?: Team): Promise<void>;
export declare function reconcileRoster(store: Store, admins: string[]): Promise<void>;
export declare function authorized(team: Team | undefined, old: Item | undefined, requested: unknown): boolean;
export declare function setEnabled(store: Store, path: string, version: string, enabled: boolean): Promise<void>;
export declare function retire(store: Store, path: string, entry: Item): Promise<void>;
