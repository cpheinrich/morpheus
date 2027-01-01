# Local credentials companions

Projects may keep low-risk, rotatable local credentials in a separate **private** GitHub
repository. Sensitive secrets belong in Google Secret Manager. The companion is plaintext
including its Git history; it is not a vault or an agent sandbox. A trusted child can print values.

## Google Secret Manager for local commands

Use one Google Cloud project per group of trusted operators. Several repositories can name
the same project and secret. Repository access grants no cloud permissions. An operator with
project-wide Secret Manager Secret Accessor can read **every** secret there, even from another
checkout. Use a separate project when the readers differ. Keep public principals and unrelated
service accounts out of that group. Review inherited roles before enrollment.

An owner enables the Secret Manager API once on a billing-enabled project and grants the
trusted group Secret Manager Secret Accessor at the project level. Creation and rotation
require separate write permissions. On each workstation install the Google Cloud CLI, use
`gcloud auth login` if needed, and check the active account. No per-secret service account
keys are required. These commands use gcloud's current identity and always pass the project ID.

In a new trusted checkout, run `morpheus credentials init --gsm example-shared API_TOKEN SIGNING_KEY:file`.
It writes only local metadata and refuses to overwrite an existing pointer. To switch an
existing project, review and replace its pointer deliberately. Keep the old store available
for rollback. Use the following shape in `.morpheus/credentials.json`.

```json
{
  "provider": "google-secret-manager",
  "project": "example-shared",
  "credentials": ["API_TOKEN", { "file": "SIGNING_KEY" }]
}
```

- `status` and `list` are offline and report the configured project or declared names.
- `setup`, `doctor` and `sync` verify access to the latest version of every declaration.
  They never log in, create resources or keep a cache. Confirm the project with `status`
  before any write. Use only trusted checkouts, tools and commands.
- To provision an absent secret, use `morpheus credentials set SIGNING_KEY --create < /private/path/key`.
  For rotation, omit `--create` to add a version. Input is exactly 1–65536 bytes from a pipe
  or redirected file, including trailing newlines. Never pass values as arguments. After a
  write error check the cloud version history before retrying. A response can fail after a write.
- `morpheus credentials run -- make release` loads only the declared cloud secrets. The child
  inherits the calling environment. Text bindings require UTF-8 without NUL. File bindings
  supply a path to a temporary 0600 file removed when the child returns or startup fails.
  A hard kill may leave files in the system temporary directory. Children can print or
  persist secrets, so avoid untrusted scripts and tracing. File delivery alone does not
  install a certificate. The signing command owns temporary keychain import and cleanup.
- Keep CI and existing Git companion projects unchanged unless separately migrated. This
  local CLI provider does not enroll Factory workers. To roll back, restore the previous
  pointer and verify it with `doctor`. Rotate any previously committed sensitive values.

## Git companion project contract

`.morpheus/credentials.json` is the only authoritative pointer for a checkout. Git companions use this shape.

```json
{
  "repository": "https://github.com/your-org/.credentials-project.git",
  "path": "local/.credentials-project",
  "command": "bin/credentials"
}
```

The consuming repository tracks this metadata only. `local/` must be ignored and untracked.
Paths are relative to the primary checkout, even from a nested directory or linked worktree.
Multiple projects can use the same repository URL with separate local clones. No symlink is
required. They synchronize through Git; a rotation needs a pull in each clone.

`MORPHEUS_CREDENTIALS_REPO` overrides the path for one machine (absolute or relative to the
primary checkout). A symlink to a shared checkout is also supported; both link and destination
are checked. Never commit an absolute machine path. Setup rejects a mismatched origin rather
than using credentials from another organization.

Access to the main project does **not** grant access to its companion. Contributors without
companion access can still work on credential-free tasks. Report missing access; do not make
it public, broaden permissions, or copy credentials into the main repository.

## New projects and existing stores

`morpheus init` scaffolds a pointer and agent instructions offline. It suggests the selected
owner and directory name; review the owner, URL and path before provisioning, especially for
organization projects. It creates no remote and never downloads credentials during startup.

For an existing project without a pointer:

```sh
morpheus credentials init https://github.com/your-org/.credentials-project.git
```

To use an existing private store, or recover a missing local clone:

```sh
morpheus credentials setup
morpheus credentials doctor
```

