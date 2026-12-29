import { describe, expect, it } from "vitest";

import {
  createHqSearchIndex,
  loadHqSearchIndex,
  searchHq,
  searchExcerpt,
  searchSnippet,
  type HqSearchDocument,
} from "../src/hq-search/index.js";
import {
  createHqSearchPayload,
  HQ_SEARCH_PRIVATE_CACHE_CONTROL,
  hqSearchResponseHeaders,
  markdownSearchDocument,
  pageSearchDocuments,
  plainText,
} from "../src/hq-search/build.js";
import { pdfSearchDocument } from "../src/hq-search/pdf.js";

const documents: HqSearchDocument[] = [
  markdownSearchDocument({
    id: "markdown:ops/legal/README.md",
    title: "Legal center",
    href: "/hq/ops/legal",
    path: "ops/legal/README.md",
    source: "# Legal center\n\nDarwin's Employer Identification Number (EIN) is recorded here.",
  }),
  markdownSearchDocument({
    id: "markdown:product/roadmap/launch.md",
    title: "Launch worklog",
    href: "/hq/product/roadmap/launch",
    path: "product/roadmap/launch.md",
    source: "# Launch worklog\n\nHistorical discussion of the marketing launch plan.",
  }),
  markdownSearchDocument({
    id: "markdown:marketing/README.md",
    title: "Marketing launch plan",
    href: "/hq/marketing",
    path: "marketing/README.md",
    source: "# Marketing launch plan\n\nThe current launch plan for Evo.",
  }),
];

