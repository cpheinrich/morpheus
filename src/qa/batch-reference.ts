import { z } from "zod";

/** Match Screen QA's first two UUID groups. Live storage and retries keep the full UUID. */
export function qaBatchReference(uuid: string): string {
  return `QA-${uuid.slice(0, 13).toUpperCase()}`;
}

export const QaBatchId = z.uuid().toLowerCase();
export function receiptMatches(b: { id: string; reference: string }): boolean {
  return !/^QA-[A-F0-9]{8}-[A-F0-9]{4}$/.test(b.reference) || b.reference === qaBatchReference(b.id);
}
export const QaBatch = z.strictObject({
  id: QaBatchId,
  reference: z.string().regex(/^(?:[A-Z]{2,4}-QA-[A-Z0-9]{3}|QA-[A-F0-9]{8}-[A-F0-9]{4})$/),
  project: z.string().regex(/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/),
  platform: z.enum(["ios", "macos", "web", "tvos"]),
}).refine(receiptMatches,
  "legacy receipt must match the batch UUID");
export type QaBatch = z.infer<typeof QaBatch>;
