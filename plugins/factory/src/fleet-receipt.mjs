import { z } from "zod";
import { managerProfile } from "./fleet-manager-triage.mjs";
import { inspectionProfile } from "./fleet-inspection.mjs";
import { implementationProfile, reviewProfile } from "./fleet-manager-repair.mjs";

export const fleetDiagnostic = z.enum(["source_fetch_failed", "checkout_failed", "executor_invocation_failed", "workspace_policy_mismatch", "deadline_reached"]);

const time = z.iso.datetime({ precision: 3 });
const timing = z.object({
  source: z.literal("runner"),
  startedAt: time,
  endedAt: time,
  durationMs: z.number().int().positive(),
  evidence: z.string().min(1).max(512),
});

export const invocationReceipt = z.discriminatedUnion("launch", [
  z.object({
    launch: z.literal("session"), admissionId: z.uuid(), sessionId: z.uuid(),
    timing: timing.optional(),
    profile: z.enum([managerProfile, inspectionProfile, implementationProfile, reviewProfile]).optional(),
  }),
  z.object({ launch: z.literal("never-launched"), admissionId: z.uuid().nullable(), sessionId: z.null() }),
  z.object({ launch: z.literal("unknown"), admissionId: z.uuid(), sessionId: z.null() }),
]);

// The executor uses only verified guardian and CLI evidence, never the model's result.
export function invocationFromWorker(output) {
  if (output?.terminationVerified !== true) return undefined;
  const { admissionId } = output;
  const candidate = output.launch === "session"
    ? { launch: "session", admissionId, sessionId: output.sessionId, timing: output.timing,
      ...(output.binding?.profile && { profile: output.binding.profile }) }
    : { launch: output.launch ?? "unknown", admissionId, sessionId: null };
  return invocationReceipt.safeParse(candidate).data;
}

export function notLaunched(admissionId = null) {
  return { launch: "never-launched", admissionId, sessionId: null };
}

export const receiptPath = (taskId) => `factoryReceipts/${taskId}`;