Setup verifies private visibility, clones if missing, checks the origin, restricts secrets/
permissions, and enables a companion's existing `.githooks` if present. It does not execute an
installer or replace a global launcher. Re-running preserves edits and does not pull. The local
wrapper is invoked directly, so two projects cannot accidentally use each other's PATH launcher.

For a **new** remote, explicitly run `morpheus credentials setup --create`. This creates the
private repository, clones it and commits/pushes a starter containing only instructions, a portable
Node/Bash wrapper and an empty env file. Existing remote names or local destinations are refused.
It requires GitHub repository-creation permission and a configured Git author. If interrupted,
inspect the created repository and clone before retrying; never delete them automatically.

Existing companions can declare `command: "bin/darwin-env"` or `"bin/lakina-env"` instead.
Their wrappers must implement `list`, `doctor`, and `run -- <command>` and protect values in
list/doctor output. Morpheus does not parse secret values. Wrapper compatibility is owned by the
companion; the supplied new-store wrapper requires Node 22+ and Bash on macOS/Linux.

## Daily agent use

```sh
morpheus credentials status
morpheus credentials sync
morpheus credentials list
morpheus credentials doctor
morpheus credentials run -- your-trusted-command
```

Status checks metadata only. If a task needs credentials and the clone is absent, run setup.
Sync requires a clean default branch and fast-forwards only. It never resets, stashes or prints
the diff. Resolve dirty/divergent/task branches separately; do not treat a stale clone as proof
that a credential is absent. Use `sync` before declaring a key missing.

