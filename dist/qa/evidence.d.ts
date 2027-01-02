import { z } from "zod";
/** Portable minimum. Each transport may further restrict values and size. */
export declare const PinEvidence: z.ZodObject<{
    schemaVersion: z.ZodLiteral<1>;
    id: z.ZodGUID;
    capturedAt: z.ZodISODateTime;
    screen: z.ZodString;
    sections: z.ZodObject<{
        target: z.ZodObject<{
            status: z.ZodEnum<{
                partial: "partial";
                unavailable: "unavailable";
                disabled: "disabled";
                unsupported: "unsupported";
                captured: "captured";
                notApplicable: "notApplicable";
            }>;
            data: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodJSONSchema>>;
            reason: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>;
        configuration: z.ZodObject<{
            status: z.ZodEnum<{
                partial: "partial";
                unavailable: "unavailable";
                disabled: "disabled";
                unsupported: "unsupported";
                captured: "captured";
                notApplicable: "notApplicable";
            }>;
            data: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodJSONSchema>>;
            reason: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>;
        state: z.ZodObject<{
            status: z.ZodEnum<{
                partial: "partial";
                unavailable: "unavailable";
                disabled: "disabled";
                unsupported: "unsupported";
                captured: "captured";
                notApplicable: "notApplicable";
            }>;
            data: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodJSONSchema>>;
            reason: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>;
        timeline: z.ZodObject<{
            status: z.ZodEnum<{
                partial: "partial";
                unavailable: "unavailable";
                disabled: "disabled";
                unsupported: "unsupported";
                captured: "captured";
                notApplicable: "notApplicable";
            }>;
            data: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodJSONSchema>>;
            reason: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>;
        diagnostics: z.ZodObject<{
            status: z.ZodEnum<{
                partial: "partial";
                unavailable: "unavailable";
                disabled: "disabled";
                unsupported: "unsupported";
                captured: "captured";
                notApplicable: "notApplicable";
            }>;
            data: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodJSONSchema>>;
            reason: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>;
        device: z.ZodObject<{
            status: z.ZodEnum<{
                partial: "partial";
                unavailable: "unavailable";
                disabled: "disabled";
                unsupported: "unsupported";
                captured: "captured";
                notApplicable: "notApplicable";
            }>;
            data: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodJSONSchema>>;
            reason: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>;
        screenshot: z.ZodObject<{
            status: z.ZodEnum<{
                partial: "partial";
                unavailable: "unavailable";
                disabled: "disabled";
                unsupported: "unsupported";
                captured: "captured";
                notApplicable: "notApplicable";
            }>;
            data: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodJSONSchema>>;
            reason: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>;
    }, z.core.$catchall<z.ZodObject<{
        status: z.ZodEnum<{
            partial: "partial";
            unavailable: "unavailable";
            disabled: "disabled";
            unsupported: "unsupported";
            captured: "captured";
            notApplicable: "notApplicable";
        }>;
        data: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodJSONSchema>>;
        reason: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>>;
    frames: z.ZodArray<z.ZodObject<{
        capturedAt: z.ZodISODateTime;
        state: z.ZodRecord<z.ZodString, z.ZodJSONSchema>;
        jpegBase64: z.ZodOptional<z.ZodString>;
        reason: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
}, z.core.$strict>;
export declare const Submission: z.ZodObject<{
    schemaVersion: z.ZodLiteral<1>;
    id: z.ZodUUID;
    reference: z.ZodString;
    uid: z.ZodString;
    platform: z.ZodEnum<{
        ios: "ios";
        macos: "macos";
        web: "web";
        tvos: "tvos";
    }>;
    submittedAt: z.ZodISODateTime;
    commentIds: z.ZodArray<z.ZodString>;
}, z.core.$strip>;
export declare const evidenceSchema: () => z.core.ZodStandardJSONSchemaPayload<z.ZodObject<{
    submission: z.ZodObject<{
        schemaVersion: z.ZodLiteral<1>;
        id: z.ZodUUID;
        reference: z.ZodString;
        uid: z.ZodString;
        platform: z.ZodEnum<{
            ios: "ios";
            macos: "macos";
            web: "web";
            tvos: "tvos";
        }>;
        submittedAt: z.ZodISODateTime;
        commentIds: z.ZodArray<z.ZodString>;
    }, z.core.$strip>;
    comments: z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        text: z.ZodString;
        context: z.ZodObject<{
            schemaVersion: z.ZodLiteral<1>;
            id: z.ZodGUID;
            capturedAt: z.ZodISODateTime;
            screen: z.ZodString;
            sections: z.ZodObject<{
                target: z.ZodObject<{
                    status: z.ZodEnum<{
                        partial: "partial";
                        unavailable: "unavailable";
                        disabled: "disabled";
                        unsupported: "unsupported";
                        captured: "captured";
                        notApplicable: "notApplicable";
                    }>;
                    data: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodJSONSchema>>;
                    reason: z.ZodOptional<z.ZodString>;
                }, z.core.$strict>;
                configuration: z.ZodObject<{
                    status: z.ZodEnum<{
                        partial: "partial";
                        unavailable: "unavailable";
                        disabled: "disabled";
                        unsupported: "unsupported";
                        captured: "captured";
                        notApplicable: "notApplicable";
                    }>;
                    data: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodJSONSchema>>;
                    reason: z.ZodOptional<z.ZodString>;
                }, z.core.$strict>;
                state: z.ZodObject<{
                    status: z.ZodEnum<{
                        partial: "partial";
                        unavailable: "unavailable";
                        disabled: "disabled";
                        unsupported: "unsupported";
                        captured: "captured";
                        notApplicable: "notApplicable";
                    }>;
                    data: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodJSONSchema>>;
                    reason: z.ZodOptional<z.ZodString>;
                }, z.core.$strict>;
                timeline: z.ZodObject<{
                    status: z.ZodEnum<{
                        partial: "partial";
                        unavailable: "unavailable";
                        disabled: "disabled";
                        unsupported: "unsupported";
                        captured: "captured";
                        notApplicable: "notApplicable";
                    }>;
                    data: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodJSONSchema>>;
                    reason: z.ZodOptional<z.ZodString>;
                }, z.core.$strict>;
                diagnostics: z.ZodObject<{
                    status: z.ZodEnum<{
                        partial: "partial";
                        unavailable: "unavailable";
                        disabled: "disabled";
                        unsupported: "unsupported";
                        captured: "captured";
                        notApplicable: "notApplicable";
                    }>;
                    data: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodJSONSchema>>;
                    reason: z.ZodOptional<z.ZodString>;
                }, z.core.$strict>;
                device: z.ZodObject<{
                    status: z.ZodEnum<{
                        partial: "partial";
                        unavailable: "unavailable";
                        disabled: "disabled";
                        unsupported: "unsupported";
                        captured: "captured";
                        notApplicable: "notApplicable";
                    }>;
                    data: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodJSONSchema>>;
                    reason: z.ZodOptional<z.ZodString>;
                }, z.core.$strict>;
                screenshot: z.ZodObject<{
                    status: z.ZodEnum<{
                        partial: "partial";
                        unavailable: "unavailable";
                        disabled: "disabled";
                        unsupported: "unsupported";
                        captured: "captured";
                        notApplicable: "notApplicable";
                    }>;
                    data: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodJSONSchema>>;
                    reason: z.ZodOptional<z.ZodString>;
                }, z.core.$strict>;
            }, z.core.$catchall<z.ZodObject<{
                status: z.ZodEnum<{
                    partial: "partial";
                    unavailable: "unavailable";
                    disabled: "disabled";
                    unsupported: "unsupported";
                    captured: "captured";
                    notApplicable: "notApplicable";
                }>;
                data: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodJSONSchema>>;
                reason: z.ZodOptional<z.ZodString>;
            }, z.core.$strict>>>;
            frames: z.ZodArray<z.ZodObject<{
                capturedAt: z.ZodISODateTime;
                state: z.ZodRecord<z.ZodString, z.ZodJSONSchema>;
                jpegBase64: z.ZodOptional<z.ZodString>;
                reason: z.ZodOptional<z.ZodString>;
            }, z.core.$strict>>;
        }, z.core.$strict>;
        attachments: z.ZodArray<z.ZodString>;
    }, z.core.$strict>>;
}, z.core.$strict>>;
