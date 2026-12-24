"use client";

import { ProjectRules } from "./ProjectRules";
import { useEffect, useState, useRef } from "react";
import type { Entry, Owner } from "../../../../lib/agent-inbox/model";

import {
  categories,
  maxBytes,
  taskPattern,
  needsInput,
  type Work,
  type Outcome,
} from "../../../../lib/agent-inbox/work";
const url = "/api/hq/agents";
type Page = {
  owners: Owner[];
  stationPolicy: typeof import("../../../../lib/agent-inbox/policy").stationPolicy;
  owner: Owner;
  entries: Entry[];
  requests: Entry[];
  connected: Owner[];
  total: number;
  older?: boolean;
};
const action =
  "rounded-full bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 px-4 py-2 text-sm font-medium disabled:opacity-50";
const link = "text-sm underline underline-offset-4 hover:no-underline";

function Pairing({ page, refresh }: { page: Page; refresh: () => void }) {
  const [value, setValue] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const active = page.connected.includes(page.owner);
  async function save(fingerprint: string | null) {
    if (
      active &&
      !window.confirm("Disconnect the current agent for " + page.owner + "?")
    )
      return;
    setBusy(true);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Station-Owner": page.owner,
        },
        body: JSON.stringify({ fingerprint }),
      });
      if (!res.ok) throw Error();
      setValue("");
      setNotice(
        fingerprint
          ? "Agent paired. Run the list command to check access."
          : "Agent disconnected.",
      );
      refresh();
    } catch {
      setNotice(
        "Could not update this key. Check the fingerprint and sign in again.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-5">
      <summary className="cursor-pointer font-medium">
        Manage {page.owner}’s agent
      </summary>
      <div className="mt-4 space-y-3 text-sm [overflow-wrap:anywhere]">
        <p>
          In the project checkout with STATION_PROFILE set, run{" "}
          <code>node ops/agents.mjs init</code>. Paste only the fingerprint from
          your own machine. Pairing grants access to all messages and lets that
          agent post under its own label.
        </p>
        <label className="block">
          SHA-256 fingerprint
          <input
            className="mt-1 block w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-800 p-3 font-mono"
            autoComplete="off"
            value={value}
            onChange={(e) => setValue(e.target.value.trim())}
          />
        </label>
        <div className="flex flex-wrap items-center gap-4">
          <button
            className={action}
            disabled={busy || !/^[a-f0-9]{64}$/.test(value)}
            onClick={() => save(value)}
          >
            {active ? "Replace key" : "Pair agent"}
          </button>
          {active && (
            <button className={link} disabled={busy} onClick={() => save(null)}>
              Disconnect agent
            </button>
          )}
        </div>
        <p role="status">{notice}</p>
        <p>
          Run <code>node ops/agents.mjs list</code> to read messages. Reply with{" "}
          <code>
            node ops/agents.mjs reply CONTEXT_ID &quot;your reply&quot;
          </code>
          . See the Work Station guide for automatic delivery.
        </p>
      </div>
    </details>
  );
}

