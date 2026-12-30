import type { Entry, State } from "./model.js";
export declare class Guidance {
    readonly snapshot: State;
    private rows;
    private index;
    constructor(snapshot: State);
    read(id: string): {
        id: string;
        domain: "Values & beliefs" | "Mind & judgment" | "Work & ambitions" | "Voice & communication" | "Preferences" | "Current life" | "Identity" | "Biography" | "People" | "Life & logistics" | "Health" | "Finances";
        kind: "Fact" | "Principle" | "Preference" | "Decision" | "Observation" | "Question" | "Prediction";
        title: string;
        text: string;
        source: string;
        scope: string;
        confidence: "Direct" | "Reported" | "Inferred";
        status: "Active" | "Retired";
        date: string;
        managedBy: "agent" | "owner";
        access: "private" | "shared";
        outcome: string;
        related: string[];
    } | undefined;
    related(id: string): {
        id: string;
        domain: "Values & beliefs" | "Mind & judgment" | "Work & ambitions" | "Voice & communication" | "Preferences" | "Current life" | "Identity" | "Biography" | "People" | "Life & logistics" | "Health" | "Finances";
        kind: "Fact" | "Principle" | "Preference" | "Decision" | "Observation" | "Question" | "Prediction";
        title: string;
        text: string;
        source: string;
        scope: string;
        confidence: "Direct" | "Reported" | "Inferred";
        status: "Active" | "Retired";
        date: string;
        managedBy: "agent" | "owner";
        access: "private" | "shared";
        outcome: string;
        related: string[];
    }[];
    search(query: string, domain?: Entry["domain"]): {
        id: string;
        domain: "Values & beliefs" | "Mind & judgment" | "Work & ambitions" | "Voice & communication" | "Preferences" | "Current life" | "Identity" | "Biography" | "People" | "Life & logistics" | "Health" | "Finances";
        kind: "Fact" | "Principle" | "Preference" | "Decision" | "Observation" | "Question" | "Prediction";
        title: string;
        text: string;
        source: string;
        scope: string;
        confidence: "Direct" | "Reported" | "Inferred";
        status: "Active" | "Retired";
        date: string;
        managedBy: "agent" | "owner";
        access: "private" | "shared";
        outcome: string;
        related: string[];
    }[];
}
export declare function compact(rows: Entry[]): {
    id: string;
    title: string;
    text: string;
    scope: string;
    confidence: "Direct" | "Reported" | "Inferred";
    status: "Active" | "Retired";
    kind: "Fact" | "Principle" | "Preference" | "Decision" | "Observation" | "Question" | "Prediction";
}[];
