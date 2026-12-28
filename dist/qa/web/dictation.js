async function readAudio(request, type) {
    const max = 4_000_000;
    const reader = request.body?.getReader();
    if (!reader || Number(request.headers.get("content-length")) > max)
        return 413;
    const parts = [];
    let length = 0;
    while (true) {
        const chunk = await reader.read();
        if (chunk.done)
            break;
        length += chunk.value.byteLength;
        if (length > max) {
            await reader.cancel();
            return 413;
        }
        parts.push(new Uint8Array(chunk.value).buffer);
    }
    return length ? new Blob(parts, { type }) : 400;
}
/** Server only. The host must check origin, QA access and account before calling. */
export async function dictateWebQa(request, key = process.env.OPENAI_API_KEY?.trim() || process.env.OPENAI_DEFAULT_API_KEY?.trim()) {
    const reply = (status, text = "") => Response.json({ text }, { status, headers: { "Cache-Control": "private, no-store" } });
    if (!key)
        return reply(503);
    if (request.headers.get("x-qa-check") === "1")
        return reply(200);
    const type = request.headers.get("content-type")?.split(";")[0]?.trim();
    if (type !== "audio/mp4" && type !== "audio/webm")
        return reply(415);
    try {
        const audio = await readAudio(request, type);
        if (typeof audio === "number")
            return reply(audio);
        const form = new FormData();
        form.set("file", audio, type === "audio/mp4" ? "pin.m4a" : "pin.webm");
        form.set("model", "gpt-4o-mini-transcribe");
        const result = await fetch("https://api.openai.com/v1/audio/transcriptions", {
            method: "POST", headers: { Authorization: "Bearer " + key }, body: form, signal: AbortSignal.timeout(45000), redirect: "error",
        });
        if (!result.ok)
            return reply(result.status === 401 ? 503 : 502);
        const text = (await result.json())?.text;
        return typeof text === "string" && text.trim() ? reply(200, text.trim()) : reply(422);
    }
    catch {
        return reply(502);
    }
}
//# sourceMappingURL=dictation.js.map