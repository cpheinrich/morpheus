"use client";


import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import type { Team } from "./team.js";
import { caption, identifier, presets, types } from "./naming.js";
import type { Item } from "./catalog.js";

type Draft = { aliases?: string[]; name?: string; label?: string; kind?: string; optional?: boolean; file: boolean; version?: string };
type Send = (command: unknown) => Promise<void>;
const blank = (kind: string, optional = false): Draft => ({ kind, optional, file: kind === "File" });

async function encode(field: Draft, index: number, form: FormData) {
  const value = form.get("value" + index);
  if (field.optional && !value) return;
  const bytes = value instanceof File ? await value.arrayBuffer() : new TextEncoder().encode(String(value ?? "")).buffer;
  if (bytes.byteLength > 65536 || (!bytes.byteLength && (!field.version || (value instanceof File && value.name)))) {
    throw new Error("Expected 1–65536 bytes");
  }
  const data = bytes.byteLength ? btoa(Array.from(new Uint8Array(bytes), b => String.fromCharCode(b)).join("")) : undefined;
  return { name: field.name, label: field.name ? undefined : field.kind === "Other" ? field.label : field.kind, file: field.file, data };
}

function Field({ field, index, set }: { field: Draft; index: number; set: (f?: Draft) => void }) {
  const label = field.name ? caption({...field, name:field.name}) : field.kind;
  return <div className="mhs-field">
    <div className="mhs-pair">
      {field.version ? <strong>{label}</strong> :
        <select aria-label="Field type" value={field.kind} onChange={e => set(blank(e.target.value))}>
          {types.map(t => <option key={t}>{t}</option>)}
        </select>}
      <input key={String(field.file)} type={field.file ? "file" : "password"} required={!field.version && !field.optional}
        autoComplete="new-password" name={"value" + index} data-private="true" aria-label={label + " value"}
        placeholder={field.version ? "Leave blank to keep" : field.optional ? "Optional" : "Enter value"}/>
      {!field.version && <button type="button" aria-label={"Remove " + label} onClick={() => set()}>×</button>}
    </div>
    {field.kind === "Other" && <input required maxLength={48} aria-label="Field label" placeholder="Field label"
      value={field.label ?? ""} onChange={e => set({...field, label:e.target.value})}/>}
    {field.version && field.file && <small>Choose a file only to replace this one.</small>}
  </div>;
}

function Audience({team}: {team:Team}) {
  const heading = useId();
  return <div className="mhs-audience" role="group" aria-labelledby={heading}>
    <span id={heading}>Admins with access</span>
    {team.admins.map(email => <span key={email}>{email}</span>)}
  </div>;
}

function Details({entry}: {entry:Item}) {
  return <>
      {entry.projects !== "*" && <p>Available to {entry.projects.join(", ")}</p>}
      <details><summary>For scripts</summary>
        {entry.fields.map(f => <small key={f.name}>{caption(f)} · {[f.name,...f.aliases ?? []].join(", ")}</small>)}
      </details>
  </>;
}

type EditorProps = {
  team?: Team; ids: string[];
  entry?: Item; send: Send; close: () => void; busy: boolean;
};
function preview(entry: Item | undefined, title: string, ids: string[]) {
  if (entry) return entry.keyId ?? "ID pending catalog space";
  return title.trim() ? identifier(title, new Set(ids)) : "";
}

export function Editor({team, ids, entry, send, close, busy}: EditorProps) {
  const [title, setTitle] = useState(entry?.title ?? "");
  const [preset, choose] = useState("Password");
  const [fields, setFields] = useState<{field:Draft;id:number}[]>(() => (entry?.fields ?? [blank("Password")]).map((field, id) => ({ field, id })));
  const next = useRef(fields.length);
  const keyId = preview(entry, title, ids);
  function populate(name:string, form:HTMLFormElement) {
    const filled = Array.from(form.querySelectorAll<HTMLInputElement>(".mhs-field input")).some(input => input.value);
    if (filled && !window.confirm("Replace the fields you entered?")) return;
    choose(name);
    setFields(presets[name]!.map(kind => ({id:next.current++, field:blank(kind, name === "API key" && kind === "Key ID")})));
  }
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (!title.trim() || fields.some(({field}) => field.kind === "Other" && !field.label?.trim())) {
      return setError("Enter a name and label any Other fields.");
    }
    try {
      const encoded = await Promise.all(fields.map(({field}, i) => encode(field, i, form)));
      const values = encoded.filter(Boolean);
      if (!values.length) return setError("Add at least one value or file.");
      await send({ op: "save", id: entry?.id, title, projects: entry?.projects ?? "*", fields: values });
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
      <label>Name<input required name="title" value={title} onChange={e => setTitle(e.target.value)} maxLength={80}/></label>
      <output className="mhs-id">{keyId || "ID appears as you type"}</output>
      {!entry && <div className="mhs-presets" role="group" aria-label="Presets">
        {Object.keys(presets).map(name => <button type="button" key={name} aria-pressed={preset === name}
          onClick={e => populate(name, e.currentTarget.form!)}>{name}</button>)}
      </div>}
      {fields.map(({field,id}, index) => <Field key={id} {...{ field, index }}
        set={f => {
          if (!f || f.kind !== field.kind) choose("");
          setFields(f ? fields.map((v, i) => i === index ? {id, field:f} : v) : fields.filter((_, i) => i !== index));
        }}/>)}
      {fields.length < 12 && <div className="mhs-add">
        {["Username", "File"].map(kind => <button key={kind} type="button" onClick={() => {
          choose("");
          setFields([...fields, {field:blank(kind), id:next.current++}]);
        }}>+ Add {kind === "File" ? "file" : "field"}</button>)}
      </div>}
      {team && <Audience team={team}/>}
      {entry && <Details entry={entry}/>}
      {error && <p role="alert">{error}</p>}
      <div className="mhs-bar">
        {entry && <button className="danger" type="button" onClick={() => setConfirm(true)}>Delete</button>}
        <button type="button" onClick={close}>Cancel</button>
        <button className="primary" disabled={busy}>{busy ? "Saving…" : "Save secret"}</button>
      </div>
    </form>}
  </dialog>;
}