In a Factory worker, the operator provisions and updates an enrolled, pinned companion.
Use `list`, `doctor`, or `run` normally when the declared link is attached. Do not run `setup`
or `sync` to make up for an absent or stale Factory enrollment. Report it to the operator;
see [single-project enrollment](../../plugins/factory/README.md#enroll-a-single-project-credential-companion).

Read the companion's AGENTS.md before use. Never open secret files, dump the environment,
enable shell tracing, or print authorization headers. Child flags (including `--help`) pass
through unchanged. Use a program that reads its own environment; outer-shell `$VARIABLE`
expansion happens before injection. Credential possession grants no authority to trade, deploy,
spend, publish, or access unrelated data. Existing project approval rules apply.

## Migration and collaborator prompt

Update Morpheus once with `morpheus self update` if it does not recognize `credentials`.
Existing automatic-update preferences are retained. An absent clone is automatically installed
by setup. Existing external clones are left untouched; use a device override to keep using one,
or allow setup to create the project-local copy. No secret copying or shared-directory move is
necessary. Legacy global launchers remain compatible, but use the project command for new work.

For a renamed remote, a reviewed pointer may list `legacyRepositories`. Setup changes an old
origin only when it is listed **and** GitHub reports the same repository ID for old and new URLs.
It never renames a remote repository. `legacyEnvironment` can list former path-override variable
names; the standard override takes precedence, including a deliberately invalid empty value.

Share this prompt after pulling the migration PR:

> Read this project's AGENTS.md and .morpheus/credentials.json. Ensure the installed Morpheus CLI
> supports credentials (use morpheus self update if needed; preserve automatic-update preferences).
> Run morpheus credentials setup, then doctor and sync. If setup is blocked by authentication or
> repository access, report that without changing permissions. Preserve all existing clones and
> uncommitted edits. Verify list shows names with values hidden, and verify the configured path is
> ignored and untracked. Do not open secret files, display values, or make provider API requests.
> Report the local path and any remaining migration issue.

## Single-owner HQ catalogs

A trusted owner can manage a small portfolio from one HQ. Use a separate manager for
each trust group. Never put broader Google readers in the same project. Configure a
consumer with this pointer at .morpheus/credentials.json, or privately in the common
Git directory as morpheus-hq-secrets.json (takes precedence for every linked checkout):

```json
{"provider":"hq-secrets","project":"example-shared","manager":"personal","consumer":"website"}
```

Provision an empty Secret Manager secret named mhs_personal_catalog for this example.
Only the owner's Google identity needs payload access. The host supplies trusted project
slugs and a verified, revocation-checked owner session to morpheus-kit/secrets/server.
Use a fixed origin and a maximum request lifetime of 60 seconds. Grant the server create
on the project and restrict metadata get/update, addVersion and version get/list/disable/
enable to the manager prefix. Never grant it version access or IAM administration.
Mount Secrets from morpheus-kit/secrets/react with its styles on a private page without
recording, analytics or QA capture. Use Google Cloud audit logs for provider operations.

Only use trusted projects. Project selection filters injection, not Google access.
The CLI uses gcloud's active identity. Run credentials list, doctor and run as usual.
The wrapper inherits unrelated environment variables. Never nest it in other credential
wrappers. Old bindings stay reserved during recovery. Restoring a deleted entry also
restores its project assignments. Removing access cannot recall previously supplied bytes.

A catalog holds under 16 KiB of metadata. Each field is a separate pinned version of
one secret per group. Never read latest directly. Names and types remain stable. A
stale or failed edit requires reload. Retry incomplete operations after the 90 second
write lease. Failed staging can leave unreferenced versions until a later rotation
or deletion. Disabling versions doesn't revoke third-party keys or end storage charges.
Deletion schedules expiry in seven days. The metadata is pruned on the next change.

### Team manager (separate enrollment)

Use a team project with no unrelated inherited payload readers. The catalog and
group secrets must use a fresh prefix. Scope a production-only service identity
to the existing writer permissions and getIamPolicy/setIamPolicy on these
resources. This writer is highly trusted because policy management can grant
access. Do not use a preview deployment identity. Give approved operators viewer
access to the catalog alone and accessor on authorized group secrets only.
Only the operator's signed-in account can read payloads through the CLI.

The host supplies team.actor from a revocation-checked Google session and
team.admins from the reviewed roster. Bind the editor endpoint to the session.
Keep all group changes in this manager. Every entry is shared with the entire primary team. Show each approved Google login in the editor. Match primary membership to repository writers. A general app role or beta invitation alone never grants access. Project scope never grants IAM access. Catalog metadata is visible
to the trusted roster through Google, even though HQ and CLI filter entries.

Add account (the operator's approved Google login) to the private managed pointer.
The CLI passes it explicitly to gcloud. Before enabling writes, and whenever
the roster changes, take the editor offline and call reconcileRoster with the
current approved list. Reconcile outstanding operations first. Verify Google
permissions and member removal before reopening. Keep a recovery operator
outside the application. Legacy restricted entries require explicit recovery. The team writer never expands them automatically.

### Shared enrollment and temporary GitHub recovery

For an enrolled team checkout, commit .morpheus/hq-secrets.json containing
`{"provider":"hq-secrets","project":"example-project","manager":"team","consumer":"app","account":"active"}`.
The agent uses its operator's active Google login, pinned for the command.
A private Git-common enrollment still takes precedence. Update the CLI first
and confirm `morpheus credentials status` reports HQ secrets. Use doctor,
then run through the usual trusted command. No value belongs in chat or logs.

Keep the previous .morpheus/credentials.json and private companion during
transition. When the manager is unavailable, an already authorized operator
may use `morpheus credentials github-fallback status`, then
`morpheus credentials github-fallback run -- <trusted-command>` for a known
current legacy credential. Never use recovery to override a denial, project
restriction, removal or rotation. Check with an admin if uncertain. No
automatic failover or dual writes. The old copies can be stale. Never add
new secrets there. Keep the repositories until a separate retirement decision.

### Named fields in HQ

New secrets start with Login (Username and Password). Choose another preset or add individual values and files. The gray ID follows the name until
save. Copy the saved ID from the list and find exact bindings under **For scripts**.
Agents still use `morpheus credentials list` and `run` against their enrolled manager.
A descriptive label belongs in Other. Never paste a value into the name or label.
Changing the name keeps the ID, bindings, aliases, project selection and version pins.
New entries apply across the manager. A separate manager requires separate host
authorization, deployment and agent enrollment. Never pass a browser-supplied Google
project to the writer or combine personal and shared credentials in a command.

The first catalog mutation checks recovery capacity and adds a display annotation with
IDs and labels, aligned with the entries and fields in the same revision. Existing CLI
readers still parse the original entries. Do not run an older writer or an importer that
replaces annotations after cutover. Freeze writes on rollback until the writer supports
both annotations. If a legacy catalog lacks recovery space, it withholds IDs and still permits deletion and restore. If capacity runs out, leave the catalog intact and plan additional
storage before retrying. Keep the declared Git companion available only for authorized
outage recovery until each operator has verified the new path.

The team editor lists enrolled addresses inline under **Admins with access**.
The display does not change any authority.

The HQ editor groups each field and offers Undo for removed draft values until save or preset replacement. Hosts may set workspaceLabel on Secrets and theme the action, links, selected preset, field header and muted text with the --mhs-* variables in styles.css.
