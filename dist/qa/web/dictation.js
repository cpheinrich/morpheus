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
    const max = 4_000_000;
    const reader = request.body?.getReader();
    if (!reader || Number(request.headers.get("content-length")) > max)
        return reply(413);
    const parts = [];
    let length = 0;
    try {
        while (true) {
            const chunk = await reader.read();
            if (chunk.done)
                break;
            length += chunk.value.byteLength;
            if (length > max) {
                await reader.cancel();
                return reply(413);
            }
            parts.push(chunk.value.slice().buffer);
        }
        if (!length)
            return reply(400);
        const form = new FormData();
        form.set("file", new Blob(parts, { type }), type === "audio/mp4" ? "pin.m4a" : "pin.webm");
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