describe("HQ search documents", () => {
  it("turns Markdown into searchable plain text, headings, metadata, and aliases", () => {
    const document = markdownSearchDocument({
      id: "q4",
      title: "Goals",
      href: "/hq/goals",
      path: "strategy/goals/README.md",
      source: "# Q4 goals\n\n[Ship it](https://example.com) with **care**.",
      metadata: { status: "active" },
    });

    expect(document.headings).toBe("Q4 goals");
    expect(document.text).toBe("Q4 goals Ship it with care.");
    expect(document.metadata).toBe("status active");
    expect(document.aliases).toContain("fourth quarter");
    expect(plainText("<!-- hidden --> **Visible**")).toBe("Visible");
  });

  it("serializes and reloads an equivalent browser index", async () => {
    const payload = createHqSearchPayload(documents);
    const index = await loadHqSearchIndex(payload);

    expect(payload).toMatchObject({
      version: 1,
      documentCount: 3,
      pdfCount: 0,
      pdfTextDocumentCount: 0,
    });
    expect(index.documentCount).toBe(3);
    expect(searchHq(index, "Darwin EIN number")[0]?.href).toBe("/hq/ops/legal");
  });

  it("keeps full-text matches while storing only a bounded build-time excerpt", async () => {
    const deepTerm = "deepcoverageanchor";
    const document = markdownSearchDocument({
      id: "deep",
      title: "Deep content",
      href: "/hq/deep",
      path: "docs/deep.md",
      source: `${"opening context ".repeat(40)}${deepTerm} final evidence`,
    });
    const payload = createHqSearchPayload([document]);
    const stored = Object.values(payload.index.storedFields)[0] as Record<string, unknown>;

    expect(stored).toMatchObject({ excerpt: document.excerpt });
    expect(stored).not.toHaveProperty("text");
    expect(document.excerpt!).toHaveLength(191);
    expect(document.excerpt).not.toContain(deepTerm);

    const [result] = searchHq(await loadHqSearchIndex(payload), deepTerm);
    expect(result?.href).toBe("/hq/deep");
    expect(result?.snippet).toBe(document.excerpt);
    expect(result).not.toHaveProperty("text");
  });

  it("normalizes and bounds caller-supplied excerpts at the index boundary", async () => {
    const suppliedExcerpt = `  ${"caller supplied preview   ".repeat(30)}tail  `;
    const document: HqSearchDocument = {
      id: "custom-excerpt",
      title: "Custom excerpt",
      href: "/hq/custom-excerpt",
      path: "docs/custom-excerpt.md",
      kind: "markdown",
      headings: "",
      metadata: "",
      aliases: "",
      text: "customexcerptanchor remains fully searchable",
      excerpt: suppliedExcerpt,
    };

    const payload = createHqSearchPayload([document]);
    const stored = Object.values(payload.index.storedFields)[0] as Record<string, unknown>;
    const expectedExcerpt = searchExcerpt(suppliedExcerpt);

    expect(stored.excerpt).toBe(expectedExcerpt);
    expect(expectedExcerpt).toHaveLength(191);
    expect(expectedExcerpt).not.toContain("   ");
    expect(expectedExcerpt).not.toContain("tail");

    const [result] = searchHq(await loadHqSearchIndex(payload), "customexcerptanchor");
    expect(result?.snippet).toBe(expectedExcerpt);
  });

  it("materially reduces representative serialized payloads without raw-text result fields", () => {
    const representative = Array.from({ length: 3 }, (_, document) =>
      markdownSearchDocument({
        id: `representative-${document}`,
        title: `Representative document ${document}`,
        href: `/hq/docs/${document}`,
        path: `docs/representative-${document}.md`,
        source: Array.from(
          { length: 120 },
          (_, section) =>
            `Section ${document}-${section} records the representative operational decision, dependency, acceptance evidence, and follow-up owner for this repository-backed HQ document.`,
        ).join("\n\n"),
      }),
    );
    const payload = createHqSearchPayload(representative);
    const legacy = structuredClone(payload);
    const ids = legacy.index.documentIds as Record<string, string>;
    const stored = legacy.index.storedFields as Record<string, Record<string, unknown>>;
    const byId = new Map(representative.map((document) => [document.id, document]));
    for (const [internalId, fields] of Object.entries(stored)) {
      fields.text = byId.get(ids[internalId]!)!.text;
      delete fields.excerpt;
    }

    const payloadBytes = Buffer.byteLength(JSON.stringify(payload));
    const legacyBytes = Buffer.byteLength(JSON.stringify(legacy));
    expect({ payloadBytes, legacyBytes }).toEqual({ payloadBytes: 6309, legacyBytes: 61548 });
    expect(payloadBytes).toBeLessThan(legacyBytes * 0.2);
  });

  it("loads earlier version-1 payloads whose result field was raw text", async () => {
    const document = markdownSearchDocument({
      id: "legacy",
      title: "Legacy payload",
      href: "/hq/legacy",
      path: "docs/legacy.md",
      source: `${"opening context ".repeat(40)}legacyanchor final evidence`,
    });
    const payload = structuredClone(createHqSearchPayload([document]));
    const stored = Object.values(payload.index.storedFields)[0] as Record<string, unknown>;
    stored.text = document.text;
    delete stored.excerpt;

    const [result] = searchHq(await loadHqSearchIndex(payload), "legacyanchor");
    expect(result?.snippet).toContain("legacyanchor");
  });

  it("prefers canonical READMEs to matching roadmap history", () => {
    const index = createHqSearchIndex(documents);
    expect(searchHq(index, "marketing launch plan")[0]?.href).toBe("/hq/marketing");
  });

  it("supports a project ranking callback without changing the shared index", () => {
    const index = createHqSearchIndex(documents);
    const [result] = searchHq(index, "marketing launch plan", {
      sourceWeight: (candidate) => (candidate.path.includes("roadmap") ? 10 : 1),
    });
    expect(result?.href).toBe("/hq/product/roadmap/launch");
  });

  it.each([false, true])("prefers a complete roadmap ID to numeric tokens and body mentions (reload=%s)", async (reload) => {
    const id = "LK-26-08-28-13.52.42";
    const path = `hq/product/roadmap/${id}-add-shared-hq-search.md`;
    const catalog = [
      markdownSearchDocument({
        id: `markdown:${path}`, title: "Add shared HQ search", href: "/roadmap", path,
        source: "A historical plan to add shared HQ search. ".repeat(40), metadata: { id },
      }),
      markdownSearchDocument({
        id: "inbox", title: "LK 26 08 28 13 52", href: "/inbox", path: "hq/team/alexoedelman.md",
        source: "Q4 report: 42.02% and 42.96%.",
      }),
      markdownSearchDocument({
        id: "mention", title: "Status", href: "/status", path: "hq/team/README.md",
        source: `Discussion of ${id}. `.repeat(20),
      }),
    ];
    const index = reload ? await loadHqSearchIndex(createHqSearchPayload(catalog)) : createHqSearchIndex(catalog);
    const weighted = searchHq(index, id, { sourceWeight: (result) => result.path.includes("roadmap/") ? 0.35 : 1 });
    expect(weighted[0]?.path).not.toBe(path); // The fixture reproduces ordinary token scoring.
    expect(searchHq(index, `  ${id.toLowerCase()}  `, 1).map((result) => result.path)).toEqual([path]);
  });

  it.each(["MO-055", "MO-26-07-29-045", "MO-2026-08-01-15.26.34"])("recognizes the complete legacy roadmap ID %s", (id) => {
    const path = `product/roadmap/${id}-fix-search.md`;
    const index = createHqSearchIndex([
      markdownSearchDocument({ id: "target", title: "Fix search", href: "/target", path, source: "Historical record. ".repeat(100) }),
      markdownSearchDocument({ id: "other", title: "Status", href: "/other", path: "team/README.md", source: id.repeat(20) }),
    ]);
    expect(searchHq(index, id)[0]?.path).toBe(path);
  });

  it.each(["Plan 42.02", "product/roadmap/plan-42.02.md", "plan-42.02.md", "plan-42.02"])("prefers exact title/path identity %s", (query) => {
    const index = createHqSearchIndex([
      markdownSearchDocument({ id: "target", title: "Plan 42.02", href: "/target", path: "product/roadmap/plan-42.02.md", source: "Historical record. ".repeat(100) }),
      markdownSearchDocument({ id: "other", title: "Status", href: "/other", path: "team/README.md", source: `${query} `.repeat(20) }),
    ]);
    expect(searchHq(index, query)[0]?.href).toBe("/target");
  });

  it.each(["LK-26-08-28-13.52", "LK-26-08-28-13.52.4", "MO-055"])("does not promote a partial filename ID for %s", (query) => {
    const id = query === "MO-055" ? "MO-0550" : "LK-26-08-28-13.52.42";
    const index = createHqSearchIndex([
      markdownSearchDocument({ id: "partial", title: "Old task", href: "/partial", path: `product/roadmap/${id}-old-task.md`, source: "Historical record. ".repeat(100) }),
      markdownSearchDocument({ id: "other", title: "Status", href: "/other", path: "team/README.md", source: `${query} `.repeat(20) }),
    ]);
    const ordinary = searchHq(index, query, { sourceWeight: (result) => result.path.includes("roadmap/") ? 0.35 : 1 });
    expect(searchHq(index, query).map((result) => result.id)).toEqual(ordinary.map((result) => result.id));
    expect(searchHq(index, query)[0]?.href).toBe("/other");
  });

  it("matches the original exact title while retaining EIN token normalization", () => {
    const title = "Add EIN number lookup";
    const index = createHqSearchIndex([
      markdownSearchDocument({ id: "target", title, href: "/target", path: "product/roadmap/ein-lookup.md", source: "Historical record. ".repeat(100) }),
      markdownSearchDocument({ id: "other", title: "Tax status", href: "/other", path: "team/README.md", source: "Add EIN lookup. ".repeat(20) }),
    ]);
    expect(searchHq(index, title)[0]?.href).toBe("/target");
    expect(searchHq(index, "Add EIN lookup")[0]?.href).toBe("/other");
  });

  it("builds honest snippets for text and filename-only PDFs", () => {
    expect(searchExcerpt("longword".repeat(100))).toHaveLength(191);
    expect(searchSnippet("", [])).toMatch(/no extractable text/i);
    expect(searchSnippet("A ".repeat(150) + "needle " + "B ".repeat(150), ["needle"])).toContain(
      "needle",
    );
  });

  it("publishes only private browser-cache headers", () => {
    expect(HQ_SEARCH_PRIVATE_CACHE_CONTROL).toBe("private, max-age=31536000, immutable");
    expect(hqSearchResponseHeaders()).toEqual({
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": HQ_SEARCH_PRIVATE_CACHE_CONTROL,
      "X-Content-Type-Options": "nosniff",
    });
  });

  it("keeps an unreadable PDF searchable by filename without attempting OCR", async () => {
    const failures: unknown[] = [];
    const document = await pdfSearchDocument({
      id: "pdf:scan.pdf",
      title: "Board scan",
      href: "/hq/assets/scan.pdf",
      path: "assets/scan.pdf",
      data: new Uint8Array([1, 2, 3]),
      onExtractionError: (error) => failures.push(error),
    });

    expect(failures).toHaveLength(1);
    expect(document).toMatchObject({ kind: "pdf", text: "", title: "Board scan" });
  });
});

