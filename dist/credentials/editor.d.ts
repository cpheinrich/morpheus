import type { Team } from "./team.js";
import type { Item } from "./catalog.js";
type Send = (command: unknown) => Promise<void>;
type EditorProps = {
    workspaceLabel?: string;
    team?: Team;
    ids: string[];
    entry?: Item;
    send: Send;
    close: () => void;
    busy: boolean;
};
export declare function Editor({ workspaceLabel, team, ids, entry, send, close, busy }: EditorProps): import("react").JSX.Element;
export {};
