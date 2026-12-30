"use client";

import { useEffect, useState } from "react";
import {
  blank,
  domains,
  draft,
  kinds,
  migrate,
  statuses,
  type Activity,
  type Draft,
  type Entry,
} from "./model.js";
import styles from "./twin.module.css";

const endpoint = "/api/hq/twin/";
const views = [
  "Active",
  "Questions",
  "All",
  "Decisions",
  "Timeline",
  "Predictions",
  "Learning",
] as const;
type View = (typeof views)[number];
type State = { revision: number; data: Draft; activity?: Activity };

function Select<T extends string>({
  label,
  value,
  options,
  set,
}: {
  label: string;
  value: T;
  options: readonly T[];
  set: (value: T) => void;
}) {
  return (
    <label>
      {label}
      <select value={value} onChange={(e) => set(e.target.value as T)}>
        {options.map((s) => (
          <option key={s}>{s}</option>
        ))}
      </select>
    </label>
  );
}

function Editor({
  question,
  initial,
  save,
  cancel,
  busy,
  entries,
}: {
  question: boolean;
  initial: Entry;
  save: (entry: Entry) => void;
  cancel: () => void;
  busy: boolean;
  entries: Entry[];
}) {
  const [item, set] = useState(initial);
  const patch = (p: Partial<Entry>) => set({ ...item, ...p });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save(item);
      }}
    >
      <fieldset disabled={busy}>
        <div className={styles.row}>
          <Select
            label="Domain"
            value={item.domain}
            options={domains}
            set={(domain) => patch({ domain })}
          />
          <Select
            label="Type"
            value={item.kind}
            options={kinds}
            set={(kind) => patch({ kind })}
          />
          <Select
            label="Evidence"
            value={item.confidence}
            options={["Direct", "Reported", "Inferred"] as const}
            set={(confidence) => patch({ confidence })}
          />
          <Select
            label="Status"
            value={item.status}
            options={statuses}
            set={(status) => patch({ status })}
          />
        </div>
        <label>
          Title
          <input
            required
            maxLength={180}
            value={item.title}
            onChange={(e) => patch({ title: e.target.value })}
          />
        </label>
        <label>
          {question
            ? "Your answer"
            : item.kind === "Decision"
              ? "Choice, alternatives and reasoning"
              : "Entry"}
          <textarea
            required
            rows={5}
            maxLength={6000}
            value={item.text}
            onChange={(e) => patch({ text: e.target.value })}
          />
        </label>
        <label>
          Scope and exceptions
          <input
            maxLength={800}
            value={item.scope}
            onChange={(e) => patch({ scope: e.target.value })}
          />
        </label>
        <label>
          Source
          <input
            required
            maxLength={1200}
            value={item.source}
            onChange={(e) => patch({ source: e.target.value })}
          />
        </label>
        <label>
          As of
          <input
            type="date"
            required
            value={item.date}
            onChange={(e) => patch({ date: e.target.value })}
          />
        </label>
        <label>
          Outcome or correction (private)
          <textarea
            maxLength={2000}
            value={item.outcome}
            onChange={(e) => patch({ outcome: e.target.value })}
          />
        </label>
        <details>
          <summary>Depends on {item.related.length} entries</summary>
          <div className={styles.dependencies}>
            {entries
              .filter((e) => e.id !== item.id)
              .map((e) => (
                <label key={e.id}>
                  <input
                    type="checkbox"
                    checked={item.related.includes(e.id)}
                    onChange={(ev) =>
                      patch({
                        related: ev.target.checked
                          ? [...item.related, e.id]
                          : item.related.filter((id) => id !== e.id),
                      })
                    }
                  />
                  {e.title}
                </label>
              ))}
          </div>
        </details>
        <div className={styles.row}>
          <Select
            label="Access"
            value={item.access}
            options={["private", "shared"] as const}
            set={(access) => patch({ access })}
          />
          <p>
            Shared is a label for future use. Saving an edit protects it from
            automatic changes.
          </p>
        </div>
        <div className={styles.row}>
          <button className={styles.primary}>Save entry</button>
          <button type="button" onClick={cancel}>
            Cancel
          </button>
        </div>
      </fieldset>
    </form>
  );
}

