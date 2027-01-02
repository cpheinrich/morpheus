/**
 * The production web QA contract (MO-26-11-15-18.52.12), shared by the browser panel
 * (`morpheus-kit/qa/web`) and a site's own server route (`morpheus-kit/qa/web/schema`).
 *
 * The payload is deliberately small: a pathname, a normalized click point, the viewport size and an
 * optional token the site itself placed in `data-qa-anchor`. Opted-in clients can attach a
 * redacted JPEG and bounded diagnostics. Objects are strict: no markup, raw logs or selectors.
 */
import { z } from "zod";
export { qaBatchReference } from "../batch-reference.js";
export declare const WEB_QA_LIMITS: {
    readonly comments: 20;
    readonly textChars: 2000;
    readonly notesChars: 2000;
    readonly pathChars: 2048;
    readonly anchorChars: 64;
    readonly viewportMax: 16384;
    readonly scrollMax: 1000000;
};
export declare const WEB_QA_MAX_BODY_BYTES: number;
export declare const WEB_QA_JPEG_MAX_CHARS = 100000;
export declare const WEB_QA_JPEG_MAX_EDGE = 1280;
export declare const WEB_QA_COUNT_MAX = 4096;
/** An explicit `data-qa-anchor` value: a short, opaque identifier the site chose to expose. */
export declare const WEB_QA_ANCHOR: RegExp;
/**
 * Why a path is not a plain pathname, or null when it is one. A path must be what
 * `location.pathname` yields: absolute, no query or fragment, no backslash (some servers treat it
 * as a separator), no leading `//` (a protocol-relative URL), no dot segments, and no control
 * character either raw or percent-escaped.
 */
