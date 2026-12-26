import { WEB_QA_JPEG_MAX_CHARS } from "./schema.js";
/** Re-encode only user-selected pixels. Discard filenames, EXIF and location. */
export async function readPhoto(file) {
    if (file.size > 20_000_000 || !file.type.startsWith("image/"))
        throw new Error();
    const image = await createImageBitmap(file);
    try {
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d");
        if (!ctx)
            throw new Error();
        for (const edge of [1280, 960, 720, 480, 320]) {
            const scale = Math.min(1, edge / Math.max(image.width, image.height));
            const width = canvas.width = Math.max(1, Math.round(image.width * scale));
            const height = canvas.height = Math.max(1, Math.round(image.height * scale));
            ctx.drawImage(image, 0, 0, width, height);
            const jpegBase64 = canvas.toDataURL("image/jpeg", 0.79).split(",")[1];
            if (jpegBase64 && jpegBase64.length <= WEB_QA_JPEG_MAX_CHARS)
                return { width, height, jpegBase64 };
        }
        throw new Error();
    }
    finally {
        image.close();
    }
}
const setup = "Set up this project's OpenAI API key on the server to dictate comments.";
export async function dictate(endpoint, accountKey, signal, ready, stopped) {
    const request = async (body) => {
        const result = await fetch(endpoint, {
            method: "POST", signal, body, mode: "same-origin", redirect: "error",
            headers: { "X-QA-Account": accountKey, ...(!body ? { "X-QA-Check": "1" } : {}) },
        });
        if (result.status === 503)
            throw new Error(setup);
        if (result.status === 403)
            throw new Error("Sign in again to dictate.");
        if (result.status === 413)
            throw new Error("Recording too large. Try a shorter comment.");
        if (!result.ok)
            throw new Error("Dictation failed. Try again.");
        return result;
    };
    if (!endpoint)
        throw new Error(setup);
    await request();
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder)
        throw new Error("Microphone recording is unavailable in this browser.");
    const mimeType = ["audio/mp4", "audio/webm"].find(t => MediaRecorder.isTypeSupported(t));
    if (!mimeType)
        throw new Error("This browser cannot record MP4 or WebM audio.");
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true }).catch(() => { throw new Error("Allow microphone access to dictate."); });
    let timer;
    const parts = [];
    try {
        signal.throwIfAborted();
        await new Promise((resolve, reject) => {
            const recorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 64000 });
            recorder.ondataavailable = e => parts.push(e.data);
            recorder.onerror = () => reject(new Error("Recording failed."));
            recorder.onstop = () => resolve();
            recorder.start();
            const stop = () => { if (recorder.state === "recording")
                recorder.stop(); };
            signal.addEventListener("abort", stop, { once: true });
            timer = window.setTimeout(stop, 120000);
            ready(stop);
        });
    }
    finally {
        clearTimeout(timer);
        stream.getTracks().forEach(track => track.stop());
    }
    signal.throwIfAborted();
    stopped();
    return (await (await request(new Blob(parts, { type: mimeType }))).json()).text;
}
//# sourceMappingURL=media.js.map