import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";
import { renderFirestoreRules } from "../src/hq/rules.js";
import { addWaitlistRules, mergeDependencies, scaffoldWeb } from "../src/web/scaffold.js";
import {
  findWebRoot,
  importPath,
  readFirebaseFacts,
  surveyWeb,
  waitlistSchemaLocation,
} from "../src/web/survey.js";
import type { FirebaseFacts } from "../src/web/templates.js";

const roots: string[] = [];
const execFileAsync = promisify(execFile);

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

const FIREBASE: FirebaseFacts = {
  projectId: "dh-acme",
  apiKey: "AIza-test",
  authDomain: "dh-acme.firebaseapp.com",
  storageBucket: "dh-acme.firebasestorage.app",
  messagingSenderId: "12345",
  appId: "1:12345:web:abc",
  workloadIdentity: { poolId: "vercel", providerId: "vercel-oidc", serviceAccount: "vercel-hq@dh-acme.iam.gserviceaccount.com" },
};

async function write(root: string, rel: string, content: string): Promise<void> {
  const path = join(root, rel);
  await mkdir(join(path, ".."), { recursive: true });
  await writeFile(path, content, "utf8");
}

/** A repository shaped like Evo: a live web app, a shared package, rules, no auth. */
async function establishedProject(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "morpheus-web-"));
  roots.push(root);
  await write(root, "morpheus.json", JSON.stringify({ name: "acme", displayName: "Acme", kind: "company" }));
  await write(
    root,
    "apps/web/package.json",
    JSON.stringify({
      name: "@acme/web",
      scripts: { test: "node --test app/*.test.mjs" },
      dependencies: { next: "16.2.9", react: "19.2.4" },
    }),
  );
  await write(root, "apps/web/tsconfig.json", JSON.stringify({ compilerOptions: { paths: { "@/*": ["./*"] } } }));
  await write(root, "apps/web/app/page.tsx", "export default function Home() { return null; }\n");
  await write(
    root,
    "packages/shared/package.json",
    JSON.stringify({ name: "@acme/shared", exports: { "./analytics": "./schema/analytics.ts" } }),
  );
  await write(root, "firebase.json", JSON.stringify({ firestore: { rules: "infra/firebase/firestore.rules" } }));
  await write(root, "infra/firebase/firestore.rules", renderFirestoreRules());
  return root;
}

const options = (root: string, survey: Awaited<ReturnType<typeof surveyWeb>>) => ({
  root,
  survey,
  name: "Acme",
  description: "Acme does a thing.",
  scope: "@acme",
  firebase: FIREBASE,
  waitlist: true,
  hq: true,
});

