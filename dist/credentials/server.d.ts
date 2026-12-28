import { type Team } from "./team.js";
import { type Store } from "./catalog.js";
export declare class Invalid extends Error {
}
export declare function update(store: Store, projects: string[], revision: string, raw: unknown, context?: Team): Promise<void>;
export type Host = {
    team?: Team;
    origin: string;
    project: string;
    manager: string;
    projects: string[];
    authorize: (request: Request) => Promise<boolean>;
    token: () => Promise<string>;
};
export declare function secretsResponse(request: Request, host: Host): Promise<Response>;