export function Twin() {
  const [state, set] = useState<State>();
  const [view, change] = useState<View>("Active");
  const [query, search] = useState("");
  const [domain, filter] = useState("All domains");
  const [edit, open] = useState<Entry>();
  const [busy, lock] = useState(false);
  const [message, say] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    fetch(endpoint, { cache: "no-store", signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw Error();
        set(await res.json());
      })
      .catch(() => {
        if (!controller.signal.aborted)
          say("Could not load the twin. Sign in again or reload.");
      });
    return () => controller.abort();
  }, []);
  if (!state) return <p role="status">{message || "Opening private twin…"}</p>;
  const { data, revision } = state;
  const all = data.entries;
  const run = state.activity;
  const matches = all.filter((e) => {
    if (!inView(e, view, run)) return false;
    if (domain !== "All domains" && e.domain !== domain) return false;
    const content = [
      e.title,
      e.domain,
      e.kind,
      e.text,
      e.scope,
      e.source,
      e.outcome,
      e.status,
    ]
      .join(" ")
      .toLowerCase();
    return query
      .toLowerCase()
      .trim()
      .split(/\s+/)
      .every((word) => content.includes(word));
  });
  if (view === "Timeline") matches.sort((a, b) => b.date.localeCompare(a.date));
  async function write(next: Draft, undo = false) {
    const valid = draft.safeParse(next);
    if (!valid.success) {
      say(
        "Check the fields, entry IDs and links. Only twin/2 files are supported.",
      );
      return;
    }
    lock(true);
    say("Saving…");
    try {
      const res = await fetch(endpoint, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          undo ? { revision, undo } : { revision, data: valid.data },
        ),
      });
      if (res.status === 409) {
        say(
          "Another edit was saved. Copy your changes and reload before continuing.",
        );
        return;
      }
      if (!res.ok) throw Error();
      const updated: State = await res.json();
      set({ ...updated, activity: run });
      open(undefined);
      say("Saved · Revision " + updated.revision);
    } catch {
      say("Save failed. Check your connection and the 900 KB draft limit.");
    } finally {
      lock(false);
    }
  }
  function save(value: Entry) {
    const item: Entry = { ...value, managedBy: "owner" };
    const entries = all.some((e) => e.id === item.id)
      ? all.map((e) => (e.id === item.id ? item : e))
      : [item, ...all];
    void write({ ...data, entries });
  }
  function download() {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
    );
    link.download = "private-twin-v2-r" + revision + ".json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  async function restore(file: File) {
    try {
      if (file.size > 2000000) throw Error();
      const parsed = migrate(JSON.parse(await file.text()));
      if (
        confirm(
          "Replace this twin with " +
            parsed.entries.length +
            " entries? The previous revision will be archived.",
        )
      )
        await write(parsed);
    } catch {
      say("This file is not a valid twin backup. Nothing was replaced.");
    }
  }
  const pending = all.filter(
    (e) =>
      e.status === "Active" && e.kind !== "Question" && e.kind !== "Prediction",
  ).length;
  const questions = all.filter(
    (e) => e.kind === "Question" && e.status !== "Retired",
  ).length;
  return (
    <section className={styles.twin} aria-label="Private profile">
      {edit ? (
        <>
          <h2>{edit.title || "New entry"}</h2>
          {edit.kind === "Question" && <p>{edit.text}</p>}
          <Editor
            question={edit.kind === "Question"}
            initial={
              edit.kind === "Question"
                ? {
                    ...edit,
                    kind: "Principle",
                    text: "",
                    source: "Owner · " + edit.text.slice(0, 900),
                    confidence: "Direct",
                    date: new Date().toISOString().slice(0, 10),
                  }
                : edit
            }
            entries={all}
            busy={busy}
            save={save}
            cancel={() => open(undefined)}
          />
        </>
      ) : (
        <>
          <div className={styles.row}>
            {views.map((v) => (
              <button
                key={v}
                aria-pressed={view === v}
                onClick={() => {
                  change(v);

                  search("");
                  filter("All domains");
                  say("");
                }}
              >
                {v}
                {v === "Active"
                  ? " · " + pending
                  : v === "Questions"
                    ? " · " + questions
                    : ""}
              </button>
            ))}
          </div>
          {view === "Learning" && (
            <Learning
              run={run}
              revision={revision}
              busy={busy}
              undo={() => void write(data, true)}
            />
          )}
          {view === "Predictions" && (
            <p>
              Record your actual choice in the outcome field before reviewing
              the prediction. No choices are applied.
            </p>
          )}
          <div className={styles.row}>
            <label className={styles.search}>
              Search this view
              <input
                type="search"
                placeholder="Try “design” or “family”"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
            </label>
            <Select
              label="Domain"
              value={domain}
              options={["All domains", ...domains]}
              set={filter}
            />
            <button
              className={styles.primary}
              disabled={busy}
              onClick={() =>
                open(blank(domains.find((d) => d === domain) ?? domains[0]))
              }
            >
              + Add entry
            </button>
          </div>
          <details>
            <summary>Private backup · Revision {revision}</summary>
            <p>
              Includes retired entries and private notes. Keep this JSON file
              private. Restore replaces the current twin.
            </p>
            <div className={styles.row}>
              <button disabled={busy} onClick={download}>
                Download JSON
              </button>
              <label>
                Restore JSON
                <input
                  type="file"
                  disabled={busy}
                  accept=".json"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (file) void restore(file);
                  }}
                />
              </label>
            </div>
          </details>
          <p>
            {matches.length} {matches.length === 1 ? "entry" : "entries"}{" "}
            {matches.length === 0 && "· No matches in this view."}
          </p>
          {matches.map((e) => (
            <Card
              key={e.id}
              e={e}
              all={all}
              busy={busy}
              open={(item) => {
                say("");
                open(item);
              }}
              save={save}
            />
          ))}
        </>
      )}
      {message && (
        <div role="status" className={styles.notice}>
          {message}
        </div>
      )}
    </section>
  );
}

