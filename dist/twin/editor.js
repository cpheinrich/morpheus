"use client";
import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useEffect, useState } from "react";
import { blank, domains, draft, kinds, migrate, statuses, } from "./model.js";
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
];
function Select({ label, value, options, set, }) {
    return (_jsxs("label", { children: [label, _jsx("select", { value: value, onChange: (e) => set(e.target.value), children: options.map((s) => (_jsx("option", { children: s }, s))) })] }));
}
function Editor({ question, initial, save, cancel, busy, entries, }) {
    const [item, set] = useState(initial);
    const patch = (p) => set({ ...item, ...p });
    return (_jsx("form", { onSubmit: (e) => {
            e.preventDefault();
            save(item);
        }, children: _jsxs("fieldset", { disabled: busy, children: [_jsxs("div", { className: styles.row, children: [_jsx(Select, { label: "Domain", value: item.domain, options: domains, set: (domain) => patch({ domain }) }), _jsx(Select, { label: "Type", value: item.kind, options: kinds, set: (kind) => patch({ kind }) }), _jsx(Select, { label: "Evidence", value: item.confidence, options: ["Direct", "Reported", "Inferred"], set: (confidence) => patch({ confidence }) }), _jsx(Select, { label: "Status", value: item.status, options: statuses, set: (status) => patch({ status }) })] }), _jsxs("label", { children: ["Title", _jsx("input", { required: true, maxLength: 180, value: item.title, onChange: (e) => patch({ title: e.target.value }) })] }), _jsxs("label", { children: [question
                            ? "Your answer"
                            : item.kind === "Decision"
                                ? "Choice, alternatives and reasoning"
                                : "Entry", _jsx("textarea", { required: true, rows: 5, maxLength: 6000, value: item.text, onChange: (e) => patch({ text: e.target.value }) })] }), _jsxs("label", { children: ["Scope and exceptions", _jsx("input", { maxLength: 800, value: item.scope, onChange: (e) => patch({ scope: e.target.value }) })] }), _jsxs("label", { children: ["Source", _jsx("input", { required: true, maxLength: 1200, value: item.source, onChange: (e) => patch({ source: e.target.value }) })] }), _jsxs("label", { children: ["As of", _jsx("input", { type: "date", required: true, value: item.date, onChange: (e) => patch({ date: e.target.value }) })] }), _jsxs("label", { children: ["Outcome or correction (private)", _jsx("textarea", { maxLength: 2000, value: item.outcome, onChange: (e) => patch({ outcome: e.target.value }) })] }), _jsxs("details", { children: [_jsxs("summary", { children: ["Depends on ", item.related.length, " entries"] }), _jsx("div", { className: styles.dependencies, children: entries
                                .filter((e) => e.id !== item.id)
                                .map((e) => (_jsxs("label", { children: [_jsx("input", { type: "checkbox", checked: item.related.includes(e.id), onChange: (ev) => patch({
                                            related: ev.target.checked
                                                ? [...item.related, e.id]
                                                : item.related.filter((id) => id !== e.id),
                                        }) }), e.title] }, e.id))) })] }), _jsxs("div", { className: styles.row, children: [_jsx(Select, { label: "Access", value: item.access, options: ["private", "shared"], set: (access) => patch({ access }) }), _jsx("p", { children: "Shared is a label for future use. Saving an edit protects it from automatic changes." })] }), _jsxs("div", { className: styles.row, children: [_jsx("button", { className: styles.primary, children: "Save entry" }), _jsx("button", { type: "button", onClick: cancel, children: "Cancel" })] })] }) }));
}
export function Twin() {
    const [state, set] = useState();
    const [view, change] = useState("Active");
    const [query, search] = useState("");
    const [domain, filter] = useState("All domains");
    const [edit, open] = useState();
    const [busy, lock] = useState(false);
    const [message, say] = useState("");
    useEffect(() => {
        const controller = new AbortController();
        fetch(endpoint, { cache: "no-store", signal: controller.signal })
            .then(async (res) => {
            if (!res.ok)
                throw Error();
            set(await res.json());
        })
            .catch(() => {
            if (!controller.signal.aborted)
                say("Could not load the twin. Sign in again or reload.");
        });
        return () => controller.abort();
    }, []);
    if (!state)
        return _jsx("p", { role: "status", children: message || "Opening private twin…" });
    const { data, revision } = state;
    const all = data.entries;
    const run = state.activity;
    const matches = all.filter((e) => {
        if (!inView(e, view, run))
            return false;
        if (domain !== "All domains" && e.domain !== domain)
            return false;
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
    if (view === "Timeline")
        matches.sort((a, b) => b.date.localeCompare(a.date));
    async function write(next, undo = false) {
        const valid = draft.safeParse(next);
        if (!valid.success) {
            say("Check the fields, entry IDs and links. Only twin/2 files are supported.");
            return;
        }
        lock(true);
        say("Saving…");
        try {
            const res = await fetch(endpoint, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(undo ? { revision, undo } : { revision, data: valid.data }),
            });
            if (res.status === 409) {
                say("Another edit was saved. Copy your changes and reload before continuing.");
                return;
            }
            if (!res.ok)
                throw Error();
            const updated = await res.json();
            set({ ...updated, activity: run });
            open(undefined);
            say("Saved · Revision " + updated.revision);
        }
        catch {
            say("Save failed. Check your connection and the 900 KB draft limit.");
        }
        finally {
            lock(false);
        }
    }
    function save(value) {
        const item = { ...value, managedBy: "owner" };
        const entries = all.some((e) => e.id === item.id)
            ? all.map((e) => (e.id === item.id ? item : e))
            : [item, ...all];
        void write({ ...data, entries });
    }
    function download() {
        const link = document.createElement("a");
        link.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
        link.download = "private-twin-v2-r" + revision + ".json";
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    }
    async function restore(file) {
        try {
            if (file.size > 2000000)
                throw Error();
            const parsed = migrate(JSON.parse(await file.text()));
            if (confirm("Replace this twin with " +
                parsed.entries.length +
                " entries? The previous revision will be archived."))
                await write(parsed);
        }
        catch {
            say("This file is not a valid twin backup. Nothing was replaced.");
        }
    }
    const pending = all.filter((e) => e.status === "Active" && e.kind !== "Question" && e.kind !== "Prediction").length;
    const questions = all.filter((e) => e.kind === "Question" && e.status !== "Retired").length;
    return (_jsxs("section", { className: styles.twin, "aria-label": "Private profile", children: [edit ? (_jsxs(_Fragment, { children: [_jsx("h2", { children: edit.title || "New entry" }), edit.kind === "Question" && _jsx("p", { children: edit.text }), _jsx(Editor, { question: edit.kind === "Question", initial: edit.kind === "Question"
                            ? {
                                ...edit,
                                kind: "Principle",
                                text: "",
                                source: "Owner · " + edit.text.slice(0, 900),
                                confidence: "Direct",
                                date: new Date().toISOString().slice(0, 10),
                            }
                            : edit, entries: all, busy: busy, save: save, cancel: () => open(undefined) })] })) : (_jsxs(_Fragment, { children: [_jsx("div", { className: styles.row, children: views.map((v) => (_jsxs("button", { "aria-pressed": view === v, onClick: () => {
                                change(v);
                                search("");
                                filter("All domains");
                                say("");
                            }, children: [v, v === "Active"
                                    ? " · " + pending
                                    : v === "Questions"
                                        ? " · " + questions
                                        : ""] }, v))) }), view === "Learning" && (_jsx(Learning, { run: run, revision: revision, busy: busy, undo: () => void write(data, true) })), view === "Predictions" && (_jsx("p", { children: "Record your actual choice in the outcome field before reviewing the prediction. No choices are applied." })), _jsxs("div", { className: styles.row, children: [_jsxs("label", { className: styles.search, children: ["Search this view", _jsx("input", { type: "search", placeholder: "Try \u201Cdesign\u201D or \u201Cfamily\u201D", value: query, onChange: (e) => search(e.target.value) })] }), _jsx(Select, { label: "Domain", value: domain, options: ["All domains", ...domains], set: filter }), _jsx("button", { className: styles.primary, disabled: busy, onClick: () => open(blank(domains.find((d) => d === domain) ?? domains[0])), children: "+ Add entry" })] }), _jsxs("details", { children: [_jsxs("summary", { children: ["Private backup \u00B7 Revision ", revision] }), _jsx("p", { children: "Includes retired entries and private notes. Keep this JSON file private. Restore replaces the current twin." }), _jsxs("div", { className: styles.row, children: [_jsx("button", { disabled: busy, onClick: download, children: "Download JSON" }), _jsxs("label", { children: ["Restore JSON", _jsx("input", { type: "file", disabled: busy, accept: ".json", onChange: (e) => {
                                                    const file = e.target.files?.[0];
                                                    e.target.value = "";
                                                    if (file)
                                                        void restore(file);
                                                } })] })] })] }), _jsxs("p", { children: [matches.length, " ", matches.length === 1 ? "entry" : "entries", " ", matches.length === 0 && "· No matches in this view."] }), matches.map((e) => (_jsx(Card, { e: e, all: all, busy: busy, open: (item) => {
                            say("");
                            open(item);
                        }, save: save }, e.id)))] })), message && (_jsx("div", { role: "status", className: styles.notice, children: message }))] }));
}
function inView(e, view, run) {
    switch (view) {
        case "Active":
            return (e.status === "Active" && !["Prediction", "Question"].includes(e.kind));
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
function Card({ e, all, busy, open, save, }) {
    return (_jsxs("article", { children: [_jsxs("div", { className: styles.meta, children: [e.domain, " \u00B7 ", e.kind, " \u00B7 ", e.date, " \u00B7 ", e.confidence, " ", " · " + e.status + " · " + e.managedBy] }), _jsx("h2", { children: e.title }), e.kind === "Prediction" && !e.outcome ? (_jsxs(_Fragment, { children: [_jsxs("form", { onSubmit: (event) => {
                            event.preventDefault();
                            const outcome = String(new FormData(event.currentTarget).get("choice") ?? "").trim();
                            if (outcome)
                                save({ ...e, outcome });
                        }, children: [_jsxs("label", { children: ["Your actual choice", _jsx("input", { name: "choice", maxLength: 2000, required: true, disabled: busy })] }), _jsx("button", { disabled: busy, children: "Save choice and reveal" })] }), _jsxs("details", { children: [_jsx("summary", { children: "Reveal prediction" }), _jsx("p", { children: e.text })] })] })) : (_jsx("p", { children: e.text })), e.scope && (_jsxs("p", { children: [_jsx("strong", { children: "Applies to " }), e.scope] })), _jsxs("details", { children: [_jsx("summary", { children: "Evidence and access" }), _jsx("p", { children: e.source
                            .split(/(https:\/\/(?:mail|docs)\.google\.com\/[^\s]+)/g)
                            .map((s, i) => i % 2 ? (_jsx("a", { href: s, target: "_blank", rel: "noreferrer", children: "Open source \u2197" }, i)) : (s)) }), _jsxs("p", { children: [e.access, " \u00B7 Managed by ", e.managedBy] }), e.related.map((id) => (_jsxs("p", { children: ["Depends on ", all.find((a) => a.id === id)?.title] }, id))), e.outcome && _jsx("p", { children: e.outcome })] }), _jsxs("div", { className: styles.row, children: [_jsx("button", { disabled: busy, onClick: () => {
                            open(e);
                            window.scrollTo(0, 0);
                        }, children: e.kind === "Question" ? "Answer" : "Edit" }), e.status !== "Retired" && (_jsx("button", { disabled: busy, onClick: () => save({ ...e, status: "Retired" }), children: "Retire" }))] })] }));
}
function Learning({ run, revision, busy, undo, }) {
    if (!run)
        return _jsx("p", { children: "Waiting for the first review." });
    return (_jsxs("section", { children: [_jsxs("h2", { children: ["Last review \u00B7", " ", new Date(run.at).toLocaleString(undefined, {
                        dateStyle: "medium",
                        timeStyle: "short",
                    })] }), _jsxs("p", { children: ["Reviewed ", run.reviewed, " \u00B7 Changed ", run.changed.length] }), Date.now() - Date.parse(run.at) > 48 * 3600000 && (_jsx("p", { role: "alert", children: "Review overdue. Check the curator." })), _jsx("p", { children: run.missed.length
                    ? "Incomplete sources · " + run.missed.join(", ")
                    : "All sources reviewed" }), run.questions.map((q, i) => (_jsx("p", { children: q }, i))), (run.undoIds ?? run.changed).length > 0 && run.revision === revision && (_jsx("button", { disabled: busy, onClick: () => {
                    if (confirm("Undo the last automatic changes?"))
                        undo();
                }, children: "Undo last changes" }))] }));
}
//# sourceMappingURL=editor.js.map