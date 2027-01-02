import { type WebQaEvidence, type WebQaEvidenceInput } from "./schema.js";
type Status = WebQaEvidence["status"];
export declare function evidenceMetadata(win: Window, target: Element, input: WebQaEvidenceInput, errors: number): WebQaEvidence;
export type CaptureOptions = {
    frame?: boolean;
    detail?: string;
};
export declare function captureViewport(win: Window, container: ShadowRoot | HTMLElement, signal: AbortSignal, options?: CaptureOptions): Promise<Status>;
export {};
