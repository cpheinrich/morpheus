import { z } from "zod";
import { spawnSync } from "node:child_process";
import { canUse, namesOf, applies, googleStore, managerSchema } from "./catalog.js";
import { runChild, validate } from "./google.js";
function operator() {
    const result = spawnSync("gcloud", ["auth", "list", "--filter=status:ACTIVE", "--format=value(account)", "--quiet"], {
        encoding: "utf8", timeout: 30000,
    });
    if (result.status !== 0)
        throw new Error("Google authentication required");
    return z.email().parse(result.stdout.trim().toLowerCase());
}
export function localStore(config) {
    const result = spawnSync("gcloud", ["auth", "print-access-token", ...config.account ? ["--account=" + config.account] : [], "--quiet", "--no-log-http", "--verbosity=error"], {
        encoding: "utf8", timeout: 30000, env: { ...process.env, CLOUDSDK_CORE_DISABLE_FILE_LOGGING: "true" },
    });
    if (result.status || !result.stdout?.trim())
        throw new Error("Google authentication failed");
    return googleStore(config.project, config.manager, result.stdout.trim());
}
export async function loadFields(store, items) {
    const values = [];
    for (const item of items) {
        for (const field of item.fields) {
            const { name, file, version } = field;
            const resource = "/" + store.base + item.id + "/versions/" + version;
            const response = await store.request(resource + ":access");
            const data = Buffer.from(response.payload.data, "base64");
            const entry = file ? { file: name } : name;
            validate(entry, data);
            values.push({ entry, data, aliases: field.aliases });
        }
    }
    return values;
}
export async function managedCredentials(raw, action, args, cwd) {
    try {
        const config = managerSchema.parse(raw);
        if (action === "status") {
            console.log("HQ secrets: " + config.project + "/" + config.manager + " (" + config.consumer + ")");
            return 0;
        }
        if (action === "run" ? args[0] !== "--" || !args[1] : args.length || !["list", "setup", "sync", "doctor"].includes(action)) {
            console.error("Manage entries in HQ. Use list, doctor or run -- <trusted-command>.");
            return 1;
        }
        if (config.account === "active")
            config.account = operator();
        const store = localStore(config);
        const { items, etag } = await store.read();
        if (!config.account && items.some(i => i.readers))
            throw new Error("Team account required");
        const visible = items.filter(i => canUse(i, config.account) && applies(i, config.consumer));
        if (action === "list") {
            for (const item of visible)
                for (const field of item.fields)
                    console.log(namesOf(field).join("\n"));
            return 0;
        }
        const values = await loadFields(store, visible);
        // A concurrent rotate, scope change or deletion invalidates the complete snapshot.
        if ((await store.read()).etag !== etag)
            throw new Error("Catalog changed");
        if (action !== "run") {
            console.log("Verified " + values.length + " HQ fields for " + config.consumer + ".");
            return 0;
        }
        return await runChild(values, args.slice(1), cwd, items.flatMap(i => i.fields.flatMap(namesOf)));
    }
    catch {
        console.error("HQ credentials unavailable. Check Google login, manager configuration and access.");
        return 1;
    }
}
//# sourceMappingURL=managed.js.map