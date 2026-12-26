"use client";
import { jsxs as _jsxs, jsx as _jsx } from "react/jsx-runtime";
import { useEffect, useRef, useState } from "react";
const blank = () => ({ name: "", file: false });
async function encode(field, index, form) {
    const value = form.get("value" + index);
    const bytes = value instanceof File ? await value.arrayBuffer() : new TextEncoder().encode(String(value ?? "")).buffer;
    if (bytes.byteLength > 65536 || (!bytes.byteLength && (!field.version || (value instanceof File && value.name)))) {
        throw new Error("Expected 1–65536 bytes");
    }
    const data = bytes.byteLength ? btoa(Array.from(new Uint8Array(bytes), b => String.fromCharCode(b)).join("")) : undefined;
    return { name: field.name, file: field.file, data };
}
function Field({ field, index, set }) {
    return _jsxs("fieldset", { children: [_jsxs("legend", { children: ["Field ", index + 1] }), _jsxs("div", { className: "mhs-bar", children: [_jsx("input", { required: true, "aria-label": "Environment variable", placeholder: "API_KEY", autoCapitalize: "characters", readOnly: !!field.version, value: field.name, pattern: "[A-Z][A-Za-z0-9_]{0,126}", onChange: e => set({ ...field, name: e.target.value.toUpperCase() }) }), _jsxs("select", { "aria-label": "Format", disabled: !!field.version, value: field.file ? "File" : "Value", onChange: e => set({ ...field, file: e.target.value === "File" }), children: [_jsx("option", { children: "Value" }), _jsx("option", { children: "File" })] }), !field.version && index > 0 && _jsx("button", { type: "button", onClick: () => set(), children: "Remove" })] }), field.aliases && _jsxs("small", { children: ["Also supplies ", field.aliases.join(", ")] }), _jsxs("label", { children: [field.version ? "Replace (leave blank to keep)" : "New " + (field.file ? "file" : "value"), _jsx("input", { type: field.file ? "file" : "password", required: !field.version, autoComplete: "new-password", name: "value" + index, "data-private": "true" }, String(field.file))] })] });
}
function Projects({ all, setAll, projects, entry }) {
    return _jsxs("fieldset", { children: [_jsx("legend", { children: "Available to" }), _jsxs("label", { children: [_jsx("input", { type: "checkbox", checked: all, onChange: e => setAll(e.target.checked) }), " All projects, including future ones"] }), !all && projects.map(p => _jsxs("label", { children: [_jsx("input", { type: "checkbox", name: "project", value: p, defaultChecked: entry?.projects.includes(p) }), " ", p] }, p))] });
}
function Audience({ team, entry }) {
    const [all, setAll] = useState(!entry?.readers || entry.readers === "*");
    return _jsxs("fieldset", { children: [_jsx("legend", { children: "Accessible by" }), _jsxs("label", { children: [_jsx("input", { name: "everyone", type: "checkbox", checked: all, onChange: e => setAll(e.target.checked) }), " All project admins"] }), !all && team.admins.map(email => _jsxs("label", { children: [_jsx("input", { type: "checkbox", name: "admin", value: email, disabled: email === team.actor, defaultChecked: email === team.actor || entry?.readers?.includes(email) }), " ", email] }, email)), entry && _jsx("small", { children: "Save access changes separately from replacements." })] });
}
function audience(form, team) {
    if (!team)
        return;
    if (form.has("everyone"))
        return "*";
    return team.admins.filter(a => a === team.actor || form.getAll("admin").includes(a));
}
export function Editor({ team, entry, projects, send, close, busy }) {
    const [fields, setFields] = useState(() => (entry?.fields ?? [blank()]).map((field, id) => ({ field, id })));
    const next = useRef(fields.length);
    const [all, setAll] = useState(!entry || entry.projects === "*");
    const [error, setError] = useState("");
    const [confirm, setConfirm] = useState(false);
    const dialog = useRef(null);
    useEffect(() => { dialog.current?.showModal(); }, []);
    async function submit(event) {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const projects = all ? "*" : form.getAll("project");
        if (!projects.length)
            return setError("Select at least one project.");
        try {
            const encoded = await Promise.all(fields.map(({ field }, i) => encode(field, i, form)));
            const readers = audience(form, team);
            if (entry && JSON.stringify(readers) !== JSON.stringify(entry.readers) && encoded.some(f => f.data)) {
                return setError("Save the access change before replacing a value.");
            }
            await send({ op: "save", readers, id: entry?.id, title: form.get("title"), projects, fields: encoded });
        }
        catch {
            setError("Check the fields. Each value or file must contain 1 to 65,536 bytes.");
        }
    }
    return _jsx("dialog", { ref: dialog, "aria-label": "Manage secret", onCancel: close, children: confirm ? _jsxs("section", { children: [_jsxs("h2", { children: ["Delete ", entry?.title, "?"] }), _jsx("p", { children: "Commands will lose access. You can restore this secret for seven days. This won\u2019t revoke copies at the provider." }), _jsxs("div", { className: "mhs-bar", children: [_jsx("button", { onClick: () => setConfirm(false), children: "Cancel" }), _jsx("button", { className: "danger", disabled: busy, onClick: () => send({ op: "delete", id: entry?.id }), children: "Confirm deletion" })] })] }) : _jsxs("form", { onSubmit: submit, autoComplete: "off", children: [_jsx("h2", { children: entry ? "Edit secret" : "Add secret" }), _jsxs("label", { children: ["Display name", _jsx("input", { required: true, name: "title", defaultValue: entry?.title, maxLength: 80 })] }), fields.map(({ field, id }, index) => _jsx(Field, { field, index, set: f => setFields(f ? fields.map((v, i) => i === index ? { id, field: f } : v) : fields.filter((_, i) => i !== index)) }, id)), fields.length < 12 && _jsx("button", { type: "button", onClick: () => setFields([...fields, { field: blank(), id: next.current++ }]), children: "+ Add field" }), team && _jsx(Audience, { team: team, entry: entry }), _jsx(Projects, { all, setAll, projects, entry }), error && _jsx("p", { role: "alert", children: error }), _jsxs("div", { className: "mhs-bar", children: [entry && _jsx("button", { className: "danger", type: "button", onClick: () => setConfirm(true), children: "Delete" }), _jsx("button", { type: "button", onClick: close, children: "Cancel" }), _jsx("button", { className: "primary", disabled: busy, children: busy ? "Saving…" : "Save secret" })] })] }) });
}
//# sourceMappingURL=editor.js.map