import { QaBatch, receiptMatches } from "./batch-reference.js";
import { z } from "zod";
const time = z.iso.datetime({ offset: true });
const data = z.record(z.string(), z.json());
const section = z.strictObject({
    status: z.enum(["captured", "partial", "unavailable", "unsupported", "disabled", "notApplicable"]),
    data: data.optional(),
    reason: z.string().min(1).max(160).optional(),
});
const frame = z.strictObject({
    capturedAt: time, state: data, jpegBase64: z.string().min(4).max(200000).optional(),
    reason: z.string().min(1).max(160).optional(),
}).refine(frame => Boolean(frame.jpegBase64) !== Boolean(frame.reason));
/** Portable minimum. Each transport may further restrict values and size. */
export const PinEvidence = z.strictObject({
    schemaVersion: z.literal(1), id: z.guid(), capturedAt: time, screen: z.string().min(1),
    sections: z.object({
        target: section, configuration: section, state: section, timeline: section,
        diagnostics: section, device: section, screenshot: section,
    }).catchall(section),
    frames: z.array(frame).max(5),
}).refine(pin => pin.frames.every((frame, i) => {
    const t = Date.parse(frame.capturedAt);
    const age = Date.parse(pin.capturedAt) - t;
    return age >= 0 && age <= 5000 && (i === 0 || t >= Date.parse(pin.frames[i - 1].capturedAt));
}), "History must be chronological and precede the pin by at most five seconds");
export const Submission = z.object({
    schemaVersion: z.literal(1), id: z.uuid().lowercase(), reference: QaBatch.shape.reference,
    uid: z.string().min(1), platform: QaBatch.shape.platform,
    submittedAt: time, commentIds: z.array(z.string().min(1)).min(1).max(20),
}).refine(receiptMatches)
    .refine(batch => new Set(batch.commentIds).size === batch.commentIds.length);
export const evidenceSchema = () => z.toJSONSchema(z.strictObject({
    submission: Submission,
    comments: z.array(z.strictObject({
        id: z.string().min(1), text: z.string(), context: PinEvidence,
        attachments: z.array(z.string().min(1)),
    })).min(1).max(20),
}));
//# sourceMappingURL=evidence.js.map