import { z } from "zod";

export const categories = [
  "update",
  "suggestion",
  "question",
  "blocker",
  "approval",
] as const;
// Installed independently of the CLI. The client suite checks parity with ROADMAP_ID.
export const taskPattern =
  /^[A-Z]{2,4}-((?:\d{2}|\d{4})-\d{2}-\d{2}-(?:\d{2}\.\d{2}\.\d{2}|\d{3})|\d{3,})$/;
export const outcomes = [
  "Approved",
  "Declined",
  "Changes requested",
  "Answered",
] as const;
export const maxBytes = 2500000;
const line = z.string().trim().min(1).max(600);
const brief = z.strictObject({
  source: line,
  reason: line,
  recommendation: line,
  next: line,
  fallback: line,
});
const details = z.strictObject({
  brief: brief.optional(),
  category: z.enum(categories),
  to: z.string(),
  task: z.string().regex(taskPattern).optional(),
  machineOwner: z.string().min(1).optional(),
  file: z
    .strictObject({
      name: z.string().regex(/^[\w -][\w. -]{0,119}$/),
      data: z.string().min(4).max(3333336).base64(),
    })
    .optional(),
});
export const work = details.refine(
  (w) =>
    (!w.brief || needsInput(w.category)) &&
    (!w.machineOwner || (w.category === "approval" && w.to === w.machineOwner)),
);
export type Work = z.infer<typeof work>;
export type Outcome = (typeof outcomes)[number];
export function needsInput(category: (typeof categories)[number]) {
  return ["approval", "question", "blocker"].includes(category);
}
