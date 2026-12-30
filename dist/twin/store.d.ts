import type { Firestore, DocumentData } from "@google-cloud/firestore";
import { z } from "zod";
import { type State } from "./model.js";
export declare const twinPath = "twinDrafts/v1";
export declare function decode(raw?: DocumentData): State;
export declare function loadOwner(db: Firestore): Promise<{
    activity?: {
        at: string;
        revision: number;
        changed: string[];
        missed: ("projects" | "owner" | "claude" | "codex" | "outcomes" | "qa" | "gmail" | "drive")[];
        reviewed: number;
        questions: string[];
        previous: number;
        undoIds?: string[] | undefined;
    } | undefined;
    revision: number;
    data: {
        schema: "twin/2";
        mode: "draft";
        entries: {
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
    };
}>;
export declare function saveOwner(db: Firestore, input: State | {
    revision: number;
    undo: true;
}): Promise<{
    revision: number;
    data: {
        schema: "twin/2";
        mode: "draft";
        entries: {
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
    };
} | null>;
export declare const batch: z.ZodObject<{
    revision: z.ZodInt;
    since: z.ZodNullable<z.ZodISODateTime>;
    through: z.ZodISODateTime;
    missed: z.ZodArray<z.ZodEnum<{
        projects: "projects";
        owner: "owner";
        claude: "claude";
        codex: "codex";
        outcomes: "outcomes";
        qa: "qa";
        gmail: "gmail";
        drive: "drive";
    }>>;
    reviewed: z.ZodInt;
    questions: z.ZodArray<z.ZodString>;
    changes: z.ZodArray<z.ZodObject<{
        evidence: z.ZodEnum<{
            projects: "projects";
            owner: "owner";
            claude: "claude";
            codex: "codex";
            qa: "qa";
            gmail: "gmail";
            drive: "drive";
        }>;
        row: z.ZodObject<{
            id: z.ZodString;
            domain: z.ZodEnum<{
                "Values & beliefs": "Values & beliefs";
                "Mind & judgment": "Mind & judgment";
                "Work & ambitions": "Work & ambitions";
                "Voice & communication": "Voice & communication";
                Preferences: "Preferences";
                "Current life": "Current life";
                Identity: "Identity";
                Biography: "Biography";
                People: "People";
                "Life & logistics": "Life & logistics";
                Health: "Health";
                Finances: "Finances";
            }>;
            kind: z.ZodEnum<{
                Fact: "Fact";
                Principle: "Principle";
                Preference: "Preference";
                Decision: "Decision";
                Observation: "Observation";
                Question: "Question";
                Prediction: "Prediction";
            }>;
            title: z.ZodString;
            text: z.ZodString;
            source: z.ZodString;
            scope: z.ZodString;
            confidence: z.ZodEnum<{
                Direct: "Direct";
                Reported: "Reported";
                Inferred: "Inferred";
            }>;
            status: z.ZodEnum<{
                Active: "Active";
                Retired: "Retired";
            }>;
            date: z.ZodISODate;
            managedBy: z.ZodEnum<{
                agent: "agent";
                owner: "owner";
            }>;
            access: z.ZodEnum<{
                private: "private";
                shared: "shared";
            }>;
            outcome: z.ZodString;
            related: z.ZodArray<z.ZodString>;
        }, z.core.$strict>;
    }, z.core.$strict>>;
}, z.core.$strict>;
type Batch = z.infer<typeof batch>;
export declare function revise(before: State, input: Batch): {
    data: {
        schema: "twin/2";
        mode: "draft";
        entries: {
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
    };
    changed: string[];
};
export declare function curate(db: Firestore, value: unknown): Promise<{
    at: string;
    revision: number;
    changed: string[];
    missed: ("projects" | "owner" | "claude" | "codex" | "outcomes" | "qa" | "gmail" | "drive")[];
    reviewed: number;
    questions: string[];
    previous: number;
    undoIds?: string[] | undefined;
}>;
export {};
