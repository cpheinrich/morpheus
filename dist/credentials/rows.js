import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useState } from "react";
import { caption } from "./naming.js";
export function SecretRows({ entries, send, busy, edit }) {
    return _jsx("ul", { children: entries.map(i => _jsx(Row, { entry: i, send: send, busy: busy, edit: () => edit(i) }, i.id)) });
}
function Row({ entry: i, edit, send, busy }) {
    const [copied, copy] = useState("Copy ID");
    const action = i.pending ? "retry" : i.deleted ? "restore" : "edit";
    return _jsxs("li", { children: [_jsxs("div", { children: [_jsx("strong", { children: i.title }), i.keyId && _jsxs("small", { children: [i.keyId, " ", _jsx("button", { className: "mhs-copy", onClick: async () => {
                                    try {
                                        await navigator.clipboard.writeText(i.keyId);
                                        copy("Copied");
                                    }
                                    catch {
                                        copy("Select ID to copy");
                                    }
                                }, children: copied })] })] }), _jsx("span", { children: i.fields.map(caption).join(", ") }), _jsx("span", { children: i.pending ? "Change incomplete" : i.deleted ? "Recently deleted" : new Date(i.updated).toLocaleDateString() }), _jsx("button", { disabled: busy, onClick: () => action === "edit" ? edit() : send({ op: action, id: i.id }), children: { retry: "Retry", restore: "Restore", edit: "Edit" }[action] })] });
}
//# sourceMappingURL=rows.js.map