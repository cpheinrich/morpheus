import type { Item } from "./catalog.js";
type Send = (command: unknown) => Promise<void>;
type EditorProps = {
    entry?: Item;
    projects: string[];
    send: Send;
    close: () => void;
    busy: boolean;
};
export declare function Editor({ entry, projects, send, close, busy }: EditorProps): import("react").JSX.Element;
export {};
