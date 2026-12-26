import { expect, it, vi, afterEach } from "vitest";
import { dictateWebQa } from "../src/qa/web/dictation.js";

const audio = (size: number) => new Request("https://example.org/", { method: "POST", headers: { "Content-Type": "audio/mp4" }, body: new Uint8Array(size) });
afterEach(() => { vi.unstubAllGlobals(); });
it("preflights configuration and enforces the byte cap before contacting the provider", async () => {
  const submit = vi.fn().mockResolvedValue(Response.json({ text: " hello " }));
  vi.stubGlobal("fetch", submit);
  expect((await dictateWebQa(audio(1), "")).status).toBe(503);
  const check = audio(0);
  check.headers.set("x-qa-check", "1");
  expect((await dictateWebQa(check, "test")).status).toBe(200);
  expect((await dictateWebQa(audio(4000001), "test")).status).toBe(413);
  expect(submit).not.toHaveBeenCalled();
  expect(await (await dictateWebQa(audio(4000000), "test")).json()).toEqual({ text: "hello" });
  expect(submit.mock.calls[0]![1].body.get("file").size).toBe(4000000);
});
