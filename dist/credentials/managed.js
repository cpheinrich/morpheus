import { z } from "zod";
import { spawnSync } from "node:child_process";
import { canUse, namesOf, applies, googleStore, managerSchema, prefix, Denied, Failed, MissingResource } from "./catalog.js";
import { CredentialsError, runChild, validate } from "./google.js";
// Recovery is for an outage and never for a refusal, so every failure says which it is.
// Each message is written here. Provider and subprocess text is never passed through.
const refusal = " This is an access denial, not an outage. Do not use github-fallback for it.";
const notOutage = " This is not an outage. Do not use github-fallback for it.";
// Only these can mean the provider is down. Any other refusal is an answer, not an absence.
const outage = (status) => status >= 500 || status === 408 || status === 429;
const fail = (message) => { throw new CredentialsError(message); };
function gcloud(args, failed) {
    const result = spawnSync("gcloud", args, {
        encoding: "utf8", timeout: 30000, env: { ...process.env, CLOUDSDK_CORE_DISABLE_FILE_LOGGING: "true" },
    });
    if (result.error?.code === "ENOENT") {
        fail("gcloud is not installed here. HQ secrets are read with a Google identity. Install the Google Cloud CLI.");
    }
    if (result.status !== 0)
        fail(failed);
    return result.stdout?.trim() ?? "";
}
function operator() {
    const active = gcloud(["auth", "list", "--filter=status:ACTIVE", "--format=value(account)", "--quiet"], "gcloud could not list its accounts. Check the Google Cloud CLI installation.");
    const account = z.email().safeParse(active.toLowerCase());
    return account.success ? account.data : fail("gcloud has no active account here. Sign in with the enrolled Google identity.");
}
export function localStore(config) {
    const who = config.account ?? "the active account";
    const token = gcloud(["auth", "print-access-token", ...config.account ? ["--account=" + config.account] : [], "--quiet", "--no-log-http", "--verbosity=error"], "gcloud could not issue a token for " + who + ". Its login may have expired, or Google could not be reached.");
    if (!token)
        fail("gcloud returned no token for " + who + ". Sign in again.");
    return googleStore(config.project, config.manager, token);
}
// Names the cause of one failed read. `what` is the thing that was being read.
function explain(error, what, who) {
    if (error instanceof CredentialsError)
        throw error;
    if (error instanceof Denied && error.status === 401)
        fail("Google did not accept the login of " + who + " for " + what + ". Sign in again." + notOutage);
    if (error instanceof Denied)
        fail(who + " may not read " + what + ", or the pointer names something that does not exist." + refusal);
    if (error instanceof MissingResource)
        fail("Not found: " + what + ". Check the pointer, or run again if HQ just saved a change.");
    if (error instanceof Failed && outage(error.status))
        fail("Secret Manager answered HTTP " + error.status + " for " + what + ". Run again if HQ just saved a change. Otherwise this may be an outage.");
    if (error instanceof Failed)
        fail("Secret Manager refused " + what + " with HTTP " + error.status + ". Its pinned version may be disabled or removed. Run again if HQ just saved a change." + notOutage);
    if (error instanceof z.ZodError || error instanceof SyntaxError)
        fail("Could not parse " + what + ". Update Morpheus.");
    return fail("Secret Manager did not answer for " + what + ". This may be an outage.");
}
export async function loadFields(store, items, who = "This account") {
    const values = [];
    for (const item of items) {
        for (const field of item.fields) {
            const { name, file, version } = field;
            const resource = "/" + store.base + item.id + "/versions/" + version;
            const response = await store.request(resource + ":access").catch(error => explain(error, name, who));
            const data = Buffer.from(response.payload.data, "base64");
            const entry = file ? { file: name } : name;
            try {
                validate(entry, data);
            }
            catch {
                fail(name + " holds bytes its format does not allow. Save it again in HQ.");
            }
            values.push({ entry, data, aliases: field.aliases });
        }
    }
    return values;
}
// Keeps only declared names. A field declared by an alias alone is delivered under that alias.
function declared(items, names) {
    const wanted = new Set(names);
    return items.map(item => ({ ...item, fields: item.fields.flatMap(field => {
            const [name, ...aliases] = namesOf(field).filter(n => wanted.has(n));
            return name ? [{ ...field, name, aliases }] : [];
        }) })).filter(item => item.fields.length);
}
function select(config, items) {
    if (!config.account && items.some(i => i.readers))
        fail("This manager shares entries by Google account. Add account to the pointer.");
    const visible = items.filter(i => canUse(i, config.account) && applies(i, config.consumer));
    const available = visible.flatMap(i => i.fields.flatMap(namesOf));
    const wanted = config.names;
    const selected = wanted ? declared(visible, wanted) : visible;
    const absent = (wanted ?? []).filter(n => !available.includes(n));
    // A field delivered under one of its names is loaded, whichever name was declared.
    const skipped = wanted ? visible.flatMap(i => i.fields).filter(f => !namesOf(f).some(n => wanted.includes(n))) : [];
    return { selected, undeclared: skipped.map(f => f.name),
        missing: absent.length ? "Declared here but not in the catalog for " + config.consumer + ": " + absent.join(", ") + "." : "" };
}
function usage(action, args) {
    if (action === "run" ? args[0] !== "--" || !args[1] : args.length || !["list", "setup", "sync", "doctor"].includes(action)) {
        fail("Manage entries in HQ. Use list, doctor or run -- <trusted-command>.");
    }
}
async function snapshot(config, who) {
    const catalog = "the catalog " + prefix(config.manager) + "catalog in " + config.project;
    const store = localStore(config);
    const read = () => store.read().catch(error => explain(error, catalog, who));
    const { items, etag } = await read();
    const chosen = select(config, items);
    return { ...chosen, items, load: async () => {
            const values = await loadFields(store, chosen.selected, who);
            // A concurrent rotate, scope change or deletion invalidates the complete snapshot.
            if ((await read()).etag !== etag)
                fail("The catalog changed while it was being read. Run again.");
            return values;
        } };
}
async function managed(config, action, args, cwd) {
    usage(action, args);
    if (config.account === "active")
        config.account = operator();
    const { selected, undeclared, missing, items, load } = await snapshot(config, config.account ?? "The active account");
    if (action === "list") {
        for (const item of selected)
            for (const field of item.fields)
                console.log(namesOf(field).join("\n"));
        return 0;
    }
    if (action !== "run") {
        if (missing)
            fail(missing + " Add them in HQ or remove them from the pointer.");
        console.log("Verified " + (await load()).length + " HQ fields for " + config.consumer + ".");
        if (undeclared.length)
            console.log("Not declared here, so not loaded: " + undeclared.join(", ") + ".");
        return 0;
    }
    // A missing value is the child's to report. Refusing here would let one deletion stop every command.
    if (missing)
        console.error(missing);
    // A declared name is HQ's to supply, so an inherited value never stands in for a missing one.
    return await runChild(await load(), args.slice(1), cwd, [...items.flatMap(i => i.fields.flatMap(namesOf)), ...config.names ?? []])
        .catch(() => fail("Could not run the trusted command or clean up temporary credentials."));
}
export async function managedCredentials(raw, action, args, cwd) {
    try {
        const config = managerSchema.safeParse(raw);
        if (!config.success) {
            // Paths are the pointer's own keys and positions, never a value.
            const where = [...new Set(config.error.issues.map(issue => String(issue.path[0] ?? "an unrecognised key")))].join(", ");
            return fail("The HQ secrets pointer is not valid. It takes provider, project, manager, consumer, and optionally account and names. Check " + where + ".");
        }
        if (action === "status") {
            console.log("HQ secrets: " + config.data.project + "/" + config.data.manager + " (" + config.data.consumer + ")");
            return 0;
        }
        return await managed(config.data, action, args, cwd);
    }
    catch (error) {
        console.error(error instanceof CredentialsError ? error.message : "HQ credentials unavailable for a reason this CLI does not name. Check Google login, manager configuration and access.");
        return 1;
    }
}
//# sourceMappingURL=managed.js.map