describe("HQ destinations", () => {
  const pages = pageSearchDocuments([{
    title: "Automated QA", href: "/hq/testing", aliases: "nightly ad hoc testing dashboard",
    summary: "Explore mobile builds.",
    sections: [{ title: "App overview", anchor: "mobile-overview" }],
  }]);

  it("ranks navigation before the limit and preserves exact file queries", async () => {
    const records = Array.from({ length: 15 }, (_, i) => markdownSearchDocument({
      id: String(i), href: "/hq/doc/" + i, path: i + "/README.md",
      title: "Testing notes " + i, source: "Nightly ad hoc testing dashboard",
    }));
    const payload = createHqSearchPayload([...records, ...pages]);
    const index = await loadHqSearchIndex(JSON.parse(JSON.stringify(payload)));
    expect(searchHq(index, "nightly ad hoc testing dashboard", 1)[0]?.href).toBe("/hq/testing");
    expect(searchHq(index, "Testing notes 1", 1)[0]?.href).toBe("/hq/doc/1");
    expect(searchHq(index, "app overview")[0]).toMatchObject({
      href: "/hq/testing#mobile-overview", kind: "section", path: "Automated QA",
    });
    expect(searchHq(index, "Automated QA")[0]?.kind).toBe("page");
  });

  it("collapses duplicate links while keeping the section and file-only matches", () => {
    const index = createHqSearchIndex([...pages, markdownSearchDocument({
      id: "file", href: "/hq/testing/", title: "Automated QA", path: "testing.md", source: "Regression",
    })]);
    expect(searchHq(index, "Automated QA").map(r => r.kind)).toEqual(["page", "section"]);
    expect(searchHq(index, "regression")[0]?.href).toBe("/hq/testing/");
  });

  it("retains aliases on duplicate destinations and distinguishes query values", () => {
    const index = createHqSearchIndex(pageSearchDocuments([
      { href: "/hq/logs?dir=/a/", title: "Logs", aliases: "historical" },
      { href: "/hq/logs?dir=/a/", title: "Logs", aliases: "archive" },
      { href: "/hq/logs?dir=/a", title: "Logs" },
    ]));
    expect(searchHq(index, "logs").map(r => r.href).sort()).toEqual(["/hq/logs?dir=/a", "/hq/logs?dir=/a/"]);
    for (const term of ["historical", "archive"]) {
      expect(searchHq(index, term)[0]?.href).toBe("/hq/logs?dir=/a/");
    }
  });

  it.each(["//hq.invalid/hq", "//outside.example/hq", "/hq/../admin", "/hq#old", "/hq-other"])("rejects %s", href => {
    expect(() => pageSearchDocuments([{ href, title: "Invalid" }])).toThrow();
  });
});