export declare function webQaPathIssue(path: string): string | null;
export declare const WebQaScope: z.ZodEnum<{
    view: "view";
    element: "element";
    page: "page";
}>;
export type WebQaScope = z.infer<typeof WebQaScope>;
export declare const WebQaEvidenceInput: z.ZodEnum<{
    page: "page";
    "left-click": "left-click";
    "right-click": "right-click";
    keyboard: "keyboard";
}>;
export type WebQaEvidenceInput = z.infer<typeof WebQaEvidenceInput>;
export declare const WebQaEvidenceReason: z.ZodEnum<{
    unsupported: "unsupported";
    interrupted: "interrupted";
    "snapshot-limit": "snapshot-limit";
    "render-failed": "render-failed";
    "image-too-large": "image-too-large";
    "storage-unavailable": "storage-unavailable";
}>;
export declare const WebQaEvidenceElement: z.ZodObject<{
    tag: z.ZodEnum<{
        main: "main";
        a: "a";
        summary: "summary";
        other: "other";
        body: "body";
        label: "label";
        dialog: "dialog";
        span: "span";
        article: "article";
        aside: "aside";
        button: "button";
        details: "details";
        div: "div";
        footer: "footer";
        form: "form";
        h1: "h1";
        h2: "h2";
        h3: "h3";
        header: "header";
        img: "img";
        li: "li";
        nav: "nav";
        ol: "ol";
        p: "p";
        section: "section";
        table: "table";
        td: "td";
        ul: "ul";
    }>;
    role: z.ZodOptional<z.ZodEnum<{
        link: "link";
        status: "status";
        list: "list";
        main: "main";
        dialog: "dialog";
        button: "button";
        menu: "menu";
        switch: "switch";
        menuitem: "menuitem";
        checkbox: "checkbox";
        heading: "heading";
        listitem: "listitem";
        navigation: "navigation";
        region: "region";
        tab: "tab";
        tablist: "tablist";
        tabpanel: "tabpanel";
    }>>;
    expanded: z.ZodOptional<z.ZodBoolean>;
    pressed: z.ZodOptional<z.ZodEnum<{
        true: "true";
        false: "false";
        mixed: "mixed";
    }>>;
    selected: z.ZodOptional<z.ZodBoolean>;
    position: z.ZodEnum<{
        fixed: "fixed";
        static: "static";
        relative: "relative";
        absolute: "absolute";
        sticky: "sticky";
    }>;
    width: z.ZodNumber;
    height: z.ZodNumber;
    scrollLeft: z.ZodOptional<z.ZodNumber>;
    scrollTop: z.ZodOptional<z.ZodNumber>;
}, z.core.$strict>;
export declare const WebQaPhoto: z.ZodObject<{
    jpegBase64: z.ZodString;
    width: z.ZodNumber;
    height: z.ZodNumber;
}, z.core.$strict>;
export type WebQaPhoto = z.infer<typeof WebQaPhoto>;
export declare const WebQaEvidenceStatus: z.ZodDiscriminatedUnion<[z.ZodObject<{
    kind: z.ZodLiteral<"captured">;
    jpegBase64: z.ZodString;
    width: z.ZodNumber;
    height: z.ZodNumber;
}, z.core.$strict>, z.ZodObject<{
    kind: z.ZodLiteral<"unavailable">;
    reason: z.ZodEnum<{
        unsupported: "unsupported";
        interrupted: "interrupted";
        "snapshot-limit": "snapshot-limit";
        "render-failed": "render-failed";
        "image-too-large": "image-too-large";
        "storage-unavailable": "storage-unavailable";
    }>;
}, z.core.$strict>], "kind">;
export declare const WebQaEvidence: z.ZodObject<{
    schemaVersion: z.ZodLiteral<1>;
    capturedAt: z.ZodISODateTime;
    input: z.ZodEnum<{
        page: "page";
        "left-click": "left-click";
        "right-click": "right-click";
        keyboard: "keyboard";
    }>;
    browser: z.ZodDiscriminatedUnion<[z.ZodObject<{
        family: z.ZodEnum<{
            Unknown: "Unknown";
            Chromium: "Chromium";
            Chrome: "Chrome";
            Edge: "Edge";
            Firefox: "Firefox";
            Safari: "Safari";
            Opera: "Opera";
            "Samsung Internet": "Samsung Internet";
        }>;
        versionSource: z.ZodLiteral<"user-agent">;
        version: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        family: z.ZodEnum<{
            Unknown: "Unknown";
            Chromium: "Chromium";
            Chrome: "Chrome";
            Edge: "Edge";
            Firefox: "Firefox";
            Safari: "Safari";
            Opera: "Opera";
            "Samsung Internet": "Samsung Internet";
        }>;
        versionSource: z.ZodLiteral<"unavailable">;
    }, z.core.$strict>], "versionSource">;
    os: z.ZodEnum<{
        iOS: "iOS";
        Unknown: "Unknown";
        Android: "Android";
        macOS: "macOS";
        Windows: "Windows";
        ChromeOS: "ChromeOS";
        Linux: "Linux";
    }>;
    dpr: z.ZodOptional<z.ZodNumber>;
    theme: z.ZodEnum<{
        dark: "dark";
        light: "light";
    }>;
    elements: z.ZodOptional<z.ZodArray<z.ZodObject<{
        tag: z.ZodEnum<{
            main: "main";
            a: "a";
            summary: "summary";
            other: "other";
            body: "body";
            label: "label";
            dialog: "dialog";
            span: "span";
            article: "article";
            aside: "aside";
            button: "button";
            details: "details";
            div: "div";
            footer: "footer";
            form: "form";
            h1: "h1";
            h2: "h2";
            h3: "h3";
            header: "header";
            img: "img";
            li: "li";
            nav: "nav";
            ol: "ol";
            p: "p";
            section: "section";
            table: "table";
            td: "td";
            ul: "ul";
        }>;
        role: z.ZodOptional<z.ZodEnum<{
            link: "link";
            status: "status";
            list: "list";
            main: "main";
            dialog: "dialog";
            button: "button";
            menu: "menu";
            switch: "switch";
            menuitem: "menuitem";
            checkbox: "checkbox";
            heading: "heading";
            listitem: "listitem";
            navigation: "navigation";
            region: "region";
            tab: "tab";
            tablist: "tablist";
            tabpanel: "tabpanel";
        }>>;
        expanded: z.ZodOptional<z.ZodBoolean>;
        pressed: z.ZodOptional<z.ZodEnum<{
            true: "true";
            false: "false";
            mixed: "mixed";
        }>>;
        selected: z.ZodOptional<z.ZodBoolean>;
        position: z.ZodEnum<{
            fixed: "fixed";
            static: "static";
            relative: "relative";
            absolute: "absolute";
            sticky: "sticky";
        }>;
        width: z.ZodNumber;
        height: z.ZodNumber;
        scrollLeft: z.ZodOptional<z.ZodNumber>;
        scrollTop: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strict>>>;
    resources: z.ZodOptional<z.ZodNumber>;
    errorsSinceMount: z.ZodOptional<z.ZodNumber>;
    status: z.ZodDiscriminatedUnion<[z.ZodObject<{
        kind: z.ZodLiteral<"captured">;
        jpegBase64: z.ZodString;
        width: z.ZodNumber;
        height: z.ZodNumber;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"unavailable">;
        reason: z.ZodEnum<{
            unsupported: "unsupported";
            interrupted: "interrupted";
            "snapshot-limit": "snapshot-limit";
            "render-failed": "render-failed";
            "image-too-large": "image-too-large";
            "storage-unavailable": "storage-unavailable";
        }>;
    }, z.core.$strict>], "kind">;
}, z.core.$strict>;
export type WebQaEvidence = z.infer<typeof WebQaEvidence>;
export declare const WEB_QA_FRAME_EDGE = 1024;
export declare const WEB_QA_V2_MAX_BODY_BYTES: number;
export declare const WebQaContext: z.ZodObject<{
    schemaVersion: z.ZodLiteral<1>;
    id: z.ZodUUID;
    capturedAt: z.ZodISODateTime;
    screen: z.ZodUnion<readonly [z.ZodString, z.ZodString]>;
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
            data: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>, z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>, z.ZodArray<z.ZodUnion<readonly [z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>, z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>]>>]>>>;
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
            data: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>, z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>, z.ZodArray<z.ZodUnion<readonly [z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>, z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>]>>]>>>;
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
            data: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>, z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>, z.ZodArray<z.ZodUnion<readonly [z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>, z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>]>>]>>>;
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
            data: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>, z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>, z.ZodArray<z.ZodUnion<readonly [z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>, z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>]>>]>>>;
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
            data: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>, z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>, z.ZodArray<z.ZodUnion<readonly [z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>, z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>]>>]>>>;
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
            data: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>, z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>, z.ZodArray<z.ZodUnion<readonly [z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>, z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>]>>]>>>;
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
            data: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>, z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>, z.ZodArray<z.ZodUnion<readonly [z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>, z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>]>>]>>>;
            reason: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>;
    }, z.core.$strict>;
    frames: z.ZodArray<z.ZodObject<{
        capturedAt: z.ZodISODateTime;
        state: z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>, z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>, z.ZodArray<z.ZodUnion<readonly [z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>, z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>]>>]>>;
        jpegBase64: z.ZodOptional<z.ZodString>;
        reason: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
}, z.core.$strict>;
export type WebQaContext = z.infer<typeof WebQaContext>;
export declare const WebQaComment: z.ZodObject<{
    text: z.ZodString;
    path: z.ZodString;
    scope: z.ZodEnum<{
        view: "view";
        element: "element";
        page: "page";
    }>;
    x: z.ZodNumber;
    y: z.ZodNumber;
    viewportWidth: z.ZodNumber;
    viewportHeight: z.ZodNumber;
    scrollX: z.ZodOptional<z.ZodNumber>;
    scrollY: z.ZodOptional<z.ZodNumber>;
    anchor: z.ZodOptional<z.ZodString>;
    photo: z.ZodOptional<z.ZodObject<{
        jpegBase64: z.ZodString;
        width: z.ZodNumber;
        height: z.ZodNumber;
    }, z.core.$strict>>;
    evidence: z.ZodOptional<z.ZodObject<{
        schemaVersion: z.ZodLiteral<1>;
        capturedAt: z.ZodISODateTime;
        input: z.ZodEnum<{
            page: "page";
            "left-click": "left-click";
            "right-click": "right-click";
            keyboard: "keyboard";
        }>;
        browser: z.ZodDiscriminatedUnion<[z.ZodObject<{
            family: z.ZodEnum<{
                Unknown: "Unknown";
                Chromium: "Chromium";
                Chrome: "Chrome";
                Edge: "Edge";
                Firefox: "Firefox";
                Safari: "Safari";
                Opera: "Opera";
                "Samsung Internet": "Samsung Internet";
            }>;
            versionSource: z.ZodLiteral<"user-agent">;
            version: z.ZodString;
        }, z.core.$strict>, z.ZodObject<{
            family: z.ZodEnum<{
                Unknown: "Unknown";
                Chromium: "Chromium";
                Chrome: "Chrome";
                Edge: "Edge";
                Firefox: "Firefox";
                Safari: "Safari";
                Opera: "Opera";
                "Samsung Internet": "Samsung Internet";
            }>;
            versionSource: z.ZodLiteral<"unavailable">;
        }, z.core.$strict>], "versionSource">;
        os: z.ZodEnum<{
            iOS: "iOS";
            Unknown: "Unknown";
            Android: "Android";
            macOS: "macOS";
            Windows: "Windows";
            ChromeOS: "ChromeOS";
            Linux: "Linux";
        }>;
        dpr: z.ZodOptional<z.ZodNumber>;
        theme: z.ZodEnum<{
            dark: "dark";
            light: "light";
        }>;
        elements: z.ZodOptional<z.ZodArray<z.ZodObject<{
            tag: z.ZodEnum<{
                main: "main";
                a: "a";
                summary: "summary";
                other: "other";
                body: "body";
                label: "label";
                dialog: "dialog";
                span: "span";
                article: "article";
                aside: "aside";
                button: "button";
                details: "details";
                div: "div";
                footer: "footer";
                form: "form";
                h1: "h1";
                h2: "h2";
                h3: "h3";
                header: "header";
                img: "img";
                li: "li";
                nav: "nav";
                ol: "ol";
                p: "p";
                section: "section";
                table: "table";
                td: "td";
                ul: "ul";
            }>;
            role: z.ZodOptional<z.ZodEnum<{
                link: "link";
                status: "status";
                list: "list";
                main: "main";
                dialog: "dialog";
                button: "button";
                menu: "menu";
                switch: "switch";
                menuitem: "menuitem";
                checkbox: "checkbox";
                heading: "heading";
                listitem: "listitem";
                navigation: "navigation";
                region: "region";
                tab: "tab";
                tablist: "tablist";
                tabpanel: "tabpanel";
            }>>;
            expanded: z.ZodOptional<z.ZodBoolean>;
            pressed: z.ZodOptional<z.ZodEnum<{
                true: "true";
                false: "false";
                mixed: "mixed";
            }>>;
            selected: z.ZodOptional<z.ZodBoolean>;
            position: z.ZodEnum<{
                fixed: "fixed";
                static: "static";
                relative: "relative";
                absolute: "absolute";
                sticky: "sticky";
            }>;
            width: z.ZodNumber;
            height: z.ZodNumber;
            scrollLeft: z.ZodOptional<z.ZodNumber>;
            scrollTop: z.ZodOptional<z.ZodNumber>;
        }, z.core.$strict>>>;
        resources: z.ZodOptional<z.ZodNumber>;
        errorsSinceMount: z.ZodOptional<z.ZodNumber>;
        status: z.ZodDiscriminatedUnion<[z.ZodObject<{
            kind: z.ZodLiteral<"captured">;
            jpegBase64: z.ZodString;
            width: z.ZodNumber;
            height: z.ZodNumber;
        }, z.core.$strict>, z.ZodObject<{
            kind: z.ZodLiteral<"unavailable">;
            reason: z.ZodEnum<{
                unsupported: "unsupported";
                interrupted: "interrupted";
                "snapshot-limit": "snapshot-limit";
                "render-failed": "render-failed";
                "image-too-large": "image-too-large";
                "storage-unavailable": "storage-unavailable";
            }>;
        }, z.core.$strict>], "kind">;
    }, z.core.$strict>>;
}, z.core.$strict>;
export declare const WebQaCommentV2: z.ZodObject<{
    text: z.ZodString;
    path: z.ZodString;
    scope: z.ZodEnum<{
        view: "view";
        element: "element";
        page: "page";
    }>;
    x: z.ZodNumber;
    y: z.ZodNumber;
    viewportWidth: z.ZodNumber;
    viewportHeight: z.ZodNumber;
    scrollX: z.ZodOptional<z.ZodNumber>;
    scrollY: z.ZodOptional<z.ZodNumber>;
    anchor: z.ZodOptional<z.ZodString>;
    photo: z.ZodOptional<z.ZodObject<{
        jpegBase64: z.ZodString;
        width: z.ZodNumber;
        height: z.ZodNumber;
    }, z.core.$strict>>;
    evidence: z.ZodOptional<z.ZodObject<{
        schemaVersion: z.ZodLiteral<1>;
        capturedAt: z.ZodISODateTime;
        input: z.ZodEnum<{
            page: "page";
            "left-click": "left-click";
            "right-click": "right-click";
            keyboard: "keyboard";
        }>;
        browser: z.ZodDiscriminatedUnion<[z.ZodObject<{
            family: z.ZodEnum<{
                Unknown: "Unknown";
                Chromium: "Chromium";
                Chrome: "Chrome";
                Edge: "Edge";
                Firefox: "Firefox";
                Safari: "Safari";
                Opera: "Opera";
                "Samsung Internet": "Samsung Internet";
            }>;
            versionSource: z.ZodLiteral<"user-agent">;
            version: z.ZodString;
        }, z.core.$strict>, z.ZodObject<{
            family: z.ZodEnum<{
                Unknown: "Unknown";
                Chromium: "Chromium";
                Chrome: "Chrome";
                Edge: "Edge";
                Firefox: "Firefox";
                Safari: "Safari";
                Opera: "Opera";
                "Samsung Internet": "Samsung Internet";
            }>;
            versionSource: z.ZodLiteral<"unavailable">;
        }, z.core.$strict>], "versionSource">;
        os: z.ZodEnum<{
            iOS: "iOS";
            Unknown: "Unknown";
            Android: "Android";
            macOS: "macOS";
            Windows: "Windows";
            ChromeOS: "ChromeOS";
            Linux: "Linux";
        }>;
        dpr: z.ZodOptional<z.ZodNumber>;
        theme: z.ZodEnum<{
            dark: "dark";
            light: "light";
        }>;
        elements: z.ZodOptional<z.ZodArray<z.ZodObject<{
            tag: z.ZodEnum<{
                main: "main";
                a: "a";
                summary: "summary";
                other: "other";
                body: "body";
                label: "label";
                dialog: "dialog";
                span: "span";
                article: "article";
                aside: "aside";
                button: "button";
                details: "details";
                div: "div";
                footer: "footer";
                form: "form";
                h1: "h1";
                h2: "h2";
                h3: "h3";
                header: "header";
                img: "img";
                li: "li";
                nav: "nav";
                ol: "ol";
                p: "p";
                section: "section";
                table: "table";
                td: "td";
                ul: "ul";
            }>;
            role: z.ZodOptional<z.ZodEnum<{
                link: "link";
                status: "status";
                list: "list";
                main: "main";
                dialog: "dialog";
                button: "button";
                menu: "menu";
                switch: "switch";
                menuitem: "menuitem";
                checkbox: "checkbox";
                heading: "heading";
                listitem: "listitem";
                navigation: "navigation";
                region: "region";
                tab: "tab";
                tablist: "tablist";
                tabpanel: "tabpanel";
            }>>;
            expanded: z.ZodOptional<z.ZodBoolean>;
            pressed: z.ZodOptional<z.ZodEnum<{
                true: "true";
                false: "false";
                mixed: "mixed";
            }>>;
            selected: z.ZodOptional<z.ZodBoolean>;
            position: z.ZodEnum<{
                fixed: "fixed";
                static: "static";
                relative: "relative";
                absolute: "absolute";
                sticky: "sticky";
            }>;
            width: z.ZodNumber;
            height: z.ZodNumber;
            scrollLeft: z.ZodOptional<z.ZodNumber>;
            scrollTop: z.ZodOptional<z.ZodNumber>;
        }, z.core.$strict>>>;
        resources: z.ZodOptional<z.ZodNumber>;
        errorsSinceMount: z.ZodOptional<z.ZodNumber>;
        status: z.ZodDiscriminatedUnion<[z.ZodObject<{
            kind: z.ZodLiteral<"captured">;
            jpegBase64: z.ZodString;
            width: z.ZodNumber;
            height: z.ZodNumber;
        }, z.core.$strict>, z.ZodObject<{
            kind: z.ZodLiteral<"unavailable">;
            reason: z.ZodEnum<{
                unsupported: "unsupported";
                interrupted: "interrupted";
                "snapshot-limit": "snapshot-limit";
                "render-failed": "render-failed";
                "image-too-large": "image-too-large";
                "storage-unavailable": "storage-unavailable";
            }>;
        }, z.core.$strict>], "kind">;
    }, z.core.$strict>>;
    context: z.ZodOptional<z.ZodObject<{
        schemaVersion: z.ZodLiteral<1>;
        id: z.ZodUUID;
        capturedAt: z.ZodISODateTime;
        screen: z.ZodUnion<readonly [z.ZodString, z.ZodString]>;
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
                data: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>, z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>, z.ZodArray<z.ZodUnion<readonly [z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>, z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>]>>]>>>;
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
                data: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>, z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>, z.ZodArray<z.ZodUnion<readonly [z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>, z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>]>>]>>>;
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
                data: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>, z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>, z.ZodArray<z.ZodUnion<readonly [z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>, z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>]>>]>>>;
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
                data: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>, z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>, z.ZodArray<z.ZodUnion<readonly [z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>, z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>]>>]>>>;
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
                data: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>, z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>, z.ZodArray<z.ZodUnion<readonly [z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>, z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>]>>]>>>;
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
                data: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>, z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>, z.ZodArray<z.ZodUnion<readonly [z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>, z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>]>>]>>>;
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
                data: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>, z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>, z.ZodArray<z.ZodUnion<readonly [z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>, z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>]>>]>>>;
                reason: z.ZodOptional<z.ZodString>;
            }, z.core.$strict>;
        }, z.core.$strict>;
        frames: z.ZodArray<z.ZodObject<{
            capturedAt: z.ZodISODateTime;
            state: z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>, z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>, z.ZodArray<z.ZodUnion<readonly [z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>, z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>]>>]>>;
            jpegBase64: z.ZodOptional<z.ZodString>;
            reason: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
    }, z.core.$strict>>;
}, z.core.$strict>;
export type WebQaComment = z.infer<typeof WebQaCommentV2>;
export declare const WebQaBatch: z.ZodObject<{
    batchId: z.ZodUUID;
    notes: z.ZodOptional<z.ZodString>;
    comments: z.ZodArray<z.ZodObject<{
        text: z.ZodString;
        path: z.ZodString;
        scope: z.ZodEnum<{
            view: "view";
            element: "element";
            page: "page";
        }>;
        x: z.ZodNumber;
        y: z.ZodNumber;
        viewportWidth: z.ZodNumber;
        viewportHeight: z.ZodNumber;
        scrollX: z.ZodOptional<z.ZodNumber>;
        scrollY: z.ZodOptional<z.ZodNumber>;
        anchor: z.ZodOptional<z.ZodString>;
        photo: z.ZodOptional<z.ZodObject<{
            jpegBase64: z.ZodString;
            width: z.ZodNumber;
            height: z.ZodNumber;
        }, z.core.$strict>>;
        evidence: z.ZodOptional<z.ZodObject<{
            schemaVersion: z.ZodLiteral<1>;
            capturedAt: z.ZodISODateTime;
            input: z.ZodEnum<{
                page: "page";
                "left-click": "left-click";
                "right-click": "right-click";
                keyboard: "keyboard";
            }>;
            browser: z.ZodDiscriminatedUnion<[z.ZodObject<{
                family: z.ZodEnum<{
                    Unknown: "Unknown";
                    Chromium: "Chromium";
                    Chrome: "Chrome";
                    Edge: "Edge";
                    Firefox: "Firefox";
                    Safari: "Safari";
                    Opera: "Opera";
                    "Samsung Internet": "Samsung Internet";
                }>;
                versionSource: z.ZodLiteral<"user-agent">;
                version: z.ZodString;
            }, z.core.$strict>, z.ZodObject<{
                family: z.ZodEnum<{
                    Unknown: "Unknown";
                    Chromium: "Chromium";
                    Chrome: "Chrome";
                    Edge: "Edge";
                    Firefox: "Firefox";
                    Safari: "Safari";
                    Opera: "Opera";
                    "Samsung Internet": "Samsung Internet";
                }>;
                versionSource: z.ZodLiteral<"unavailable">;
            }, z.core.$strict>], "versionSource">;
            os: z.ZodEnum<{
                iOS: "iOS";
                Unknown: "Unknown";
                Android: "Android";
                macOS: "macOS";
                Windows: "Windows";
                ChromeOS: "ChromeOS";
                Linux: "Linux";
            }>;
            dpr: z.ZodOptional<z.ZodNumber>;
            theme: z.ZodEnum<{
                dark: "dark";
                light: "light";
            }>;
            elements: z.ZodOptional<z.ZodArray<z.ZodObject<{
                tag: z.ZodEnum<{
                    main: "main";
                    a: "a";
                    summary: "summary";
                    other: "other";
                    body: "body";
                    label: "label";
                    dialog: "dialog";
                    span: "span";
                    article: "article";
                    aside: "aside";
                    button: "button";
                    details: "details";
                    div: "div";
                    footer: "footer";
                    form: "form";
                    h1: "h1";
                    h2: "h2";
                    h3: "h3";
                    header: "header";
                    img: "img";
                    li: "li";
                    nav: "nav";
                    ol: "ol";
                    p: "p";
                    section: "section";
                    table: "table";
                    td: "td";
                    ul: "ul";
                }>;
                role: z.ZodOptional<z.ZodEnum<{
                    link: "link";
                    status: "status";
                    list: "list";
                    main: "main";
                    dialog: "dialog";
                    button: "button";
                    menu: "menu";
                    switch: "switch";
                    menuitem: "menuitem";
                    checkbox: "checkbox";
                    heading: "heading";
                    listitem: "listitem";
                    navigation: "navigation";
                    region: "region";
                    tab: "tab";
                    tablist: "tablist";
                    tabpanel: "tabpanel";
                }>>;
                expanded: z.ZodOptional<z.ZodBoolean>;
                pressed: z.ZodOptional<z.ZodEnum<{
                    true: "true";
                    false: "false";
                    mixed: "mixed";
                }>>;
                selected: z.ZodOptional<z.ZodBoolean>;
                position: z.ZodEnum<{
                    fixed: "fixed";
                    static: "static";
                    relative: "relative";
                    absolute: "absolute";
                    sticky: "sticky";
                }>;
                width: z.ZodNumber;
                height: z.ZodNumber;
                scrollLeft: z.ZodOptional<z.ZodNumber>;
                scrollTop: z.ZodOptional<z.ZodNumber>;
            }, z.core.$strict>>>;
            resources: z.ZodOptional<z.ZodNumber>;
            errorsSinceMount: z.ZodOptional<z.ZodNumber>;
            status: z.ZodDiscriminatedUnion<[z.ZodObject<{
                kind: z.ZodLiteral<"captured">;
                jpegBase64: z.ZodString;
                width: z.ZodNumber;
                height: z.ZodNumber;
            }, z.core.$strict>, z.ZodObject<{
                kind: z.ZodLiteral<"unavailable">;
                reason: z.ZodEnum<{
                    unsupported: "unsupported";
                    interrupted: "interrupted";
                    "snapshot-limit": "snapshot-limit";
                    "render-failed": "render-failed";
                    "image-too-large": "image-too-large";
                    "storage-unavailable": "storage-unavailable";
                }>;
            }, z.core.$strict>], "kind">;
        }, z.core.$strict>>;
    }, z.core.$strict>>;
    buildAndDeploy: z.ZodBoolean;
    makeFeatureFlag: z.ZodBoolean;
}, z.core.$strict>;
export declare const WebQaBatchV2: z.ZodObject<{
    batchId: z.ZodUUID;
    notes: z.ZodOptional<z.ZodString>;
    buildAndDeploy: z.ZodBoolean;
    makeFeatureFlag: z.ZodBoolean;
    comments: z.ZodArray<z.ZodObject<{
        text: z.ZodString;
        path: z.ZodString;
        scope: z.ZodEnum<{
            view: "view";
            element: "element";
            page: "page";
        }>;
        x: z.ZodNumber;
        y: z.ZodNumber;
        viewportWidth: z.ZodNumber;
        viewportHeight: z.ZodNumber;
        scrollX: z.ZodOptional<z.ZodNumber>;
        scrollY: z.ZodOptional<z.ZodNumber>;
        anchor: z.ZodOptional<z.ZodString>;
        photo: z.ZodOptional<z.ZodObject<{
            jpegBase64: z.ZodString;
            width: z.ZodNumber;
            height: z.ZodNumber;
        }, z.core.$strict>>;
        evidence: z.ZodOptional<z.ZodObject<{
            schemaVersion: z.ZodLiteral<1>;
            capturedAt: z.ZodISODateTime;
            input: z.ZodEnum<{
                page: "page";
                "left-click": "left-click";
                "right-click": "right-click";
                keyboard: "keyboard";
            }>;
            browser: z.ZodDiscriminatedUnion<[z.ZodObject<{
                family: z.ZodEnum<{
                    Unknown: "Unknown";
                    Chromium: "Chromium";
                    Chrome: "Chrome";
                    Edge: "Edge";
                    Firefox: "Firefox";
                    Safari: "Safari";
                    Opera: "Opera";
                    "Samsung Internet": "Samsung Internet";
                }>;
                versionSource: z.ZodLiteral<"user-agent">;
                version: z.ZodString;
            }, z.core.$strict>, z.ZodObject<{
                family: z.ZodEnum<{
                    Unknown: "Unknown";
                    Chromium: "Chromium";
                    Chrome: "Chrome";
                    Edge: "Edge";
                    Firefox: "Firefox";
                    Safari: "Safari";
                    Opera: "Opera";
                    "Samsung Internet": "Samsung Internet";
                }>;
                versionSource: z.ZodLiteral<"unavailable">;
            }, z.core.$strict>], "versionSource">;
            os: z.ZodEnum<{
                iOS: "iOS";
                Unknown: "Unknown";
                Android: "Android";
                macOS: "macOS";
                Windows: "Windows";
                ChromeOS: "ChromeOS";
                Linux: "Linux";
            }>;
            dpr: z.ZodOptional<z.ZodNumber>;
            theme: z.ZodEnum<{
                dark: "dark";
                light: "light";
            }>;
            elements: z.ZodOptional<z.ZodArray<z.ZodObject<{
                tag: z.ZodEnum<{
                    main: "main";
                    a: "a";
                    summary: "summary";
                    other: "other";
                    body: "body";
                    label: "label";
                    dialog: "dialog";
                    span: "span";
                    article: "article";
                    aside: "aside";
                    button: "button";
                    details: "details";
                    div: "div";
                    footer: "footer";
                    form: "form";
                    h1: "h1";
                    h2: "h2";
                    h3: "h3";
                    header: "header";
                    img: "img";
                    li: "li";
                    nav: "nav";
                    ol: "ol";
                    p: "p";
                    section: "section";
                    table: "table";
                    td: "td";
                    ul: "ul";
                }>;
                role: z.ZodOptional<z.ZodEnum<{
                    link: "link";
                    status: "status";
                    list: "list";
                    main: "main";
                    dialog: "dialog";
                    button: "button";
                    menu: "menu";
                    switch: "switch";
                    menuitem: "menuitem";
                    checkbox: "checkbox";
                    heading: "heading";
                    listitem: "listitem";
                    navigation: "navigation";
                    region: "region";
                    tab: "tab";
                    tablist: "tablist";
                    tabpanel: "tabpanel";
                }>>;
                expanded: z.ZodOptional<z.ZodBoolean>;
                pressed: z.ZodOptional<z.ZodEnum<{
                    true: "true";
                    false: "false";
                    mixed: "mixed";
                }>>;
                selected: z.ZodOptional<z.ZodBoolean>;
                position: z.ZodEnum<{
                    fixed: "fixed";
                    static: "static";
                    relative: "relative";
                    absolute: "absolute";
                    sticky: "sticky";
                }>;
                width: z.ZodNumber;
                height: z.ZodNumber;
                scrollLeft: z.ZodOptional<z.ZodNumber>;
                scrollTop: z.ZodOptional<z.ZodNumber>;
            }, z.core.$strict>>>;
            resources: z.ZodOptional<z.ZodNumber>;
            errorsSinceMount: z.ZodOptional<z.ZodNumber>;
            status: z.ZodDiscriminatedUnion<[z.ZodObject<{
                kind: z.ZodLiteral<"captured">;
                jpegBase64: z.ZodString;
                width: z.ZodNumber;
                height: z.ZodNumber;
            }, z.core.$strict>, z.ZodObject<{
                kind: z.ZodLiteral<"unavailable">;
                reason: z.ZodEnum<{
                    unsupported: "unsupported";
                    interrupted: "interrupted";
                    "snapshot-limit": "snapshot-limit";
                    "render-failed": "render-failed";
                    "image-too-large": "image-too-large";
                    "storage-unavailable": "storage-unavailable";
                }>;
            }, z.core.$strict>], "kind">;
        }, z.core.$strict>>;
        context: z.ZodOptional<z.ZodObject<{
            schemaVersion: z.ZodLiteral<1>;
            id: z.ZodUUID;
            capturedAt: z.ZodISODateTime;
            screen: z.ZodUnion<readonly [z.ZodString, z.ZodString]>;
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
                    data: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>, z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>, z.ZodArray<z.ZodUnion<readonly [z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>, z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>]>>]>>>;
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
                    data: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>, z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>, z.ZodArray<z.ZodUnion<readonly [z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>, z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>]>>]>>>;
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
                    data: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>, z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>, z.ZodArray<z.ZodUnion<readonly [z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>, z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>]>>]>>>;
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
                    data: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>, z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>, z.ZodArray<z.ZodUnion<readonly [z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>, z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>]>>]>>>;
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
                    data: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>, z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>, z.ZodArray<z.ZodUnion<readonly [z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>, z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>]>>]>>>;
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
                    data: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>, z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>, z.ZodArray<z.ZodUnion<readonly [z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>, z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>]>>]>>>;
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
                    data: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>, z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>, z.ZodArray<z.ZodUnion<readonly [z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>, z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>]>>]>>>;
                    reason: z.ZodOptional<z.ZodString>;
                }, z.core.$strict>;
            }, z.core.$strict>;
            frames: z.ZodArray<z.ZodObject<{
                capturedAt: z.ZodISODateTime;
                state: z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>, z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>, z.ZodArray<z.ZodUnion<readonly [z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>, z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>]>>]>>;
                jpegBase64: z.ZodOptional<z.ZodString>;
                reason: z.ZodOptional<z.ZodString>;
            }, z.core.$strict>>;
        }, z.core.$strict>>;
    }, z.core.$strict>>;
}, z.core.$strict>;
export type WebQaBatch = z.infer<typeof WebQaBatchV2>;
export declare function parseWebQaBatchV2(value: unknown): z.ZodSafeParseResult<{
    batchId: string;
    buildAndDeploy: boolean;
    makeFeatureFlag: boolean;
    comments: {
        text: string;
        path: string;
        scope: "view" | "element" | "page";
        x: number;
        y: number;
        viewportWidth: number;
        viewportHeight: number;
        scrollX?: number | undefined;
        scrollY?: number | undefined;
        anchor?: string | undefined;
        photo?: {
            jpegBase64: string;
            width: number;
            height: number;
        } | undefined;
        evidence?: {
            schemaVersion: 1;
            capturedAt: string;
            input: "page" | "left-click" | "right-click" | "keyboard";
            browser: {
                family: "Unknown" | "Chromium" | "Chrome" | "Edge" | "Firefox" | "Safari" | "Opera" | "Samsung Internet";
                versionSource: "user-agent";
                version: string;
            } | {
                family: "Unknown" | "Chromium" | "Chrome" | "Edge" | "Firefox" | "Safari" | "Opera" | "Samsung Internet";
                versionSource: "unavailable";
            };
            os: "iOS" | "Unknown" | "Android" | "macOS" | "Windows" | "ChromeOS" | "Linux";
            theme: "dark" | "light";
            status: {
                kind: "captured";
                jpegBase64: string;
                width: number;
                height: number;
            } | {
                kind: "unavailable";
                reason: "unsupported" | "interrupted" | "snapshot-limit" | "render-failed" | "image-too-large" | "storage-unavailable";
            };
            dpr?: number | undefined;
            elements?: {
                tag: "main" | "a" | "summary" | "other" | "body" | "label" | "dialog" | "span" | "article" | "aside" | "button" | "details" | "div" | "footer" | "form" | "h1" | "h2" | "h3" | "header" | "img" | "li" | "nav" | "ol" | "p" | "section" | "table" | "td" | "ul";
                position: "fixed" | "static" | "relative" | "absolute" | "sticky";
                width: number;
                height: number;
                role?: "link" | "status" | "list" | "main" | "dialog" | "button" | "menu" | "switch" | "menuitem" | "checkbox" | "heading" | "listitem" | "navigation" | "region" | "tab" | "tablist" | "tabpanel" | undefined;
                expanded?: boolean | undefined;
                pressed?: "true" | "false" | "mixed" | undefined;
                selected?: boolean | undefined;
                scrollLeft?: number | undefined;
                scrollTop?: number | undefined;
            }[] | undefined;
            resources?: number | undefined;
            errorsSinceMount?: number | undefined;
        } | undefined;
        context?: {
            schemaVersion: 1;
            id: string;
            capturedAt: string;
            screen: string;
            sections: {
                target: {
                    status: "partial" | "unavailable" | "disabled" | "unsupported" | "captured" | "notApplicable";
                    data?: Record<string, string | number | boolean | Record<string, string | number | boolean | null> | (string | number | boolean | Record<string, string | number | boolean | null> | null)[] | null> | undefined;
                    reason?: string | undefined;
                };
                configuration: {
                    status: "partial" | "unavailable" | "disabled" | "unsupported" | "captured" | "notApplicable";
                    data?: Record<string, string | number | boolean | Record<string, string | number | boolean | null> | (string | number | boolean | Record<string, string | number | boolean | null> | null)[] | null> | undefined;
                    reason?: string | undefined;
                };
                state: {
                    status: "partial" | "unavailable" | "disabled" | "unsupported" | "captured" | "notApplicable";
                    data?: Record<string, string | number | boolean | Record<string, string | number | boolean | null> | (string | number | boolean | Record<string, string | number | boolean | null> | null)[] | null> | undefined;
                    reason?: string | undefined;
                };
                timeline: {
                    status: "partial" | "unavailable" | "disabled" | "unsupported" | "captured" | "notApplicable";
                    data?: Record<string, string | number | boolean | Record<string, string | number | boolean | null> | (string | number | boolean | Record<string, string | number | boolean | null> | null)[] | null> | undefined;
                    reason?: string | undefined;
                };
                diagnostics: {
                    status: "partial" | "unavailable" | "disabled" | "unsupported" | "captured" | "notApplicable";
                    data?: Record<string, string | number | boolean | Record<string, string | number | boolean | null> | (string | number | boolean | Record<string, string | number | boolean | null> | null)[] | null> | undefined;
                    reason?: string | undefined;
                };
                device: {
                    status: "partial" | "unavailable" | "disabled" | "unsupported" | "captured" | "notApplicable";
                    data?: Record<string, string | number | boolean | Record<string, string | number | boolean | null> | (string | number | boolean | Record<string, string | number | boolean | null> | null)[] | null> | undefined;
                    reason?: string | undefined;
                };
                screenshot: {
                    status: "partial" | "unavailable" | "disabled" | "unsupported" | "captured" | "notApplicable";
                    data?: Record<string, string | number | boolean | Record<string, string | number | boolean | null> | (string | number | boolean | Record<string, string | number | boolean | null> | null)[] | null> | undefined;
                    reason?: string | undefined;
                };
            };
            frames: {
                capturedAt: string;
                state: Record<string, string | number | boolean | Record<string, string | number | boolean | null> | (string | number | boolean | Record<string, string | number | boolean | null> | null)[] | null>;
                jpegBase64?: string | undefined;
                reason?: string | undefined;
            }[];
        } | undefined;
    }[];
    notes?: string | undefined;
}>;
export declare const WebQaReceipt: z.ZodObject<{
    batchId: z.ZodUUID;
    factory: z.ZodEnum<{
        queued: "queued";
        retry: "retry";
        "not-requested": "not-requested";
    }>;
}, z.core.$strict>;
export type WebQaReceipt = z.infer<typeof WebQaReceipt>;
/**
 * Validate an untrusted request body. The schema checks shape only: the site's route must still
 * authenticate the caller, authorize QA for that account, and decide whether each `path` is a page
 * this account may comment on. Resubmitting a `batchId` is a retry and must not create a second
 * batch or a second build request.
 */
