import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
export function SecretRows({ entries, send, busy, edit }) {
    return _jsx("ul", { children: entries.map(i => _jsx(Row, { entry: i, send: send, busy: busy, edit: () => edit(i) }, i.id)) });
}
function Row({ entry: i, edit, send, busy }) {
    const action = i.pending ? "retry" : i.deleted ? "restore" : "edit";
    return _jsxs("li", { children: [_jsxs("div", { children: [_jsx("strong", { children: i.title }), _jsx("small", { children: i.fields.map(f => f.name + (f.file ? " · file" : "")).join(", ") }), i.readers && _jsx("small", { children: i.readers === "*" ? "All project admins" : i.readers.join(", ") })] }), _jsx("span", { children: i.projects === "*" ? "All projects" : i.projects.join(", ") }), _jsx("span", { children: i.pending ? "Change incomplete" : i.deleted ? "Recently deleted" : new Date(i.updated).toLocaleDateString() }), _jsx("button", { disabled: busy, onClick: () => action === "edit" ? edit() : send({ op: action, id: i.id }), children: { retry: "Retry", restore: "Restore", edit: "Edit" }[action] })] });
}
//# sourceMappingURL=rows.js.map