function inView(e: Entry, view: View, run?: Activity) {
  switch (view) {
    case "Active":
      return (
        e.status === "Active" && !["Prediction", "Question"].includes(e.kind)
      );
    case "Questions":
      return e.kind === "Question" && e.status === "Active";
    case "Decisions":
      return e.kind === "Decision";
    case "Learning":
      return run?.changed.includes(e.id);
    case "Predictions":
      return e.kind === "Prediction";
    case "Timeline":
      return e.kind !== "Prediction";
    case "All":
      return true;
  }
}
function Card({
  e,
  all,
  busy,
  open,
  save,
}: {
  e: Entry;
  all: Entry[];
  busy: boolean;
  open: (v: Entry) => void;
  save: (v: Entry) => void;
}) {
  return (
    <article>
      <div className={styles.meta}>
        {e.domain} · {e.kind} · {e.date} · {e.confidence}{" "}
        {" · " + e.status + " · " + e.managedBy}
      </div>
      <h2>{e.title}</h2>
      {e.kind === "Prediction" && !e.outcome ? (
        <>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const outcome = String(
                new FormData(event.currentTarget).get("choice") ?? "",
              ).trim();
              if (outcome) save({ ...e, outcome });
            }}
          >
            <label>
              Your actual choice
              <input name="choice" maxLength={2000} required disabled={busy} />
            </label>
            <button disabled={busy}>Save choice and reveal</button>
          </form>
          <details>
            <summary>Reveal prediction</summary>
            <p>{e.text}</p>
          </details>
        </>
      ) : (
        <p>{e.text}</p>
      )}
      {e.scope && (
        <p>
          <strong>Applies to </strong>
          {e.scope}
        </p>
      )}

      <details>
        <summary>Evidence and access</summary>
        <p>
          {e.source
            .split(/(https:\/\/(?:mail|docs)\.google\.com\/[^\s]+)/g)
            .map((s, i) =>
              i % 2 ? (
                <a key={i} href={s} target="_blank" rel="noreferrer">
                  Open source ↗
                </a>
              ) : (
                s
              ),
            )}
        </p>
        <p>
          {e.access} · Managed by {e.managedBy}
        </p>
        {e.related.map((id) => (
          <p key={id}>Depends on {all.find((a) => a.id === id)?.title}</p>
        ))}
        {e.outcome && <p>{e.outcome}</p>}
      </details>
      <div className={styles.row}>
        <button
          disabled={busy}
          onClick={() => {
            open(e);

            window.scrollTo(0, 0);
          }}
        >
          {e.kind === "Question" ? "Answer" : "Edit"}
        </button>
        {e.status !== "Retired" && (
          <button
            disabled={busy}
            onClick={() => save({ ...e, status: "Retired" })}
          >
            Retire
          </button>
        )}
      </div>
    </article>
  );
}
function Learning({
  run,
  revision,
  busy,
  undo,
}: {
  run?: Activity;
  revision: number;
  busy: boolean;
  undo: () => void;
}) {
  if (!run) return <p>Waiting for the first review.</p>;
  return (
    <section>
      <h2>
        Last review ·{" "}
        {new Date(run.at).toLocaleString(undefined, {
          dateStyle: "medium",
          timeStyle: "short",
        })}
      </h2>
      <p>
        Reviewed {run.reviewed} · Changed {run.changed.length}
      </p>
      {Date.now() - Date.parse(run.at) > 48 * 3600000 && (
        <p role="alert">Review overdue. Check the curator.</p>
      )}
      <p>
        {run.missed.length
          ? "Incomplete sources · " + run.missed.join(", ")
          : "All sources reviewed"}
      </p>
      {run.questions.map((q, i) => (
        <p key={i}>{q}</p>
      ))}
      {(run.undoIds ?? run.changed).length > 0 && run.revision === revision && (
        <button
          disabled={busy}
          onClick={() => {
            if (confirm("Undo the last automatic changes?")) undo();
          }}
        >
          Undo last changes
        </button>
      )}
    </section>
  );
}
