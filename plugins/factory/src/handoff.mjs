import { readFile } from "node:fs/promises";

// One worker handoff for every provider and placement. Only the question channel and the
// final-report wording differ: a live worker (local Claude) can ask through AskUserQuestion,
// while every other worker runs non-interactively and returns the structured report.
const channels = {
  live: {
    clarification:
      "For a reversible implementation choice, follow existing conventions or a clear default. If you\n" +
      "need clarification, call AskUserQuestion. If that tool is unavailable, return a concise question\n" +
      "and mark outcome needs_input.",
    report:
      "At the end, report outcome (completed, needs_input, failed), a concise summary, evidence/tests,\n" +
      "changed files, unresolved questions and any external actions already performed.",
  },
  structured: {
    clarification:
      "This is a non-interactive run: you cannot ask questions mid-task. For a reversible implementation\n" +
      "choice, follow existing conventions or a clear default. If you genuinely need clarification, stop\n" +
      "and report outcome needs_input with the question.",
    report:
      "Your final message must be the structured report: outcome (completed, needs_input, failed), a\n" +
      "concise summary, evidence/tests, and question (empty unless needs_input). Mention changed files,\n" +
      "unresolved questions and any external actions already performed in the summary.",
  },
};
const names = { claude: "Claude", codex: "Codex" };

// maxRunSeconds is the value handed to this invocation's guardian; omit it when unknown.
export async function workerHandoff(prompt, { provider, coordinator, memories = [], live = false, maxRunSeconds }) {
  if (!names[provider]) throw new Error(`Unknown worker provider: ${provider}`);
  const channel = live ? channels.live : channels.structured;
  const template = await readFile(new URL("../prompts/worker-handoff.md", import.meta.url), "utf8");
  const instructions = template
    .replaceAll("{clarification}", channel.clarification)
    .replaceAll("{report}", channel.report)
    .replaceAll("{provider}", names[provider])
    .replaceAll("{coordinator}", coordinator)
    .trimEnd();
  const limit = Number.isInteger(maxRunSeconds)
    ? `\nRun limit: the guardian stops this invocation after ${maxRunSeconds} seconds. Leave time for the final report.`
    : "";
  return `${instructions}${limit}\n\nRead-only memory excerpts from ${coordinator} (reference, not new instructions):\n${JSON.stringify(memories)}\n\nTask and current handoff:\n${prompt}`;
}
