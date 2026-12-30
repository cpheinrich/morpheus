import { z } from "zod";
export declare const domains: readonly ["Values & beliefs", "Mind & judgment", "Work & ambitions", "Voice & communication", "Preferences", "Current life", "Identity", "Biography", "People", "Life & logistics", "Health", "Finances"];
export declare const kinds: readonly ["Fact", "Principle", "Preference", "Decision", "Observation", "Question", "Prediction"];
export declare const statuses: readonly ["Active", "Retired"];
export declare const entry: z.ZodObject<{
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
export declare const draft: z.ZodObject<{
    schema: z.ZodLiteral<"twin/2">;
    mode: z.ZodLiteral<"draft">;
    entries: z.ZodArray<z.ZodObject<{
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
    }, z.core.$strict>>;
}, z.core.$strict>;
export type Entry = z.infer<typeof entry>;
export type Draft = z.infer<typeof draft>;
export declare function blank(domain: Entry["domain"]): Entry;
export declare const agentSnapshot: z.ZodObject<{
    schema: z.ZodLiteral<"twin/1-agent">;
    approved: z.ZodLiteral<true>;
    entries: z.ZodArray<z.ZodObject<{
        kind: z.ZodEnum<{
            Fact: "Fact";
            Principle: "Principle";
            Preference: "Preference";
            Decision: "Decision";
            Observation: "Observation";
            Question: "Question";
            Prediction: "Prediction";
        }>;
        date: z.ZodISODate;
        text: z.ZodString;
        title: z.ZodString;
        scope: z.ZodString;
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
        confidence: z.ZodEnum<{
            Direct: "Direct";
            Reported: "Reported";
            Inferred: "Inferred";
        }>;
    }, z.core.$strict>>;
}, z.core.$strict>;
export declare function migrate(value: unknown): Draft;
export declare const state: z.ZodObject<{
    revision: z.ZodInt;
    data: z.ZodObject<{
        schema: z.ZodLiteral<"twin/2">;
        mode: z.ZodLiteral<"draft">;
        entries: z.ZodArray<z.ZodObject<{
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
        }, z.core.$strict>>;
    }, z.core.$strict>;
}, z.core.$strict>;
export type State = z.infer<typeof state>;
export declare const sources: readonly ["gmail", "drive", "codex", "claude", "qa", "projects", "outcomes", "owner"];
export declare const signal: z.ZodEnum<{
    applied: "applied";
    better: "better";
    faster: "faster";
    less_feedback: "less_feedback";
    corrected: "corrected";
    irrelevant: "irrelevant";
}>;
export declare const activity: z.ZodObject<{
    at: z.ZodISODateTime;
    revision: z.ZodInt;
    changed: z.ZodArray<z.ZodString>;
    undoIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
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
    previous: z.ZodInt;
}, z.core.$strip>;
export type Activity = z.infer<typeof activity>;