export declare function parseWebQaBatch(value: unknown): z.ZodSafeParseResult<{
    batchId: string;
    comments: {
        text: string;
        path: string;
        scope: "view" | "element" | "page";
        x: number;
        y: number;
        viewportWidth: number;
        viewportHeight: number;
        scrollX?: number | undefined;
        scrollY?: number | undefined;
        anchor?: string | undefined;
        photo?: {
            jpegBase64: string;
            width: number;
            height: number;
        } | undefined;
        evidence?: {
            schemaVersion: 1;
            capturedAt: string;
            input: "page" | "left-click" | "right-click" | "keyboard";
            browser: {
                family: "Unknown" | "Chromium" | "Chrome" | "Edge" | "Firefox" | "Safari" | "Opera" | "Samsung Internet";
                versionSource: "user-agent";
                version: string;
            } | {
                family: "Unknown" | "Chromium" | "Chrome" | "Edge" | "Firefox" | "Safari" | "Opera" | "Samsung Internet";
                versionSource: "unavailable";
            };
            os: "iOS" | "Unknown" | "Android" | "macOS" | "Windows" | "ChromeOS" | "Linux";
            theme: "dark" | "light";
            status: {
                kind: "captured";
                jpegBase64: string;
                width: number;
                height: number;
            } | {
                kind: "unavailable";
                reason: "unsupported" | "interrupted" | "snapshot-limit" | "render-failed" | "image-too-large" | "storage-unavailable";
            };
            dpr?: number | undefined;
            elements?: {
                tag: "main" | "a" | "summary" | "other" | "body" | "label" | "dialog" | "span" | "article" | "aside" | "button" | "details" | "div" | "footer" | "form" | "h1" | "h2" | "h3" | "header" | "img" | "li" | "nav" | "ol" | "p" | "section" | "table" | "td" | "ul";
                position: "fixed" | "static" | "relative" | "absolute" | "sticky";
                width: number;
                height: number;
                role?: "link" | "status" | "list" | "main" | "dialog" | "button" | "menu" | "switch" | "menuitem" | "checkbox" | "heading" | "listitem" | "navigation" | "region" | "tab" | "tablist" | "tabpanel" | undefined;
                expanded?: boolean | undefined;
                pressed?: "true" | "false" | "mixed" | undefined;
                selected?: boolean | undefined;
                scrollLeft?: number | undefined;
                scrollTop?: number | undefined;
            }[] | undefined;
            resources?: number | undefined;
            errorsSinceMount?: number | undefined;
        } | undefined;
    }[];
    buildAndDeploy: boolean;
    makeFeatureFlag: boolean;
    notes?: string | undefined;
}>;
export declare function parseWebQaReceipt(value: unknown): z.ZodSafeParseResult<{
    batchId: string;
    factory: "queued" | "retry" | "not-requested";
}>;
