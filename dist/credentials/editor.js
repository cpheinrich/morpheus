"use client";
import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useEffect, useId, useRef, useState } from "react";
import { caption, identifier, presets, types } from "./naming.js";
const blank = (kind, optional = false) => ({ kind, optional, file: kind === "File" });
const defaultPreset = "Login";
function presetFields(name) {
    return presets[name].map(kind => blank(kind, name === "API key" && kind === "Key ID"));
}
async function encode(field, index, form) {
    const value = form.get("value" + index);
    if (field.optional && !value)
        return;
    const bytes = value instanceof File ? await value.arrayBuffer() : new TextEncoder().encode(String(value ?? "")).buffer;
    if (bytes.byteLength > 65536 || (!bytes.byteLength && (!field.version || (value instanceof File && value.name)))) {
        throw new Error("Expected 1–65536 bytes");
    }
    const data = bytes.byteLength ? btoa(Array.from(new Uint8Array(bytes), b => String.fromCharCode(b)).join("")) : undefined;
    return { name: field.name, label: field.name ? undefined : field.kind === "Other" ? field.label : field.kind, file: field.file, data };
}
function FilePicker({ name, label, saved }) {
    const [filename, select] = useState("");
    return _jsxs("div", { className: "mhs-file", children: [_jsx("input", { type: "file", name: name, required: !saved, "data-private": "true", "aria-label": label + " value", onChange: e => select(e.target.files?.[0]?.name ?? "") }), _jsx("svg", { width: "17", height: "17", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "1.6", "aria-hidden": "true", children: _jsx("path", { d: "M5 3h9l5 5v13H5zM14 3v6h5M9 13h6M9 17h5" }) }), filename && _jsx("span", { children: filename }), _jsx("span", { children: filename ? "Change" : saved ? "Replace file" : "Choose file" })] });
}
function Field({ row, full, set }) {
    const { field, id, removed } = row;
    const label = field.name ? caption({ ...field, name: field.name }) : field.kind;
    const name = "value" + id;
    const input = useRef(null);
    function remove() {
        const filled = Array.from(input.current.querySelectorAll("input")).some(i => i.value);
        set(filled ? { ...row, removed: true } : undefined);
    }
    return _jsxs(_Fragment, { children: [removed && _jsxs("div", { className: "mhs-undo", children: [_jsxs("span", { role: "status", children: [label, " removed"] }), _jsx("button", { type: "button", disabled: full, title: full ? "Remove a field first (12 maximum)" : undefined, onClick: () => set({ ...row, removed: false }), children: "Undo" })] }), _jsxs("fieldset", { ref: input, disabled: removed, hidden: removed, "aria-label": label, className: "mhs-field", children: [_jsxs("div", { className: "mhs-pair", children: [field.version ? _jsx("strong", { children: label }) :
                                _jsx("select", { "aria-label": "Field type", value: field.kind, onChange: e => set({ id, field: blank(e.target.value) }), children: types.map(t => _jsx("option", { children: t }, t)) }), field.file ? _jsx(FilePicker, { name: name, label: label, saved: !!field.version }) :
                                _jsx("input", { type: "password", required: !field.version && !field.optional, autoComplete: "new-password", name: name, "data-private": "true", "aria-label": label + " value", placeholder: field.version ? "Leave blank to keep" : field.optional ? "Optional" : "Enter value" }), !field.version && _jsx("button", { type: "button", "aria-label": "Remove " + label, onClick: remove, children: "\u00D7" })] }), field.kind === "Other" && _jsx("input", { required: true, maxLength: 48, "aria-label": "Field label", placeholder: "Field label", value: field.label ?? "", onChange: e => set({ id, field: { ...field, label: e.target.value } }) })] })] });
}
function Audience({ team }) {
    const heading = useId();
    return _jsxs("div", { className: "mhs-audience", role: "group", "aria-labelledby": heading, children: [_jsx("span", { id: heading, children: "Admins with access" }), team.admins.map(email => _jsx("span", { children: email }, email))] });
}
function Details({ entry }) {
    return _jsxs(_Fragment, { children: [entry.projects !== "*" && _jsxs("p", { children: ["Available to ", entry.projects.join(", ")] }), _jsxs("details", { children: [_jsx("summary", { children: "For scripts" }), entry.fields.map(f => _jsxs("small", { children: [caption(f), " \u00B7 ", [f.name, ...f.aliases ?? []].join(", ")] }, f.name))] })] });
}
function preview(entry, title, ids) {
    if (entry)
        return entry.keyId ?? "ID pending catalog space";
    return title.trim() ? identifier(title, new Set(ids)) : "";
}
export function Editor({ workspaceLabel, team, ids, entry, send, close, busy }) {
    const [title, setTitle] = useState(entry?.title ?? "");
    const [preset, choose] = useState(defaultPreset);
    const [fields, setFields] = useState(() => (entry?.fields ?? presetFields(defaultPreset)).map((field, id) => ({ field, id })));
    const active = fields.filter(row => !row.removed);
    const next = useRef(fields.length);
    const keyId = preview(entry, title, ids);
    function populate(name, form) {
        const filled = Array.from(form.querySelectorAll(".mhs-field input")).some(input => input.value);
        if (filled && !window.confirm("Replace the fields you entered?"))
            return;
        choose(name);
        setFields(presetFields(name).map(field => ({ id: next.current++, field })));
    }
    const [error, setError] = useState("");
    const [confirm, setConfirm] = useState(false);
    const dialog = useRef(null);
    useEffect(() => { dialog.current?.showModal(); }, []);
    async function submit(event) {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        if (!title.trim() || active.some(({ field }) => field.kind === "Other" && !field.label?.trim())) {
            return setError("Enter a name and label any Other fields.");
        }
        try {
            const encoded = await Promise.all(active.map(({ field, id }) => encode(field, id, form)));
            const values = encoded.filter(Boolean);
            if (!values.length)
                return setError("Add at least one value or file.");
            await send({ op: "save", id: entry?.id, title, projects: entry?.projects ?? "*", fields: values });
        }
        catch {
            setError("Check the fields. Each value or file must contain 1 to 65,536 bytes.");
        }
    }
    return _jsxs("dialog", { ref: dialog, "aria-label": "Manage secret", onCancel: close, children: [confirm && _jsxs("section", { children: [_jsxs("h2", { children: ["Delete ", entry?.title, "?"] }), _jsx("p", { children: "Commands will lose access. You can restore this secret for seven days. This won\u2019t revoke copies at the provider." }), _jsxs("div", { className: "mhs-bar", children: [_jsx("button", { onClick: () => setConfirm(false), children: "Cancel" }), _jsx("button", { className: "danger", disabled: busy, onClick: () => send({ op: "delete", id: entry?.id }), children: "Confirm deletion" })] })] }), _jsxs("form", { hidden: confirm, onSubmit: submit, autoComplete: "off", children: [_jsxs("div", { className: "mhs-heading", children: [_jsx("h2", { children: entry ? "Edit secret" : "Add secret" }), workspaceLabel && _jsx("span", { children: workspaceLabel })] }), _jsxs("label", { children: ["Name", _jsx("input", { required: true, name: "title", value: title, onChange: e => setTitle(e.target.value), maxLength: 80 })] }), keyId && _jsx("output", { className: "mhs-id", children: keyId }), !entry && _jsx("div", { className: "mhs-presets", role: "group", "aria-label": "Presets", children: Object.keys(presets).map(name => _jsx("button", { type: "button", "aria-pressed": preset === name, onClick: e => populate(name, e.currentTarget.form), children: name }, name)) }), fields.map(row => _jsx(Field, { row: row, full: active.length >= 12, set: replacement => {
                            if (replacement?.field.kind !== row.field.kind || replacement?.removed !== row.removed)
                                choose("");
                            setFields(replacement ? fields.map(v => v === row ? replacement : v) : fields.filter(v => v !== row));
                        } }, row.id)), active.length < 12 && _jsx("div", { className: "mhs-add", children: ["Username", "File"].map(kind => _jsxs("button", { type: "button", onClick: () => {
                                choose("");
                                setFields([...fields, { field: blank(kind), id: next.current++ }]);
                            }, children: ["+ Add ", kind === "File" ? "file" : "field"] }, kind)) }), team && _jsx(Audience, { team: team }), entry && _jsx(Details, { entry: entry }), error && _jsx("p", { role: "alert", children: error }), _jsxs("div", { className: "mhs-bar", children: [entry && _jsx("button", { className: "danger", type: "button", onClick: () => setConfirm(true), children: "Delete" }), _jsx("button", { type: "button", onClick: close, children: "Cancel" }), _jsx("button", { className: "primary", disabled: busy, children: busy ? "Saving…" : "Save secret" })] })] })] });
}
//# sourceMappingURL=editor.js.map