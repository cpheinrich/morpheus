import type { Team } from "./team.js";
import type { Item } from "./catalog.js";
type Send = (command: unknown) => Promise<void>;
type EditorProps = {
    team?: Team;
    ids: string[];
    entry?: Item;
    send: Send;
    close: () => void;
    busy: boolean;
};
export declare function Editor({ team, ids, entry, send, close, busy }: EditorProps): import("react").JSX.Element;
export {};
