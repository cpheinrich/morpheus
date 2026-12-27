"use client";


import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Team } from "./team.js";
import type { Item } from "./catalog.js";

type Draft = { aliases?: string[]; name: string; file: boolean; version?: string };
type Send = (command: unknown) => Promise<void>;
const blank = (): Draft => ({ name: "", file: false });

async function encode(field: Draft, index: number, form: FormData) {
  const value = form.get("value" + index);
  const bytes = value instanceof File ? await value.arrayBuffer() : new TextEncoder().encode(String(value ?? "")).buffer;
  if (bytes.byteLength > 65536 || (!bytes.byteLength && (!field.version || (value instanceof File && value.name)))) {
    throw new Error("Expected 1–65536 bytes");
  }
  const data = bytes.byteLength ? btoa(Array.from(new Uint8Array(bytes), b => String.fromCharCode(b)).join("")) : undefined;
  return { name: field.name, file: field.file, data };
}

function Field({ field, index, set }: { field: Draft; index: number; set: (f?: Draft) => void }) {
  return <fieldset><legend>Field {index + 1}</legend>
    <div className="mhs-bar">
      <input required aria-label="Environment variable" placeholder="API_KEY" autoCapitalize="characters"
        readOnly={!!field.version} value={field.name} pattern="[A-Z][A-Za-z0-9_]{0,126}"
        onChange={e => set({ ...field, name: e.target.value.toUpperCase() })}/>
      <select aria-label="Format" disabled={!!field.version} value={field.file ? "File" : "Value"}
        onChange={e => set({ ...field, file: e.target.value === "File" })}>
        <option>Value</option><option>File</option>
      </select>
      {!field.version && index > 0 && <button type="button" onClick={() => set()}>Remove</button>}
    </div>
    {field.aliases && <small>Also supplies {field.aliases.join(", ")}</small>}
    <label>{field.version ? "Replace (leave blank to keep)" : "New " + (field.file ? "file" : "value")}
      <input key={String(field.file)} type={field.file ? "file" : "password"} required={!field.version}
        autoComplete="new-password" name={"value" + index} data-private="true" />
    </label>
  </fieldset>;
}

function Projects({all, setAll, projects, entry}: {all:boolean; setAll:(v:boolean)=>void; projects:string[]; entry?: Item}) {
  return <fieldset><legend>Available to</legend>
        <label><input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)}/> All projects, including future ones</label>
        {!all && projects.map(p => <label key={p}><input type="checkbox" name="project" value={p}
          defaultChecked={entry?.projects.includes(p)}/> {p}</label>)}
      </fieldset>;
}

function Audience({team, entry}: {team:Team; entry?:Item}) {
  const [all, setAll] = useState(!entry?.readers || entry.readers === "*");
  return <fieldset><legend>Accessible by</legend>
    <label><input name="everyone" type="checkbox" checked={all} onChange={e => setAll(e.target.checked)}/> All project admins</label>
    {!all && team.admins.map(email => <label key={email}>
      <input type="checkbox" name="admin" value={email} disabled={email === team.actor}
        defaultChecked={email === team.actor || entry?.readers?.includes(email)}/> {email}
    </label>)}
    {entry && <small>Save access changes separately from replacements.</small>}
  </fieldset>;
}

function audience(form:FormData, team?:Team) {
  if (!team) return;
  if (form.has("everyone")) return "*";
  return team.admins.filter(a => a === team.actor || form.getAll("admin").includes(a));
}

type EditorProps = {
  team?: Team;
  entry?: Item; projects: string[]; send: Send; close: () => void; busy: boolean;
};
export function Editor({team, entry, projects, send, close, busy}: EditorProps) {
  const [fields, setFields] = useState(() => (entry?.fields ?? [blank()]).map((field, id) => ({ field, id })));
  const next = useRef(fields.length);
  const [all, setAll] = useState(!entry || entry.projects === "*");
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const projects = all ? "*" : form.getAll("project");
    if (!projects.length) return setError("Select at least one project.");
    try {
      const encoded = await Promise.all(fields.map(({field}, i) => encode(field, i, form)));
      const readers = audience(form, team);
      if (entry && JSON.stringify(readers) !== JSON.stringify(entry.readers) && encoded.some(f => f.data)) {
        return setError("Save the access change before replacing a value.");
      }
      await send({ op: "save", readers, id: entry?.id, title: form.get("title"), projects, fields: encoded });
    } catch { setError("Check the fields. Each value or file must contain 1 to 65,536 bytes."); }
  }
  return <dialog ref={dialog} aria-label="Manage secret" onCancel={close}>
    {confirm ? <section>
      <h2>Delete {entry?.title}?</h2>
      <p>Commands will lose access. You can restore this secret for seven days. This won’t revoke copies at the provider.</p>
      <div className="mhs-bar"><button onClick={() => setConfirm(false)}>Cancel</button>
        <button className="danger" disabled={busy} onClick={() => send({ op: "delete", id: entry?.id })}>Confirm deletion</button></div>
    </section> : <form onSubmit={submit} autoComplete="off">
      <h2>{entry ? "Edit secret" : "Add secret"}</h2>
      <label>Display name<input required name="title" defaultValue={entry?.title} maxLength={80}/></label>
      {fields.map(({field,id}, index) => <Field key={id} {...{ field, index }}
        set={f => setFields(f ? fields.map((v, i) => i === index ? {id, field:f} : v) : fields.filter((_, i) => i !== index))}/>)}
      {fields.length < 12 && <button type="button" onClick={() => setFields([...fields, { field: blank(), id: next.current++ }])}>+ Add field</button>}
      {team && <Audience team={team} entry={entry}/>}
      <Projects {...{all, setAll, projects, entry}}/>
      {error && <p role="alert">{error}</p>}
      <div className="mhs-bar">
        {entry && <button className="danger" type="button" onClick={() => setConfirm(true)}>Delete</button>}
        <button type="button" onClick={close}>Cancel</button>
        <button className="primary" disabled={busy}>{busy ? "Saving…" : "Save secret"}</button>
      </div>
    </form>}
  </dialog>;
}
