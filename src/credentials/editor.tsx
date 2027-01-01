"use client";


import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import type { Team } from "./team.js";
import { caption, identifier, presets, types } from "./naming.js";
import type { Item } from "./catalog.js";

type Draft = { aliases?: string[]; name?: string; label?: string; kind?: string; optional?: boolean; file: boolean; version?: string };
type Send = (command: unknown) => Promise<void>;
const blank = (kind: string, optional = false): Draft => ({ kind, optional, file: kind === "File" });

const defaultPreset = "Login";
function presetFields(name: string) {
  return presets[name]!.map(kind => blank(kind, name === "API key" && kind === "Key ID"));
}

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

function FilePicker({name, label, saved}: {name:string; label:string; saved:boolean}) {
  const [filename, select] = useState("");
  return <div className="mhs-file">
    <input type="file" name={name} required={!saved} data-private="true" aria-label={label + " value"}
      onChange={e => select(e.target.files?.[0]?.name ?? "")}/>
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <path d="M5 3h9l5 5v13H5zM14 3v6h5M9 13h6M9 17h5"/>
    </svg>
    {filename && <span>{filename}</span>}
    <span>{filename ? "Change" : saved ? "Replace file" : "Choose file"}</span>
  </div>;
}

type Row = {field:Draft; id:number; removed?:boolean};

function Field({ row, full, set }: { row:Row; full:boolean; set:(f?:Row) => void }) {
  const {field, id, removed} = row;
  const label = field.name ? caption({...field, name:field.name}) : field.kind!;
  const name = "value" + id;
  const input = useRef<HTMLFieldSetElement>(null);
  function remove() {
    const filled = Array.from(input.current!.querySelectorAll("input")).some(i => i.value);
    set(filled ? {...row, removed:true} : undefined);
  }
  return <>
    {removed && <div className="mhs-undo"><span role="status">{label} removed</span>
      <button type="button" disabled={full} title={full ? "Remove a field first (12 maximum)" : undefined} onClick={() => set({...row, removed:false})}>Undo</button></div>}
    <fieldset ref={input} disabled={removed} hidden={removed} aria-label={label} className="mhs-field">
      <div className="mhs-pair">
        {field.version ? <strong>{label}</strong> :
          <select aria-label="Field type" value={field.kind} onChange={e => set({id, field:blank(e.target.value)})}>
            {types.map(t => <option key={t}>{t}</option>)}
          </select>}
        {field.file ? <FilePicker name={name} label={label} saved={!!field.version}/> :
          <input type="password" required={!field.version && !field.optional} autoComplete="new-password"
            name={name} data-private="true" aria-label={label + " value"}
            placeholder={field.version ? "Leave blank to keep" : field.optional ? "Optional" : "Enter value"}/>}
        {!field.version && <button type="button" aria-label={"Remove " + label} onClick={remove}>×</button>}
      </div>
      {field.kind === "Other" && <input required maxLength={48} aria-label="Field label" placeholder="Field label"
        value={field.label ?? ""} onChange={e => set({id, field:{...field, label:e.target.value}})}/>}
    </fieldset>
  </>;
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
  workspaceLabel?:string; team?: Team; ids: string[];
  entry?: Item; send: Send; close: () => void; busy: boolean;
};
function preview(entry: Item | undefined, title: string, ids: string[]) {
  if (entry) return entry.keyId ?? "ID pending catalog space";
  return title.trim() ? identifier(title, new Set(ids)) : "";
}

export function Editor({workspaceLabel, team, ids, entry, send, close, busy}: EditorProps) {
  const [title, setTitle] = useState(entry?.title ?? "");
  const [preset, choose] = useState(defaultPreset);
  const [fields, setFields] = useState<Row[]>(() => (entry?.fields ?? presetFields(defaultPreset)).map((field, id) => ({ field, id })));
  const active = fields.filter(row => !row.removed);
  const next = useRef(fields.length);
  const keyId = preview(entry, title, ids);
  function populate(name:string, form:HTMLFormElement) {
    const filled = Array.from(form.querySelectorAll<HTMLInputElement>(".mhs-field input")).some(input => input.value);
    if (filled && !window.confirm("Replace the fields you entered?")) return;
    choose(name);
    setFields(presetFields(name).map(field => ({id:next.current++, field})));
  }
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (!title.trim() || active.some(({field}) => field.kind === "Other" && !field.label?.trim())) {
      return setError("Enter a name and label any Other fields.");
    }
    try {
      const encoded = await Promise.all(active.map(({field,id}) => encode(field, id, form)));
      const values = encoded.filter(Boolean);
      if (!values.length) return setError("Add at least one value or file.");
      await send({ op: "save", id: entry?.id, title, projects: entry?.projects ?? "*", fields: values });
    } catch { setError("Check the fields. Each value or file must contain 1 to 65,536 bytes."); }
  }
  return <dialog ref={dialog} aria-label="Manage secret" onCancel={close}>
    {confirm && <section>
      <h2>Delete {entry?.title}?</h2>
      <p>Commands will lose access. You can restore this secret for seven days. This won’t revoke copies at the provider.</p>
      <div className="mhs-bar"><button onClick={() => setConfirm(false)}>Cancel</button>
        <button className="danger" disabled={busy} onClick={() => send({ op: "delete", id: entry?.id })}>Confirm deletion</button></div>
    </section>}
    <form hidden={confirm} onSubmit={submit} autoComplete="off">
      <div className="mhs-heading"><h2>{entry ? "Edit secret" : "Add secret"}</h2>{workspaceLabel && <span>{workspaceLabel}</span>}</div>
      <label>Name<input required name="title" value={title} onChange={e => setTitle(e.target.value)} maxLength={80}/></label>
      {keyId && <output className="mhs-id">{keyId}</output>}
      {!entry && <div className="mhs-presets" role="group" aria-label="Presets">
        {Object.keys(presets).map(name => <button type="button" key={name} aria-pressed={preset === name}
          onClick={e => populate(name, e.currentTarget.form!)}>{name}</button>)}
      </div>}
      {fields.map(row => <Field key={row.id} row={row} full={active.length >= 12} set={replacement => {
        if (replacement?.field.kind !== row.field.kind || replacement?.removed !== row.removed) choose("");
        setFields(replacement ? fields.map(v => v === row ? replacement : v) : fields.filter(v => v !== row));
      }}/>)}
      {active.length < 12 && <div className="mhs-add">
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
    </form>
  </dialog>;
}
