import type { WebQaDraft } from "./drafts.js";
import { WebQaContext, type WebQaEvidence } from "./schema.js";
type Fields = Record<string, boolean | number | string>;
export interface WebQaHooks {
    /** Only explicitly public feature flags, enums and counters. */
    state?: () => Fields;
    configuration?: () => Fields;
}
export declare function startHistory(root: ShadowRoot | HTMLElement, hooks?: WebQaHooks): {
    stop(): void;
    pin(draft: WebQaDraft, target: Element, evidence: WebQaEvidence): WebQaContext;
};
export declare function finishContext(context: WebQaContext, status: WebQaEvidence["status"], detail?: string): WebQaContext;
export {};