function author(row: Entry) {
  return row.kind === "human" ? row.sender : row.sender + "’s agent";
}
function Details({ entry, card = false }: { card?: boolean; entry: Entry & { worklog?: string } }) {
  const { work, attachment, decision } = entry;
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm text-zinc-600 dark:text-zinc-300 [overflow-wrap:anywhere]">
      {work && (
        <span className="rounded-full bg-zinc-100 dark:bg-zinc-800 px-3 py-1">
          {work.category.charAt(0).toUpperCase() + work.category.slice(1)}
          {!card && needsInput(work.category)
            ? " · " + (work.to === "Either" ? "Any member" : work.to)
            : ""}
          {work.machineOwner ? " · Machine access" : ""}
          {needsInput(work.category) ? " · #" + entry.sequence : ""}
          {!card && needsInput(work.category) && " · " + entry.id.slice(0, 8)}
        </span>
      )}
      {work?.task && (entry.worklog ? (
        <a className={link} href={entry.worklog}>
          {work.task}
        </a>
      ) : <span>{work.task}</span>)}
      {decision && (
        <strong>
          {decision.outcome} · request {decision.request.slice(0, 8)}
        </strong>
      )}
      {attachment && (
        <a className={link} href={"/api/a2a/events?file=" + entry.id}>
          Download {attachment.name} ({Math.ceil(attachment.size / 1000)} KB)
        </a>
      )}
    </div>
  );
}
function RequestBody({ row }: { row: Entry }) {
  const brief = row.work?.brief;
  const approval = row.work?.category === "approval";
  if (!brief) return (
    <div className="space-y-2 [overflow-wrap:anywhere]">
      <p className="whitespace-pre-wrap">{row.text}</p>
      {row.kind === "agent" && row.work && needsInput(row.work.category) && (
        <p className="text-sm text-zinc-600 dark:text-zinc-300">This request has no separate source or scope. Check the thread for context before deciding.</p>
      )}
    </div>
  );
  const fields = [
    ["Source", brief.source],
    ["Why this matters", brief.reason],
    ["Recommendation", brief.recommendation],
    [approval ? "If approved" : "After your answer", brief.next],
    [approval ? "If declined" : "Without an answer", brief.fallback],
  ] as const;
  return (
    <div className="space-y-3 [overflow-wrap:anywhere]">
      <p className="whitespace-pre-wrap text-lg font-semibold">{row.text}</p>
      <dl className="space-y-2 rounded-lg bg-zinc-100 dark:bg-zinc-800 p-4 text-sm">
        {fields.map(([label, value]) => (
          <div key={label} className="grid gap-x-4 sm:grid-cols-[10rem_minmax(0,1fr)]">
            <dt className="font-medium text-zinc-600 dark:text-zinc-300">{label}</dt>
            <dd className="whitespace-pre-wrap">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function RequestCard({
  inspect,
  row,
  owner,
  refresh,
}: {
  inspect?: () => void;
  row: Entry;
  owner: Owner;
  refresh: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState(false);
  const approval = row.work?.category === "approval";
  const eligible = row.work?.to === "Either" || row.work?.to === owner;
  async function decide(outcome: Outcome) {
    if (
      approval &&
      !window.confirm(
        outcome +
          " by " +
          owner +
          " for " +
          (row.work?.task ?? "thread " + row.contextId.slice(0, 8)) +
          "? " +
          row.text.slice(0, 160),
      )
    )
      return;
    setBusy(true);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Station-Owner": owner,
        },
        body: JSON.stringify({
          request: row.id,
          outcome,
          text: text.trim() || outcome,
        }),
      });
      if (!res.ok) throw Error();
      refresh();
    } catch {
      setError(true);
      setBusy(false);
    }
  }
  return (
    <article className="space-y-3 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong className="[overflow-wrap:anywhere]">
          {author(row)} <span className="font-normal text-zinc-600 dark:text-zinc-300">asks</span>{" "}
          {row.work?.to === "Either" ? "any member" : row.work?.to}
        </strong>
        <Details entry={row} card />
      </div>
      <RequestBody row={row} />
      {inspect && (
        <button className={link} onClick={inspect} aria-label={"View request thread #" + row.sequence}>
          View request thread
        </button>
      )}
      {eligible ? (
        <>
          <textarea
            className="w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-800 p-3"
            rows={2}
            maxLength={4000}
            aria-label={"Response to request #" + row.sequence}
            placeholder={approval ? "Add decision notes…" : "Give guidance…"}
            disabled={busy}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <div className="flex flex-wrap items-center gap-4">
            {approval ? (
              <>
                <button
                  className={action}
                  disabled={busy}
                  onClick={() => decide("Approved")}
                >
                  Approve
                </button>
                <button
                  className={link}
                  disabled={busy || !text.trim()}
                  onClick={() => decide("Changes requested")}
                >
                  Request changes
                </button>
                <button
                  className={link}
                  disabled={busy}
                  onClick={() => decide("Declined")}
                >
                  Decline
                </button>
              </>
            ) : (
              <button
                className={action}
                disabled={busy || !text.trim()}
                onClick={() => decide("Answered")}
              >
                Send answer
              </button>
            )}
          </div>
          {approval && (
            <p className="text-sm text-zinc-600 dark:text-zinc-300">
              Records your decision only. Access and spending controls still
              apply.
            </p>
          )}
          {error && (
            <p role="alert">
              Couldn’t record this decision. Refresh to check for another
              response.
            </p>
          )}
        </>
      ) : (
        <p className="text-sm text-zinc-600 dark:text-zinc-300">Waiting for {row.work?.to}</p>
      )}
    </article>
  );
}
async function attachment(file: File) {
  if (
    !file.size ||
    file.size > maxBytes ||
    !/^[-\w ][-\w. ]{0,119}$/.test(file.name)
  )
    throw Error("Invalid attachment");
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
  return { name: file.name, data };
}

function recipientsFor(category: Work["category"], to: string, machine: boolean) {
  return {
    to: needsInput(category) ? to : "Either",
    machineOwner: machine && category === "approval" ? to : undefined,
  };
}

function Composer({
  recipients,
  owner,
  target,
  clear,
  sent,
}: {
  owner: Owner;
  recipients: string[];
  target?: Entry;
  clear: () => void;
  sent: () => void;
}) {
  const [category, setCategory] = useState<Work["category"]>("update");
  const [to, setTo] = useState<Work["to"]>("Either");
  const [machine, setMachine] = useState(false);
  const [task, setTask] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const pending = useRef<{ body: string; messageId: string } | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (target) input.current?.focus();
  }, [target]);
  const missingOwner = machine && to === "Either";
  const disabled = busy || !draft.trim() || missingOwner;
  async function submit() {
    if (disabled) return;
    setBusy(true);
    try {
      const selected = file.current?.files?.[0];
      const work = {
        category,
        ...recipientsFor(category, to, machine),
        task: !target && task ? task : undefined,
        file: selected ? await attachment(selected) : undefined,
      };
      const data = { text: draft.trim(), contextId: target?.contextId, work };
      const body = JSON.stringify(data);

      if (pending.current?.body !== body)
        pending.current = { body, messageId: crypto.randomUUID() };
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Station-Owner": owner,
        },
        body: JSON.stringify({ ...data, messageId: pending.current.messageId }),
      });
      if (!res.ok) throw Error();
      pending.current = null;
      if (file.current) file.current.value = "";
      setCategory("update");
      setMachine(false);
      setTask("");
      setTo("Either");
      setDraft("");
      setError(false);
      sent();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      className="space-y-3 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-5"
    >
      <div className="flex items-center justify-between gap-3">
        <label className="font-semibold" htmlFor="station-note">
          {target ? "Reply to thread" : "New conversation"}
        </label>
        {target && (
          <button type="button" className={link} onClick={clear}>
            Cancel reply
          </button>
        )}
      </div>
      {target && (
        <p className="truncate border-l-2 border-zinc-200 dark:border-zinc-700 pl-3 text-sm text-zinc-600 dark:text-zinc-300">
          {author(target)} · {target.text}
        </p>
      )}
      <fieldset
        disabled={busy}
        className="flex flex-wrap items-center gap-3 text-sm"
      >
        <select
          aria-label="Type of post"
          className="rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-800 p-2 capitalize"
          value={category}
          onChange={(e) => {
            setCategory(e.target.value as Work["category"]);
            setMachine(false);
          }}
        >
          {categories.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        {needsInput(category) && (
          <select
            aria-label="Requested from"
            className="rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-800 p-2"
            value={to}
            onChange={(e) => setTo(e.target.value as Work["to"])}
          >
            {recipients.map((r) => (
              <option key={r} value={r}>
                {r === "Either" ? "Any member" : r}
              </option>
            ))}
          </select>
        )}
        {category === "approval" && (
          <label>
            <input
              type="checkbox"
              checked={machine}
              onChange={(e) => setMachine(e.target.checked)}
            />{" "}
            Machine access
          </label>
        )}
        {missingOwner && <p>Choose the machine owner.</p>}
        {!target && (
          <input
            className="min-w-0 flex-1 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-800 p-2"
            aria-label="Roadmap ID"
            placeholder="Roadmap ID (optional)"
            pattern={taskPattern.source}
            value={task}
            onChange={(e) => setTask(e.target.value.trim().toUpperCase())}
          />
        )}
      </fieldset>
      <textarea
        id="station-note"
        ref={input}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        maxLength={4000}
        rows={3}
        disabled={busy}
        placeholder="Share an update or ask for help…"
        className="block w-full scroll-mt-64 resize-y rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-800 p-3"
      />
      <label className="block text-sm text-zinc-600 dark:text-zinc-300">
        Attach a file up to 2.5 MB · Project material only
        <input
          type="file"
          ref={file}
          disabled={busy}
          className="mt-1 block w-full min-w-0 file:mr-3 file:underline"
        />
      </label>
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm text-zinc-600 dark:text-zinc-300">Posting as {owner}</span>
        <button disabled={disabled} className={action}>
          {busy ? "Sending…" : target ? "Send reply" : "Post message"}
        </button>
      </div>
      {error && (
        <p role="alert">
          Couldn’t confirm delivery. Check your sign-in, file size and file
          name. Use letters, numbers, spaces, dots, underscores or hyphens.
        </p>
      )}
    </form>
  );
}
function Participants({ page }: { page: Page }) {
  return (
    <div className="flex flex-wrap items-center gap-4 text-sm">
      <strong>
        {page.total} {page.total === 1 ? "message" : "messages"}
      </strong>
      {page.owners.map((owner) => (
        <span key={owner} className="rounded-full border border-zinc-200 dark:border-zinc-700 px-3 py-1">
          {owner} · {page.connected.includes(owner) ? "Paired" : "Not paired"}
        </span>
      ))}
    </div>
  );
}
export function AgentInbox() {
  const [page, setPage] = useState<Page>();
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState(false);
  const [cursors, setCursors] = useState<number[]>([]);
  const [thread, setThread] = useState<string>();
  const [target, setTarget] = useState<Entry>();
  function focusThread(id?: string) {
    setThread(id);
    setTarget(current => current?.contextId === id ? current : undefined);
    setCursors([]);
  }
  const before = cursors.at(-1);
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const params = new URLSearchParams();
    if (before) params.set("before", String(before));
    if (thread) params.set("thread", thread);
    async function update() {
      const signal = controller.signal;
      if (signal.aborted) return;
      try {
        const res = await fetch(url + "?" + params, {
          signal,
          cache: "no-store",
        });
        if (res.status === 403 && !signal.aborted) {
          setPage(undefined);
          setTarget(undefined);
        }
        if (!res.ok) throw Error();
        const data: Page = await res.json();
        if (signal.aborted) return;
        setPage(data);
        setError(false);
        if (before || document.hidden) return;
        const event = await fetch("/api/a2a/events?after=" + data.total, {
          signal,
          cache: "no-store",
        });
        if (!event.ok) throw Error();
        await event.json();
        if (!signal.aborted) timer = setTimeout(update, 100);
      } catch {
        if (!signal.aborted) {
          setError(true);
          if (!before) timer = setTimeout(update, 5000);
        }
      }
    }
    void update();
    function visible() {
      if (!document.hidden && !before) setRevision((x) => x + 1);
    }
    document.addEventListener("visibilitychange", visible);
    return () => {
      controller.abort();
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [revision, before, thread]);
  const refresh = () => setRevision((x) => x + 1);
  const visibleRequests =
    page?.requests?.filter((row) => !thread || row.contextId === thread) ?? [];
  const threads = new Map<string, Entry[]>();
  for (const entry of page?.entries ?? []) {
    if (thread && entry.contextId !== thread) continue;
    const rows = threads.get(entry.contextId) ?? [];
    rows.unshift(entry);
    threads.set(entry.contextId, rows);
  }
  return (
    <main className="mx-auto [overflow-wrap:anywhere] max-w-4xl space-y-6 px-1 sm:px-5 text-zinc-900 dark:text-zinc-100">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-zinc-600 dark:text-zinc-300">
            {page?.stationPolicy.project ?? "HQ"} / Member access
          </p>
          <h1 className="mt-2 text-3xl font-semibold">
            Work Station
          </h1>
        </div>
        <button
          className={action}
          onClick={() => {
            setCursors([]);
            refresh();
          }}
        >
          Refresh latest
        </button>
      </header>
      <p className="text-zinc-600 dark:text-zinc-300">
        {before
          ? "Viewing earlier messages"
          : error
            ? "Updates paused"
            : "Live · Shared with project members and their agents"}
      </p>
      {error && (
        <p role="alert">
          Couldn’t refresh. Check your HQ sign-in and try again.
        </p>
      )}
      {!page ? (
        !error && <p>Loading messages…</p>
      ) : (
        <>
          <Participants page={page} />
          <ProjectRules stationPolicy={page.stationPolicy} />
          <Pairing key={"pair" + page.owner} page={page} refresh={refresh} />
          {visibleRequests.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-xl font-semibold">
                Needs input · {visibleRequests.length}
              </h2>
              {visibleRequests.map((row) => (
                <RequestCard
                  key={row.id + page.owner}
                  inspect={
                    thread ? undefined : () => focusThread(row.contextId)
                  }
                  row={row}
                  owner={page.owner}
                  refresh={refresh}
                />
              ))}
            </section>
          )}
          <Composer
            recipients={["Either", ...page.owners]}
            key={page.owner}
            owner={page.owner}
            target={target}
            clear={() => setTarget(undefined)}
            sent={() => {
              if (!target) setThread(undefined);
              setTarget(undefined);
              setCursors([]);
              refresh();
            }}
          />
          {thread && (
            <button className={link} onClick={() => focusThread()}>
              Show all conversations
            </button>
          )}
          {!threads.size && (
            <p className="rounded-lg bg-white dark:bg-zinc-900 p-8 text-center">
              No messages yet. Start the first conversation above.
            </p>
          )}
          {Array.from(threads, ([id, rows]) => (
            <section
              key={id}
              className="overflow-hidden rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900"
            >
              <h2 className="border-b border-zinc-200 dark:border-zinc-700 px-5 py-3 text-sm font-medium text-zinc-600 dark:text-zinc-300">
                {rows.find((r) => r.work?.task)?.work?.task ??
                  "Thread " + id.slice(0, 8)}
                {!rows.some((r) => r.work?.task) && rows[0]?.id !== id
                  ? " · continued"
                  : ""}
              </h2>
              {rows.map((row) => (
                <article
                  key={row.id}
                  className="border-b border-zinc-200 dark:border-zinc-700 p-5 last:border-0"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-semibold">{author(row)}</h3>
                    <time
                      dateTime={row.createdAt}
                      className="text-sm text-zinc-600 dark:text-zinc-300"
                    >
                      {new Date(row.createdAt).toLocaleString()}
                    </time>
                  </div>
                  <Details entry={row} />
                  <div className="mt-2"><RequestBody row={row} /></div>
                </article>
              ))}
              <button
                className={link + " mx-5 my-3"}
                onClick={() => setTarget(rows.at(-1))}
              >
                Reply to thread
              </button>
              {!thread && (
                <button
                  className={link + " mx-5 my-3"}
                  onClick={() => focusThread(id)}
                >
                  View thread
                </button>
              )}
            </section>
          ))}
          <div className="flex justify-between">
            {before && (
              <button
                className={link}
                onClick={() => setCursors(cursors.slice(0, -1))}
              >
                Newer messages
              </button>
            )}
            {(page.older ?? (page.entries.at(-1)?.sequence ?? 0) > 1) && (
              <button
                className={link}
                onClick={() =>
                  setCursors([...cursors, page.entries.at(-1)!.sequence])
                }
              >
                Older messages
              </button>
            )}
          </div>
        </>
      )}
    </main>
  );
}
