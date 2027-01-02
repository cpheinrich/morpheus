/**
 * Production web QA (MO-26-11-15-18.52.12): the comment column mounted inline on a deployed site.
 *
 * The host renders its own launcher, checks that the signed-in account may run QA, then
 * imports this module and calls `mountWebQa`. Nothing here runs on import. The panel is ordinary
 * bundled script: no proxy, frame, eval or injected HTML, and its styles normally live in a shadow root so
 * neither the site nor the panel restyles the other.
 *
 * It shares the localhost overlay's look and keys (pin colour, column, site-derived theme; Enter
 * saves, Shift+Enter newline, Esc Esc deletes, ⌘/Ctrl+Enter sends) but records far less: see
 * `schema.ts`. Leave the site’s ordinary clicks and keys alone. Only a right-click initiates a pin.
 */
import { canPin, freeze, loadSession, outcomeMessage, pinAt, markerPoint, reopenPending, saveSession, sessionKey, settle, skipBuild, } from "./drafts.js";
import { qaBatchReference } from "../batch-reference.js";
import { dictate, readPhoto } from "./media.js";
import { captureViewport, evidenceMetadata } from "./evidence.js";
import { finishContext, startHistory } from "./context.js";
import { WEB_QA_COUNT_MAX, WEB_QA_LIMITS } from "./schema.js";
import { QA_COLUMN_PX, QA_PIN_COLOR, siteTheme, themeVariables } from "./visuals.js";
/** The host uses this only for a response that rejected the request before writing. */
export class WebQaRejectedError extends Error {
}
const CSS = `*{box-sizing:border-box}
.panel{position:fixed;top:0;right:0;bottom:0;width:${QA_COLUMN_PX}px;display:flex;flex-direction:column;pointer-events:auto;overflow-y:auto;overscroll-behavior:contain;
background:var(--qa-bg);color:var(--qa-fg);border-left:1px solid var(--qa-rule);font:13px/1.45 var(--qa-font);color-scheme:var(--qa-scheme);box-shadow:-2px 0 12px rgba(0,0,0,.12)}
header{padding:12px 16px;border-bottom:1px solid var(--qa-rule);display:flex;flex-direction:column;gap:8px}
.row{display:flex;align-items:center;gap:8px}.row strong{flex:1;font-weight:600;font-size:14px}
.hint,.keys,.count{color:var(--qa-muted);font-size:12px;margin:0}
ol{list-style:none;margin:0;padding:8px 12px;overflow:auto;flex:1;min-height:130px;display:flex;flex-direction:column;gap:8px}
li{display:flex;gap:8px;align-items:flex-start;padding:8px;border:1px solid var(--qa-rule);border-radius:8px;background:var(--qa-panel)}
li.focused{border-color:var(--qa-fg);flex-wrap:wrap}.editor{width:100%;display:grid;gap:8px}li.pending{opacity:.7}
li .open{flex:1;text-align:left;border:0;padding:0;white-space:pre-wrap;overflow-wrap:anywhere}
li .meta{display:block;color:var(--qa-muted);font-size:11px}.empty{color:var(--qa-muted);font-style:italic}
.num{flex:0 0 auto;min-width:20px;height:20px;border-radius:10px;background:${QA_PIN_COLOR};color:#fff;font-weight:700;font-size:11px;display:flex;align-items:center;justify-content:center}
.none{color:var(--qa-muted);padding:4px}
.pending-box{margin:0 12px;padding:8px;border:1px solid ${QA_PIN_COLOR};border-radius:6px;display:flex;flex-direction:column;gap:6px}
.composer{padding:12px 16px 16px;border-top:1px solid var(--qa-rule);display:flex;flex-direction:column;gap:8px}
textarea{width:100%;min-height:80px;resize:vertical;font:inherit;color:var(--qa-fg);background:var(--qa-field);border:1px solid var(--qa-rule);border-radius:8px;padding:8px}
.tools{display:flex;align-items:center;gap:6px;margin-top:-4px}
.tools button{min-width:36px;min-height:36px;padding:4px;display:flex;align-items:center;justify-content:center}
.tools svg{width:19px;height:19px;stroke:currentColor;stroke-width:1.7;fill:none;stroke-linejoin:round;stroke-linecap:round}
.tools img{object-fit:contain}.tools p{margin-left:auto}.tools [aria-pressed=true]{background:#ac3018;color:white}
textarea:disabled{opacity:.5}select{font:inherit}
label{display:flex;align-items:center;gap:6px}
.batch-notes{display:grid;gap:5px;font-weight:600}.batch-notes textarea{min-height:58px;font-weight:400}
.status{overflow-wrap:anywhere;user-select:text;min-height:1.3em;font-size:12px;color:var(--qa-muted);margin:0}.status.ok{color:var(--qa-ok)}.status.err{color:#d93025}
button{font:inherit;color:var(--qa-fg);background:transparent;border:1px solid var(--qa-rule);border-radius:6px;padding:6px 10px;cursor:pointer}
button:disabled{opacity:.45;cursor:default}
button.primary{background:var(--qa-fg);color:var(--qa-bg);border-color:var(--qa-fg);font-weight:600;padding:8px 12px}
button.x{border:0;padding:0 4px;line-height:20px;color:var(--qa-muted)}
:focus-visible{outline:2px solid ${QA_PIN_COLOR};outline-offset:2px}
.pin{position:fixed;width:24px;height:24px;margin:-12px 0 0 -12px;border-radius:12px;background:${QA_PIN_COLOR};color:#fff;border:2px solid #fff;padding:0;
font:700 11px/20px system-ui,-apple-system,sans-serif;text-align:center;box-shadow:0 1px 4px rgba(0,0,0,.4);pointer-events:none}
.pin.live{pointer-events:auto}.pin.pending{opacity:.6}.pin.focused{outline:2px solid ${QA_PIN_COLOR};outline-offset:2px}
[hidden]{display:none!important}
@media (max-width:999px){.panel{top:auto;left:0;width:auto;max-height:68vh;border-left:0;border-top:1px solid var(--qa-rule);box-shadow:0 -2px 12px rgba(0,0,0,.12)}ol{max-height:32vh}}`;
const SCOPES = [["element", "Element"], ["view", "Current view"], ["page", "Whole page"]];
function h(tag, attrs = {}, ...children) {
    const el = document.createElement(tag);
    for (const [name, value] of Object.entries(attrs)) {
        if (value === false)
            continue;
        el.setAttribute(name, value === true ? "" : value);
    }
    el.append(...children);
    return el;
}
function uuid() {
    if (typeof crypto.randomUUID === "function")
        return crypto.randomUUID();
    const b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    const x = Array.from(b, n => n.toString(16).padStart(2, "0")).join("");
    return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}
