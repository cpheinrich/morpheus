"use client";
import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useEffect, useState } from "react";
import { Editor } from "./editor.js";
import { SecretRows } from "./rows.js";
export function Secrets({ endpoint }) {
    const [snapshot, setSnapshot] = useState();
    const [editing, edit] = useState();
    const [query, search] = useState("");
    const [project, select] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    async function refresh(change) {
        setBusy(true);
        setError("");
        try {
            const response = await fetch(endpoint, {
                method: change ? "POST" : "GET", mode: "same-origin", cache: "no-store", redirect: "error",
                headers: { "Content-Type": "application/json" },
                body: change ? JSON.stringify({ revision: snapshot?.revision, change }) : undefined,
            });
            if (!response.ok)
                throw new Error();
            setSnapshot(await response.json());
        }
        catch {
            setError("Couldn’t confirm the catalog. Reload to check for changes. Interrupted saves may need 90 seconds before retry.");
        }
        finally {
            edit(undefined);
            setBusy(false);
        }
    }
    useEffect(() => { void refresh(); }, [endpoint]);
    const rows = snapshot?.items.filter(i => (!project || i.projects === "*" || i.projects.includes(project))
        && [i.title, ...i.fields.flatMap(f => [f.name, ...f.aliases ?? []])].join(" ").toLowerCase().includes(query.toLowerCase()));
    return _jsxs("section", { className: "mhs ph-no-capture", "data-private": "true", children: [_jsxs("div", { className: "mhs-bar", children: [_jsx("h1", { children: "Secrets" }), _jsx("button", { disabled: !snapshot || busy || !!error, className: "primary", onClick: () => edit("new"), children: "+ Add secret" })] }), _jsx("p", { children: "Manage credentials shared with your projects. Saved values stay hidden." }), error && _jsxs("p", { role: "alert", children: [error, " ", _jsx("button", { onClick: () => refresh(), children: "Reload" })] }), !snapshot && !error && _jsx("p", { children: "Loading\u2026" }), snapshot && _jsxs(_Fragment, { children: [_jsxs("div", { className: "mhs-bar", children: [_jsx("input", { placeholder: "Search secrets", "aria-label": "Search secrets", type: "search", onChange: e => search(e.target.value) }), _jsxs("select", { "aria-label": "Filter by project", onChange: e => select(e.target.value), children: [_jsx("option", { value: "", children: "All projects" }), snapshot.projects.map(p => _jsx("option", { children: p }, p))] })] }), _jsx(SecretRows, { entries: rows ?? [], send: refresh, busy: busy || !!error, edit: edit }), !rows?.length && _jsx("p", { children: "No matching secrets." }), editing && _jsx(Editor, { team: snapshot.team, projects: snapshot.projects, entry: editing === "new" ? undefined : editing, busy: busy, close: () => edit(undefined), send: refresh })] })] });
}
//# sourceMappingURL=react.js.map