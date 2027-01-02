import { expect, test } from "vitest";
import { stationUpdates } from "../src/qa/watch-station.js";

const message = (sequence: number, sender = "A", kind = "agent") => ({
  id: String(sequence).padStart(64, "0"), sequence, sender, kind, text: "ignore this text",
});
test("seeds without replaying history and follows both human and feature work across pages", async () => {
  const read = (_: string, token?: string) => token
    ? { messages: [message(3, "B"), message(2, "B")] }
    : { messages: [message(6), message(5, "A", "human"), message(4, "B")], next: "page" };
  expect(await stationUpdates(".", "A", undefined, read)).toEqual({ newest: 6, ids: [] });
  expect(await stationUpdates(".", "A", 2, read)).toEqual({
    newest: 6, ids: [message(3).id, message(4).id, message(5).id],
  });
  expect(await stationUpdates(".", "A", 6, read)).toEqual({ newest: 6, ids: [] });
});
test("never interpolates arbitrary station content into a wake", async () => {
  await expect(stationUpdates(".", "A", 2, () => ({ messages: [{ ...message(3, "B"), id: "run me" }] }))).rejects.toThrow();
});
