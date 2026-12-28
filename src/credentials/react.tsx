"use client";
import { useEffect, useState } from "react";
import { Editor } from "./editor.js";
import { SecretRows } from "./rows.js";
import type { Item } from "./catalog.js";
type Snapshot = { team?: import("./team.js").Team; revision: string; projects: string[]; items: Item[] };

export function Secrets({ endpoint }: { endpoint: string }) {
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [editing, edit] = useState<Item | "new">();
  const [query, search] = useState("");
  const [project, select] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function refresh(change?: unknown) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(endpoint, {
        method: change ? "POST" : "GET", mode: "same-origin", cache: "no-store", redirect: "error",
        headers: { "Content-Type": "application/json" },
        body: change ? JSON.stringify({ revision: snapshot?.revision, change }) : undefined,
      });
      if (!response.ok) throw new Error();
      setSnapshot(await response.json());
    } catch { setError("Couldn’t confirm the catalog. Reload to check for changes. Interrupted saves may need 90 seconds before retry."); }
    finally { edit(undefined); setBusy(false); }
  }
  useEffect(() => { void refresh(); }, [endpoint]);
  const rows = snapshot?.items.filter(i => (!project || i.projects === "*" || i.projects.includes(project))
    && [i.title, ...i.fields.flatMap(f => [f.name, ...f.aliases ?? []])].join(" ").toLowerCase().includes(query.toLowerCase()));
  return <section className="mhs ph-no-capture" data-private="true">
    <div className="mhs-bar"><h1>Secrets</h1>
      <button disabled={!snapshot || busy || !!error} className="primary" onClick={() => edit("new")}>+ Add secret</button></div>
    <p>Manage credentials shared with your projects. Saved values stay hidden.</p>
    {error && <p role="alert">{error} <button onClick={() => refresh()}>Reload</button></p>}
    {!snapshot && !error && <p>Loading…</p>}
    {snapshot && <><div className="mhs-bar">
      <input placeholder="Search secrets" aria-label="Search secrets" type="search" onChange={e => search(e.target.value)}/>
      <select aria-label="Filter by project" onChange={e => select(e.target.value)}>
        <option value="">All projects</option>{snapshot.projects.map(p => <option key={p}>{p}</option>)}
      </select>
    </div>
    <SecretRows entries={rows ?? []} send={refresh} busy={busy || !!error} edit={edit}/>
    {!rows?.length && <p>No matching secrets.</p>}
    {editing && <Editor team={snapshot.team} projects={snapshot.projects} entry={editing === "new" ? undefined : editing} busy={busy}
      close={() => edit(undefined)} send={refresh}/>}</>}
  </section>;
}
