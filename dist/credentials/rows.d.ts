import type { Item } from "./catalog.js";
type Send = (command: unknown) => Promise<void>;
export declare function SecretRows({ entries, send, busy, edit }: {
    entries: Item[];
    send: Send;
    busy: boolean;
    edit: (i: Item) => void;
}): import("react").JSX.Element;
export {};
