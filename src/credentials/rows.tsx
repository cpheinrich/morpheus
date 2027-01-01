import { useState } from "react";
import { caption } from "./naming.js";
import type { Item } from "./catalog.js";
type Send = (command: unknown) => Promise<void>;
export function SecretRows({entries, send, busy, edit}: { entries: Item[]; send: Send; busy: boolean; edit: (i: Item) => void }) {
  return <ul>{entries.map(i => <Row key={i.id} entry={i} send={send} busy={busy} edit={() => edit(i)}/>)}</ul>;
}

function Row({ entry: i, edit, send, busy }: { entry: Item; edit: () => void; send: Send; busy: boolean }) {
  const [copied, copy] = useState("Copy ID");
  const action = i.pending ? "retry" : i.deleted ? "restore" : "edit";
  return <li><div><strong>{i.title}</strong>{i.keyId && <small>{i.keyId} <button className="mhs-copy" onClick={async () => {
      try { await navigator.clipboard.writeText(i.keyId!); copy("Copied"); }
      catch { copy("Select ID to copy"); }
    }}>{copied}</button></small>}</div>
    <span>{i.fields.map(caption).join(", ")}</span>
    <span>{i.pending ? "Change incomplete" : i.deleted ? "Recently deleted" : new Date(i.updated).toLocaleDateString()}</span>
    <button disabled={busy} onClick={() => action === "edit" ? edit() : send({ op: action, id: i.id })}>
      {{ retry: "Retry", restore: "Restore", edit: "Edit" }[action]}
    </button>
  </li>;
}
