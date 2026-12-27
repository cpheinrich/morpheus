import type { Item } from "./catalog.js";
type Send = (command: unknown) => Promise<void>;
export function SecretRows({entries, send, busy, edit}: { entries: Item[]; send: Send; busy: boolean; edit: (i: Item) => void }) {
  return <ul>{entries.map(i => <Row key={i.id} entry={i} send={send} busy={busy} edit={() => edit(i)}/>)}</ul>;
}

function Row({ entry: i, edit, send, busy }: { entry: Item; edit: () => void; send: Send; busy: boolean }) {
  const action = i.pending ? "retry" : i.deleted ? "restore" : "edit";
  return <li><div><strong>{i.title}</strong><small>{i.fields.map(f => f.name + (f.file ? " · file" : "")).join(", ")}</small>{i.readers && <small>{i.readers === "*" ? "All project admins" : i.readers.join(", ")}</small>}</div>
    <span>{i.projects === "*" ? "All projects" : i.projects.join(", ")}</span>
    <span>{i.pending ? "Change incomplete" : i.deleted ? "Recently deleted" : new Date(i.updated).toLocaleDateString()}</span>
    <button disabled={busy} onClick={() => action === "edit" ? edit() : send({ op: action, id: i.id })}>
      {{ retry: "Retry", restore: "Restore", edit: "Edit" }[action]}
    </button>
  </li>;
}