describe("established web layouts", () => {
  it("surveys and extends a legacy web/ app without creating a second site", async () => {
    const root = await establishedProject();
    await rename(join(root, "apps/web"), join(root, "web"));
    await write(root, "web/app/hq/page.tsx", "existing private dashboard");
    await write(root, "web/proxy.ts", "existing route gate");
    const survey = await surveyWeb(root);
    expect(survey).toMatchObject({
      webRoot: "web", webAppExists: true, hasHqRoute: true,
      hasRouteGate: true, alias: "@/", testRunner: "node",
    });
    const result = await scaffoldWeb(options(root, survey));
    expect(result.written).toContain("web/app/api/waitlist/route.ts");
    expect(result.skipped).toContain("web/app/hq/page.tsx");
    expect(await readFile(join(root, "web/app/hq/page.tsx"), "utf8")).toBe("existing private dashboard");
    await expect(readFile(join(root, "apps/web/package.json"), "utf8")).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("keeps canonical and root-level app precedence", async () => {
    const root = await establishedProject();
    await write(root, "web/package.json", JSON.stringify({ dependencies: { next: "16.2.9" } }));
    await write(root, "web/app/page.tsx", "legacy app");
    await write(root, "package.json", JSON.stringify({ dependencies: { next: "16.2.9" } }));
    await write(root, "app/page.tsx", "root app");
    expect(await findWebRoot(root)).toEqual({ webRoot: "apps/web", exists: true });
    await rm(join(root, "apps/web"), { recursive: true });
    expect(await findWebRoot(root)).toEqual({ webRoot: ".", exists: true });
  });

  it.each(["missing-package", "malformed-package", "not-next", "missing-app"])(
    "does not select an unrelated web/ directory: %s", async (shape) => {
      const root = await mkdtemp(join(tmpdir(), "morpheus-web-"));
      roots.push(root);
      if (shape !== "missing-app") await write(root, "web/app/page.tsx", "placeholder");
      if (shape !== "missing-package") await write(root, "web/package.json",
        shape === "malformed-package" ? "{" : JSON.stringify({ dependencies: shape === "not-next" ? {} : { next: "16.2.9" } }));
      expect(await findWebRoot(root)).toEqual({ webRoot: "apps/web", exists: false });
    },
  );
});

describe("import specifiers", () => {
  it("uses the alias when the app's tsconfig declares one", () => {
    expect(importPath({ alias: "@/" }, "app/api/waitlist/route.ts", "lib/waitlist/record")).toBe(
      "@/lib/waitlist/record",
    );
  });

  it("falls back to a correct relative path when it does not", () => {
    // Guessing `@/` where it is not configured produces files that do not
    // compile, which is the one failure a scaffold must not ship.
    expect(importPath({ alias: null }, "app/api/waitlist/route.ts", "lib/waitlist/record")).toBe(
      "../../../lib/waitlist/record",
    );
    expect(importPath({ alias: null }, "lib/waitlist/store.ts", "lib/firebase/admin")).toBe(
      "../firebase/admin",
    );
    expect(importPath({ alias: null }, "proxy.ts", "lib/auth/roles")).toBe("./lib/auth/roles");
  });
});

describe("waitlist schema placement", () => {
  it("goes in the shared package when there is one", async () => {
    const root = await establishedProject();
    const survey = await surveyWeb(root);
    const location = waitlistSchemaLocation(survey);
    expect(location.path).toBe("packages/shared/schema/waitlist.ts");
    expect(location.specifier("lib/waitlist/record.ts")).toBe("@acme/shared/schema/waitlist");
  });

  it("goes in the app when there is not", async () => {
    const root = await mkdtemp(join(tmpdir(), "morpheus-web-"));
    roots.push(root);
    const survey = await surveyWeb(root);
    const location = waitlistSchemaLocation(survey);
    expect(location.path).toBe("apps/web/lib/waitlist/schema.ts");
  });
});

describe("scaffoldWeb", () => {
  it("adds the missing half to an established app without touching what is there", async () => {
    const root = await establishedProject();
    await write(root, "apps/web/eslint.config.mjs", "export default [];\n");
    const before = await readFile(join(root, "apps/web/app/page.tsx"), "utf8");
    const survey = await surveyWeb(root);

    const result = await scaffoldWeb(options(root, survey));

    expect(result.written).toContain("apps/web/app/api/waitlist/route.ts");
    expect(result.written).toContain("apps/web/app/sign-in/page.tsx");
    expect(result.written).toContain("apps/web/app/hq/page.tsx");
    expect(result.written).toContain("apps/web/app/hq/HqSearch.tsx");
    expect(result.written).toContain("apps/web/app/hq/search-index/route.ts");
    expect(result.written).toContain("apps/web/lib/hq/search.ts");
    expect(result.written).toContain("apps/web/scripts/hq-build-contract.mjs");
    expect(result.written).toContain("apps/web/scripts/check-hq-build.mjs");
    expect(result.written).toContain("apps/web/proxy.ts");
    expect(result.written).toContain("packages/shared/schema/waitlist.ts");
    // The live home page is the thing a project most needs kept.
    expect(result.written).not.toContain("apps/web/app/page.tsx");
    expect(await readFile(join(root, "apps/web/app/page.tsx"), "utf8")).toBe(before);
    expect(result.notes.some((note) => note.includes("home page was left alone"))).toBe(true);

    const layout = await readFile(join(root, "apps/web/app/hq/layout.tsx"), "utf8");
    expect(layout).toContain("<HqSearch");
    expect(layout).toContain("VERCEL_GIT_COMMIT_SHA");
    expect(layout).toContain('from "morpheus-kit/section-links/react"');
    expect(layout).toContain("<SectionLinks />");
    expect(layout).toContain("Shared HQ chrome is static");
    expect(layout).not.toContain("currentUser");
    expect(layout).not.toContain("cookies(");

    const hqPage = await readFile(join(root, "apps/web/app/hq/page.tsx"), "utf8");
    expect(hqPage).toContain("<TwinSetup />");
    const setup = await readFile(join(root, "apps/web/app/hq/TwinSetup.tsx"), "utf8");
    expect(setup).toContain("navigator.clipboard.writeText(handoff)");
    expect(setup).toContain("field.current?.select()");
    const eligibility = await readFile(join(root, "apps/web/app/api/hq/twin-setup/route.ts"), "utf8");
    expect(eligibility).toContain('user.role !== "admin"');
    expect(eligibility).toContain('roleForEmail(user.email ?? undefined) !== "admin"');
    expect(eligibility).toContain('private, no-store');
    expect(hqPage).toContain('export const dynamic = "force-static"');
    expect(hqPage).not.toContain("currentUser");

    const route = await readFile(join(root, "apps/web/app/hq/search-index/route.ts"), "utf8");
    expect(route).toContain("hqSearchResponseHeaders");
    expect(route).toContain('export const dynamic = "force-static"');

    const manifest = JSON.parse(
      await readFile(join(root, "apps/web/package.json"), "utf8"),
    ) as { dependencies: Record<string, string>; scripts: Record<string, string> };
    expect(manifest.dependencies["morpheus-kit"]).toBe("github:cpheinrich/morpheus#main");
    expect(manifest.scripts.postbuild).toBeUndefined();
    expect(manifest.scripts.lint).toBeUndefined();
    expect(await readFile(join(root, "apps/web/eslint.config.mjs"), "utf8")).toBe("export default [];\n");
    await expect(readFile(join(root, "apps/web/.oxlintrc.json"), "utf8")).rejects.toMatchObject({ code: "ENOENT" });
    expect(result.notes.some((note) => note.includes("After classifying its existing HQ routes"))).toBe(true);
  });

  it("generates an Oxlint configuration that checks a new Next.js app", async () => {
    const root = await mkdtemp(join(tmpdir(), "morpheus-web-"));
    roots.push(root);
    await scaffoldWeb(options(root, await surveyWeb(root)));
    const webRoot = join(root, "apps/web");
    const manifest = JSON.parse(await readFile(join(webRoot, "package.json"), "utf8"));
    expect(manifest.scripts.lint).toBe("oxlint");
    expect(manifest.devDependencies.oxlint).toBeTruthy();

    const require = createRequire(import.meta.url);
    const oxlint = join(dirname(require.resolve("oxlint/package.json")), "bin/oxlint");
    const lint = (...files: string[]) => execFileAsync(process.execPath, [oxlint, "--format", "json", ...files], { cwd: webRoot });
    const result = JSON.parse((await lint()).stdout);
    expect(result.diagnostics).toEqual([]);
    expect(result.number_of_files).toBeGreaterThan(1);

    const badPath = "app/async-client.tsx";
    await write(root, `apps/web/${badPath}`, '"use client";\nexport default async function Client() { return <p>Hi</p>; }\n');
    await expect(lint(badPath)).rejects.toMatchObject({
      code: 1,
      stdout: expect.stringContaining("no-async-client-component"),
    });
  });

  it("generates an executable postbuild contract for new HQ apps", async () => {
    const root = await mkdtemp(join(tmpdir(), "morpheus-web-"));
    roots.push(root);
    await scaffoldWeb(options(root, await surveyWeb(root)));
    const webRoot = join(root, "apps/web");

    const manifest = JSON.parse(await readFile(join(webRoot, "package.json"), "utf8"));
    expect(manifest.scripts.postbuild).toBe("node scripts/check-hq-build.mjs");

    const appPaths = {
      "/hq/page": "app/hq/page.js",
      "/hq/no-access/page": "app/hq/no-access/page.js",
      "/hq/search-index/route": "app/hq/search-index/route.js",
    };
    const prerender = {
      routes: {
        "/hq": { initialRevalidateSeconds: false },
        "/hq/no-access": { initialRevalidateSeconds: false },
        "/hq/search-index": { initialRevalidateSeconds: false },
      },
      dynamicRoutes: {},
    };
    await write(root, "apps/web/.next/server/app-paths-manifest.json", JSON.stringify(appPaths));
    await write(root, "apps/web/.next/prerender-manifest.json", JSON.stringify(prerender));

    await expect(execFileAsync(process.execPath, ["scripts/check-hq-build.mjs"], { cwd: webRoot })).resolves.toMatchObject({
      stdout: expect.stringContaining("verified 3 required static routes"),
    });

    const withIsr = {
      ...prerender,
      routes: {
        ...prerender.routes,
        "/hq/search-index": { initialRevalidateSeconds: 60 },
      },
    };
    await write(root, "apps/web/.next/prerender-manifest.json", JSON.stringify(withIsr));
    await expect(execFileAsync(process.execPath, ["scripts/check-hq-build.mjs"], { cwd: webRoot })).rejects.toThrow(
      /immutable build artifacts, not ISR:[\s\S]*\/hq\/search-index/,
    );
    await write(root, "apps/web/.next/prerender-manifest.json", JSON.stringify(prerender));

    const contractPath = join(webRoot, "scripts/hq-build-contract.mjs");
    const generatedContract = await import(pathToFileURL(contractPath).href) as {
      classifyDynamicHqRoutes: (
        paths: Record<string, string>,
        manifest: Record<string, unknown>,
      ) => string[];
    };
    const catchAllPaths = {
      "/hq/[...slug]/page": "app/hq/[...slug]/page.js",
    };
    const emittedCatchAll = {
      routes: { "/hq/example": { srcRoute: "/hq/[...slug]", initialRevalidateSeconds: false } },
      dynamicRoutes: { "/hq/[...slug]": { fallback: false } },
    };
    expect(generatedContract.classifyDynamicHqRoutes(catchAllPaths, emittedCatchAll)).toEqual([]);
    emittedCatchAll.dynamicRoutes["/hq/[...slug]"].fallback = true;
    expect(generatedContract.classifyDynamicHqRoutes(catchAllPaths, emittedCatchAll)).toEqual([
      "/hq/[...slug]",
    ]);

    const withExtraStatic = {
      ...prerender,
      routes: {
        ...prerender.routes,
        "/hq/extra": { initialRevalidateSeconds: 60 },
      },
    };
    await write(root, "apps/web/.next/prerender-manifest.json", JSON.stringify(withExtraStatic));
    await expect(execFileAsync(process.execPath, ["scripts/check-hq-build.mjs"], { cwd: webRoot })).rejects.toThrow(
      /Static HQ route contract changed[\s\S]*Actual static:[\s\S]*\/hq\/extra/,
    );
    await write(root, "apps/web/.next/prerender-manifest.json", JSON.stringify(prerender));

    const withUndeclaredDynamic = {
      ...appPaths,
      "/hq/live/page": "app/hq/live/page.js",
    };
    const withCatchAllCollision = {
      ...prerender,
      routes: {
        ...prerender.routes,
        "/hq/live": { srcRoute: "/hq/[...slug]" },
      },
    };
    await write(root, "apps/web/.next/server/app-paths-manifest.json", JSON.stringify(withUndeclaredDynamic));
    await write(root, "apps/web/.next/prerender-manifest.json", JSON.stringify(withCatchAllCollision));
    await expect(execFileAsync(process.execPath, ["scripts/check-hq-build.mjs"], { cwd: webRoot })).rejects.toThrow(
      /Actual dynamic: \/hq\/live/,
    );
    await write(root, "apps/web/.next/prerender-manifest.json", JSON.stringify(prerender));

    const contract = await readFile(contractPath, "utf8");
    await writeFile(
      contractPath,
      contract.replace("EXPECTED_DYNAMIC_HQ_ROUTES = [];", 'EXPECTED_DYNAMIC_HQ_ROUTES = ["/hq/live"];'),
      "utf8",
    );
    await write(
      root,
      "apps/web/.next/server/app/hq/live/page.js.nft.json",
      JSON.stringify({ files: ["../../../../../../../node_modules/hq/README.md"] }),
    );
    await expect(execFileAsync(process.execPath, ["scripts/check-hq-build.mjs"], { cwd: webRoot })).resolves.toMatchObject({
      stdout: expect.stringContaining("1 declared dynamic routes"),
    });
    await write(root, "README.md", "# Repository\n");
    await write(root, ".agent/decisions.md", "# Decisions\n");
    await write(root, "docs/runbook.md", "# Runbook\n");
    await write(root, "hq/private.md", "# Private\n");
    const outsideRoot = await mkdtemp(join(tmpdir(), "morpheus-outside-"));
    roots.push(outsideRoot);
    await write(outsideRoot, "outside.md", "# Outside\n");
    await write(
      root,
      "apps/web/.next/server/app/hq/live/page.js.nft.json",
      JSON.stringify({
        files: [
          "../../../../../../../README.md",
          "../../../../../../../.agent/decisions.md",
          "../../../../../../../docs/runbook.md",
          "../../../../../../../hq/private.md",
          "../../../../../../../node_modules/example/README.md",
          join(outsideRoot, "outside.md"),
        ],
      }),
    );
    const dynamicError = await execFileAsync(
      process.execPath,
      ["scripts/check-hq-build.mjs"],
      { cwd: webRoot },
    ).catch((error: Error) => error);
    expect(dynamicError).toBeInstanceOf(Error);
    expect(String(dynamicError)).toMatch(
      /README\.md[\s\S]*\.agent\/decisions\.md[\s\S]*docs\/runbook\.md[\s\S]*hq\/private\.md/,
    );
    expect(String(dynamicError)).not.toContain("node_modules/example/README.md");
    expect(String(dynamicError)).not.toContain(join(outsideRoot, "outside.md"));
  });

  it.each([
    ["HQ is disabled", { hq: false }],
    ["Firebase is unavailable", { firebase: undefined }],
  ])("does not install a dangling HQ postbuild when %s", async (_label, override) => {
    const root = await mkdtemp(join(tmpdir(), "morpheus-web-"));
    roots.push(root);
    const survey = await surveyWeb(root);
    await scaffoldWeb({ ...options(root, survey), ...override });

    const manifest = JSON.parse(await readFile(join(root, "apps/web/package.json"), "utf8"));
    expect(manifest.scripts.postbuild).toBeUndefined();
    await expect(readFile(join(root, "apps/web/scripts/check-hq-build.mjs"), "utf8")).rejects.toThrow();
    await expect(readFile(join(root, "apps/web/scripts/hq-build-contract.mjs"), "utf8")).rejects.toThrow();
  });

  it("is safe to run twice", async () => {
    const root = await establishedProject();
    await scaffoldWeb(options(root, await surveyWeb(root)));
    const second = await scaffoldWeb(options(root, await surveyWeb(root)));

    expect(second.written).toEqual([]);
    expect(second.skipped).toContain("apps/web/app/api/waitlist/route.ts");
    expect(second.skipped).toContain("apps/web/app/hq/HqSearch.tsx");
    expect(second.skipped).toContain("apps/web/app/hq/search-index/route.ts");
    expect(second.merged).toEqual([]);
  });

  it("writes the test in the runner the app already uses", async () => {
    const root = await establishedProject();
    await scaffoldWeb(options(root, await surveyWeb(root)));
    const test = await readFile(join(root, "apps/web/__tests__/waitlist-record.test.mjs"), "utf8");
    // Evo runs `node --test` and has no vitest at all; a scaffold that brought
    // its own runner would add a dependency to make its own output pass.
    expect(test).toContain('from "node:test"');
    expect(test).not.toContain('from "vitest"');
    // Plain JS, because `.mjs` is not type-stripped as TypeScript source.
    expect(test).not.toContain("actual: unknown");
  });

  it("writes a test import that the runner can actually resolve", async () => {
    const root = await establishedProject();
    const survey = await surveyWeb(root);
    expect(survey.alias).toBe("@/");
    await scaffoldWeb(options(root, survey));

    const test = await readFile(join(root, "apps/web/__tests__/waitlist-record.test.mjs"), "utf8");
    // Both halves were found by running the generated test in a real Evo
    // checkout. `@/` is a tsconfig-paths alias that `node --test` reads as a
    // package name (`Cannot find package '@/lib'`), and node ESM then needs a
    // real extension (`Cannot find module .../record`). Every other generated
    // file is resolved by Next, and this one is not.
    expect(test).toContain('from "../lib/waitlist/record.ts"');
    expect(test).not.toContain("@/lib");

    // ...while the app's own modules still use the idiomatic alias.
    const route = await readFile(join(root, "apps/web/app/api/waitlist/route.ts"), "utf8");
    expect(route).toContain('from "@/lib/waitlist/record"');
  });

  it("refuses the Firebase-dependent half when no project is known", async () => {
    const root = await establishedProject();
    const survey = await surveyWeb(root);
    const result = await scaffoldWeb({ ...options(root, survey), firebase: undefined });

    expect(result.written).not.toContain("apps/web/app/sign-in/page.tsx");
    expect(result.written).not.toContain("apps/web/app/api/waitlist/route.ts");
    expect(result.written).not.toContain("apps/web/app/hq/search-index/route.ts");
    // A sign-in page with a placeholder config looks finished and cannot work.
    expect(result.notes.some((note) => note.includes("Skipped /hq"))).toBe(true);
    expect(result.notes.some((note) => note.includes("Skipped the waitlist"))).toBe(true);
  });

  it("reports a config that predates federation instead of leaving it silent", async () => {
    const root = await establishedProject();
    // Exactly what a run whose federation step failed leaves behind.
    const { workloadIdentity: _dropped, ...withoutFederation } = FIREBASE;
    await scaffoldWeb({ ...options(root, await surveyWeb(root)), firebase: withoutFederation });

    const second = await scaffoldWeb(options(root, await surveyWeb(root)));

    // Never-overwrite keeps the stale file, which is right — but a deployment
    // that silently falls back to ADC works locally and fails on Vercel.
    expect(second.skipped).toContain("apps/web/lib/firebase/config.ts");
    const note = second.notes.find((entry) => entry.includes("Application Default Credentials"));
    // Both files carry a federation branch, and Evo went out with a stale
    // `admin.ts` after only `config.ts` was regenerated.
    expect(note).toContain("lib/firebase/config.ts");
    expect(note).toContain("lib/firebase/admin.ts");
  });

  it("writes to Firestore over REST, not through the client that refuses federation", async () => {
    const root = await establishedProject();
    const result = await scaffoldWeb(options(root, await surveyWeb(root)));

    const store = await readFile(join(root, "apps/web/lib/waitlist/store.ts"), "utf8");
    // Evo's first production deploy: sign-in worked and every write returned
    // `firestore/invalid-credential`, because firebase-admin's Firestore client
    // goes through google-gax and rejects the credential federation mints.
    expect(store).toContain("https://firestore.googleapis.com/v1");
    expect(store).not.toContain("firebase-admin/firestore");
    expect(store).toContain("googleAccessToken");
    // The merge must name its mask, or the commit drops createdAt and
    // signupCount and silently resets both.
    expect(store).toContain("updateMask");
    expect(store).toContain("updateTransforms");

    // And the admin module no longer offers the helper that cannot work.
    const admin = await readFile(join(root, "apps/web/lib/firebase/admin.ts"), "utf8");
    expect(admin).not.toContain("adminFirestore");
    expect(admin).toContain("googleAccessToken");
    expect(result.written).toContain("apps/web/lib/waitlist/firestore-value.ts");
  });

  it("does not tell people what kind of account to use", async () => {
    const root = await establishedProject();
    await scaffoldWeb(options(root, await surveyWeb(root)));

    const page = await readFile(join(root, "apps/web/app/sign-in/page.tsx"), "utf8");
    // The allowlist is a list of addresses and makes no personal/work
    // distinction, so the page must not imply one. Darwin and Evo both shipped
    // "personal Google accounts are not on the allowlist" and both had to be
    // corrected by hand the day a personal address was added — a one-line
    // manifest change nobody pairs with a copy edit, aimed at exactly the
    // people just granted access.
    expect(page).not.toContain("personal Google accounts");
    expect(page).not.toMatch(/@\$\{|Use your <strong>@/);
    expect(page).toContain("morpheus.json");
  });

  it("generates a server-only allowlist lookup from the repository manifest", async () => {
    const root = await establishedProject();
    const result = await scaffoldWeb(options(root, await surveyWeb(root)));
    expect(result.written).toContain("apps/web/lib/auth/hq-allowlist.ts");
    const lookup = await readFile(join(root, "apps/web/lib/auth/hq-allowlist.ts"), "utf8");
    const route = await readFile(join(root, "apps/web/app/api/auth/session/route.ts"), "utf8");
    expect(lookup).toContain('from "../../../../morpheus.json"');
    expect(lookup).toContain('roles.set(email.toLowerCase(), "admin")');
    expect(route).toContain('from "@/lib/auth/hq-allowlist"');
    expect(route).toContain("decoded.firebase?.sign_in_provider !== \"google.com\"");
  });

  it("uses the correct manifest path in a root-level Next app", async () => {
    const root = await mkdtemp(join(tmpdir(), "morpheus-root-web-"));
    roots.push(root);
    await write(root, "morpheus.json", JSON.stringify({ name: "acme", hq: { allowlist: [], admins: [], investorAllowlist: [] } }));
    await write(root, "package.json", JSON.stringify({ dependencies: { next: "16.2.9", react: "19.2.4" } }));
    await write(root, "app/page.tsx", "export default function Home() { return null; }\n");
    await scaffoldWeb(options(root, await surveyWeb(root)));
    const lookup = await readFile(join(root, "lib/auth/hq-allowlist.ts"), "utf8");
    expect(lookup).toContain('from "../../morpheus.json"');
  });

  it("keeps an existing route gate rather than shipping a second one", async () => {
    const root = await establishedProject();
    await write(root, "apps/web/middleware.ts", "export default function middleware() {}\n");
    const result = await scaffoldWeb(options(root, await surveyWeb(root)));

    expect(result.written).not.toContain("apps/web/proxy.ts");
    expect(result.notes.some((note) => note.includes("two gates on one route"))).toBe(true);
  });

  it("refuses the server half of a statically exported app", async () => {
    const root = await establishedProject();
    await write(
      root,
      "apps/web/next.config.ts",
      'const nextConfig = { output: "export", trailingSlash: true };\nexport default nextConfig;\n',
    );
    const survey = await surveyWeb(root);
    expect(survey.staticExport).toBe(true);

    const result = await scaffoldWeb(options(root, survey));

    // Found on Evo: these files compile and then fail `next build` with
    // `export const dynamic = "force-dynamic" ... cannot be used with
    // "output: export"`. A static export has no server to run them.
    expect(result.written).toEqual([]);
    expect(result.merged).toEqual([]);
    expect(result.notes.some((note) => note.includes('output: "export"'))).toBe(true);
    const manifest = JSON.parse(await readFile(join(root, "apps/web/package.json"), "utf8"));
    expect(manifest.dependencies["firebase-admin"]).toBeUndefined();
  });

  it("posts to the path the app actually serves under trailingSlash", async () => {
    const root = await establishedProject();
    await write(
      root,
      "apps/web/next.config.ts",
      "const nextConfig = { trailingSlash: true };\nexport default nextConfig;\n",
    );
    const survey = await surveyWeb(root);
    expect(survey.trailingSlash).toBe(true);
    await scaffoldWeb(options(root, survey));

    // Evo sets trailingSlash, so `/api/waitlist` answers 308 and every signup
    // pays a second round trip. Confirmed against its production build.
    const form = await readFile(join(root, "apps/web/app/WaitlistForm.tsx"), "utf8");
    expect(form).toContain('fetch("/api/waitlist/"');
  });

  it("posts to the unslashed path when the app does not set trailingSlash", async () => {
    const root = await establishedProject();
    await scaffoldWeb(options(root, await surveyWeb(root)));
    const form = await readFile(join(root, "apps/web/app/WaitlistForm.tsx"), "utf8");
    expect(form).toContain('fetch("/api/waitlist"');
  });

  it("does not read a commented-out export as one", async () => {
    const root = await establishedProject();
    await write(
      root,
      "apps/web/next.config.ts",
      '// output: "export" was removed when /hq landed\nconst nextConfig = {};\nexport default nextConfig;\n',
    );
    expect((await surveyWeb(root)).staticExport).toBe(false);
  });

  it("creates a whole app when there is none", async () => {
    const root = await mkdtemp(join(tmpdir(), "morpheus-web-"));
    roots.push(root);
    const result = await scaffoldWeb(options(root, await surveyWeb(root)));

    expect(result.written).toContain("apps/web/package.json");
    expect(result.written).toContain("apps/web/app/layout.tsx");
    expect(result.written).toContain("apps/web/app/page.tsx");
    const home = await readFile(join(root, "apps/web/app/page.tsx"), "utf8");
    expect(home).toContain('<WaitlistForm source="hero" />');
  });
});

describe("merges", () => {
  it("adds only missing dependencies, never re-pins one the project chose", async () => {
    const root = await establishedProject();
    const added = await mergeDependencies(root, "apps/web", { next: "99.0.0", jose: "^6.2.4" });

    expect(added).toEqual(["jose"]);
    const manifest = JSON.parse(await readFile(join(root, "apps/web/package.json"), "utf8"));
    expect(manifest.dependencies.next).toBe("16.2.9");
    expect(manifest.dependencies.jose).toBe("^6.2.4");
  });

  it("opens the shared package's exports map for the schema", async () => {
    const root = await establishedProject();
    await scaffoldWeb(options(root, await surveyWeb(root)));
    const manifest = JSON.parse(await readFile(join(root, "packages/shared/package.json"), "utf8"));

    // An explicit exports map is a closed list: a subpath it does not name
    // cannot be imported at all.
    expect(manifest.exports["./schema/waitlist"]).toBe("./schema/waitlist.ts");
    expect(manifest.exports["./analytics"]).toBe("./schema/analytics.ts");
  });
});

describe("re-running without provisioning", () => {
  it("reads the facts back out of the config it wrote", async () => {
    const root = await establishedProject();
    await scaffoldWeb(options(root, await surveyWeb(root)));

    const facts = await readFirebaseFacts(root, "apps/web");
    // Without this, `--no-provision` on an established project knows nothing
    // and regenerates nothing — the opposite of what a never-overwrite
    // scaffold is for.
    expect(facts?.projectId).toBe("dh-acme");
    expect(facts?.appId).toBe("1:12345:web:abc");
    expect(facts?.workloadIdentity?.serviceAccount).toBe(
      "vercel-hq@dh-acme.iam.gserviceaccount.com",
    );
  });

  it("treats a config it cannot fully read as unknown", async () => {
    const root = await establishedProject();
    await write(root, "apps/web/lib/firebase/config.ts", 'export const firebaseConfig = { projectId: "x" };\n');
    // Half-understood is worse than unknown: the missing keys would be
    // generated as empty strings into a file that looks finished.
    expect(await readFirebaseFacts(root, "apps/web")).toBeNull();
  });
});

describe("the jwks-rsa jose pin", () => {
  it("is added for /hq, because without it the session route 500s on Vercel", async () => {
    const root = await establishedProject();
    await write(root, "pnpm-workspace.yaml", "packages:\n  - apps/web\n  - packages/*\n");

    const result = await scaffoldWeb(options(root, await surveyWeb(root)));

    const workspace = await readFile(join(root, "pnpm-workspace.yaml"), "utf8");
    expect(workspace).toContain("jwks-rsa>jose: ^5.10.0");
    // The reason travels with it: this is invisible until production.
    expect(workspace).toContain("require(esm)");
    expect(workspace).toContain("packages:");
    expect(result.merged.some((entry) => entry.includes("pnpm-workspace.yaml"))).toBe(true);
  });

  it("leaves an existing overrides block alone rather than guessing its indentation", async () => {
    const root = await establishedProject();
    await write(
      root,
      "pnpm-workspace.yaml",
      "packages:\n  - apps/web\n\noverrides:\n  something>else: ^1.0.0\n",
    );

    await scaffoldWeb(options(root, await surveyWeb(root)));

    const workspace = await readFile(join(root, "pnpm-workspace.yaml"), "utf8");
    expect(workspace).toContain("something>else: ^1.0.0");
    expect(workspace).not.toContain("jwks-rsa>jose");
  });

  it("is not added twice", async () => {
    const root = await establishedProject();
    await write(root, "pnpm-workspace.yaml", "packages:\n  - apps/web\n");
    await scaffoldWeb(options(root, await surveyWeb(root)));
    await scaffoldWeb(options(root, await surveyWeb(root)));

    const workspace = await readFile(join(root, "pnpm-workspace.yaml"), "utf8");
    expect(workspace.match(/jwks-rsa>jose/g)).toHaveLength(1);
  });
});

describe("firestore rules", () => {
  it("denies the waitlist collection explicitly, above the catch-all", async () => {
    const root = await establishedProject();
    const outcome = await addWaitlistRules(root, "infra/firebase/firestore.rules");
    expect(outcome).toEqual({ kind: "merged", path: "infra/firebase/firestore.rules" });

    const rules = await readFile(join(root, "infra/firebase/firestore.rules"), "utf8");
    expect(rules).toContain("match /waitlist/{email}");
    // Inside the database match scope, and above the catch-all — a collection
    // placed after it would be closed by the wrong rule, and one placed outside
    // the scope would not deploy at all.
    const scope = rules.indexOf("match /databases/{database}/documents");
    const waitlist = rules.indexOf("match /waitlist/");
    const catchAll = rules.indexOf("Anything not named above");
    expect(scope).toBeGreaterThan(-1);
    expect(waitlist).toBeGreaterThan(scope);
    expect(waitlist).toBeLessThan(catchAll);
    // Braces still balance, so the block did not land mid-statement.
    expect(rules.split("{").length).toBe(rules.split("}").length);
  });

  it("does not write into rules it cannot place the block in", async () => {
    const root = await establishedProject();
    await write(root, "infra/firebase/firestore.rules", "rules_version = '2';\n// hand written\n");
    const outcome = await addWaitlistRules(root, "infra/firebase/firestore.rules");

    // Rules are a security boundary; writing into one at a guessed position is
    // how a match block ends up outside the scope it was meant to be inside.
    expect(outcome.kind).toBe("note");
    const rules = await readFile(join(root, "infra/firebase/firestore.rules"), "utf8");
    expect(rules).not.toContain("waitlist");
  });

  it("leaves an existing waitlist rule alone", async () => {
    const root = await establishedProject();
    await addWaitlistRules(root, "infra/firebase/firestore.rules");
    const once = await readFile(join(root, "infra/firebase/firestore.rules"), "utf8");
    const outcome = await addWaitlistRules(root, "infra/firebase/firestore.rules");

    expect(outcome.kind).toBe("none");
    expect(await readFile(join(root, "infra/firebase/firestore.rules"), "utf8")).toBe(once);
  });
});
