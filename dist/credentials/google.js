import { isatty } from "node:tty";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isUtf8 } from "node:buffer";
import { z } from "zod";
export class CredentialsError extends Error {
}
const binding = z.string().regex(/^[A-Z_][A-Z0-9_]{0,254}$/);
const schema = z.strictObject({
    provider: z.literal("google-secret-manager"),
    project: z.string().regex(/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/),
    credentials: z.array(z.union([binding, z.strictObject({ file: binding })])).min(1),
});
const nameOf = (entry) => typeof entry === "string" ? entry : entry.file;
function parse(value) {
    const result = schema.safeParse(value);
    if (!result.success)
        throw new CredentialsError("Expected a Google Cloud project ID and uppercase credential names or { file: NAME } bindings.");
    const names = result.data.credentials.map(nameOf);
    if (new Set(names).size !== names.length)
        throw new CredentialsError("Duplicate Google credential name.");
    return result.data;
}
export function googlePointer([project, ...names]) {
    const credentials = names.map(name => name.endsWith(":file") ? { file: name.slice(0, -5) } : name);
    return parse({ provider: "google-secret-manager", project, credentials });
}
function gcloud(project, args, input) {
    const result = spawnSync("gcloud", ["secrets", ...args, "--project=" + project, "--quiet", "--verbosity=error", "--no-log-http"], {
        input, timeout: 60_000, env: { ...process.env, CLOUDSDK_CORE_DISABLE_FILE_LOGGING: "true" },
    });
    if (result.error?.code === "ENOENT")
        throw new CredentialsError("Install the Google Cloud CLI and run gcloud auth login.");
    if (result.status !== 0)
        throw new CredentialsError("Google Secret Manager operation failed in " + project + ". Check gcloud auth login, project access, secret and version.");
    return result.stdout;
}
// gcloud's default text output can corrupt certificates. Decode its base64url field directly.
function fetchBytes(project, name) {
    const encoded = gcloud(project, ["versions", "access", "latest", "--secret=" + name, "--format=get(payload.data)"]).toString().trim();
    if (!/^[A-Za-z0-9_+/-]+={0,2}$/.test(encoded))
        throw new CredentialsError("Missing or malformed Google secret payload.");
    const data = Buffer.from(encoded, "base64url");
    if (data.toString("base64url") !== encoded.replace(/=+$/, "").replaceAll("+", "-").replaceAll("/", "_")) {
        throw new CredentialsError("Invalid Google secret encoding.");
    }
    return data;
}
export function validate(entry, data) {
    if (!data.length || data.length > 65536)
        throw new CredentialsError("Expected 1 to 65536 bytes.");
    if (typeof entry === "string" && (!isUtf8(data) || data.includes(0))) {
        throw new CredentialsError("Use a file binding for binary data.");
    }
}
function setSecret(config, args) {
    const entry = config.credentials.find(item => nameOf(item) === args[0]);
    const create = args.length === 2 && args[1] === "--create";
    if (!entry || (!create && args.length !== 1) || isatty(0)) {
        throw new CredentialsError("Use credentials set NAME [--create] with a declared name and redirected private input.");
    }
    const data = readFileSync(0);
    validate(entry, data);
    const action = create ? ["create", nameOf(entry), "--replication-policy=automatic"] : ["versions", "add", nameOf(entry)];
    gcloud(config.project, [...action, "--data-file=-"], data);
    console.log("Stored " + nameOf(entry) + " in " + config.project + ".");
    return 0;
}
function deliver(config, command, cwd) {
    // Never leave a file behind while a later synchronous cloud request can be interrupted.
    const values = config.credentials.map(entry => {
        const data = fetchBytes(config.project, nameOf(entry));
        validate(entry, data);
        return { entry, data };
    });
    if (!command.length) {
        console.log("Verified declared secrets in " + config.project + ".");
        return 0;
    }
    return runChild(values, command, cwd).catch(() => {
        console.error("Could not run the trusted command or clean up temporary credentials.");
        return 1;
    });
}
export async function runChild(values, command, cwd, clear = []) {
    const env = { ...process.env };
    for (const name of clear)
        delete env[name];
    let directory;
    let interrupted = false;
    let child;
    const signals = ["SIGINT", "SIGTERM", "SIGHUP"];
    const interrupt = (signal) => {
        interrupted = true;
        child?.kill(signal);
    };
    for (const signal of signals)
        process.on(signal, interrupt);
    try {
        for (const { entry, data, aliases } of values) {
            const name = nameOf(entry);
            if (typeof entry === "string")
                env[name] = data.toString();
            else {
                directory ??= mkdtempSync(join(tmpdir(), "morpheus-secrets-"));
                const path = join(directory, name);
                writeFileSync(path, data, { flag: "wx", mode: 0o600 });
                env[name] = path;
            }
            aliases?.forEach(alias => { env[alias] = env[name]; });
        }
        const code = await new Promise((resolve, reject) => {
            child = spawn(command[0], command.slice(1), { cwd, env, stdio: "inherit" });
            child.once("error", reject);
            child.once("exit", status => resolve(status ?? 1));
        });
        return interrupted ? 1 : code;
    }
    finally {
        for (const signal of signals)
            process.off(signal, interrupt);
        if (directory)
            rmSync(directory, { recursive: true, force: true });
    }
}
export function googleCredentials(value, action, args, cwd) {
    const config = parse(value);
    if (action === "set")
        return setSecret(config, args);
    if (action === "run") {
        if (args[0] !== "--" || !args[1])
            throw new CredentialsError("Use credentials run -- <trusted-command>.");
        return deliver(config, args.slice(1), cwd);
    }
    if (args.length)
        throw new CredentialsError("Unexpected Google credentials arguments.");
    if (action === "status")
        console.log("Google Secret Manager project: " + config.project);
    else if (action === "list")
        console.log(config.credentials.map(nameOf).join("\n"));
    else if (["setup", "doctor", "sync"].includes(action))
        return deliver(config, [], cwd);
    else
        throw new CredentialsError("Unknown Google credentials command.");
    return 0;
}
//# sourceMappingURL=google.js.map