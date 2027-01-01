"use client";
import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useEffect, useId, useRef, useState } from "react";
import { caption, identifier, presets, types } from "./naming.js";
const blank = (kind, optional = false) => ({ kind, optional, file: kind === "File" });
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
function Field({ field, index, set }) {
    const label = field.name ? caption({ ...field, name: field.name }) : field.kind;
    return _jsxs("div", { className: "mhs-field", children: [_jsxs("div", { className: "mhs-pair", children: [field.version ? _jsx("strong", { children: label }) :
                        _jsx("select", { "aria-label": "Field type", value: field.kind, onChange: e => set(blank(e.target.value)), children: types.map(t => _jsx("option", { children: t }, t)) }), _jsx("input", { type: field.file ? "file" : "password", required: !field.version && !field.optional, autoComplete: "new-password", name: "value" + index, "data-private": "true", "aria-label": label + " value", placeholder: field.version ? "Leave blank to keep" : field.optional ? "Optional" : "Enter value" }, String(field.file)), !field.version && _jsx("button", { type: "button", "aria-label": "Remove " + label, onClick: () => set(), children: "\u00D7" })] }), field.kind === "Other" && _jsx("input", { required: true, maxLength: 48, "aria-label": "Field label", placeholder: "Field label", value: field.label ?? "", onChange: e => set({ ...field, label: e.target.value }) }), field.version && field.file && _jsx("small", { children: "Choose a file only to replace this one." })] });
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
export function Editor({ team, ids, entry, send, close, busy }) {
    const [title, setTitle] = useState(entry?.title ?? "");
    const [preset, choose] = useState("Password");
    const [fields, setFields] = useState(() => (entry?.fields ?? [blank("Password")]).map((field, id) => ({ field, id })));
    const next = useRef(fields.length);
    const keyId = preview(entry, title, ids);
    function populate(name, form) {
        const filled = Array.from(form.querySelectorAll(".mhs-field input")).some(input => input.value);
        if (filled && !window.confirm("Replace the fields you entered?"))
            return;
        choose(name);
        setFields(presets[name].map(kind => ({ id: next.current++, field: blank(kind, name === "API key" && kind === "Key ID") })));
    }
    const [error, setError] = useState("");
    const [confirm, setConfirm] = useState(false);
    const dialog = useRef(null);
    useEffect(() => { dialog.current?.showModal(); }, []);
    async function submit(event) {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        if (!title.trim() || fields.some(({ field }) => field.kind === "Other" && !field.label?.trim())) {
            return setError("Enter a name and label any Other fields.");
        }
        try {
            const encoded = await Promise.all(fields.map(({ field }, i) => encode(field, i, form)));
            const values = encoded.filter(Boolean);
            if (!values.length)
                return setError("Add at least one value or file.");
            await send({ op: "save", id: entry?.id, title, projects: entry?.projects ?? "*", fields: values });
        }
        catch {
            setError("Check the fields. Each value or file must contain 1 to 65,536 bytes.");
        }
    }
    return _jsx("dialog", { ref: dialog, "aria-label": "Manage secret", onCancel: close, children: confirm ? _jsxs("section", { children: [_jsxs("h2", { children: ["Delete ", entry?.title, "?"] }), _jsx("p", { children: "Commands will lose access. You can restore this secret for seven days. This won\u2019t revoke copies at the provider." }), _jsxs("div", { className: "mhs-bar", children: [_jsx("button", { onClick: () => setConfirm(false), children: "Cancel" }), _jsx("button", { className: "danger", disabled: busy, onClick: () => send({ op: "delete", id: entry?.id }), children: "Confirm deletion" })] })] }) : _jsxs("form", { onSubmit: submit, autoComplete: "off", children: [_jsx("h2", { children: entry ? "Edit secret" : "Add secret" }), _jsxs("label", { children: ["Name", _jsx("input", { required: true, name: "title", value: title, onChange: e => setTitle(e.target.value), maxLength: 80 })] }), _jsx("output", { className: "mhs-id", children: keyId || "ID appears as you type" }), !entry && _jsx("div", { className: "mhs-presets", role: "group", "aria-label": "Presets", children: Object.keys(presets).map(name => _jsx("button", { type: "button", "aria-pressed": preset === name, onClick: e => populate(name, e.currentTarget.form), children: name }, name)) }), fields.map(({ field, id }, index) => _jsx(Field, { field, index, set: f => {
                        if (!f || f.kind !== field.kind)
                            choose("");
                        setFields(f ? fields.map((v, i) => i === index ? { id, field: f } : v) : fields.filter((_, i) => i !== index));
                    } }, id)), fields.length < 12 && _jsx("div", { className: "mhs-add", children: ["Username", "File"].map(kind => _jsxs("button", { type: "button", onClick: () => {
                            choose("");
                            setFields([...fields, { field: blank(kind), id: next.current++ }]);
                        }, children: ["+ Add ", kind === "File" ? "file" : "field"] }, kind)) }), team && _jsx(Audience, { team: team }), entry && _jsx(Details, { entry: entry }), error && _jsx("p", { role: "alert", children: error }), _jsxs("div", { className: "mhs-bar", children: [entry && _jsx("button", { className: "danger", type: "button", onClick: () => setConfirm(true), children: "Delete" }), _jsx("button", { type: "button", onClick: close, children: "Cancel" }), _jsx("button", { className: "primary", disabled: busy, children: busy ? "Saving…" : "Save secret" })] })] }) });
}
//# sourceMappingURL=editor.js.map