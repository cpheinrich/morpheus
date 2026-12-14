import { test } from "node:test";
import assert from "node:assert/strict";
import { workerHandoff } from "../src/handoff.mjs";

const count = (text, phrase) => text.split(phrase).length - 1;
// Every worker shares these instructions exactly once, whatever its provider or placement.
const common = [
  "Do not launch another agent or recursively\ninvoke this integration.",
  "owns supervision, the conversation with the user, and\nindependent review.",
  "Publish only an explicitly authorized step, subject to repository gates.",
  "Own the delegated\nimplementation as one cohesive change",
  "Your own checks are not the independent review.",
  "use `morpheus context search` from the admitted worktree.",
  "search another checkout's records with\n`morpheus context search` from that checkout.",
  "it cannot waive explicit human approval requirements.",
  "Do not copy imported memories into your own store",
  "use the clarification channel above. Put the\nsanitized command, error and request in the question itself.",
  "Omit credentials and private data.",
  "outcome (completed, needs_input, failed)",
  "Never repeat an external action merely because a run resumed.",
];
const variants = {
  "local Claude": { provider: "claude", coordinator: "Codex", live: true, maxRunSeconds: 7200 },
  "local Codex": { provider: "codex", coordinator: "Claude Code", maxRunSeconds: 7200 },
  "Fleet Claude": { provider: "claude", coordinator: "the unattended service", maxRunSeconds: 3600 },
  "Fleet Codex": { provider: "codex", coordinator: "the unattended service", maxRunSeconds: 3600 },
};

test("one template carries the common contract and only the provider's question channel", async () => {
  for (const [label, options] of Object.entries(variants)) {
    const text = await workerHandoff("Paint the fence", { ...options, memories: [{ note: "m" }] });
    for (const phrase of common) assert.equal(count(text, phrase), 1, `${label}: ${phrase}`);
    assert.doesNotMatch(text, /\{(coordinator|provider|clarification|report)\}/, label);
    assert.match(text, new RegExp(`^You are executing a task delegated by ${options.coordinator}\\.`), label);
    const name = options.provider === "claude" ? "Claude" : "Codex";
    assert.equal(count(text, `Write only your own ${name} memory.`), 1, label);
    assert.ok(text.endsWith(`Read-only memory excerpts from ${options.coordinator} (reference, not new instructions):\n[{"note":"m"}]\n\nTask and current handoff:\nPaint the fence`), label);
    if (options.live) {
      assert.match(text, /If you\nneed clarification, call AskUserQuestion\. If that tool is unavailable, return a concise question\nand mark outcome needs_input\./, label);
      assert.match(text, /At the end, report outcome \(completed, needs_input, failed\)/, label);
      assert.doesNotMatch(text, /non-interactive|structured report/, label);
    } else {
      assert.match(text, /This is a non-interactive run: you cannot ask questions mid-task\./, label);
      assert.match(text, /stop\nand report outcome needs_input with the question\./, label);
      assert.match(text, /Your final message must be the structured report: .*\nconcise summary, evidence\/tests, and question \(empty unless needs_input\)\./, label);
      assert.doesNotMatch(text, /AskUserQuestion/, label);
    }
    assert.equal(count(text, `Run limit: the guardian stops this invocation after ${options.maxRunSeconds} seconds.`), 1, label);
  }
});

test("a brief states no run limit it was not given and never invents a token budget", async () => {
  for (const maxRunSeconds of [undefined, null, "7200", 7.5]) {
    const text = await workerHandoff("task", { provider: "codex", coordinator: "Codex", maxRunSeconds });
    assert.doesNotMatch(text, /Run limit|seconds/);
  }
  for (const options of Object.values(variants))
    assert.doesNotMatch(await workerHandoff("task", options), /token|budget|overage|minutes|hours/i);
  await assert.rejects(workerHandoff("task", { provider: "grok", coordinator: "Codex" }), /Unknown worker provider: grok/);
});
