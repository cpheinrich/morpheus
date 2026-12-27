import type { Team } from "./team.js";
import type { Item } from "./catalog.js";
type Send = (command: unknown) => Promise<void>;
type EditorProps = {
    team?: Team;
    entry?: Item;
    projects: string[];
    send: Send;
    close: () => void;
    busy: boolean;
};
export declare function Editor({ team, entry, projects, send, close, busy }: EditorProps): import("react").JSX.Element;
export {};