function applyStyles(root) {
    // A constructed sheet is not inline style, so a strict style-src CSP still admits it.
    try {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(CSS);
        root.adoptedStyleSheets = [sheet];
        return;
    }
    catch { /* older engines: fall back to a style element */ }
    root.append(h("style", {}, CSS));
}
function safeStorage() {
    try {
        return window.sessionStorage;
    }
    catch {
        return null;
    }
}
function evidenceLabel(evidence, working) {
    if (working)
        return "Capturing screenshot…";
    if (!evidence)
        return;
    if (evidence.status.kind === "captured")
        return "Screenshot attached";
    const message = {
        interrupted: "capture interrupted",
        "snapshot-limit": "page exceeds capture limits",
        unsupported: "viewport unsupported",
        "render-failed": "browser could not render it",
        "image-too-large": "image exceeds size limit",
        "storage-unavailable": "browser storage unavailable",
    }[evidence.status.reason];
    return `Screenshot unavailable: ${message}`;
}
/** Mount the QA panel and return its cleanup callback. */
export function mountWebQa(options) {
    try {
        return mountPanel(options, false);
    }
    catch {
        // A browser or extension can reject shadow DOM, theme reads or icon creation.
        // Retry once without those APIs. Keep the same account, drafts and transport.
        return mountPanel(options, true);
    }
}
function panelRoot(host, basic) {
    if (basic) {
        host.setAttribute("data-morpheus-qa-panel", "");
        return host;
    }
    const root = host.attachShadow({ mode: "open" });
    applyStyles(root);
    return root;
}
function styleBasicPanel(host) {
    const css = `[data-morpheus-qa-panel] { ${CSS} }`;
    try {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(css);
        document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
        return () => { document.adoptedStyleSheets = document.adoptedStyleSheets.filter(item => item !== sheet); };
    }
    catch {
        host.append(h("style", {}, css));
        return () => { };
    }
}
function checkBasicPanel(panel) {
    const style = getComputedStyle(panel);
    if (style.position !== "fixed" || style.pointerEvents === "none") {
        throw new Error("QA panel styles unavailable");
    }
}
function showScreenshot(open, d, working) {
    if (d.evidence && (working || d.evidence.status.kind === "captured")) {
        const slot = h("span", { "aria-hidden": "true", style: "float:right;width:56px;height:36px;margin-left:4px" });
        if (d.evidence.status.kind === "captured")
            slot.append(h("img", {
                alt: "Pin screenshot", src: "data:image/jpeg;base64," + d.evidence.status.jpegBase64,
                style: "width:100%;height:100%;object-fit:contain",
            }));
        open.prepend(slot);
    }
    const detail = d.context?.sections.screenshot.reason;
    if (detail && !working && detail !== "interrupted")
        open.append(h("span", { class: "meta" }, detail));
}
function trimFrames(draft) {
    const context = draft.context;
    if (!context?.frames.some(frame => frame.jpegBase64))
        return draft;
    const frames = context.frames.map(({ capturedAt, state }) => ({ capturedAt, state, reason: "storage-unavailable" }));
    const timeline = { ...context.sections.timeline, status: "partial", reason: "storage-unavailable" };
    return { ...draft, context: { ...context, frames, sections: { ...context.sections, timeline } } };
}
function mountPanel(options, basic) {
    const { project, accountKey, captureEvidence, submit, onClose } = options;
    const storage = safeStorage();
    const key = sessionKey(project, accountKey, location.origin) + (captureEvidence === "v2" ? ":v2" : "");
    let history;
    let session = loadSession(storage, key);
    let busy = false, mounted = true, focusedId = null;
    let deleteArm = null;
    let lastPath = location.pathname, frame = 0;
    const captures = new Map();
    let errorsSinceMount = 0;
    const countError = () => { errorsSinceMount = Math.min(WEB_QA_COUNT_MAX, errorsSinceMount + 1); };
    const pageStyle = document.documentElement.style;
    const priorMargin = pageStyle.marginInlineEnd;
    const spacer = h("div", { "data-qa-chrome": true, "aria-hidden": "true" });
    spacer.style.cssText = "all:initial;display:block;flex:none;grid-column:1/-1;pointer-events:none";
    const sheetSize = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(layout);
    const host = h(basic ? "div" : "morpheus-web-qa", { "data-qa-chrome": true, class: "ph-no-capture ph-sensitive" });
    host.style.cssText = "all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none";
    const root = panelRoot(host, basic);
    // ---- static structure -------------------------------------------------------------------------
    const closeBtn = h("button", { type: "button", class: "x", "aria-label": "Close QA" }, "✕");
    const list = h("ol", { "aria-label": "Comments" });
    const notesEl = h("textarea", { "aria-label": "Notes", maxlength: String(WEB_QA_LIMITS.notesChars), placeholder: "Guidance for this batch…" });
    const pendingBox = h("div", { class: "pending-box", role: "group", "aria-label": "Unsent batch" });
    const scopeEl = h("select", { "aria-label": "Applies to" }, ...SCOPES.map(([v, label]) => h("option", { value: v }, label)));
    const textEl = h("textarea", { "aria-label": "Comment", maxlength: String(WEB_QA_LIMITS.textChars), placeholder: "Comment for this pin…" });
    const countEl = h("p", { class: "count", "aria-hidden": "true" });
    const statusEl = h("p", { class: "status", role: "status", "aria-live": "polite" });
    const sendBtn = h("button", { type: "button", class: "primary" }, "Send");
    const pinsEl = h("div", { class: "pins" });
    function tool(label, path) {
        const button = h("button", { type: "button", "aria-label": label, title: label });
        if (basic) {
            button.textContent = label === "Dictate comment" ? "Dictate" : "Photo";
            return button;
        }
        const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        icon.setAttribute("viewBox", "0 0 24 24");
        const line = document.createElementNS(icon.namespaceURI, "path");
        line.setAttribute("d", path);
        icon.append(line);
        button.append(icon);
        return button;
    }
    const mic = tool("Dictate comment", "M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0ZM5 10v1a7 7 0 0 0 14 0v-1M12 18v4M9 22h6");
    const photo = tool("Attach photo", "M3 4h18v16H3ZM3 17l6-6 5 5 3-3 4 4M16 8a1 1 0 1 0 2 0 1 1 0 1 0-2 0");
    const picker = h("input", { type: "file", accept: "image/*", hidden: true });
    const preview = h("img", { alt: "Selected photo", width: "40", height: "36" });
    const clearPhoto = h("button", { type: "button", "aria-label": "Remove photo", title: "Remove photo" }, preview, " ×");
    let task;
    let taskPin;
    let stopRecording;
    function finishTask() {
        task = undefined;
        taskPin = undefined;
        stopRecording = undefined;
        if (basic)
            mic.textContent = "Dictate";
        mic.setAttribute("aria-pressed", "false");
        mic.title = "Dictate comment";
        mic.setAttribute("aria-label", mic.title);
        render();
    }
    mic.onclick = async () => {
        if (stopRecording) {
            stopRecording();
            mic.disabled = true;
            return;
        }
        const pin = focused();
        if (!pin || task)
            return;
        taskPin = pin.id;
        const { signal } = task = new AbortController();
        render();
        setStatus("Preparing microphone…");
        try {
            const transcript = await dictate(options.dictationUrl ?? "", accountKey, signal, stop => {
                stopRecording = stop;
                mic.disabled = false;
                if (basic)
                    mic.textContent = "Stop";
                mic.title = "Stop recording";
                mic.setAttribute("aria-label", mic.title);
                mic.setAttribute("aria-pressed", "true");
                setStatus("Recording · tap again to transcribe (2 minutes max)");
            }, () => {
                stopRecording = undefined;
                mic.disabled = true;
                if (basic)
                    mic.textContent = "Dictate";
                mic.setAttribute("aria-pressed", "false");
                mic.title = "Dictate comment";
                mic.setAttribute("aria-label", mic.title);
                setStatus("Transcribing…");
            });
            if (signal.aborted)
                return;
            const drafts = session.drafts.map(d => {
                if (d.id !== pin.id)
                    return d;
                const text = [d.text, transcript].filter(Boolean).join(" ");
                if (text.length > WEB_QA_LIMITS.textChars)
                    throw new Error("Comment too long. Try a shorter recording.");
                return { ...d, text };
            });
            update({ ...session, drafts });
            setStatus("Dictation added. Review before sending.");
        }
        catch (error) {
            if (!signal.aborted)
                setStatus(error instanceof Error ? error.message : "Dictation failed.", "err");
        }
        finally {
            if (!signal.aborted)
                finishTask();
        }
    };
    photo.onclick = () => picker.click();
    clearPhoto.onclick = () => {
        const pin = focused();
        if (!pin)
            return;
        const { photo: _removed, ...rest } = pin;
        update({ ...session, drafts: session.drafts.map(d => d === pin ? rest : d) });
        setStatus("Photo removed.");
    };
    picker.onchange = async () => {
        const pin = focused();
        const file = picker.files?.[0];
        picker.value = "";
        if (!pin || !file || task)
            return;
        if (!pin.photo && session.drafts.filter(d => d.photo).length >= 4) {
            setStatus("Send these four photos before adding more.", "err");
            return;
        }
        taskPin = pin.id;
        const { signal } = task = new AbortController();
        render();
        try {
            const image = await readPhoto(file);
            if (signal.aborted)
                return;
            setStatus("Photo attached. Add a comment to send it.");
            update({ ...session, drafts: session.drafts.map(d => d.id === pin.id ? { ...d, photo: image } : d) });
        }
        catch {
            if (!signal.aborted)
                setStatus("Choose a supported photo up to 20 MB.", "err");
        }
        finally {
            if (!signal.aborted)
                finishTask();
        }
    };
    const editor = h("div", { class: "editor" }, h("label", {}, "Applies to", scopeEl), textEl, h("div", { class: "tools" }, mic, photo, picker, clearPhoto, countEl));
    const panel = h("aside", { class: "panel", "aria-label": `QA comments for ${project}` }, h("header", {}, h("div", { class: "row" }, h("strong", {}, `QA · ${project}`), closeBtn), h("p", { class: "hint" }, "Right-click the page to add a comment. Shift+right-click opens the browser menu.")), list, pendingBox, h("div", { class: "composer" }, h("label", { class: "batch-notes" }, "Batch notes", notesEl), h("p", { class: "keys" }, "Enter saves · Shift+Enter newline · Esc Esc deletes · ⌘Enter sends"), statusEl, sendBtn));
    root.append(pinsEl, panel);
    // ---- state helpers ----------------------------------------------------------------------------
    const focused = () => session.drafts.find(d => d.id === focusedId);
    function storeAttempt(next) {
        if (next.pending?.batch.comments.some(comment => comment.context || comment.evidence?.status.kind === "captured"))
            return saveSession(storage, key, next);
        if (!storage || saveSession(storage, key, next))
            return true;
        // If there was a stored draft, starting now could restore its editable text
        // after reload and send it again under a second batch ID.
        try {
            return storage.getItem(key) === null;
        }
        catch {
            return false;
        }
    }
    function persist() {
        if (saveSession(storage, key, session))
            return;
        if (history) {
            session = { ...session, drafts: session.drafts.map(trimFrames) };
            if (saveSession(storage, key, session))
                return;
        }
        setStatus("This browser would not keep the draft; it is lost on reload.", "err");
    }
    let statusVersion = 0;
    let copyTimer;
    function setStatus(message, kind = "") {
        statusVersion++;
        window.clearTimeout(copyTimer);
        statusEl.textContent = message;
        statusEl.className = `status ${kind}`.trim();
    }
    function update(next) { session = next; persist(); render(); }
    const sendDisabled = () => busy || !!task || captures.size > 0 || (!session.pending && !session.drafts.some(d => d.text.trim()));
    // ---- rendering --------------------------------------------------------------------------------
    function render() {
        renderList();
        renderPending();
        notesEl.disabled = !!session.pending;
        const notes = session.pending?.batch.notes ?? session.notes ?? "";
        if (notesEl.value !== notes)
            notesEl.value = notes;
        const d = focused();
        mic.disabled = !stopRecording && (!d || !!task);
        photo.disabled = !d || !!task;
        clearPhoto.hidden = !d?.photo;
        clearPhoto.disabled = !!task;
        if (d?.photo)
            preview.src = "data:image/jpeg;base64," + d.photo.jpegBase64;
        else
            preview.removeAttribute("src");
        textEl.disabled = scopeEl.disabled = !d;
        if (!d)
            textEl.value = "";
        else if (textEl.value !== d.text)
            textEl.value = d.text;
        if (d)
            scopeEl.value = d.scope;
        countEl.textContent = `${textEl.value.length}/${WEB_QA_LIMITS.textChars}`;
        sendBtn.textContent = busy ? "Sending…" : session.pending ? "Retry" : "Send";
        sendBtn.disabled = sendDisabled();
        renderPins();
    }
    function renderList() {
        // Never detach a live textarea when a screenshot or dictation finishes.
        const active = focused() ? list.querySelector("li.focused") : null;
        for (const row of Array.from(list.children))
            if (row !== active)
                row.remove();
        session.drafts.forEach((d, i) => {
            const editing = d.id === focusedId;
            const del = h("button", { type: "button", class: "x", "aria-label": `Delete comment ${i + 1}` }, "✕");
            del.addEventListener("click", () => remove(d.id));
            const evidence = evidenceLabel(d.evidence, captures.has(d.id));
            const open = h("button", { type: "button", class: "open" }, editing ? "" : d.text.trim() ? d.text : h("span", { class: "empty" }, "No text yet"), h("span", { class: "meta" }, `${SCOPES.find(s => s[0] === d.scope)[1]} · ${d.path}`), ...(d.photo ? [h("span", { class: "meta" }, "Photo attached")] : []), ...(evidence ? [h("span", { class: "meta" }, evidence)] : []));
            showScreenshot(open, d, captures.has(d.id));
            open.addEventListener("click", () => select(d.id));
            const num = h("span", { class: "num", "aria-hidden": "true" }, String(i + 1));
            if (editing && active) {
                active.querySelector(".num").replaceWith(num);
                active.querySelector(".open").replaceWith(open);
                active.querySelector(".x").replaceWith(del);
                return;
            }
            const row = h("li", { class: editing ? "focused" : "" }, num, open, del);
            if (editing)
                row.append(editor);
            list.insertBefore(row, list.children.item(i));
        });
        if (!session.drafts.length)
            list.append(h("li", { class: "none" }, "No comments yet."));
    }
    function renderPending() {
        const p = session.pending;
        pendingBox.hidden = !p;
        if (!p) {
            pendingBox.replaceChildren();
            return;
        }
        const n = p.batch.comments.length;
        const options = p.batch.buildAndDeploy ? (p.batch.makeFeatureFlag ? " Build and deploy behind a feature flag." : " Build and deploy.") : "";
        const text = p.state === "build-retry"
            ? `${n} saved comment${n === 1 ? "" : "s"}; the build request has not queued.${options}`
            : `${n} comment${n === 1 ? "" : "s"} ${p.state === "rejected" ? "rejected" : "not confirmed"}.${options}`;
        if (p.state === "unconfirmed") {
            pendingBox.replaceChildren(h("span", {}, text));
            return;
        }
        const secondary = h("button", { type: "button" }, p.state === "build-retry" ? "Skip build" : "Edit again");
        secondary.disabled = busy;
        secondary.addEventListener("click", () => {
            update(p.state === "build-retry" ? skipBuild(session) : reopenPending(session));
            setStatus(p.state === "build-retry" ? "Build request dropped; comments stay saved." : "Comments returned to drafts.");
        });
        pendingBox.replaceChildren(h("span", {}, text), h("div", { class: "row" }, secondary));
    }
    function renderPins() {
        const markers = [];
        const draw = (d, label, pending) => {
            const at = markerPoint(d, window, document);
            if (!at)
                return;
            const pin = h("button", { type: "button", class: ["pin", !pending ? "live" : "", pending ? "pending" : "", d.id === focusedId ? "focused" : ""].join(" "), "aria-label": `Comment ${label}`, tabindex: "-1" }, label);
            pin.style.left = `${at.x}px`;
            pin.style.top = `${at.y}px`;
            if (!pending)
                pin.addEventListener("click", () => select(d.id));
            markers.push(pin);
        };
        session.drafts.forEach((d, i) => draw(d, String(i + 1), false));
        session.pending?.drafts.forEach(d => draw(d, "•", true));
        pinsEl.replaceChildren(...markers);
    }
    function follow() {
        if (frame || !mounted)
            return;
        frame = requestAnimationFrame(() => { frame = 0; renderPins(); });
    }
    function applyTheme() {
        const colors = basic
            ? themeVariables({ bg: [255, 255, 255, 1], fg: [20, 20, 20, 1], dark: false, font: "system-ui" })
            : themeVariables(siteTheme(window));
        for (const [name, value] of Object.entries(colors))
            host.style.setProperty(name, value);
    }
    // ---- pins and editing -------------------------------------------------------------------------
    function addPin(target, clientX, clientY, input) {
        if (!canPin(session)) {
            setStatus(`At most ${WEB_QA_LIMITS.comments} comments per batch; send these first.`, "err");
            return;
        }
        const result = pinAt(window, target, clientX, clientY, uuid());
        if ("error" in result) {
            setStatus(result.error, "err");
            return;
        }
        if (input === "page")
            result.draft.scope = "page";
        let unavailable = false;
        if (captureEvidence) {
            try {
                startCapture(result.draft, target, input);
            }
            catch {
                unavailable = true;
            }
        }
        deleteArm = null;
        focusedId = result.draft.id;
        textEl.value = "";
        update({ ...session, drafts: [...session.drafts, result.draft] });
        setStatus(unavailable ? "Screenshot unavailable. Type a comment." : `Pin ${session.drafts.length} placed; type a comment.`);
        textEl.focus();
        editor.scrollIntoView?.({ block: "nearest" });
    }
    function startCapture(draft, target, input) {
        const evidence = evidenceMetadata(window, target, input, errorsSinceMount);
        draft.evidence = evidence;
        if (history)
            draft.context = history.pin(draft, target, evidence);
        const report = history ? { detail: "" } : undefined;
        const controller = new AbortController();
        captures.set(draft.id, controller);
        const finish = (status) => {
            if (!mounted || !captures.delete(draft.id))
                return;
            const withStatus = (status) => ({
                ...session, drafts: session.drafts.map(current => current.id === draft.id ? {
                    ...current, evidence: { ...evidence, status },
                    ...(current.context && { context: finishContext(current.context, status, report?.detail) }),
                } : current),
            });
            const next = withStatus(status);
            if (status.kind === "unavailable")
                return update(next);
            if (saveSession(storage, key, next)) {
                session = next;
                render();
                return;
            }
            next.drafts = next.drafts.map(trimFrames);
            if (history && saveSession(storage, key, next)) {
                session = next;
                render();
                return;
            }
            update(withStatus({ kind: "unavailable", reason: "storage-unavailable" }));
        };
        void captureViewport(window, root, controller.signal, report).then(finish, () => finish({ kind: "unavailable", reason: "render-failed" }));
    }
    function select(id) {
        deleteArm = null;
        focusedId = id;
        textEl.value = focused()?.text ?? "";
        render();
        textEl.focus();
        editor.scrollIntoView?.({ block: "nearest" });
    }
    function remove(id) {
        if (task && taskPin === id) {
            task.abort();
            finishTask();
        }
        captures.get(id)?.abort();
        captures.delete(id);
        deleteArm = null;
        if (focusedId === id)
            focusedId = taskPin ?? null;
        update({ ...session, drafts: session.drafts.filter(d => d.id !== id) });
        setStatus("Comment deleted.");
    }
    function edit(change) {
        const d = focused();
        if (!d)
            return;
        session = { ...session, drafts: session.drafts.map(x => (x === d ? { ...x, ...change } : x)) };
        persist();
        if (change.scope)
            renderList();
        countEl.textContent = `${textEl.value.length}/${WEB_QA_LIMITS.textChars}`;
        sendBtn.disabled = sendDisabled();
    }
    function saveAndClear() {
        deleteArm = null;
        focusedId = null;
        textEl.value = "";
        render();
    }
    function sendBlocked() {
        if (busy || task)
            return true;
        if (!captures.size)
            return false;
        setStatus("Wait for the screenshot capture to finish.", "err");
        return true;
    }
    async function send() {
        if (sendBlocked())
            return;
        const canCorrect = !session.pending || session.pending.state === "rejected";
        const frozen = freeze(session, session.pending?.batch.batchId ?? uuid(), false);
        if ("error" in frozen) {
            setStatus(frozen.error, "err");
            return;
        }
        // The frozen batch is stored before the request so a lost response or reload retries this UUID.
        const next = { ...frozen.session, pending: { ...frozen.session.pending, state: "unconfirmed" } };
        if (!storeAttempt(next)) {
            setStatus("Browser storage could not keep this batch safe to retry. Try Send again before reloading.", "err");
            return;
        }
        if (frozen.session.pending?.drafts.some(d => d.id === focusedId))
            focusedId = null;
        busy = true;
        session = next;
        render();
        setStatus("Sending…");
        let confirm;
        const saved = new Promise(resolve => { confirm = resolve; });
        const clipboard = copyOnReceipt(qaBatchReference(frozen.batch.batchId), saved);
        let receipt;
        try {
            receipt = await submit(structuredClone(frozen.batch));
        }
        catch (error) {
            if (mounted && canCorrect && error instanceof WebQaRejectedError && session.pending) {
                confirm(false);
                busy = false;
                update({ ...session, pending: { ...session.pending, state: "rejected" } });
                setStatus(error.message, "err");
                return;
            }
        }
        busy = false;
        const result = settle(session, receipt);
        confirm(result.outcome !== "unconfirmed");
        if (!mounted)
            return;
        session = result.session;
        persist();
        render();
        await showReceipt(result.outcome, frozen.batch, clipboard);
    }
    async function showReceipt(outcome, batch, clipboard) {
        const message = outcomeMessage(outcome, batch.comments.length);
        const kind = outcome === "saved" || outcome === "queued" ? "ok" : "err";
        setStatus(message, kind);
        const version = statusVersion;
        if (outcome === "unconfirmed")
            return;
        const copied = await clipboard;
        if (!mounted || version !== statusVersion)
            return;
        if (!copied) {
            setStatus(message + " Copy batch ID manually: " + qaBatchReference(batch.batchId), kind);
            return;
        }
        setStatus(message + " Batch ID copied to clipboard.", kind);
        copyTimer = window.setTimeout(() => setStatus(message, kind), 5000);
    }
    // ---- page events ----------------------------------------------------------------------------
    const ours = (e) => e.composedPath().some(node => node === host || (node instanceof Element && node.hasAttribute("data-qa-chrome")));
    function pinTarget(e) {
        const path = e.composedPath().filter((node) => node instanceof Element);
        // Slotted content has both DOM ancestors and ancestors in the composed event path.
        if (path.some(el => el.hasAttribute("data-qa-private"))) {
            setStatus("This area is private; pin something nearby instead.", "err");
            return;
        }
        return path[0];
    }
    // WebKit may dispatch a primary click after a Mac Control-click context menu.
    let controlTarget = null;
    function resetControlClick() { controlTarget = null; }
    function onClick(e) {
        if (controlTarget && e.target === controlTarget && e.ctrlKey && e.button === 0) {
            e.preventDefault();
            e.stopImmediatePropagation();
        }
        resetControlClick();
    }
    function onContextMenu(e) {
        const controlClick = e.button === 0 && e.ctrlKey;
        if ((e.button !== 2 && !controlClick) || e.shiftKey || ours(e))
            return;
        if (controlClick)
            controlTarget = e.target;
        e.preventDefault();
        e.stopImmediatePropagation();
        const target = pinTarget(e);
        if (target)
            addPin(target, e.clientX, e.clientY, "right-click");
    }
    // ---- panel events -----------------------------------------------------------------------------
    closeBtn.addEventListener("click", () => { unmount(); onClose(); });
    sendBtn.addEventListener("click", () => { void send(); });
    scopeEl.addEventListener("change", () => edit({ scope: scopeEl.value }));
    textEl.addEventListener("input", () => edit({ text: textEl.value }));
    notesEl.addEventListener("input", () => {
        session = { ...session, notes: notesEl.value };
        persist();
    });
    textEl.addEventListener("keydown", e => {
        // Keep the inline Stop control reachable during microphone setup and recording.
        if (task && e.key === "Enter" && (!e.shiftKey || e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            return;
        }
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            saveAndClear();
            void send();
            return;
        }
        if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            saveAndClear();
            setStatus("Saved. Send when ready.");
            return;
        }
        if (e.key === "Escape") {
            e.preventDefault();
            if (!e.repeat)
                escape();
        }
    });
    panel.addEventListener("keydown", e => {
        if (e.target === textEl)
            return;
        if (e.key === "Escape" && !e.repeat && deleteArmed()) {
            e.preventDefault();
            escape();
        }
        else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            void send();
        }
    });
    function deleteArmed() {
        return !!deleteArm && deleteArm.id === focusedId && Date.now() - deleteArm.at < 1000;
    }
    function escape() {
        const d = focused();
        if (!d)
            return;
        if (deleteArmed()) {
            remove(d.id);
            return;
        }
        deleteArm = { id: d.id, at: Date.now() };
        textEl.blur();
        (sendBtn.disabled ? closeBtn : sendBtn).focus();
        setStatus(`Press Esc again to delete pin ${session.drafts.indexOf(d) + 1}.`);
    }
    // Single-page navigation changes the path without an event this panel can rely on.
    let removeStyles;
    let timer;
    function refresh() {
        if (!basic)
            applyTheme();
        if (location.pathname !== lastPath) {
            lastPath = location.pathname;
            renderPins();
        }
    }
    function layout() {
        const wide = window.innerWidth >= 1000;
        pageStyle.marginInlineEnd = wide ? `${QA_COLUMN_PX}px` : priorMargin;
        // The fixed sheet grows with drafts. Leave enough scroll room to pin the last page control.
        if (wide)
            spacer.remove();
        else {
            spacer.style.height = `${panel.offsetHeight}px`;
            if (!spacer.isConnected)
                document.body.append(spacer);
        }
        follow();
    }
    function unmount() {
        if (!mounted)
            return;
        mounted = false;
        history?.stop();
        window.clearTimeout(copyTimer);
        task?.abort();
        window.removeEventListener("mousedown", resetControlClick, true);
        window.removeEventListener("click", onClick, true);
        window.removeEventListener("contextmenu", onContextMenu, true);
        window.clearInterval(timer);
        if (frame)
            cancelAnimationFrame(frame);
        window.removeEventListener("scroll", follow, { capture: true });
        window.removeEventListener("resize", layout);
        window.removeEventListener("error", countError, true);
        window.removeEventListener("unhandledrejection", countError);
        for (const controller of captures.values())
            controller.abort();
        captures.clear();
        sheetSize?.disconnect();
        spacer.remove();
        pageStyle.marginInlineEnd = priorMargin;
        host.remove();
        removeStyles?.();
    }
    try {
        if (basic)
            removeStyles = styleBasicPanel(host);
        document.body.append(host);
        if (basic)
            checkBasicPanel(panel);
        timer = window.setInterval(refresh, 500);
        window.addEventListener("scroll", follow, { capture: true, passive: true });
        window.addEventListener("resize", layout);
        if (captureEvidence) {
            window.addEventListener("error", countError, true);
            window.addEventListener("unhandledrejection", countError);
        }
        layout();
        sheetSize?.observe(panel);
        applyTheme();
        if (captureEvidence === "v2")
            history = startHistory(root, options.contextHooks);
        window.addEventListener("mousedown", resetControlClick, true);
        window.addEventListener("click", onClick, true);
        window.addEventListener("contextmenu", onContextMenu, true);
        render();
        if (session.pending)
            setStatus(outcomeMessage(session.pending.state === "build-retry" ? "build-retry" : "unconfirmed", session.pending.batch.comments.length), "err");
        return unmount;
    }
    catch (error) {
        unmount();
        throw error;
    }
}
// Safari needs the write inside the click. Release the text only for a matching receipt.
async function copyOnReceipt(id, saved) {
    try {
        if (navigator.clipboard?.write && typeof ClipboardItem !== "undefined") {
            const text = saved.then(ok => {
                if (!ok)
                    throw new Error("Unconfirmed batch");
                return new Blob([id], { type: "text/plain" });
            });
            // A browser can reject the write before it consumes the deferred data.
            void text.catch(() => { });
            await navigator.clipboard.write([new ClipboardItem({ "text/plain": text })]);
        }
        else {
            if (!await saved)
                return false;
            await navigator.clipboard.writeText(id);
        }
        return true;
    }
    catch {
        return false;
    }
}
//# sourceMappingURL=mount.js.map