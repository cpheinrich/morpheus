import { captureViewport } from "./evidence.js";
import { WEB_QA_ANCHOR, WebQaContext } from "./schema.js";
function snapshot(data, hook) {
    if (!hook)
        return { status: "captured", data };
    try {
        const app = hook();
        const entries = Object.entries(app);
        if (entries.length <= 16 && entries.every(([key, value]) => /^[A-Za-z][A-Za-z0-9_]{0,31}$/.test(key) && !/token|secret|password|email|cookie|auth|session|constructor|prototype/i.test(key)
            && (typeof value === "boolean" || Number.isFinite(value) || (typeof value === "string" && value.length <= 48 && WEB_QA_ANCHOR.test(value))))) {
            return { status: "captured", data: { ...data, app: Object.fromEntries(entries) } };
        }
    }
    catch { /* Do not expose host exceptions. */ }
    return { status: "partial", data, reason: "app hook unavailable" };
}
export function startHistory(root, hooks) {
    const frames = [];
    const events = [];
    let pending;
    const state = () => snapshot({
        scrollX: Math.round(window.scrollX), scrollY: Math.round(window.scrollY),
        width: window.innerWidth, height: window.innerHeight,
    }, hooks?.state);
    function breadcrumb(event) {
        if (document.hidden || event.composedPath().some(node => node instanceof Element && node.matches("[data-qa-chrome],[data-qa-private]")))
            return;
        events.push({ kind: event.type, at: Date.now() });
        if (events.length > 16)
            events.shift();
    }
    async function tick() {
        if (document.hidden || pending)
            return;
        const controller = pending = new AbortController();
        const frame = { capturedAt: new Date().toISOString(), state: state().data, reason: "render pending" };
        frames.push(frame);
        if (frames.length > 5)
            frames.shift();
        const options = { frame: true, detail: "" };
        try {
            const result = await captureViewport(window, root, controller.signal, options);
            if (result.kind === "captured") {
                frame.jpegBase64 = result.jpegBase64;
                delete frame.reason;
            }
            else
                frame.reason = options.detail || result.reason;
        }
        catch {
            frame.reason = "render failed";
        }
        finally {
            if (pending === controller)
                pending = undefined;
        }
    }
    function clear() {
        pending?.abort();
        pending = undefined;
        frames.length = events.length = 0;
    }
    const kinds = ["click", "popstate", "resize", "hashchange"];
    for (const kind of kinds)
        window.addEventListener(kind, breadcrumb, true);
    document.addEventListener("visibilitychange", clear);
    window.addEventListener("pagehide", clear);
    const timer = window.setInterval(tick, 1000);
    void tick();
    return {
        stop() {
            window.clearInterval(timer);
            document.removeEventListener("visibilitychange", clear);
            window.removeEventListener("pagehide", clear);
            for (const kind of kinds)
                window.removeEventListener(kind, breadcrumb, true);
            clear();
        },
        pin(draft, target, evidence) {
            const { capturedAt, theme, browser, os, dpr, elements, resources, errorsSinceMount } = evidence;
            const now = Date.parse(capturedAt);
            const recent = frames.filter(frame => now - Date.parse(frame.capturedAt) <= 5000 && frame.capturedAt <= capturedAt);
            const name = elements && target.closest("[data-qa-component]")?.getAttribute("data-qa-component");
            const component = name && name.length <= 64 && WEB_QA_ANCHOR.test(name) ? name : draft.anchor;
            const complete = recent.length === 5 && recent.every(frame => frame.jpegBase64);
            // Parsing copies state and frames so in-flight renders cannot change an existing pin.
            return WebQaContext.parse({
                schemaVersion: 1, id: draft.id, capturedAt, screen: draft.path, frames: recent,
                sections: {
                    target: elements ? { status: "captured", data: { elements: JSON.parse(JSON.stringify(elements)), ...(component && { component }) } }
                        : { status: "unavailable", reason: "masked" },
                    configuration: snapshot({ theme, reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches }, hooks?.configuration),
                    state: state(),
                    timeline: { status: complete ? "captured" : "partial", data: { events: events.filter(event => now - event.at <= 5000) } },
                    diagnostics: { status: "captured", data: { resources, errorsSinceMount } },
                    device: { status: "captured", data: { browser, os, ...(dpr && { dpr }) } },
                    screenshot: { status: "unavailable", reason: "interrupted" },
                },
            });
        },
    };
}
export function finishContext(context, status, detail) {
    const screenshot = status.kind === "captured"
        ? { status: detail ? "partial" : "captured", data: { width: status.width, height: status.height }, ...(detail && { reason: detail }) }
        : { status: "unavailable", reason: detail ? status.reason + ": " + detail : status.reason };
    return { ...context, sections: { ...context.sections, screenshot } };
}
//# sourceMappingURL=context.js.map