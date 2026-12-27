# Morpheus

Morpheus is an opinionated system for building and running companies with agents.
It gives one owner or a small group of trusted collaborators a shared way to turn
a product idea into working software and keep improving it across projects.

- **Start a project.** `morpheus init` creates the repository structure, operating
  records and agent instructions. `morpheus web init` handles the website, Firebase
  setup and private HQ. Each project owns its design, data and access decisions.
- **Build an Apple app.** Try the [iOS starter](examples/ios/) or bring a native target and adopt the
  [Swift packages](docs/swift-packages.md), QA tools and reusable workflows
  that fit its platforms. The initializer does not create an Xcode project.
- **Keep decisions useful.** [Search project records](docs/runbooks/context-search.md)
  for earlier work and its corrections. [Work Station](work-station/README.md)
  connects people and agents in an HQ. Projects control membership and deployment.
- **Share a fix.** Put common behavior in a maintained package or workflow.
  [How an update reaches a project](architecture.md#18-distribution-three-mechanisms)
  depends on what it consumes and which version it runs.

See the [architecture](architecture.md) for the operating model and the
[roadmap](hq/product/roadmap/) for current work.

The name comes from the Greek god who gives shape to formless things, from *morphē*, “form.”

## Install

```sh
git clone https://github.com/cpheinrich/morpheus.git ~/code/morpheus
cd ~/code/morpheus
pnpm install --frozen-lockfile && pnpm compile
node dist/cli/index.js self install
```

`self install` packs the reviewed checkout and copies it into the global npm package directory, so
`morpheus` works from any project without depending on that checkout. There is no published package
— see the licence below. Later updates need no source checkout:

```sh
morpheus self check
morpheus self update
morpheus self auto-update enable
```

`self update` builds current `main` in a disposable clone, installs the copied package with its
commit receipt, and removes the clone. It never pulls, rewrites, or becomes linked to active work.
`self auto-update enable` remembers device-level consent and installs managed `post-merge` and
`post-rewrite` blocks across the local Morpheus project registry. They preserve existing hooks and
run the same disposable update after later pulls or rebases only when the installed commit is
stale. `morpheus self auto-update disable` removes only Morpheus's managed blocks.

Projects also carry a version-independent first-use bridge. Their session hook runs
`.morpheus/session-start.sh`, which only inspects the installed CLI. If the CLI predates `self`, the
agent asks for consent and, after yes, runs `sh .morpheus/bootstrap.sh enable`. That script installs
the reviewed lockfile in a disposable current-main clone, invokes its committed CLI rather than the
stale binary, installs the standalone package, registers the project, and enables the same managed
Git hooks. No records the choice without installing anything.

Finish the trusted-device bootstrap from either Morpheus or a Morpheus project:

```sh
morpheus codebase-memory install
```

That command is idempotent. It installs Morpheus's reviewed pin of the official
`codebase-memory-mcp` package when the binary is absent or at another version, configures supported local agent clients,
enables automatic indexing and watching, fully indexes the exact checkout, and then verifies the
index against its current Git HEAD. `morpheus codebase-memory install --check` and
`morpheus doctor` report drift without repairing it.

The global Morpheus CLI is a self-contained copy with a receipt naming the exact reviewed commit.
`morpheus context brief` and `morpheus doctor` compare that receipt to current `main`; neither
updates it. On a device where the user has enabled auto-update, Git hooks call `self ensure` after
pulls and rebases. Morpheus never executes a registry `latest`: the update installs reviewed
Morpheus `main`, and codebase-memory advances only through an ordinary reviewed Morpheus change.

Register each project once so ids and prefixes stay unique:

```sh
cd ~/your-project && morpheus registry add
```

## What works today

```sh

morpheus pm validate                      # validate hq/product frontmatter against the schemas
morpheus pm index                         # retire legacy roadmap tables; refresh goal/request indexes
morpheus pm new roadmap "Ship analytics" --priority P1
morpheus web status                       # what the web surface has, and what it is missing
morpheus web init                         # provision the cloud resources, then scaffold the site
morpheus research-library init --project <id> --bucket <bucket>
morpheus research-library push [slug]     # immutable bundle + verified HTML reader
morpheus firebase auth setup --project <firebase-project> --domain <public-origin>
morpheus firebase auth check --project <firebase-project> --domain <public-origin>
morpheus codebase-memory install             # trusted-device bootstrap, safe to re-run
morpheus codebase-memory install --check     # verify operational mode without changing it
```

Web projects can import the build-time, browser, optional PDF, and React pieces of private HQ
search from `morpheus-kit/hq-search` subpaths. The source catalogue and auth gate stay project-owned.
`morpheus-kit/section-links/react`, mounted once in the HQ layout, gives every section heading a
copyable `#section` link on keyboard focus, tap or hover.
Private-library catalog parsing and verified browser downloads are available from
`morpheus-kit/research-library`; Babel remains the independent converter.

`morpheus web init` is the website initializer. It provisions the GCP project, Firebase,
Firestore, the registered web app and the Workload Identity that a Vercel deployment
authenticates as, then scaffolds the code that depends on them: a Next.js app if there is none,
**email waitlist capture on the home page**, and **`/hq` behind Google sign-in**, gated on the
same `role` custom claim that Firestore rules read.

It never overwrites. Every existing file is skipped and reported, so the same command creates a
site from nothing and adds the missing half to one that has been live for months — it will not
touch a working home page. The Firebase-dependent half is written **only once a Firebase project
is real**: a sign-in page holding a placeholder config looks finished and cannot work.

This is deliberately not part of `morpheus init`, which scaffolds the repository and provisions
nothing so it can never be blocked on a token.

After a successful setup, Morpheus records the normalized origin and user-visible OAuth support
identity in `morpheus.json` as `publicDomain` and `supportEmail`. Later runs reuse both values and
report authorized domains that are no longer expected so an operator can decide whether to revoke
them. Add legitimate preview or secondary Auth hosts to `authorizedDomains` (hostnames only) so
they remain part of the expected set. The check refuses to report Google sign-in ready when the
public origin is unknown.

Not yet implemented:

```sh
morpheus init acme     # interactive wizard → new repo, fully scaffolded
morpheus add android   # bolt a new surface onto an existing project
morpheus upgrade       # pull newer templates and kit into an existing project
morpheus doctor        # verify a project matches current conventions
```

## What to expect

Initializing a project with Morpheus costs more up front than starting from a blank repo. You
answer a wizard, credentials get provisioned, and structure exists before there is anything to
put in it.

The return is compounding, and it arrives in three waves:

1. **Immediately** — agents are not blocked. Credentials are in place, the repo layout is
   predictable, and CI works on the first push. Most of the friction in a young project is an
   agent waiting on an auth step a human has to perform.
2. **Within weeks** — the structure itself does work. Having to state the audience, the
   boundaries, and the goals before writing code produces a cleaner result for the same reason
   an outline does, or a test written first. Schematizing the business is not overhead; it is
   the thinking, done where it can be reused.
3. **Over months** — memory accumulates. Decisions, worklogs, and customer data mean an agent
   starting today knows what was tried in March and why it was abandoned.

Worth it for a single project on point 2 alone. Across several, the reuse makes the first two
waves nearly free.

## Editing

Everything Morpheus manages is plain markdown with YAML frontmatter, so **any editor works** —
the tooling is deliberately editor-agnostic and nothing here depends on a particular one.
Validation happens in CI, not in the editor, which is what keeps the choice open.

## Documentation

**[`architecture.md`](./architecture.md)** — the complete specification: principles, project
structure, canonical tool choices, the agent operating model, credential bootstrap, and
secrets convention. Read that first; this file is only an index.

[`AGENTS.md`](./AGENTS.md) is the entry point for agents working in this repo.

## Scope and expectations

Built for my own projects and shared with a few family and friends. The source is public
because that is simpler than keeping it private, not because it is a product.

There is no support, no roadmap commitment, and no stability guarantee. Conventions are
deliberately opinionated and mostly non-negotiable — the whole point is trading configurability
for consistency, which makes it a poor fit for anyone whose stack differs from mine.

## License

**[PolyForm Noncommercial 1.0.0](./LICENSE.md)** — source-available, not open source.

Free for any noncommercial purpose: personal projects, hobby work, research, and study.

**Commercial use requires a separate license.** That includes using Morpheus to build or
operate anything intended for commercial advantage or monetary compensation. If you want to
use it commercially, open an issue.

Contributions are not being accepted at this time, so that relicensing stays possible.
