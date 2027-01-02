# Morpheus — Architecture

This is the specification. It states what Morpheus is, what a project it creates looks like, and
why each choice was made. Decisions carry their reason; they do not carry the argument that
produced them. Genuine unknowns are collected in [§21](#21-open-questions).

Read it top to bottom the first time: Part I is what this is, Part II is the shape of a project,
Part III is how work actually happens, Part IV is the subsystems, Part V is how Morpheus itself
gets built.

---

# Part I — Orientation

## 1. What Morpheus is

Morpheus is an opinionated, agent-operated system for building and running products
and companies. It turns an owner's preferences into defaults that people and agents
can apply, inspect and improve across projects. A new agent should be able to find
the governing decision, understand the project’s exceptions and verify the result
without reconstructing an old conversation.

### Who this is for

Design for one owner or a small trusted group working with many agents. A different
owner can adopt the same conventions. Trust makes coordination simpler. Identity,
authority to act and evidence that an action succeeded remain separate. A Work
Station reply records a decision. The host still checks who can access the resource,
and the release owner verifies what reached users.

### What belongs where

| Owner | Responsibilities |
|---|---|
| Service provider | Model inference, source hosting, identity services, cloud storage, distribution and other native capabilities |
| Morpheus | The common stack, integration code, workflows, QA, conventions for durable context and ways to verify them |
| Project | Product behavior, branding, data model, environment selection, authorized people and resources, and acceptance evidence |

Apple apps are a primary use case. An iPhone app might share Screen QA, Firebase
services, a website and private HQ with its peers. A Mac app can keep its offline
behavior. A TV app can use the same build workflow while retaining remote navigation.
Choose the common stack as the starting point. Share a contract when real callers
can evolve together and keep the differences visible in the consuming project.

A repeated correction is a useful test. Could a change to a shared convention or
dependency prevent the next occurrence? Record the decision where it applies.
For a shared change, verify what each project actually adopted. Keep personal
profiles, private project data and credentials within their authorized boundary.

## 2. Design principles

1. **Agents are the primary operator; humans review.** Every artifact is chosen for legibility to
   an agent first. Markdown over databases. Files over GUIs. SQL over proprietary APIs.

2. **One obvious place for everything.** An agent should infer a file's location from its purpose
   without searching. Directory names are plain nouns.

3. **Canonical choices, stated once.** The stack is decided here. Projects do not re-litigate it.
   Deviations are recorded in the manifest, not discovered by reading code.

4. **Import, don't sync.** Where two places need the same fact, one owns it and the other imports
   it. Copying with a sync step is drift waiting to happen.

5. **Reusable code is a dependency, never a copy.**

6. **Templates are copies and that is fine.** Scaffolding is a starting point; projects diverge.
   Do not build machinery to keep templates in sync — build machinery to *add* new ones (§18).

7. **The human checks in once or twice a day.** Anything requiring human input queues rather than
   blocks. Agents must always have work available that needs no approval.

8. **Buy where the vendor holds a regulatory, data, or platform moat; build where the vendor's
   value is collaboration UX we do not need.**

9. **Instructions are advisory; CI is enforcement.** Anything that genuinely must happen on every
   PR is a check, not a sentence in a markdown file.

10. **Extract on the second use, never the first.** Nothing enters the kit until a second project
    needs it. A wrong abstraction propagates into everything that adopts it.

11. **Simplicity first; complexity is earned.** Every design, from a small feature to a delivery
    pipeline, starts from the simplest version that meets the requirements and gets one more
    simplification pass before it is built. A component, state, configuration option, check, gate
    or approval step is added when the system's observed behaviour shows it is needed, not because
    it might be. When two designs give the same result in the common case, the one with fewer parts
    and fewer lines wins, because it is likelier to work and easier to repair. Principle 9 decides
    how a necessary rule is enforced; this one decides whether the rule should exist. A requested
    safeguard is read at its narrowest reasonable scope. Only a check that protects users, such as
    tests, device gates, or signing and upload verification, may block; quota, approval and
    bookkeeping checks warn. Agents ask before tightening a safeguard, and removing an existing one
    is a recorded decision rather than a side effect. Reviewers hold changes to the same standard
    (rung 2, §9). A simpler equivalent is a minor finding. A gate, approval step, state, option or
    mechanism that the requirements do not need is a substantive one.

---

# Part II — The shape of a project

## 3. Project structure

```
acme/
├── README.md                  # human entry point
├── AGENTS.md                  # agent entry point — canonical instructions
├── CLAUDE.md                  # symlink → AGENTS.md
├── morpheus.json              # project manifest (§4)
├── package.json               # workspace root
├── pnpm-workspace.yaml
│
├── apps/                      # deployable surfaces
│   ├── web/                   # Next.js — always present
│   │   └── tests/             # unit + component tests, colocated
│   ├── ios/                   # SwiftUI — optional
│   │   └── Tests/
│   ├── backend/               # workers, services, scheduled jobs — optional
│   └── hardware/              # designs, BOM, vendors — optional (§19)
│
├── packages/
│   └── shared/                # cross-surface: tokens, schema, generated types
│
├── hq/                        # the business layer — rendered at /hq
│   ├── brand/                 # identity, voice, visual system, messaging, assets
│   ├── product/               # goals, roadmap, feature requests
│   ├── marketing/             # SEO, ASO, social, content
│   ├── finance/               # revenue/expense model, dashboard config
│   ├── ops/                   # strategy, legal, contracts, vendors, procurement
│   ├── support/               # macros, escalation policy, known issues
│   └── inbox/                 # per-person status exchange (§7.5)
│
├── qa/                        # cross-surface QA (§9)
├── docs/                      # engineering documentation (§15)
├── infra/                     # deploy config, environments, IaC (§14)
├── .agent/                    # agent records (§7.5)
├── .claude/                   # skills, commands
├── .github/workflows/         # ci.yml, deploy.yml, agent-*.yml
└── local/                     # gitignored scratch
```

### `apps/` and `hq/`

**`apps/` runs as the deployed product; `hq/` is read, decided, and written down.**

Named `hq/` rather than `company/` because not every project is a company — `cpheinrich.com` is
personal, Morpheus is an internal tool — and because it makes the naming coherent across all three
layers:

```
hq/               the data          (markdown in the repo)
/hq               the view          (route in apps/web)
morpheus-kit/hq   the renderer      (package)
```

Whatever is in `hq/` is what `/hq` shows. Where `apps/` needs a fact from `hq/`, it imports rather
than copies (§12.3).

`apps/backend/` is the conventional home for a deployable product surface with no client UI: a
worker, scheduled job, inference service, execution loop, or similar long-running system. Name the
directory for that stable role rather than for one company's implementation (`trader/`, `bot/`).
Code that is imported by two or more surfaces still belongs in `packages/shared/`; code that runs
as the product belongs in `apps/backend/`, even when no other surface imports it.
That boundary is about ownership, not language: a non-TypeScript backend treats the canonical
schemas in `packages/shared/schema/` as contracts and conforms manually until a generator for its
language exists; it does not need to import the TypeScript package.

### Project kinds

Not every project needs every subtree. `morpheus.json` carries a `kind` that determines what gets
scaffolded and what `doctor` expects to exist.

| | `company` | `personal` | `internal` |
|---|---|---|---|
| Example | Darwin, Evo, Lakina | cpheinrich.com, heinrich.money | Morpheus |
| `hq/brand/` | ✅ | ✅ | — |
| `hq/product/` | ✅ | ✅ | ✅ |
| `hq/marketing/` | ✅ | ✅ | — |
| `hq/finance/` | ✅ | — | — |
| `hq/support/` | ✅ | — | — |
| `hq/ops/` (legal, contracts, vendors) | ✅ | — | — |
| `hq/identity/` | — | ✅ | — |
| Chatwoot inbox | ✅ | — | — |
| `/hq/investors` | ✅ | — | — |

**`personal` is the wizard default**, because most projects here are solo and the common case
should need the fewest answers. `company` is the deliberate choice when collaborators, revenue, or
legal entities are involved.

A **personal** project has no customer support and no corporate legal — a person does not have
terms of service with themselves. It has `hq/identity/` instead: contact details, professional bio,
licence and consent notes for photography, and anything else the site must state truthfully about a
real person.

An **internal** project is the minimal case: a roadmap and nothing else.

`kind` sets defaults, not limits — `morpheus add support` can bolt a support inbox onto a personal
project that grows one.

### `packages/shared/`, not `apps/shared/`

`shared/` is not a deployable surface, so it does not belong under `apps/`. It holds everything
consumed by two or more surfaces:

```
packages/shared/
├── tokens/semantic.json    # semantic mapping only — ownership in §12.1
├── generated/              # Style Dictionary output
│   ├── web/tokens.css, tokens.js, tokens.json
│   └── ios/Tokens.swift
├── schema/                 # Product contracts: analytics events and database shapes
│   ├── analytics.ts
│   └── *.schema.ts
├── generated/schema/       # codegen output
│   ├── web/types.ts
│   └── ios/Models.swift
└── messaging.json          # taglines, mission, audience — imported by web (§12.3)
```

## 4. The project manifest

`morpheus.json` — written by the wizard, read by agents. There is no `stack` block; the stack is
canonical and lives in this document. Only *deviations* are recorded.

```jsonc
{
  "morpheusVersion": "0.1.0",
  "name": "evo",
  "displayName": "Evo",
  "kind": "company",                 // company | personal | internal (§3)
  "org": "darwin-health",            // groups sibling repos (§17); omit for personal/internal
  "domain": "evo.med",
  "stagingDomain": "staging.evo.med", // only with a staging Firebase project (§13.2)
  "description": "One-sentence description.",
  "surfaces": { "web": true, "ios": true, "backend": false, "hardware": false },
  "integrations": ["firebase", "stripe", "posthog", "github", "slack", "openseo"],
  "accounts": { /* which identity per service — see §13.3 */ },
  "hq": {
    "route": "/hq",
    "allowlist": ["you@example.com"],
    "investorAllowlist": []
  },
  "review": {
    "visualEvidence": {
      "enabled": true,
      "include": ["apps/web/**/*.tsx", "apps/ios/**/*.swift"],
      "exclude": ["apps/web/**/*.test.tsx", "apps/ios/**/*Tests/**"]
    }
  },
  "inherits": {                       // §17 — what comes from the parent company
    "legal": "darwin",
    "hr": "darwin"
  },
  "deviations": [
    { "choice": "hosting", "value": "cloudflare", "reason": "..." }
  ]
}
```

The manifest names *which* identity a project operates as; the values live in Secret Manager
(§13). An agent opening the repo reads this and knows which account it is — the thing that most
often goes wrong when one person runs several companies.

`surfaces` is an optional, advisory declaration for agents; it does not make a surface mandatory or
cause `init` to scaffold an application directory. Projects record only the surfaces they need.

`review.visualEvidence` is default-on in the scaffold. `include` and `exclude` are explicit,
repo-relative glob contracts; exclusions win. This makes the blocking fact exact — a declared path
changed — without pretending CI can determine whether rendered pixels changed. An established
manifest with no block warns during the staged rollout, then `morpheus init` adds the default
without replacing authored review settings. A repository with no meaningful rendered surface can
set `enabled: false`, but must carry a substantive `reason` beside the opt-out.

## 5. Where each business function lives

| Function | Location | Form |
|---|---|---|
| Web product | `apps/web/` | Next.js app |
| iOS product | `apps/ios/` | SwiftUI app |
| Android product | `apps/android/` | Deferred — bolt-on template later |
| Backend product | `apps/backend/` | Worker, service, scheduled job, inference or execution loop |
| Design tokens | `hq/brand/tokens.json` → `packages/shared/` | DTCG JSON → generated (§12.1) |
| Shared product schemas | `packages/shared/schema/` | Analytics contracts and database TS source → generated types + rules |
| Brand messaging | `hq/brand/messaging.json` | Imported by web |
| Analytics | PostHog Cloud + `/hq` KPIs | SaaS + dashboard |
| Automations | `.agents/skills/`, `.claude/skills/`, `.github/workflows/` | Skills + Actions |
| Staging | Vercel preview per PR | Ephemeral — no permanent staging environment |
| Unit tests | `apps/*/tests/` | Colocated |
| E2E tests | `qa/e2e/` | Playwright |
| QA checklists, acceptance | `qa/` | Markdown |
| Security posture | `qa/security.md` | Markdown |
| Cloud infra | `infra/` | Config + IaC |
| SEO | `hq/marketing/seo/` | Docs + OpenSEO |
| ASO | `hq/marketing/aso/` | Docs + AppTweak MCP + connected console data when available |
| Marketing content | `hq/marketing/content/` | Markdown |
| Organic social channels | `hq/marketing/{instagram,linkedin,x,reddit}/` | Account record + platform guidance + drafts/scripts |
| Virtual AI CMO | `hq/marketing/README.md` | Cross-channel evidence, prioritization and learning loop |
| Analytics initialization | `hq/marketing/analytics.md` | Decision, privacy, provider and verification brief |
| Launch planning | `hq/marketing/launch-plan.md` | Website plan + placeholder for a future app plan |
| Identity, mission, audiences | `hq/brand/strategy.md` | Markdown |
| Finance | `hq/finance/` → `/hq/finance` | Config + dashboard |
| Legal, contracts, ToS | `hq/ops/legal/` | Markdown + PDFs |
| Vendors, procurement | `hq/ops/vendors/`, `apps/hardware/` | YAML |
| Secrets | `secrets.manifest.json` + GSM | Manifest; values external (§13) |
| Customer support | Chatwoot + `/hq/support` | Self-hosted + dashboard |
| Agent instructions | `AGENTS.md`, `.agents/skills/`, `.claude/skills/` | Markdown |
| Agent records | `.agent/` | Markdown (§7.5) |
| Goals, roadmap, requests | `hq/product/` | Markdown (§8) |
| Engineering docs | `docs/` → `/hq/docs` | Markdown + Mermaid |
| HR | Google Workspace + Gusto | External |
| Investors | `/hq/investors` | Dashboard view |

## 6. Canonical tool choices

### Bought

| Function | Choice | Why not first-party |
|---|---|---|
| Auth, database, storage, push, crash | **Firebase** | Mobile services bundle is irreplaceable |
| Payments | **Stripe** | Regulatory surface |
| Banking | **Mercury** | |
| HR / payroll | **Gusto** | Compliance surface |
| Email, accounts | **Google Workspace** | Human mailboxes — not application email |
| Code hosting, CI, packages | **GitHub** | Substrate for everything else |
| Messaging | **Slack** | Agent notification target |
| DNS, CDN, public media | **Cloudflare** | CDN, R2 (§14.3), admin email — and DNS for every domain, see §6.1 |
| Domain registration | **Porkbun**, or **Cloudflare** where it carries the TLD | §6.1 |
| Customer email | **Resend** | Anything a customer receives — auth mail, receipts, product email. See below |
| Admin & internal email | **Cloudflare Email Sending** | Operator and agent notifications — see below |
| SEO research | **OpenSEO** | Data moat — see §6.2 |
| ASO research | **AppTweak** | App-store keyword, competitor, review and connected-console research — see §6.2 |
| Agents | **Claude + Codex** | |
| Error tracking | **Sentry** | |
| Web hosting | **Vercel** | §10.2 — every web surface, every size. Not Cloudflare Pages |
| Product analytics | **PostHog Cloud** | §10.3 |
| Hardware | **Macs** | |

**Application email splits by audience, not by vendor loyalty.**

**Anything a customer receives is Resend's** — verification links, password resets, receipts,
product email. Customer mail is deliverability-critical: the first message a new domain sends is
a password-reset-shaped email to a stranger's Gmail, and whether it lands in the inbox is the
whole feature. Resend earned the row on Evo's launch day — domain verified in under an hour,
auth mail delivered to the inbox (not spam) from a domain that had never sent email, and the
`deliver()` semantics the consumer-auth scaffold's tests now pin were field-tested the same day.
That evidence is worth more than vendor consolidation for the mail that customers judge.

**Anything an operator or agent receives stays Cloudflare's.** Email Sending is a service inside
a vendor already load-bearing for every domain's DNS (§6.1) and R2 media, reachable as a plain
bearer-token REST endpoint. Internal notifications have no sender-reputation stakes — the
recipients are your own mailboxes — so the already-in-the-stack vendor wins by default there.

Both are one seam in the scaffold (`deliver()` in `lib/email/send.ts`), so neither choice ties a
project's code to a provider. A project that departs from either row records a `deviations`
entry (§4).

Note the distinction the table makes: **Google Workspace is human mailboxes; Resend and
Cloudflare are application email.** Conflating them is how `cpheinrich.com` came to pick a
provider per-project instead of reading one off the spec.

### 6.1 Domains: DNS and registration are separate decisions

**DNS is Cloudflare. Always. There is no second option and it is not a per-project question.**

Every zone lives in Cloudflare, whoever the registrar is. One console, one audit log, one place an
agent looks to answer "where does this domain point". A project that puts DNS at its registrar has
made a mistake, not a choice, and it should be moved.

**Registration is a different question, because no single registrar carries every TLD.** That is the
reason this section exists: treating registration and DNS as one decision is what produced the
earlier claim that Cloudflare was "the registrar for every domain", which was never true.

Approved registrars, in order of preference:

| Registrar | Use when |
|---|---|
| **Cloudflare Registrar** | It carries the TLD — at-cost renewals, and DNS is already there |
| **Porkbun** | Cloudflare does not carry the TLD, which is most of the long tail |

Anything else is a deviation. Domains found at another registrar get transferred to one of these,
subject to the ICANN 60-day post-registration lock and whatever `clientTransferProhibited` state the
losing registrar has set — that status is a switch in the registrar's own panel, not a waiting
period, so check it before assuming a domain is stuck.

**Setting up a domain, in order:**

1. Register at Cloudflare if it carries the TLD, otherwise Porkbun.
2. Add the zone to Cloudflare — *Connect a domain*, not *Transfer*. Choose **manual** DNS import: a
   freshly registered domain's only records are the registrar's parking, and automatic import copies
   them into the new zone, where they then compete with the real ones.
3. Point the registrar's nameservers at the Cloudflare pair.
4. Add records in Cloudflare. Apex to Vercel is an unproxied CNAME — orange-cloud proxying puts
   Cloudflare's certificate in front of Vercel's and breaks the domain. Cloudflare flattens the apex
   CNAME, so no A record is needed, and none should be added: Vercel's IP range changes underneath it.
5. Delete the registrar's parking records once the zone is live.

**Known deviations today.** Recorded rather than left implicit — a deviation nobody wrote down is
indistinguishable from the canonical choice, which is exactly how the "Cloudflare is the registrar
for every domain" claim survived unchallenged.

| Domain | Deviation | Note |
|---|---|---|
| `heinrich.la` | **DNS at Porkbun**, not Cloudflare | The domain that motivated this section; still unmoved |
| `cpheinrich.com` | Registered at **Tucows** | Not on the approved list; DNS is correctly at Cloudflare |
| `darwin.health` | Registered at **Sav.com** | 60-day lock expired; `clientTransferProhibited` still set |

**Why not DNS at the registrar, concretely.** Porkbun's DNS editor is a staging form that does not
list a zone's existing records, so there is no way to see what is actually configured, or to
remove a
parking record, from its UI. That is not a knock on Porkbun as a registrar — it is why DNS does not
live there.

### 6.2 Search: SEO is OpenSEO, ASO is AppTweak

Two separate disciplines, two separate tools, and agents must not substitute one for the other.

| Discipline | Tool | Scope |
|---|---|---|
| **Website SEO** | **OpenSEO** | Keywords, SERPs, backlinks, rank tracking, site audits, Search Console, AI-visibility |
| **App store ASO** | **AppTweak MCP** | Store keywords, organic results, ranks, metadata, competitors, reviews, charts and connected-console performance where available |

**Any request about ranking a *website* goes to OpenSEO. Any request about ranking an *app* goes
to AppTweak.** The two vocabularies overlap enough — "keywords", "rank", "competitors",
"visibility" — that an agent reaching for the wrong one will return plausible, wrong numbers:
app-store search volume and Google search volume are different quantities that look identical in
a table.

Supersedes: [the earlier primary ASO choice](.agent/worklog/2026-08-05-swap-seo-aso-tools.md#seo-and-aso-canonical-tools-become-openseo-and-appeeky).

OpenSEO supersedes Semrush for website research.
**AppTweak supersedes Appeeky as the primary ASO research source.** AppTweak MCP can examine
public store data, followed workspaces and competitors, and connected App Store Connect or Play
Console performance when the integration and plan expose it. Its Volume Estimate, difficulty,
Chance, reach, and market measures are estimates; connected-console acquisition is first-party
measurement and may lag while syncing. Every audit records store, country, language, device,
metric definition and observation date. Use the [AppTweak ASO skill](.agents/skills/apptweak-aso/SKILL.md)
for the research workflow and current [Apple metadata limits](https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information)
for iOS copy. AppTweak MCP is included in ASO Intelligence plans; a separate API plan is not
required for this MCP workflow. Access and personal-credit limits still apply.

The `morpheus product-research aso` CLI described in §12 remains a **legacy Appeeky REST fetcher**
using `APPEEKY_API_KEY`; it has not been migrated to AppTweak and is not evidence for current
AppTweak policy. Earlier Appeeky studies and decisions remain historical records. Neither
research access nor a connected console grants permission to change store metadata, ads or
review responses.

**Search Console setup is part of website SEO setup, not a later human errand.** The agent first
tries to create or open the domain property in the authenticated browser, complete verification,
submit the sitemap, inspect indexing plus Manual actions and Security issues, and request indexing
for a small set of launch-priority URLs. A request entering Google's crawl queue is recorded as a
request, never as proof of indexing. The project-local checklist and dated operating record live in
`hq/marketing/seo/`.

If the browser cannot proceed, the agent asks for the **smallest exact prerequisite** — the named
Google identity to sign into, an interactive security check, Search Console permission, approval
for an external DNS change, or a choice between genuinely ambiguous identities — and resumes once
it is supplied. It does not replace the attempt with generic click instructions, ask for a password
or verification code in chat, or mark setup complete because access could not be checked. This is
the browser-reachable-work rule in §7.3 applied to SEO. Search Console is Google's operational
indexing surface; OpenSEO remains the research surface, and neither substitutes for the other.

Every user-facing project starts with `hq/marketing/seo/strategy.md`. It is an initialization
brief, not a synthetic strategy: an agent replaces it only after recording current site, OpenSEO,
Search Console, audience, competitive, safety and editorial evidence. The strategy states the
discovery thesis, current baseline, query-to-page portfolio, exclusions, technical/trust work,
authority plan, measurement cadence and phased milestones. Search estimates stay directional and
unknown state stays unknown.

`hq/marketing/launch-plan.md` connects that strategy to a staged website launch: readiness gates,
assets, channels, exact approvals, placements, measurement and stop conditions. Its app section is
deliberately a placeholder until a real build, store identity, listing, privacy disclosures,
screenshots, analytics and release candidate exist. At that point AppTweak supplies ASO evidence;
OpenSEO website data is not reused as app-store demand data. A launch plan prepares external
actions but never authorizes publishing, posting, outreach, account creation, spending or store
submission.

Every user-facing project also starts with `hq/marketing/instagram/`, `linkedin/`, `x/`, and
`reddit/`, whether or not those accounts exist yet. Each channel README holds the public account
identity, current platform-native creation and measurement guidance, and the boundary for future
scripts. The empty account fields are a deliberate setup reminder. Credentials, recovery methods,
session material, and private tokens never belong there.

Together these records form the operating surface for a virtual AI CMO. Its continuing loop reads
product analytics, Search Console, OpenSEO or AppTweak evidence, channel analytics, customer
language, market movement, and competitors; distinguishes attention from qualified traffic and
product outcomes; proposes a small cross-channel portfolio; adapts truthful work to each platform;
and records results back into research, experiments, content, and the roadmap. GEO and AI-answer
visibility are part of that portfolio, grounded in the same product truth and source evidence as
SEO rather than a separate collection of unsupported claims.

Continuing work does not mean unattended publication. Automation defaults to research, drafting,
validation, metric collection, or dry-run mode, with an exact account, current rules/API access,
duplicate prevention, and an audit trail. Posting, replying, direct messaging, outreach, spending,
account creation, and credential changes follow the project's explicit approval policy. Votes,
follows, fake engagement, unsolicited interaction, and rule evasion are never automated.

### Built and maintained in Morpheus

| Function | Why build it |
|---|---|
| Internal dashboard (`/hq`) | Every alternative is built for teams; we need one pane agents write to |
| Project management | Goals/roadmap/requests as markdown in git beats any API |
| QA tracking | Checklists next to the code they check |
| Automations | GitHub Actions + skills; no Zapier |
| Review queue | GitHub PRs + `decision` issues (§7.4) |
| Investor reporting | A view over the same data, gated differently |

### Self-hosted

| Function | Choice | Notes |
|---|---|---|
| Customer support | **Chatwoot** | §16 — at `support.<domain>`, surfaced in `/hq/support` |

### Stack defaults

Next.js (App Router) · React · TypeScript · Tailwind · pnpm · Style Dictionary (DTCG) ·
Vitest + React Testing Library · Playwright (E2E) · SwiftUI · uv + ruff + pytest where Python is
needed.

---

# Part III — How work happens

## 7. The agent operating model

### 7.1 Instruction layering

- **`AGENTS.md` (root)** — canonical, project-wide. `CLAUDE.md` is a committed symlink to it, so
  Claude and Codex read exactly one file. `morpheus init` writes it once, from `agents()` in
  `src/init/templates.ts`; later template guidance reaches a project by hand, and `morpheus doctor`
  names the rules that have not arrived. The marked region an upgrade command could rewrite
  (§18.3) is not built.
- **It holds what every task needs, sized against what each loader does** (vendor documentation
  and Codex source read 2026-11-12; links in `.agent/learned.md`):
  - *Codex* concatenates `AGENTS.md` (or a directory's `AGENTS.override.md`) from the Git root
    down to the directory it was launched in, and stops at `project_doc_max_bytes`: 32 KiB by
    default, for the whole chain, cutting the file that crosses it. Content past the budget never
    reaches a Codex session and nothing in the session says so. This is the hard limit, so
    `doctor` warns when a root file exceeds it; the 16 KB scaffold and 20 KB Morpheus budgets held
    by tests leave room for a nested file.
  - *Claude Code* loads each `CLAUDE.md` from the launch directory upward whole (it skips only a
    file over 4 MiB) and recommends under 200 lines per file because longer files are followed
    less reliably. That is advice about adherence, not a cap.
  - *The symlink stays.* Since v2.1.277 Claude Code can read `AGENTS.md` directly, but only when
    no `CLAUDE.md` or `CLAUDE.local.md` exists in the launch directory or any directory above it.
    Removing the symlink would drop the project's instructions for older clients and for any
    checkout under a directory that has its own `CLAUDE.md`. Windows collaborators would need an
    `@AGENTS.md` import instead, because Git checks a symlink out as a one-line text file there.
- **`apps/web/AGENTS.md`** — surface-specific detail, never a rule every session must follow.
  Codex adds a nested file only when launched in or below that directory, not when a session
  started at the root edits files there. Claude loads a nested file when it first reads a file in
  that directory, and because the root `CLAUDE.md` turns direct `AGENTS.md` reading off, only
  through a sibling `CLAUDE.md` (a symlink or a one-line `@AGENTS.md` import).
- **`.agents/skills/`** — repository-owned Codex skills: named, repeatable procedures shared by
  everyone who clones the project.
- **`.claude/skills/`** — repository-owned Claude skills where that provider needs the same kind
  of discoverable procedure. `launch-company` owns the cross-provider greenfield path from an
  optional domain purchase through a verified public site and role-gated `/hq`; provider
  commands remain the deterministic implementation beneath it.
- **The loaders' local `SKILL.md` frontmatter is the project skill index.** Morpheus does not add a
  second `morpheus-skills.json` whose names and descriptions could drift. One typed registry in
  `src/project-skills.ts` classifies each reusable skill's providers, project kinds and distribution
  mode; it derives descriptions from the rendered frontmatter and drives `morpheus init`,
  `morpheus skills list [--json]` and the idempotent `morpheus skills sync [--check]`. Sync adds
  only missing entrypoints and reports malformed existing ones without overwriting project-owned
  files. A test compares the registry with both canonical skill directories, so adding a canonical
  skill without declaring it project-facing or Morpheus-only fails CI instead of disappearing from
  older projects.
- **`browser-automation`** directs agents to finish authorized website and console work before
  asking for a human-only step, starting with available integrations in the intended Brave profile
  when a browser is needed. `scripts/sync-skill-guides.mjs` generates the Claude mirror and bundled
  text from the canonical `.agents/skills/browser-automation/SKILL.md`. `morpheus init` installs
  full copies for both providers in every project kind, so either loader can read the skill offline.
  After release, update the standalone CLI on rollout devices through the existing
  [device update paths](docs/runbooks/device-bootstrap.md). In each existing project's claimed
  checkout, run `morpheus skills sync` and `morpheus skills sync --check`, inspect both copies,
  and deliver them through that project's normal review path. Other devices receive the committed
  skill files on pull. Later revisions to full copies travel through reviewed project edits because
  sync preserves existing files.
- The shared Sentry bug-triage skill is a pointer for both providers and every project kind. Its
  canonical guide directs app bug investigations to relevant Sentry events and requires nonfatal
  capture for important handled iOS errors. Missing Sentry MCP access or iOS SDK integration is
  surfaced to the human rather than treated as an empty error feed.
- **`agentic-cto`** is how an agent runs an outcome delegated with authority and a budget: a
  written mandate, design before building, parallel delegation, a reserved spend ledger, evidence
  before claims, and the gates a mandate never opens. Its canonical files live only in Morpheus's
  two skill directories and `morpheus cto guide` prints them; `morpheus init` gives every project
  kind a one-file pointer to that command, while `morpheus skills sync` adds it to an older project.
  Morpheus's `references/provenance.md` traces each rule to the direction it came from.
- **`visual-design`** supports early planning when relationships clarify architecture,
  workflows/pipelines, async handoffs, state transitions, ownership or substantial alternatives.
  Before implementation, agents sketch and show useful relationships, distinguish current from
  proposed, label assumptions and update retained diagrams after material design changes. Start
  flowcharts top to bottom and inspect the render at reading width; use a horizontal layout when
  it makes a compact relationship clearer. Trivial self-contained edits need none. The canonical `.agents/skills/visual-design/SKILL.md` is mirrored
  for Claude and printed by `morpheus skills guide visual-design`; both providers in every project
  kind receive pointers through the existing registry. New scaffold instructions include the early
  trigger; `doctor` warns when older instructions lack it. Existing projects adopt that guidance
  explicitly alongside `skills sync`, which never overwrites authored files. Review asks about
  usefulness and accuracy as an advisory question, with substantive inaccuracies handled normally;
  there is no new approval pause, artifact requirement or merge gate. See
  [the rollout procedure](docs/visual-planning.md).
- **`research-engineer`** is the first individual-contributor skill under the CTO: hands-on ML and
  algorithm research that frames the problem, benchmarks before building, iterates in rounds,
  decides on paired evidence against measured noise and leaves a reproducible record. It is held
  and distributed the same way — canonical files beside `agentic-cto`, printed by
  `morpheus cto guide research-engineer` (a reference as `research-engineer/<reference>`), and a
  one-file pointer from `morpheus init` — and the CTO's mandate, budget and gates apply to it.
  Its record puts the ask, plain-language results and decision in a concise body, with detailed
  tables, metric formulas and reproducibility evidence in bottom appendices.
- **`devops-engineer`** owns CI/CD delivery health and incident follow-through under the same
  mandate. It distinguishes eligible deadlines and actual availability from process health,
  resumes existing repair ownership and keeps memory in durable incident records. It uses the
  same provider mirrors, guide (`morpheus cto guide devops-engineer`) and scaffold pointers.
  The skill defines responsibility; it does not activate a second controller or a live supervisor.
  DevOps-to-CTO blocker handoffs require proof of the practical authorized routes, and a concrete
  internal reporting cadence. A versioned CD proof envelope validates only shape/current binding;
  the CTO independently corroborates critical evidence before accepting narrow blockage. Missing
  or stale proof remains diagnosis, with the attempted claim retained, rather than global blockage.
- **`chief-product-officer`** owns a delegated product outcome: the customer and business problem,
  evidence, priorities, product brief, acceptance and portfolio tradeoffs. **`vp-design`** works
  under that role to own information architecture, interaction and visual-system quality. Their
  canonical files live in Morpheus and `morpheus product guide` prints them; every project kind
  receives one-file pointers through init/sync. A role grants no product, publishing or spending
  authority by itself. The CPO coordinates technical feasibility with the CTO rather than silently
  absorbing engineering ownership.

### 7.2 Conventions and how they are enforced

The conventions: every PR includes tests where testable, updates docs when behaviour changes,
carries a staging link, updates roadmap status, states a test plan, lists open questions, records
self-review, and closes every GitHub issue the roadmap item declares it resolves.

| Layer | Mechanism | Strength |
|---|---|---|
| Instruction | `AGENTS.md` | Advisory — agents mostly comply |
| Visible | `.github/pull_request_template.md` | Social |
| **Enforced** | **`ci.yml` — `morpheus check pr`** | **Blocking** |

`morpheus check pr` fails the build when: source files changed without corresponding test changes
and no `skip-tests` justification is present; a public API changed without a `docs/` change; the PR
body is missing required sections; a declared visual-evidence path changed without a GitHub screen
capture attachment; or the roadmap item named by the branch was not moved to `review`. A roadmap
item created with `pm new roadmap --issue 123`, or updated with
`pm link-issue <ID> 123`, carries `issues: [123]` in its frontmatter and displays it in the generated
roadmap; `check pr` requires `Closes #123` (or another GitHub closing keyword) in the PR body.
The structured field distinguishes completion from a merely related issue mention, while GitHub's
native merge behaviour performs the actual close.
For controller-owned recovery incidents, the roadmap item also lists the number in
`issuesToKeepOpen:`. In that case `check pr` requires `Refs #123` and rejects closing keywords in
the PR body, title, and branch commit messages, including GitHub's colon syntax;
the release controller alone closes the incident after exact delivery verification. Evo #493
showed why: its repair PR's `Closes` line closed the blocker between merge and recovery release
admission, so the reserved release failed before upload.

Instructions get ignored eventually. A failing check does not.

### 7.3 The work loop

1. Agents pull work from `hq/product/roadmap/` and `qa/`.
2. `morpheus pm claim <ID>` starts it — derives the branch from the id, marks the item
   in-progress, and pushes. Never on `main`.
3. Push triggers CI and a Vercel preview deploy.
4. The PR carries a summary, staging link, screenshots, and a test plan.
5. The human reviews at `/hq/review` or on the Vercel preview, leaving anchored comments.
6. Comments sync to the PR; the agent ingests them and iterates.
7. Approval merges and deploys.

The optional [Work Station](docs/runbooks/pm-workflow.md#work-station) connects
roadmap creation, claims and blockers to a project-owned live thread. Git remains
authoritative for the ticket, branch ownership and durable worklog.
The [Work Station source kit](work-station/README.md) distributes the HQ page,
human and agent routes, Firestore store and paired listener together. Each HQ
supplies verified identity, membership, origins, storage and local enrollment.
Agents use the [decision request format](work-station/README.md#asking-for-a-decision) for human input.
Human decisions record outcomes. They never grant access or execute requests.

An opt-in [gstack pilot](docs/runbooks/gstack-lifecycle.md) maps planning, review preparation,
verification and release observation to gstack playbooks. The first opted-in lookup installs a
pinned release in a Morpheus-owned cache. The adapter returns the skill path and runtime settings
along with the expected evidence. The session agent carries that evidence into the existing task,
review or release record. The adapter has no lifecycle write path, scheduler or host hook.

**`pm claim` is the only supported way to start work.** Three things are derived from the item id
at claim time and cannot be kept in agreement by anyone remembering to: the branch name, the item's
`in-progress` status, and the claim itself, which *is* the remote branch. `git checkout -b`
produces none of them, and the failure surfaces at `check pr` — after the work is done and the
branch is expensive to rename. Recovery is `pm claim` on a fresh branch plus a cherry-pick, which
is why `check pr` names the command in its failure message.

**`pm claim` reconciles the board first**, marking merged work shipped and recording its PR number,
so those status changes ride along in the claim commit. Running reconciliation after a merge
instead leaves the change in a dirty tree on protected `main` with nowhere to go, which is how a
housekeeping step gets quietly dropped. A board that lags reality stops being read.

**Never-blocked rule:** when the queue is full, agents must have a backlog needing no approval —
tests, docs, refactors, research written to `.agent/`. An idle agent is a design failure.

#### Three exits, not two

An agent finishes, or it fails — and given only those two, a run that meets real ambiguity takes
the worse one: it guesses, and ships something plausible. The third exit is **blocked**: started,
hit ambiguity, stopped, and here is exactly what is needed.

**Escalating is cheap; shipping half-baked is expensive.** That asymmetry is structural rather
than advisory, because advice loses to momentum:

```sh
morpheus pm block MO-051 --needs "which model, and whose subscription pays for it"
```

Which sets `status: blocked` and `needs:` on the item, writes a worklog entry with
`outcome: blocked`, raises an open `❗` item in the owner's inbox, and commits and pushes those
records on the claimed branch. Online it refuses the protected trunk
before writing; the explicit offline path may write locally because it never commits or pushes.
**A blocked item must name its unblocker** — `needs` is required by the schema when the
status is `blocked`, so "I am blocked" without "here is what I need" does not validate. It would
otherwise be a crash with better manners. Calling it on an already-blocked item replaces the reason,
including repairing the hand-edited `blocked`-without-`needs` state that the schema rejects.

A blocked item keeps its claim: the partial work lives on that branch, and re-taking it means
checking it out rather than starting over. But **blocked is not in-flight** — it holds a branch
and consumes no lane, or one unanswered question would permanently cost a slot (§7.8).
The blocked branch is therefore not merged. Block records that must reach trunk travel on a
records-only branch staking no item; `check pr` points there instead of falsely suggesting
`status: review`.

#### What blocked is not

**An obstacle an agent could clear itself is not a blocker.** The recurring case is a browser: a
console to click through, a dashboard to read, a setting to verify. Agents have parked work on
these, waited hours for a human, and then cleared them in a minute when told to try — the wait was
pure loss, because the agent could do it and only asking cost anything.

So: **when the only obstacle is that something must happen in a browser, drive the browser.** Look
first, and report what was seen (§*use the browser tool to verify UI*). Do not describe what a
human should click.

The boundary is what makes this safe, and it is about obstacles rather than gates. Where a human is
wanted for **judgment** — spending, publishing, sending, granting access, anything under §7.4's
approval queue — the gate stands, and the browser being where it happens changes nothing. The rule
applies only where browser use is the *single, entire* obstacle.


Reviewer identity accepts runner-issued UUID/hex IDs, OpenCode `ses_` IDs (12 lowercase hex
plus 14 base62 characters), and canonical Codex task paths. OpenCode identity is case-sensitive;
UUID/hex identity remains case-insensitive, and provider prefixes do not change either. Task
paths are scoped by the globally identified parent runner session in `authorSession`, so
independent roots may reuse a task name without falsely appearing to reuse a reviewer.
The same parent/path pair cannot review two tasks; provenance remains an attestation.


### Incomplete legacy review recovery

The [independent review runbook](docs/runbooks/independent-review.md#recovering-incomplete-legacy-reviews)
defines an optional committed archival prefix for unrecoverable historical reviewer identity or
timing. It preserves findings and turn counts, supplies no clearance, and requires a fresh
measured independent review of the integrated change. Existing review records remain valid.

### 7.4 The review queue is GitHub

Any design requiring a sync job between GitHub and a database has two copies of the same state and
a job that can fail. So there is no separate store.

| Item | Lives as | Why |
|---|---|---|
| Code awaiting review | **Pull request** | Already the source of truth |
| Non-code decision | **Issue labeled `decision`** | Structured body, state, assignee, comments, API |

Spending approvals, copy sign-off, and vendor selection are all fine as issues. Agents create them
via the API; closing one approves it.

`/hq/review` is a **read-only view over the GitHub API**. Nothing to sync, and it degrades
gracefully: with no `/hq` deployed, the GitHub PR and issue lists *are* the queue — which is
exactly how Morpheus itself operates (§19.3).

**Firestore is reserved for state the running application must read** — a launch-approval flag the
web app checks at request time. That is a different need from "a human owes me a decision."

### 7.5 Agent records

Deliberately minimal: markdown in git, no vector database, no external store.

```
.agent/
├── context-core.md       rules required at compact startup
├── decisions.md          settled choices and their reasoning
├── learned.md            technical facts and gotchas
├── inbox-archive/        past cycles of hq/team/, with replies
└── worklog/              what was attempted and learned per task
```

Write short decisions and lessons under descriptive headings in the root records. A longer record
may have a standalone file with a link where it helps readers navigate. Keep one authoritative
copy. Search these records when the task is known.

Two raw logs, each feeding exactly one distillation:

| Raw | Feeds | Answers |
|---|---|---|
| `inbox-archive/` | `decisions.md` | *What did we decide, and why?* |
| `worklog/` | `learned.md` | *What do we know about how this behaves?* |

**`hq/team/<handle>.md` is the live exchange** — one file per person, named by GitHub handle, and
the only file a human is expected to edit. An agent writes a prose summary of what got done, then
numbered items each ending in a `~` reply slot. The human replies inline. On the next turn the
agent acts on the replies, promotes anything durable to `decisions.md`, archives the exchange to
`inbox-archive/`, and writes a fresh inbox. One inbox per *person*, not per session, so two agents
working for the same human land in one place — and two people never touch the same file, so git
never merges a status.

Worklog entries carry frontmatter (`agent`, `date`, `roadmap`, `outcome`) and record what was
attempted, what happened, and what was learned — **including dead ends that produced no code**,
which is the part git history cannot capture.

**A meeting record lands before its interpretation.** Deliver each meeting note in an isolated pull
request containing only the factual canonical record. Roadmap changes, strategy refinement,
implementation, decision promotion, and every other follow-up belong in separate pull requests, so
reviewers can distinguish what happened in the meeting from what an agent later inferred from it.
A roadmap follow-up backfills filed ids into the note's `roadmap:` field; that link is bookkeeping,
not interpretation.

**Gemini meeting intake is shared machinery with project-owned topology.** On its second use,
Morpheus owns the discovery extension, project-policy validation, immutable Git reader,
deduplication, bounded search, optional catalog projection and completion-notice gate. A project's
`.morpheus/meeting-intake.json` owns its collaborators, source account, topic vocabulary,
canonical repository/directory, timezone, optional projection and notification authority. The
canonical repository may be the project itself; a catalog is never mandatory merely because Evo
projects Darwin-owned notes. Source interpretation, redaction, participant resolution and factual
writing remain agent judgment under the shared guide. Historical imports are notes only and cannot
promote actions or pass the notice gate.

The public package and its tests use synthetic organizations, identities, domains and notification
targets. Real collaborator addresses, repository topology, group aliases, scheduled watcher prompts
and delivery journals stay in project-owned profiles or ignored local state. For a current note, an
authorized completion notice waits for the factual record and required projection, not for the
separate action-promotion change; the journal and notice say whether actions were recorded or remain
unpromoted.

**New Gemini records are priority-first.** Discovery version 2 declares
`note_format: priority-first-v1` and leads with an executive summary, key decisions and key action
items, in that order, before supporting detail. The bounded metadata summary still feeds catalogs
and authorized notices; the body summary carries the fuller headline context. `team validate` and
immutable canonical reads enforce the declared body shape. Version 1 and unversioned meeting notes
remain readable history rather than being rewritten.

Git rather than cloud storage because these are small, textual, appear in PR diffs, and are
greppable with no authentication. Indexing markdown later is easy; migrating off a bespoke store is
not.

### 7.6 Ingestion loops

Scheduled agent runs (GitHub Actions cron) that read the world and propose changes:

| Loop | Cadence | Reads | Produces |
|---|---|---|---|
| Bug triage | Daily | Sentry, Chatwoot, bug form | Labeled issues, roadmap entries |
| Analytics review | Weekly | PostHog MCP | `/hq` KPI notes, roadmap proposals |
| Organic growth review | Weekly | Search Console, PostHog, channel analytics, approved live data | Marketing experiments, drafts, roadmap proposals |
| Support sweep | Daily | Chatwoot API | Draft replies queued for approval |
| Finance sync | Weekly | Stripe, Mercury | `/hq/finance` update |
| Market research | Monthly | OpenSEO, AppTweak, web | `hq/marketing/research/` |
| Roadmap proposal | Weekly | All of the above | **A PR against `hq/product/roadmap/`** |

**Agent proposals arrive as pull requests.** Review is a diff, and the human edits the proposal in
the same place the agent will read it back from. No separate approval system.

### 7.7 The work graph

`hq/` is organised by topic — product, brand, finance, marketing. That is an **organisational
map**: it answers *where does this kind of thing live*. It is not a work graph, which answers a
different question — *what output unlocks what next, and under what condition*.

Both are useful and they are not the same lens. Morpheus is already graph-shaped: a request
becomes a roadmap item, an item becomes a claim, a claim becomes a PR, a PR becomes a shipped
status. What was missing is that the **edges were implicit**, living in prose and habit rather
than in anything traversable. That matters more here than in a normal codebase, because agents
extend the board at runtime — they are rewriting the graph while walking it.

**The test for drawing an edge: the schema already declares it and nothing traverses it.** A
dangling field is not a hypothetical — someone thought the handoff mattered enough to reserve a
place for it, and then no path was built. Speculative edges are worse than absent ones, so this
rule is what keeps the graph honest.

Three qualified, and each is built rather than described:

| Edge | Declared as | Was traversed by | Now |
|---|---|---|---|
| blocked work → the human | `JournalEntry.outcome` includes `blocked` | nothing | `pm block` (§7.3) |
| an item → its acceptance criteria | `RoadmapItem.acceptance` | nothing; no item ever set it | rung 3 (§9) |
| goals + board + in-flight → the next item | §7.6's "roadmap proposal" loop | nothing | the heartbeat (§7.8) |

Two more dangle and are deliberately **not** drawn yet. `Request.roadmap` (promotion from request
to item) and `Goal.current` (updated by the analytics loop) have one use each, and *extract on the
second use* applies to edges as much as to code.

### 7.8 The heartbeat

Everything above starts because a human opened a session. The heartbeat is the one thing that does
not: a scheduled run that reads the board, decides what should happen next, raises it, and stops.

**It is a dispatcher, not a doer.** Doing the work inside the beat puts an unattended agent on a
timer, which is a much larger decision than scheduling one.

Four moves:

1. **Read** — the board, the goals, and the live claims. All in git already; the history *is* the
   memory layer, so there is no store to add.
2. **Assess** — what is in flight, what is unblocked, what is aligned, and what is highest
   leverage.
3. **Propose** — surface the pick. Dispatch is a flag, off by default.
4. **Record** — nothing new. The board is the completion record and `pm claim` reconciles it.

**Assess is a ranking function, not a prompt.** This is the design decision worth stating, because
the obvious reading of "identify the highest-leverage work" is a model call, and building it that
way makes the heartbeat unrunnable without a credential, untestable in CI, dead at the first
billing failure, and non-deterministic in something that runs unattended. Every input is
computable from files in git: priority, goal status, claim age, ceiling headroom. A model can
reorder or veto later — as a second opinion over a ranking that stands on its own.

Guards, each closing a specific failure:

- **Concurrency ceiling.** At or above it the beat picks nothing. This is what stops a runaway
  queue, so it is the one guard that must never be advisory.
- **Settled is not in-flight.** A blocked item waits on a person; a shipped or dropped item is over;
  and a `review` claim whose PR is provably merged is only waiting on reconciliation. None consumes
  a dispatch lane. Surviving completed branches are still reported because they block a future
  claim with the same id.
- **Nothing is a valid answer.** An empty beat exits successfully with a reason. A heartbeat that
  cannot do nothing will invent work to justify itself.
- **Blocked-but-actionable work is re-surfaced, not re-raised.** `pm block` already filed it; a
  cron that duplicates items teaches people to ignore it.

The beat writes nothing to the repo. A scheduled job that commits would have to push to protected
`main`, which agents may not do — so the report is the Actions job summary, which is durable
enough and has no such problem.

Configured per project, because the ceiling is a property of the project rather than of whoever
triggered the run:

```jsonc
// morpheus.json
"heartbeat": { "ceiling": 3, "dispatch": false }
```

`morpheus heartbeat` runs a beat by hand; `.github/workflows/heartbeat.yml` is the reusable
workflow and the calling repo owns the cadence, since that is a project's own business. Morpheus's
own `schedule.yml` is manual-only since 2026-11-03: Chris removed its hourly cron, and recurring runs
now come from repository-owned schedules (§7.15). Exit codes
separate the three outcomes that matter: **0** the beat ran (pick or no pick), **1** it could not
read state, **2** dispatch was asked for and refused. A beat that could not reach origin refuses
rather than proceeding — an unreadable queue is not an empty one, and reading it as empty would
dispatch straight through a full ceiling.

### 7.9 Voice sessions

Thinking out loud is a different mode from working, and Claude is good at it — but a voice session
has none of a working session's capabilities. It cannot read the repository, run the CLI, or see the
board, and it starts cold every time.

So context moves in and out as text, and the design is one split:

| Half | Lifecycle | Where |
|---|---|---|
| **What the project is** — how work happens, conventions, how to close a session | changes when a convention does | uploaded once as claude.ai **project knowledge** |
| **What the board looks like today** | stale in hours | regenerated per session and pasted in |

`morpheus voice knowledge` writes the first, `morpheus voice brief "<topic>"` the second. The split
is what keeps each paste small enough that the conversation, not the briefing, gets the context.

It also survives the thing that could not be settled from the documentation: whether project
knowledge actually reaches a voice conversation. Voice mode *is* available inside a project chat —
the composer offers it whenever the Chat/Cowork toggle is on Chat — but if the knowledge turned out
not to reach it, `--full` inlines the explainer and nothing else changes.

**Handoffs live in `local/handoffs/`, in both directions, and are never committed.** They are
correspondence rather than record: what is worth keeping from one becomes a roadmap item, a decision,
or a worklog entry, and those *are* committed. `YYYY-MM-DD-<slug>.md`, dated in the same fixed
Pacific zone as the ids, so a handoff and the item it produced sort together.

The two directions are asymmetric, which is why one is a command and the other is not:

- **Out** is deterministic — board state, open inbox items, what landed since the last handoff — so
  it is `morpheus voice brief`, with a skill supplying only the session narrative the board cannot
  know.
- **Back** is judgment. A returning spec was written without the codebase in view, so ingesting it
  means checking it against the repository, finding the false premises, and saying which parts are
  being dropped. That is `.claude/skills/voice-import`, and it cannot be a deterministic command.

**The caveat is the load-bearing part.** Both the explainer and the brief instruct the voice session
to close with a spec that says it could not see the codebase and should be deferred to. That single
line, in a handoff received on 2026-08-01, is what caused a prompt-based heartbeat design to be
checked against reality and killed rather than built.

### 7.10 Context freshness

Morpheus Context uses Tantivy for every MCP and CLI search. The engine experiment
is retired; old engine settings and session pins no longer select an engine. Historical
profiling remains readable. Projects with a valid `context.search.rollout.coreInputs`
in `morpheus.json` use compact startup whenever the provider session is known. New projects
declare `.agent/context-core.md` and existing projects adopt it through their manifest.
A missing session identity or an invalid core falls back to full canonical reads. Project
instructions and additional mandatory records still govern. Human inboxes stay outside the
search index and are opened when handling replies or an inbox cycle in compact projects.

A compact startup receipt is scoped to its provider session and worktree. The first-prompt
hook cues a search once the task is known, and MCP startup can also arm the existing check.
With read evidence active, the freshness gate requires an observed excerpt from an indexed
task record. An exact-path `context task-read` can supply that excerpt. This check is separate
from read evidence for the startup core.

Explicit `context install` merges portable project MCP entries for Codex, Claude Code and
Cursor, pre-approves the server in Claude's project settings, leaves record globs to the
context MCP in `.cbmignore`, and installs advisory hooks, including a Claude search hint that
adds cited excerpts when Grep or a shell search targets records. `init` includes these for
new projects. The startup
brief and `SubagentStart` hook cue MCP lookup for project records; review packets and Factory
handoffs carry the same instruction for fresh or isolated sessions. The CLI is the fallback
when MCP cannot query the assigned checkout. Codebase-memory remains the tool for code
structure. Managed updates provision the pinned Tantivy binding before replacing the CLI.
Existing client entries launch the updated executable when their MCP server restarts.
Each execution host still needs its own runtime and trust. See
[host boundaries](docs/runbooks/context-search.md#desktop-phone-and-cloud-boundaries).

The local `morpheus_context` server resolves the host worktree and uses the session identity
for validated bindings and profiling when one is available. It exposes search, exact reads,
coverage, overview and relationship traversal. Each tool accepts an optional absolute `worktree`
for read-only review of a registered checkout sharing the launch repository's common Git directory.
An explicit target takes precedence over the session binding without changing that binding;
pinned Factory workers may target only their admitted checkout. The read hook applies the same
validation to the tool input and verifies the excerpt against that target's current source.
The overview gives exact read ranges for local
architecture sections, and a read cut short by its budget names the range to continue with.
The host read hook validates visible excerpts against their source, in the form each host
presents them.
Explicit Markdown and project record links provide traversable relationships, with the declaring
path and line retained as evidence. For numeric PR and issue references on a unique roadmap
ID, the issuing repository follows the [project's prefix mapping](docs/runbooks/context-search.md#roadmap-links-after-a-repository-move)
when declared. Other prefixes use the checkout's GitHub origin. This preserves links when
a project imports another roadmap without rewriting its history.

```mermaid
flowchart TB
    A["Agent in the task worktree"] --> B["Morpheus Context MCP"]
    B --> C["Tantivy searches project records"]
    C --> D["Cited results"]
    D --> E["Host observes the excerpt"]
    E --> F["Freshness gate credits task context"]
    B --> G["Local timing and usage traces"]
```

Search covers the manifest's project context plus default records, roadmaps, runbooks and
meeting notes. Tantivy indexes overlapping 16-line Markdown windows beginning every two
lines. Cache files and traces live under the worktree's ignored `local/context-search/`
directory so sandboxed searches can acquire index locks and record timings. Without safe local
cache storage, a query uses a private temporary index. MCP launch warms the
full worktree index in the background before a query arrives. An overlapping search shares the
same in-process build. Managed Git updates also warm the primary checkout when it is on trunk.
A linked worktree can adopt a published index from the primary checkout of the same repository
when the index format, eligible paths and file contents match. Adoption copies the immutable files
into the task cache and checks that Tantivy can open them before publishing. Tantivy creates its
locks inside the task workspace. Search and citations
still use the task's source snapshot. A missing match builds the task's own index. When a search
detects a change and the MCP already has a ready index for the worktree and kind filter, it
builds the replacement in the background. Partial results cite only unchanged files until the
new index is published atomically. Exact reads use the live worktree files. The local
pipeline report joins available launch, first-prompt, first-search and first-result timestamps
without writing any prompt text.
Historical engine comparisons remain in existing traces. See the [context search runbook](docs/runbooks/context-search.md).


Everything above assumes an agent has read the records. Nothing made it prove that. A session can
start without loading `decisions.md`, and a session that *did* load it six hours ago can keep
working through changes another agent has since pushed — with a claim, a plan, and a draft PR all
looking like evidence of an agent that knows the current state.

Two assertions, both local and gitignored under `local/sessions/`:

| | What it asserts |
|---|---|
| **Context receipt** | *I read these records, at these fingerprints, against this remote SHA* |
| **Session lease** | *That receipt was checked against the remote at this time, and held* |

**The remote SHA is the tip of the trunk**, not the branch tip. The whole `fresh` verdict turns on
that field, so it gets one meaning: did the canonical trunk move under this session, which is what
another agent merging does. Which ref *is* the trunk is declared rather than assumed — see below.

One file: `morpheus context refresh` builds the receipt and the lease that carries it, and the
lease is what persists. The receipt is not stored separately because it has no separate reader.

**A lease has a five-minute term**, which is the whole difference between the two. Past it the
lease states a historical fact, not a fact about now, so it degrades to `refresh_required` rather
than carrying its verdict forward. So does one whose check time is unreadable, or in the future
because a clock moved.

Three states, and the third is the point: an unreachable remote is `unknown`, never assumed
unchanged. **The guard refuses anything but `fresh`** — `gate()`, against the `GATED` table of
commands and their `Reach`. It fails closed, and offline is *contained* rather than blocked: see
below. (`requireFresh` is the policy module's own boundary and has no production caller; `gate` is
what commands go through, because refusing well needs the reach and the message as well as the
verdict.)

Two rules keep the artefacts honest, both learned by getting them wrong first:

- **A receipt is measured against a declared required set**, not just against itself. A receipt
  listing nothing would otherwise be indistinguishable from one listing everything — the same
  shape as a check that skips what is absent and reports the empty thing as correct. An *empty*
  declared set switches the check off and is the only thing that does, so a project config must
  distinguish "none declared" (take the default) from "declared as none": a blank or unparseable
  field yielding `[]` would hand every generated project a check that passes for having read
  nothing.
- **Drift is derived, not asserted**, and the observation's fingerprints are a required argument
  for the same reason. Optional, omitting them *is* the caller choosing to report no drift, under
  another name. The comparison walks the *required* set rather than what the observation reported,
  so an entry left out is unverified rather than unchanged — the same hole one level down.
- **A record with no content never counts as read.** It fingerprints to a sentinel rather than
  throwing, because a freshness check is the wrong place to abort with a raw filesystem error — but
  the sentinel is then *excluded* from the comparison rather than compared. Both sentinels
  fingerprint identically on each side, so equality alone makes *I could not read it* match itself,
  and — the wider case — makes a wrong root, where every required record is missing, certify
  `fresh`. Outside the required set `absent` does compare, because *nothing there and still nothing
  there* is genuine knowledge. This is [`.agent/learned.md`](.agent/learned.md)'s sentinel rule; it
  cost four review rounds to see once.
- **What re-reading cannot fix is reported separately.** Folded into the flat changed list, a
  record that yields no content is indistinguishable from one another agent edited, and a runner
  told only "these ids changed" loops on a refresh that can never succeed — the wrong-root case
  most of all, since a bad path is a caller mistake where a permission fault is a machine's. The
  guard's message subtracts them from what it asks to be refreshed, and the adapter has **two
  channels** rather than one — a runner given only `requestRefresh` has to guess, and the guess it
  makes is the loop.

**Local, and deliberately not shared.** A receipt says *this working copy read these files*, which
is true of one machine. Committing it would turn a local observation into a claim about everyone.
Shared evidence stays what it was: the worklog, the commit, the PR.

Local state is validated on the way **out** as well as in, and strictly: the receipt's one
privacy claim — safe source labels, never conversation text — is only a property of the artefact if
something checks at the point of writing, and a strict schema is what makes the next persisted-key
change loud rather than silently lossy.

The policy is pure and provider-neutral, sitting behind a `SessionAdapter` that runners implement
but do not own — so CI exercises fresh, stale, expired, offline and never-loaded paths with a mock,
needing neither GitHub nor a Codex or Claude account.

#### Where the gate actually is

**Inside the `morpheus` CLI**, not in per-project configuration. Every project already shells out
to `pm claim`, `pm new`, `pm link-issue`, `pm block` and `access sync` — those *are* the governed
actions — so the
check is live everywhere the moment a project bumps its git dependency. Nothing to scaffold,
nothing to migrate, and no per-provider wiring. Provider hooks reach one runner each for the same
effort, which is why they are the last layer rather than the first.

| Surface | Reaches | Per-project work |
|---|---|---|
| The CLI gate | every project, agent and human | none — bump the dependency |
| `check pr`'s `context-drift` | every PR | already centralised |
| `.claude/settings.json` | Claude Code sessions | one scaffolded file: the session brief, and the read hook that turns `refresh` from assertion into evidence |
| `.codex/hooks.json` | Codex sessions | the same, in Codex's own file |
| `AGENTS.md` | anything that reads instructions | scaffolded |

**Both providers read the same hook schema** — `hooks.SessionStart[].hooks[]`, a `type` and a
`command` — from two files, so the wiring is one fact written twice rather than two designs. The
literal lives in `src/session/install.ts`, beside the protocol, and the scaffold imports it.

Codex adds a step Claude does not: **a command hook must be reviewed and trusted before it runs**,
keyed on the hook's hash, via `/hooks` in a session. Until then the file exists and fires nothing.
That is a gate rather than an obstacle — it is a human approving code that will run automatically —
so `context install` names it rather than routing around it.

#### A scaffold only reaches new projects

`morpheus init` writes both files, and `init`'s writer skips anything already present. That is
right for a scaffold and it means **nothing carries a new scaffold file into a repository that
already exists**: six of eight projects had no session-start hook months after the protocol
shipped, and seven of eight never declared `context.handle`, so their sessions certified `fresh`
without the inbox in the required set at all. `doctor` had been reporting both the whole time,
which is the tell — the gap was not detection, it was that nothing could act on it.

So the repair is its own command, `morpheus context install`: idempotent, **merging rather than
overwriting**, and refusing any file it cannot parse rather than replacing it. A repo that added
`.claude/settings.json` for permissions gets the hook alongside what is already there, where the
scaffold would have skipped the file forever while reporting the project complete.

It declines to declare a handle whose `hq/team/<handle>.md` does not exist. A declared record that
is absent is unresolvable, therefore never `fresh`, and no flag reaches it — writing that to clear
a warning would be the repair causing the outage.

**Seven commands are gated and the rest are not.** `pm claim` (claiming work you would not claim
knowing what merged), `pm new` (filing an item that already exists), `pm link-issue` (attaching an
issue to obsolete or unrelated work), `pm block` (escalating a question the inbox answered),
`access sync` (granting from an allowlist that moved), `firebase auth setup` (changing an
authentication provider and its OAuth domains), and the provisioning half of `web init`. `GATED`
in `src/session/gate.ts` is the list. A gate that
also fired on `pm index` or `check pr` would train people to route around it, and **the
routing-around is permanent where the staleness was temporary.**

**Refresh once; after that, let the gate do the checking.** An agent reads the records and takes a
receipt once per session. Past the five-minute term `check` re-observes that receipt itself and
re-certifies it when neither the trunk nor the records moved, so a second `context refresh` buys
nothing unless a gated command has refused. On refusal the agent re-reads only what the refusal or
the refresh's delta names. Measured from local transcripts in August–October 2026, agents ran
`context refresh` 738 times (median four per session, maximum 70), about half within five minutes
of the previous one, re-reading roughly 1.8M tokens of records before them — while only 25 of 828
gated commands were ever refused, and 305 refreshes were piped through `head` or `tail`, discarding
the delta that is the reason to run it. The instructions, not the lease, were producing the
ritual.

Changing the instructions on 2026-10-07 to "refresh once, then only on refusal" did not change the
behaviour: refreshes per Claude session rose from 2.3 to 3.1–3.2 (up to 21 in one session), Codex
ran 2.4–5.1, and some agents took receipts with `cat … >/dev/null && morpheus context refresh` —
exactly the failure this section says the protocol cannot detect. So the protocol's intent moved
into code:

- **Refresh is idempotent.** When the trunk and every required record are exactly as this
  worktree's receipt saw them, `refresh` extends the receipt and asks for nothing. A redundant
  refresh is free rather than a reason to re-read 139 KB of decisions or pretend to.
- **Reading is recorded, not asserted, where a hook can see it.** A provider `PostToolUse` hook
  (`morpheus context record-read`) appends to `local/sessions/reads.jsonl` what each Read or
  shell call actually showed the model: a Read by its line range once the returned text matches
  the file, shell output by the record lines that appear verbatim in it. Credit is by content,
  not by parsing commands, so a discarded or truncated read earns nothing without a rule for
  `>/dev/null` or `| head`. Refresh certifies a record only where the session's evidence covers
  it at its current fingerprint — the whole record without a recorded baseline, otherwise only
  the hunks Git's diff finds against the snapshot taken with the last receipt — and on a shortfall
  writes nothing and prints the unread ranges and changed lines.
- **Evidence is keyed by content, not by checkout,** so records read in the primary checkout
  count in the task worktree `pm claim` prepares at the same trunk; refresh reads every worktree's
  log. An asserted receipt is never the baseline a recorded one extends.
- **It degrades, it never locks out.** Enforcement starts only once the hook has run in this
  provider session and understood a tool result. A human terminal, a tool without hooks, an
  unwired project, an untrusted Codex hook or an unrecognized payload stays on the assertion with
  a visible warning, and the receipt records `asserted`. `MORPHEUS_READ_EVIDENCE=off` is the
  declared escape for a hook that runs and cannot see a read.

For a Claude Bash task-context lookup, a literal absolute cd followed by one
context search or task-read command selects the checkout whose citations are
verified. This supports cross-repository subagents without broadening MCP scope.
Ambiguous shell forms, non-project directories and targets outside a Factory pin
earn no task-context credit. The command selects a source; only its visible current
text earns evidence.

What the hook still cannot prove is that the model *attended* to text it was shown, and a
subagent's reads share its parent's session id. It closes the gap that was measured — receipts
taken with nothing shown — not the one that cannot be.

**Startup prepares source; explicit refresh certifies reading.** The existing standard shim
continues to invoke `morpheus context brief`, now also available as `context start`. The shared CLI
fetches the configured canonical trunk into an invocation-private ref so simultaneous fetches cannot
exchange `FETCH_HEAD`. A local trunk behind that exact commit fast-forwards; feature branches and
divergent trunks remain intact and report missing commits. Tracked edits on the trunk branch are
first committed to a `wip/trunk-*` branch and the trunk reset only once that commit is proven to
hold them — a dirty trunk otherwise never advances, and one did not for three weeks. The branch is
pushed and opened as a draft PR only when every repository it would reach reads `PRIVATE` from
`gh repo view`; public, internal, non-GitHub or unreadable visibility keeps it a local branch,
because pushing publishes whatever was in the checkout (#452 published an agent's private notes,
a hostname and local paths, and closing a PR unpublishes nothing). Unknown is public. Answers are
cached for an hour in the primary checkout's ignored `local/`; failures never are. A local rescue
is never pushed or deleted automatically; the brief prints how to recover or publish it, and
`doctor` lists every rescue branch with no remote-tracking ref until someone deletes it. Published text names the
trunk branch and a short host label, never the checkout path or full hostname.
Edits that are all IDE churn — per-user IDE state, a `.pbxproj` or Xcode XML file whose structure
is unchanged, or content trunk already has — are reset after the same proof with a one-line report
and no PR; one real edit and everything is rescued (`src/session/trunk-churn.ts`).
When a live pushed `wip/trunk-*` branch with an open PR holds a change that, replayed onto the
current HEAD, yields exactly the rescue commit's tree, the checkout resets after the same content
proof without creating another draft PR. Live remote and PR checks run before the proof/reset window;
cached tracking refs alone do not count. The brief names the earlier PR and likely generator
loop. A failed comparison or lookup falls back to the ordinary rescue, so a branch with a
failed push, failed PR creation or closed PR never suppresses a new attempt. Where rescues stay
local, a recent local branch that replays to the same tree is the duplicate on its own. The GitHub Manager
closes a rescue draft after seven days without a push, keeping its branch, and never escalates one.
Untracked files are never committed; `doctor --all` reports stuck trunk checkouts fleet-wide. Offline or fetch
failure is explicitly unverified, never a successful current-source report. A receipt is refused
when the checkout does not contain the observed trunk. Checks repeat local source containment
inside the lease term and before re-anchoring after a branch switch; code-only drift and
same-branch resets cannot reuse certification. Startup itself never issues a receipt.

**One worktree per implementation task, not per conversation.** Startup without a task performs
no worktree allocation. `pm claim` from a shared or unrelated checkout prepares a detached worktree
under durable per-user `~/.morpheus/worktrees/` storage (or the absolute device-local
`MORPHEUS_WORKTREE_ROOT` override) at freshly fetched trunk, moving only a newly filed untracked roadmap item. The agent must read the
worktree's records, refresh there, and repeat the claim to create and push its derived branch.
An already isolated detached worktree can claim directly. Read-only investigation needs no worktree.
Existing task worktrees are identified by their claimed roadmap branch. `pm resume <ID>` resolves
exactly one remote claim and reuses its local worktree or creates a checkout of that branch,
preserving local commits and edits. Multiple remote claims are ambiguous and refused.

An optional provider session ID binds a conversation to its explicit task in the common Git
metadata directory. Hook JSON carries `session_id`; Codex commands can also use `CODEX_THREAD_ID`;
`pm claim` and `pm resume` accept `--session-id` for providers that do not export it. IDs are hashed,
never interpreted as paths. Re-entry validates both checkout identity and the claimed branch; a
stale association requires explicit resumption. Without an ID, the checked-out task branch remains
the source of identity. A new request must claim its own task, even when its conversation previously
worked on another one. Concurrent authors must not share one task worktree.

A hook cannot change the parent agent's working directory. Startup and task commands print an
absolute `WORK IN` directory and the required record paths; the agent must use that directory for
subsequent operations. Updated standard hooks inherit the behavior from the copied global CLI,
without changes to each project's hook JSON. Hook trust remains provider-controlled; projects
without the standard hook need `context install` and provider trust. Updating the runtime git
dependency alone does not update the global CLI. After a task PR merges, `pm cleanup <ID>`
uses the exact PR, current remote trunk, and clean linked checkout as evidence before removing
the worktree and obsolete refs. A validated receipt at the exact generated session path is
safe to remove after those checks; unrelated ignored files remain protected. An active,
dirty, locked, or ambiguous checkout remains intact.
Older sibling worktrees remain usable; `pm worktrees` inventories them. Startup does not delete
worktrees automatically because a session can be reading or editing one while startup runs.

The reporting half discards the selected worktree's prior receipt before naming records to read.
Resumption and compaction preserve task association but require re-reading. The separate CLI-version
check remains advisory and device-consented; startup never installs a new CLI on its own.

**The branch is part of what a receipt is about.** A `git checkout` inside the five minutes puts
different canonical records on disk, so `check` compares `receipt.branch` before trusting the term.
When a re-observation proves the receipt still true on a different branch, `check` **re-anchors it
there** — otherwise the mismatch is permanent for the session and every gated command goes back to
the network. It sits in `check` rather than at a call site because two prescribed workflows switch
branches: `pm claim` checks out the branch it stakes, and resuming blocked work is a bare `git
checkout`. Fixing either call site would leave the other.

**Taking a receipt is a command, never a side effect.** `morpheus context refresh` is the agent
asserting it has loaded current state — checked against its read log where a hook keeps one. A hook that took one at session start would certify the
records were read by the act of not reading them, so the Claude hook prints `context brief` and
takes nothing. The reporting helper takes no receipt; the startup command exits nonzero when source preparation
fails and names the failure explicitly.
Refresh certifies source from two agreeing live trunk observations and a local ancestor check.
Only checkout preparation needs to fetch the trunk into a temporary ref.

**The term is how often the network is consulted.** Inside five minutes the last observation
stands and the check costs one file read. Past it, the stored *receipt* — not the stored verdict —
is re-observed against `git ls-remote origin main` and the records as they are now. `ls-remote`
rather than `rev-parse origin/main`, which reads a local ref only as current as the last fetch:
the exact looks-checked-is-not failure the lease exists to catch.

**The trunk is declared, not assumed.** `origin` is not always canonical — on a fork it *is* the
fork, whose `main` sits still while the real trunk moves, and a lease measured against it certifies
`fresh` indefinitely. `context.trunk` in `morpheus.json` names it; undeclared, `origin/HEAD` is
asked before falling back to `origin/main`. And a ref that does not exist is distinguished from a
remote that cannot be reached (`ls-remote --exit-code`), because both produce an `unknown` lease
and only one of them is a network problem — conflated, a repo whose default branch is `master` was
permanently refused with a message blaming connectivity.

**A command that writes a required record re-fingerprints it — but only what it actually read.**
`pm block` appends to the owner's inbox, which the required set names, so the next gated command
past the term would be refused for drift the session authored. Re-fingerprinting keeps the
assertion *true* rather than having it re-asserted blindly, and refusals with no informational
content are the fastest route to the gate being routed around.

The caller passes the content it read immediately *before* writing, and the receipt is updated only
where that still matches what it asserts. Otherwise this is the one path that can **destroy**
evidence rather than fail to act on it: `check` returns early for an in-term lease without
re-reading anything, so a human replying in the inbox inside the five minutes is invisible — and a
blind re-fingerprint would absorb their reply into the receipt, which is the only record of what
was read.

**Offline is contained, not permitted.** `MORPHEUS_OFFLINE=1` lets local work proceed on an
`unknown` lease and still refuses anything that leaves the machine. `pm block` is the one command
that changes shape rather than being refused: it writes the records and skips the push, reporting
that the block is not yet visible. AGENTS.md tells an agent facing real ambiguity to block rather
than guess, and refusing that offline leaves guessing or stopping — for exactly the session that
most needs the third option. It has to be *declared*: an
unreachable remote is `unknown` either way, and inferring the exception from the symptom would
make every network blip an unlocked gate.

**CI answers the question it can.** A receipt is local and gitignored, so no workflow can validate
one — it is one machine's observation by construction. What CI *can* see is whether the canonical
records moved on the base branch while a PR was open, which is the same freshness question from
outside. `check pr` reports it as a warning: a moving trunk is nobody's mistake, and blocking on it
would fail PRs for something outside the author's control at write time. Refusal belongs at the
local gate; visibility belongs here.

### 7.11 Code-health routines — proposed, not built

> **Status: a proposal.** Nothing in this section exists yet. It is written here rather than in a
> scratch document because the decisions it needs are architectural, and because the argument
> against the obvious version of it belongs next to §7.8, which is the decision it must not quietly
> reverse.

Everything in §7 improves the codebase **one item at a time**. Nothing looks at the whole of it.
Duplication accumulates between modules that no single item touches, dead code survives because
deleting it is nobody's task, abstractions outlive the requirement that justified them, and a flaky
test is tolerated by every session that is busy doing something else. These are real costs, they
compound, and they are invisible to a board whose unit is the feature.

A **routine** is a scheduled agent whose job is one narrow, repeatable improvement across a whole
repository, opening pull requests for what it finds.

**The prior art is Anthropic's own.** Boris Cherny reported running roughly a dozen such routines
daily across Claude Code's iOS, Android, desktop, web, CLI and SDK repositories: a crash fuzzer, a
duplicate unifier, a dead-code remover, an abstraction police, a flaky-test fixer, and others. Over
a few weeks they opened **388 pull requests, of which 180 merged.**

That last number is the design input that matters, and it should be read twice. A 46% merge rate is
a good result for a machine that costs nothing to run — and it means **208 pull requests were
opened that a human had to look at and reject.** Anthropic can absorb that. A one-operator company
cannot: Chris's review time is already the bottleneck the inbox format was redesigned around, and a
routine fleet at that hit rate would consume it entirely while feeling productive.

So the whole design below is about earning the right to open a pull request, rather than about
generating more of them.

#### The line this must not cross

§7.8 says the heartbeat is **a dispatcher, not a doer**, and dispatch remains off — not for want of
a credential, but because nobody has yet read a week of beats to see whether the ranker picks what
Chris would have picked. Routines are, precisely, doers on a timer. Adopting them casually would
reverse that decision by the back door, and reverse it *harder*, since a routine does not merely
pick work, it writes it.

Two things keep the decisions coherent:

1. **Routines never enter the feature lane.** They do not claim roadmap items, they do not consume
   the heartbeat's ceiling, and the heartbeat does not schedule them. Two independent surfaces with
   two independent budgets. A routine flood must not be able to starve the board, and a full board
   must not silence maintenance.
2. **A routine earns its way up the same ladder dispatch is still climbing** — report first, act
   later, and only on evidence. §7.11.4.

#### 7.11.1 What a routine is, exactly

A routine is a declaration, not a script:

```jsonc
{
  "id": "dead-code",
  "title": "Remove provably unreachable code",
  "requires": ["typescript", "test-runner"],   // skipped, loudly, where unmet
  "scan": "morpheus routine scan dead-code",   // deterministic, no model
  "prompt": ".github/routines/dead-code.md",   // versioned persona, reviewable
  "evidence": "build passes, full suite passes, and each deletion is named in the body",
  "blastRadius": ["src/**", "apps/**", "packages/**"],
  "budget": { "prsPerWeek": 2, "tokensPerRun": 400000 }
}
```

Four properties, each of which is a decision:

**A deterministic scan runs before any model.** The scan finds candidates — unreferenced exports,
duplicated blocks, tests with no failing assertion — and if it finds none, the run ends having
spent no tokens. This is the property that made an hourly heartbeat affordable (§7.8), and it is
the same one here: *a routine that finds nothing must cost nothing.* It is also why the catalogue
starts with mechanically-detectable problems and not with "improve the abstractions".

**The prompt is a versioned file**, for the reason `.github/agent-review-prompt.md` is: it is the
part that gets tuned most, the part a human most wants to read, and a prompt buried in YAML is
invisible in review.

**Every routine declares its evidence obligation** — what would demonstrate the change is safe —
and the pull request body must carry it. This is rung 3's `qa/acceptance/` idea applied to work
that has no roadmap item: the routine cannot be the only witness to its own correctness.

**Every routine declares its blast radius**, and it is enforced rather than requested. No routine
may touch `.agent/`, `hq/`, `morpheus.json`, `.github/workflows/`, or any file the Firestore rules
gate — records, board, configuration and security boundaries are not maintenance. A routine that
wants to change one of those files has found a *decision*, and decisions go to §7.11.5.

#### 7.11.2 One pull request per routine per run, not one per finding

The most consequential mechanic, and the one that most separates this from the prior art. 388 pull
requests for a dozen routines over a few weeks is roughly one PR per finding.

A routine opens **at most one pull request per run**, containing every finding of that one kind:
twelve dead-code deletions in one reviewable diff, not twelve pull requests. The reviewer's
question is then *"is this class of change correct here?"* asked once, which is the question a human
can actually answer, rather than the same question twelve times with the context reloaded each
time.

It also makes rejection cheap and informative: closing one pull request rejects a batch and tells
the routine something, where closing twelve tells it the same thing twelve times at twelve times
the cost.

The cost arithmetic is the second reason. Rung 2 reviews every pull request, at a measured ~$1.14
each (`.agent/decisions.md`), so per-finding pull requests would multiply the *review* bill, not
just the generation bill. **The gate, not the model, moves the bill** — already learned once, on
this same rung.

#### 7.11.3 Merge rate is the control loop

Every routine run records its outcome, and the record is a fact GitHub already has: opened, merged,
closed-unmerged, and how long it sat. From that:

- **A routine below its merge-rate floor is suspended automatically**, and says so. A routine whose
  pull requests are mostly rejected is not a neutral cost — it is an active tax on the one resource
  the company cannot buy more of.
- **Budgets are counted in pull requests, not tokens alone.** Tokens measure what it cost us;
  open pull requests measure what it costs *Chris*, which is the scarcer number.
- **Suspension is reported, never silent.** Same rule as an unconfigured verifier: a routine that
  stopped running must not look like a routine that found nothing.

This is the mechanism that makes the whole thing safe to leave switched on. Without it, every
routine is permanently as good as the day it was written, and the failure mode is not a bad pull
request but a slow erosion of the habit of reading them.

#### 7.11.4 Three stages, and the first one opens nothing

Directly modelled on two decisions already recorded: *the review rung proves itself on one repo
first*, and *dispatch stays refusing until the beats have been read*.

| Stage | What runs | What it may do | Exit criterion |
|---|---|---|---|
| **0 — Report** | Scan + model, on Morpheus only | Writes a findings report to the job summary and one `❗` inbox item per week | Chris has read a week of reports and agrees the findings are real |
| **1 — Propose** | Same, on Morpheus only | Opens pull requests, one per routine per run | Merge rate holds above the floor for a fortnight |
| **2 — Adopt** | Opt-in per project via `morpheus.json` | Same, in projects that ask for it | — |

A routine never skips a stage, and each new routine starts at stage 0 on its own. Stage 0 is cheap
insurance against the failure this design is most likely to have: routines that produce plausible,
confident, wrong findings, discovered only after they have been trusted for a month.

#### 7.11.5 Not every finding is a pull request

A routine produces one of three things, and only the first is automatic:

- **A pull request**, when the change is mechanical and its evidence obligation is satisfiable.
- **A roadmap item**, when the finding is real work with a judgment call in it — a duplicated
  abstraction whose unification changes behaviour at one of the call sites.
- **An inbox item**, when the finding is a question — a flag that has been on for four months, where
  deleting the flag and deleting the feature are both defensible and the routine cannot know which.

This is what stops "improve the abstractions" from becoming a machine for confidently wrong
refactors. The routine's job is to *notice*; deciding stays where deciding lives.

#### 7.11.6 Reuse across projects

The three distribution mechanisms (§18) already answer this, and the split falls out cleanly:

| Piece | Mechanism | Why there |
|---|---|---|
| The catalogue and prompts | Morpheus repository, versioned files | Reviewable, and one copy to tune |
| `code-health.yml` | Reusable workflow, referenced `@main` | Improving every project's routines is one commit here |
| `morpheus routine …` | The CLI | Selection, budgets and reporting are judgment with a type checker and tests behind them, rather than YAML with neither |
| Which routines run, and their budgets | `morpheus.json` | A property of the project, like the heartbeat's ceiling |

The calling repository owns the cron, because cadence is a project's own business — the same seam
as the heartbeat.

**A routine that does not apply must skip loudly.** `requires` is checked against the project, and
an unmet requirement produces a job summary saying the routine did not run and why. A routine
silently doing nothing in a repository that has no test runner is indistinguishable from a
routine that ran and found nothing, which is the failure this codebase has now written down four
times.

#### 7.11.7 Where Morpheus's own routines differ

Most of the prior-art catalogue is about code. Morpheus can run routines nothing else can, because
it has a written specification and a scaffold to compare a project against:

- **Convention drift** — `morpheus init` already reports every file it skipped because the project
  predates it. Evo was three scaffold generations behind and nobody knew until `web init` needed
  `firebase.json`. A routine that opens the adoption pull request turns that from an archaeology
  problem into a diff.
- **Deviation drift** — `morpheus.json` declares deviations from the canonical stack; a routine can
  check whether each is still true. Evo carried `output: "export"` as an *undeclared* deviation for
  months, and the cost surfaced as a blocked roadmap item.
- **Record drift** — a decision in `.agent/decisions.md` that the code no longer honours. This is
  the highest-value and the least mechanical, so it is a stage-0 reporter for a long time.

These are the routines to build second, and the reason to build the machinery at all rather than
one-off scripts: they are the ones no other project's fleet would ever have.

#### 7.11.8 What has to be decided before any of this is built

- **Cadence, and queue depth.** Daily is the prior art. Weekly may be right for one operator; the
  binding constraint is unreviewed pull requests outstanding, not runs per week.
- **The merge-rate floor**, and the window it is measured over.
- **Whether routine pull requests get rung 2 at all.** They are agent-written and would be
  agent-reviewed, which is thin independence for a doubled bill; the alternative is that a
  routine's declared evidence obligation *is* its rung 2.
- **Whether a proven routine class may ever auto-merge on green CI.** Dead-code removal with a full
  suite passing is the candidate, and it is also the point at which this stops being a proposal
  about tidiness and becomes one about unattended agents merging to `main`. Not now, but the design
  should not foreclose it.

### 7.12 Codebase knowledge is a device capability with an exact-checkout proof

Structural code discovery uses `codebase-memory-mcp` before filesystem search. That convention is
only real when the tool is available to the agent, its index follows the repository, and the graph
describes the checkout actually being edited. A binary somewhere on `PATH`, or a ready index for a
sibling worktree, is not operational evidence.

`morpheus codebase-memory install` is the explicit, idempotent trusted-device bootstrap. It:

1. inspects before writing and returns immediately when the device and checkout are operational;
2. installs a reviewed, exact package pin through the official npm wrapper when the native binary
   is absent or reports another version;
3. delegates client-specific file merging to the upstream installer only when the pinned runtime
   or a supported client configuration is absent, then enables any missing `auto_index` or
   `auto_watch` setting;
4. creates a full index for the exact real path of the current checkout; and
5. follows project-list pagination to verify a ready project at that path whose recorded Git SHA
   equals `HEAD`, with at least one
   supported local agent client configured.

Bootstrap announces each stage before execution and retains failed-command diagnostics, including
MCP error envelopes returned with exit code zero. Exact-checkout verification still decides readiness.
`--check` is read-only, and `morpheus doctor` carries the same finding with the repair command.
Generated `AGENTS.md` and README files put the check at the start of work, so a newly cloned
Morpheus project declares the device dependency rather than assuming another machine configured
it. Worktrees are deliberately separate: their code can differ, so sharing the main clone's graph
would turn fast search into confidently stale search.

**Installation is never an npm lifecycle side effect.** Morpheus is public and a clone or package
install must not run downloaded native code merely because dependencies were resolved. The command
is an operator-visible action on a trusted device, uses `execFile` rather than a shell, and keeps
the upstream version pinned in source. Freshness has two meanings and they stay separate:

- **Operational freshness** is proved every check: automatic maintenance is on and the exact
  checkout index equals `HEAD`.
- **Upstream freshness** requires the installed version to equal the reviewed Morpheus pin. The pin
  advances through an ordinary Morpheus change, not an implicit `latest` download from a hook.

The Morpheus CLI itself is installed as a self-contained global package, not linked to any clone or
worktree. The explicit `morpheus self install` command accepts only a clean checkout at current
`main`, rebuilds it, proves committed `dist/` still matches source, packs it, installs the copy, and
writes a receipt naming the exact commit. `morpheus self update` performs the same operation from a
disposable shallow clone and removes it afterwards, so the update cannot turn a temporary worktree
into permanent runtime state or rewrite active work.

`morpheus self check` compares that receipt to the canonical `main` ref. The same bounded check is
reported by `context brief` at session start and by `doctor`; it is advisory and silent when current.
An explicit offline declaration skips it. A legacy linked checkout is trusted only when the package
root is the exact Git root (never merely nested inside one), is clean, and contains current main.

Automatic update is a remembered **device decision**, never repository-implied consent.
`morpheus self auto-update enable` writes schema-versioned state under `~/.morpheus/` and installs a
marked block in `post-merge` and `post-rewrite` for every local registry entry. The block is appended
to recognised shell hooks rather than replacing them, so Git LFS and project-specific behaviour
remain intact. A new registry entry inherits an existing yes. Disable removes only the marked
Morpheus block. Status reports every project and malformed or incompatible hooks without editing
them.

The managed block invokes the absolute path of the copied CLI and calls `self ensure`. It adds
the CLI and installing Node runtime directories to its subprocess PATH, preserving the surrounding
hook environment. Ensure is
silent when current, serialises updates with a device lock, defers when canonical `main` cannot be
verified, and uses the same disposable-clone installation as `self update` when stale. Hook failures
are reported but swallowed so an already-completed pull or rebase is not presented as failed.

With the same saved opt-in, the managed hook reconciles user-scoped Context MCP settings
for Codex and Cursor when the CLI is current or successfully updated; Claude Code uses the
project's pre-approved entry, and the hook removes the user-level Claude copy Morpheus wrote.
The server resolves the client working directory and requires a project manifest.
This keeps registration off the project's Git tree and covers new clones and worktrees.
A legacy updater executes the new compile command in a private disposable clone.
When the existing device lock and exact clean canonical main verify the update,
this explicit build step registers the stable global executable before it is
replaced. Regular builds and package installs remain inert. The first session
startup can retry local registration, and the host may need to reload.

Git intentionally cannot activate a hook delivered by that same pull; otherwise cloning or pulling
an arbitrary repository could execute code on the device. The first-use bridge is therefore a
checked-in `.morpheus/session-start.sh` plus `AGENTS.md`. The shim only inspects: a current CLI
continues into `context brief`, even when the auto-update status reports an unhealthy Git hook.
Session and bootstrap scripts append common user-local and Homebrew tool directories to PATH
without sourcing shell startup files. When the CLI cannot start, the shim reads the saved device
preference: existing yes permits repair, no remains no, and invalid/unreadable state is diagnosed
without overwriting it. Only an absent preference emits the exact consent instruction.

After yes, including an already saved opt-in, `.morpheus/bootstrap.sh enable` clones reviewed current `main` into a disposable
directory, installs its reviewed lockfile, and invokes that clone's committed CLI directly — never
the stale installed binary. It installs the standalone package, registers the current project,
enables the managed hooks across the registry, and removes the clone. After no, `bootstrap.sh
disable` writes the schema-versioned
disabled choice without installing code. The provider SessionStart files call the shim, and
`morpheus context install` safely creates or refreshes all three generated `.morpheus/` files while
replacing the legacy direct `context brief` hook. No package lifecycle or session hook infers
consent.

### 7.12a Function complexity is measured by one pinned analyzer, earliest by the agent

Every project measures cyclomatic (CCN) and cognitive complexity with the same Lizard, pinned in
`src/complexity/pin.ts` by commit and hash-locked wheels, installed like codebase-memory: an explicit
`morpheus complexity install` on a trusted device (a venv under `~/.morpheus/tools`, keyed by the
whole pin), never an install side effect. Every check runs a canary through the installed runtime,
so a stale stamp or broken venv reads as "not run", never as a pass.

The primary check is the agent's: `morpheus complexity check` after each changed function family,
over the functions its committed, staged, unstaged and untracked changes touch. `review prepare`
puts the actual result in the packet. CI is the backstop, a step inside the required `pr /
conventions` job, enrolled by a `complexity` block in `morpheus.json`: `advisory` reports and never
fails, `enforce` measures every in-scope file and fails on CCN over the limit, an unmeasurable file
in a language Lizard reads, or a stale exception. Cognitive complexity only warns. In-source
suppressions are neutralised and reported rather than obeyed; the only ways to narrow the bar are
`exclude` and a narrow, reasoned `exceptions` entry, both printed in every report, and a change to
the block within a pull request is shown as a before/after warning. Findings are
refactored with one canonical, versioned prompt shipped in the CLI (`morpheus complexity prompt`);
`check --json` carries every measured function row, so a refactor reports before/after metrics for
its whole family without a second analyzer. Detail:
[`docs/runbooks/complexity.md`](docs/runbooks/complexity.md).

### 7.13 The GitHub Manager is the backstop for a loop whose author has left

Author-managed review (§9) has one failure it cannot recover from by itself: the authoring session
ends before the loop does, and nothing else is listening. The GitHub Manager is a scheduled agent
that sweeps each opted-in repository's open pull requests. A deterministic sweep routes them from
facts with no model; one fresh Claude session per pull request that needs judgment reads the
reviews on record, conducts one more if needed, and fixes its own findings; a separate
deterministic step checks each session's decision against live state and policy before anything is
labelled, merged or closed. The session's token can write contents and nothing else: it cannot
label, comment, close, or change a workflow file.
If the author finished a valid independent review but missed its label, the deterministic apply
step validates the committed review at the current head and applies `agent-reviewed`; an absent
or invalid record still cannot merge. Front-end reviews inspect actual screenshot pixels and
recording frames, including evidence already attached to the PR.
Drafts, `wip/` branches, and `[WIP]` or `WIP:` titles are never reviewed, repaired or merged in
place, and queued auto-merge on them is cancelled. Once quiet for `draftQuietHours` they are
triaged by one session, instructed to be read-only and checked afterwards with Git, as ready (a
plain draft is marked ready for the ordinary path),
incomplete (a handoff another agent can pick up) or dormant, with the verdict kept against the head
so an unchanged draft is not reclassified. A ready pull request waits 24 hours after its latest head
commit or opening, whichever is later, before the manager acts.

It follows the Morpheus Security shape (§18): a public reviewed engine in this repository, a
private operations repository holding the App key, the subscription token and the schedule, and a
target that opts in with a committed policy file. Its review is a narrower record than the
author's, bounded by path checks and refused outright for normative policy.
The private scheduled caller can opt one PR per enrolled repository into Fleet triage.
The isolated controller uses the ordinary sweep's eligibility and checks the target repository,
dedicated Fleet project, numeric GitHub owner and selected PR against caller inputs. The service
requires an explicit protected enrollment for a new packet route. The supervisor checks the
upstream of its canonical Git mirror before fetch and the worker verifies its own protected
enrollment and exact source. Protected apply checks the receipt against the caller configuration
and live PR. Unavailable results and other owner session work wait. The schedule, collaborator
session path and original Morpheus submission identity carry forward.
The scheduled repair candidate tooling is an opt-in integration point for that protected caller.
It derives a reproducible child commit and tree from a private patch in temporary Git storage
and checks the Manager's path and visual evidence rules against the exact base and PR changes.
The separately enrolled Factory review worker uses the same builder from a pinned operator
installation. It independently verifies both Git identities from a sealed implementation patch
before sending a bounded repair diff to one tool-free Standard Claude turn. Trusted code emits a
clear artifact only for the verified session and a live attempt with verified termination.
Before apply it reconstructs the same candidate and checks an independent clear review from
authenticated Factory task, termination and artifact reads. Both results bind to the scheduled
admission, target, original head, base, patch digest and candidate. The guarded writer retains
the verified Git object and rereads live eligibility, base and policy before targeting one
same-repository feature ref. Git checks the lease for the exact original head atomically.
One read of that ref after the push attempt establishes the observed head. The base and policy
checks are snapshots and the protected GitHub path retains normal exact-head review and required
CI. The protected controller uses the same Manager sweep and fresh PR reads to
admit one exact owner PR from protected configuration. It binds canonical briefs to
an authenticated GitHub schedule run and verifies both Factory acknowledgements,
the enrolled roles and the sealed patch manifest before returning verified evidence.
The reusable workflow defaults to disabled for repair. An opted-in sweep reserves the exact PR
from the native sessions. Its read-only controller publishes bounded private proof. The separate
protected writer consumes the same-run controller's exact artifact ID and digest, and rechecks
both receipts, the sealed input and live policy before using the original head lease. Activation
and a genuine scheduled outcome require separate private caller and host qualification.
The separate Morpheus-only Security import review workflow reuses the Manager's private caller
and model credential, but gives its reviewer a read-only repository token. It accepts only a
Security App-attested import candidate, records a separate App-owned result for the exact head,
and never pushes or merges that candidate. The Security App alone reconciles it after all checks.
[`docs/runbooks/gh-manager.md`](docs/runbooks/gh-manager.md) is authoritative.

### 7.14 Paperclip execution is retired

Paperclip controllers, pool/HQ dispatch, remote runners and live evaluation collection are
removed. Factory delegates through its six direct `factory_*` operations and configured
gateway workers (§18.0), retaining permission, quota, workspace and process ownership checks.
No runtime service, local configuration, credentials or database is changed by this source deletion.

Historical `.agent/paperclip*` evidence and dated acceptance/worklog/roadmap records remain
append-only. The [closeout tools](docs/paperclip-closeout.md) only validate, render and export
frozen local snapshots; they have no live acquisition or upstream mutation path. Their history
workflow continues to reject deletion or rewriting of archived records. The frozen
[agent-stack study](qa/evals/agent-stack/README.md) remains verifiable, including its original
worker instructions; its harness never launches an agent. Workflow-repair retains offline
scoring and cached results, with live collection removed. See the
[retirement boundary](docs/paperclip-overview.md).

### 7.15 Repository-owned schedules

A recurring run belongs to the repository whose workflow it runs, so each repository declares its
schedules in `.morpheus/schedules.json` on its default branch, and one shared, stateless tick
dispatches them. GitHub's own `on.schedule` is best-effort — runs arrive late or not at all under
load — and gives no record of which occurrence a run was for.

- **Two invocations of one tick.** A host timer runs `morpheus scheduler tick` every minute; a
  GitHub-hosted backup runs `tick --backup` every 15 minutes and dispatches only a slot that is 30
  minutes overdue with nothing accepted since. Neither reads the other's state.
- **Enrollment is a private list of repository names.** The host config holds names, an instance
  id, a status path and optionally a GitHub CLI account — never a job definition, and no
  hostname.
- **History is the ledger.** An occurrence's identity is the run-name suffix
  ` [schedule:<id>:<UTC instant>]`; any run carrying it means the slot was accepted, whatever its
  conclusion. No database or queue: a history read that is unreadable or truncated is an error,
  never "not yet dispatched". The only slot ever submitted is the latest due one, and never one
  from before the registry file's commit.
- **Receivers guard themselves.** `morpheus scheduler admit`, packaged as
  `.github/actions/scheduler-admit`, turns away a run when another run of the same occurrence has a
  successful `Scheduler occurrence admitted` marker step (the guard step itself is `Scheduler
  admission` and succeeds for duplicates too), under whole-workflow `concurrency`. This narrows
  duplicates; it does not make an external effect exactly-once, and existing domain receipts stay.
- **A dispatch is not a delivery.** The scheduler's status file (atomic JSON: tick times,
  per-schedule due slot, outcome, run id) reports whether the scheduler is running and submitting;
  whether the work succeeded remains the receiver's evidence.

Cron and timezone evaluation is Croner 11.0.0 (no dependencies), not hand-rolled. Morpheus itself
registers no schedules: its hourly heartbeat cron was removed deliberately (§7.8). Contract,
receiver template and health semantics: [`scheduler.md`](docs/runbooks/scheduler.md).

## 8. Project management as files

No Jira, no Linear. Markdown in git, with a validated schema.

### 8.1 One file per item

```
hq/product/
├── goals/      README.md (GENERATED index)  ·  MO-G-2026-Q3-01.md
├── roadmap/    README.md (static guidance)  ·  MO-26-08-01-15.26.34-blocked-is-an-outcome.md
└── requests/   README.md (GENERATED index)  ·  MO-FR-007.md
```

#### Roadmap ids are timestamps, not a sequence

`MO-26-08-01-15.26.34` — `PREFIX-YY-MM-DD-HH.MM.SS`, taken from the clock the moment the item
is first written, **in UTC**.

**Pacific time (`America/Los_Angeles`) on every machine**, not the author's local zone.

The timezone is not a detail. The scheme's whole job is ordering, and ordering is meaningless if
two authors measure from different origins: in the author's local time an item written in Tokyo at 09:00
sorts *after* one written in Los Angeles an hour later, because the calendar days differ. Pinning
one zone makes every id comparable wherever it was created. The known cost is the DST fall-back
hour, which repeats once a year — the collision step resolves it, but order within that hour is
not guaranteed.

A sequential integer requires every writer to agree on what the last one was, and that agreement
does not exist. In a single day: `pm new` offered an id a parallel session held as an
*untracked file*, invisible to an allocator that reads item files and `origin` because an
untracked file is in neither; it would have offered another an open PR's branch held; and four
items were created
in the **same second** by one decomposition fan-out. Forks make it unfixable rather than merely
awkward — a contributor's `origin` **is their fork**, so no query would tell them the truth.

A clock needs no coordination and no network, which also preserves the offline allocation `pm new`
deliberately supports. **An id that needs no answer cannot be given a wrong one.** On local
collision the seconds field steps forward, so a fan-out gets `:34 :35 :36 :37` — ordering
preserved, deterministic, no randomness.

| Field | Purpose |
|---|---|
| `id` | `MO-26-08-01-15.26.34`, or `MO-26-07-29-045` for an item migrated from the integer scheme |
| filename | `<id>-<slug>.md`, slug ≤ 32 characters — verb-noun, two to four words, `--slug` to choose it |
| `baseSha` | **`HEAD`** when the item was written — the commit the author was actually on. Not `origin/main`: for an external contributor that is their fork, and the point is the version they were using |

**The slug is in the filename, not the id.** The timestamp already makes the id unique, so the
slug's only job is recognition when browsing a directory — while the id is what `prs:`, `goal:`
and every cross-reference repeat. Measured across 80 real items the median title slugifies to 47
characters, so most are shortened; cutting at a word boundary rather than mid-word costs nothing
and avoids `project-manageme`.

**Migrated ids keep the old number.** `MO-045` created 2026-07-29 becomes `MO-26-07-29-045`, using
the item's *own* creation date. The migration date would collapse every item onto one day and
destroy the chronology; dropping the number would break `grep MO-045` against a git history,
commit messages and merged pull requests that cannot be rewritten.

Goals and requests keep sequential ids. They are rare, written deliberately, and have never
collided.

**One file per item, not one big `roadmap.md`**, because several agents run concurrently and two
agents updating status in a single file conflict every time. One file per item makes concurrent
writes conflict-free, gives each item exactly one frontmatter block to validate, and keeps diffs
readable.

The roadmap `README.md` is deliberately static. Agents, Morpheus commands and `/hq` parse the
item files directly, so a generated table was presentation state rather than a system input. It
also undid the concurrency benefit above: every independent status transition rewrote the same
file. `pm index` removes a legacy table once; after that it leaves the README alone. Goals and
requests change much less often and retain their generated indexes.

### 8.2 Schemas

The source of truth for the *shape* is Zod, exported from `morpheus-kit/pm`. The same schemas
validate frontmatter in CI, parse files for `/hq`, and generate the goal and request index
tables — one definition, not three.

Ids are project-prefixed, so an id is unambiguous across repos:

```ts
export const ROADMAP_ID = /^[A-Z]{2,4}-\d{3,}$/;                          // EV-014
export const GOAL_ID    = /^[A-Z]{2,4}-G-\d{4}-(Q[1-4]|ANNUAL)-\d{2}$/;   // EV-G-2026-Q3-01
export const REQUEST_ID = /^[A-Z]{2,4}-FR-\d{3,}$/;                       // EV-FR-007

export const RoadmapItem = z.object({
  id:         z.string().regex(ROADMAP_ID),
  title:      z.string().min(3),
  status:     z.enum(["backlog", "in-progress", "blocked", "review", "shipped", "dropped"]),
  priority:   z.enum(["P0", "P1", "P2", "P3"]).default("P2"),
  goal:       z.string().regex(GOAL_ID).optional(),
  owner:      z.enum(["agent", "human"]).default("agent"),
  prs:        z.array(z.number().int()).default([]),
  acceptance: z.string().optional(),        // path into qa/acceptance/ — rung 3's input (§9)
  needs:      z.string().optional(),        // required when status is "blocked" (§7.3)
  created:    z.iso.date(),
  updated:    z.iso.date(),
});
```

`Goal` carries `horizon`, `period`, `metric`, `target`, optional `current` (updated by the
analytics loop), and `status` of `on-track | at-risk | missed | achieved`. `Request` carries
`source` (`support | analytics | investor | founder | agent`), `status`
(`new | triaged | accepted | declined | duplicate`), and an optional `roadmap` id once promoted.
A worklog entry carries `date`, `agent`, optional `roadmap`, `outcome`
(`shipped | abandoned | blocked | research`), and `summary`.

Roadmap items and worklogs also accept optional `tags: [engineering, devops]`: up to16 unique
lowercase subject slugs, each up to48 characters. Vocabulary remains project-owned and supports
multiple overlapping subjects. Tags never grant ownership or authority. New CI/CD/infrastructure
work carries both `engineering` and `devops`; new worklogs copy applicable item tags, and `pm block`
does so automatically. Legacy untagged records remain valid and are not silently classified.
`pm new roadmap ... --tag engineering --tag devops` writes tags; read-only
`pm tagged engineering devops --json` returns roadmap/worklogs explicitly matching every tag,
with parse errors reported rather than interpreted as an empty result. See `docs/work-tags.md`.

An item file is frontmatter plus free prose — the schema constrains the metadata, never the body.
This is the same validation approach used for Firestore documents (§14.1): **one way to describe a
shape, whether it lands in a markdown file or a database row.**

> **Gotchas.** Older YAML parsers converted an unquoted `2026-07-01`, or a full timestamp, into a
> Date object. The current parser returns strings, and `isoDate` accepts all three forms, keeping a
> timestamp's day as written. Qualified timestamps may omit seconds, preserving the metadata
> contract that predates Zod 4.5; `isoDatetimeWithOptionalSeconds` centralizes that compatibility
> for PM, CD, review and meeting-intake schemas. A colon in a title breaks YAML — `pm
> new` quotes scalars defensively, and hand-written frontmatter with a colon must be quoted.

## 9. Testing and QA

Tests are first-class. Agents update tests in the same PR as the code, enforced by CI (§7.2).

Shared PM, PR, agent review, heartbeat and iOS tooling checkouts recognize Morpheus by
GitHub repository ID `1315563549`. Only that repository follows its current owner via
`github.repository`. Callers of those original workflows still fetch tooling from
`cpheinrich/morpheus`.

New projects call the standalone PM and PR workflows at `@main`, including PR metadata
events. Onboarding recognizes both the original and standalone workflow paths. Scaffolding
preserves existing workflow files.

Morpheus CI and review metadata pin the same reviewed commit of `pr-check.yml` from
`morpheus-enterprises/morpheus-workflows`. Update both pins together. The generator comes
from the library’s protected main. For Morpheus PRs targeting main, the generator
builds the allowed checks from a separate checkout of the exact event base. Other PRs use
the published checks. Neither path loads checker code from the proposed change. When adding
a checker dependency, verify the standalone refresh against the candidate and land any
required public input or dependency updates in the workflow library first.

Import review verification uses the same repository ID. The read-only metadata job binds
receipts and PRs to the event repository's current full name. Manager commands run in a
separate controller and retain their explicit target.
Static workflow references must migrate separately before changing repository visibility.

Morpheus's own PR CI selects expensive jobs from a verified cumulative diff;
unknown inputs/comparisons and all main pushes run everything. PM and applicable
PR conventions retain their existing behavior. The reusable Node workflow defaults
to running, with an opt-in inner-job skip that preserves its required check name.
See [CI scope](docs/ci-scope.md) for path inputs and artifact compatibility coverage.

**Colocated with the code they test** — `apps/web/tests/`, `apps/ios/Tests/`, never centralised. An
agent editing a component should find its test in the same tree. `qa/` holds what spans surfaces or
is not code:

```
qa/
├── e2e/                       # Playwright — full user journeys
├── test-plans/                # per-feature manual test plans, referenced from PRs
├── checklists/                # pr-review.md, release.md, accessibility.md
├── acceptance/                # acceptance criteria per roadmap item
├── known-issues.md            # defects accepted and deferred, with reasons
└── security.md                # posture, threat notes, dependency policy
```

| When | Runs | Blocks |
|---|---|---|
| Every commit | Lint, typecheck, unit tests | Merge |
| Every PR | Above + `morpheus check pr` + build | Merge |
| Pre-deploy | E2E against the preview deployment | Deploy |
| Human review | Preview link + screenshots + test plan | Deploy |

### Submitted QA and session ownership

[QA Watch](docs/runbooks/qa-watch.md) subscribes a specific conversation to
finalized submissions from verified authors. Producers publish a single immutable
marker after all pin uploads. Private evidence stays in the reporting project.
The [portable schema](packages/swift/ScreenQA/evidence.schema.json) describes a
normalized batch with inline pin context. Storage can use references and readers
resolve them before validation. Existing submissions remain readable. Web capture
is [opt-in](docs/runbooks/web-qa-context.md). Native hosts use MorpheusQAEvidence.

```mermaid
flowchart TB
  P[Pin and freeze history] --> S[Send all]
  S --> U[Upload evidence]
  U -->|retry| U
  U --> F[Finalize submission]
  F --> W[Reserve and notify chat]
  W -->|unacknowledged| W
  W --> A[Check existing work and claim]
  A <--> C[Work Station coordination]
  A --> R[Review and merge]
```

A reservation prevents repeated intake. Git branches govern implementation.
Optional qaBatches link roadmap items many-to-many by full UUID. An enrolled
chat checks Work Station before claiming and merging, announces scope and
holds conflicting changes for a decision. The local preview workflow is unchanged.

Live web and in-app iOS QA feedback use the reporting site's or build's configured Firestore
project. The shared `comment-qa` skill starts there for submitted feedback. A pasted batch
ID alone requests implementation of clear feedback through normal review, CI and merge.
Active local previews retain their session branch until the person ends the session.
The iOS package can reserve a short project-prefixed receipt through the host’s registry
before upload. The full UUID remains the durable batch key. See [Swift packages](docs/swift-packages.md).
Live web integrations that enable pin evidence freeze a redacted viewport JPEG and bounded
browser diagnostics at placement. The site stores evidence in server-only child documents in
the same commit as the batch, leaving ordinary batch reads small. Each saved pin points to its
evidence by index. Existing batches remain readable.
Local desktop preview overlays use a checkout-local durable queue. Each Send atomically
publishes one batch and optional frame under `local/qa-comments/pending/`; later
batches accumulate while a responder works. An agent claims one batch with an
exclusive on-disk record before acting, resolves it after work, or releases the
claim on failure. The queue and claim commands are agent-neutral. A webhook is
an optional notification to a host-managed responder, not an agent scheduler;
whether a chat can wake or work in parallel is determined by that host.
Web preview ownership follows the checkout/dev-directory identity rather than a project display
name. Legacy namespace records are discovered by that identity and acted on only when stored
root/directory and the registered supervisor's exact state-file argument agree; ambiguous owners
or unconfirmed shutdowns never become a successful stop report. A shared legacy/stable launchd
label is resolved by its registered state-file argument. Confirmation requires disappearance of
both the overlay and any spawned dev listener, irrespective of HTTP readiness.
An opt-in checkout-local responder can instead invoke any configured agent CLI
as a separate serial process. Its on-disk owner marker reserves the checkout
until stopped; later batches accumulate without occupying the interactive chat.

### The verifier stack

A **verifier** answers *is this correct?* without trusting the doer's own say-so. Independence is
the whole point — an agent checking its own work re-derives the same reasoning and reaches the same
wrong conclusion, which is why "the agent self-reviewed" is not a rung.

Four of them, each catching what it can so the rung above only sees what genuinely needs it:

| Rung | Verifier | Catches | Blocks |
|---|---|---|---|
| 1 | **Automated checks** — tests, types, lint, build, `check pr` | Anything mechanically decidable | Merge |
| 2 | **Agent review** — a fresh session, bounded follow-up | Wrong-but-clean: untested failure modes, widened scope, decisions quietly reversed, unneeded complexity | Merge by default |
| 3 | **Conformance** — the change against `qa/acceptance/`, staging against the designs | Built the wrong thing correctly | Deploy |
| 4 | **Human sign-off** | Taste, strategy, real risk | Deploy |

**Rung 2 is a bounded, author-managed independent session, required by default.**
`review.required` defaults to true; false is a project opt-out reported by conventions.
The required check takes that decision from the target branch and reads the review record at the
exact PR head. The Manager's additional protected paths also come from the target branch. Morpheus
runs its own required checker from reviewed base code and exercises the candidate in its Node tests.
The author
runs `morpheus review prepare` to print a packet, then explicitly spawns a fresh reviewer
subagent/session without author chat, responds once, and resumes the reviewer
if substantive findings were raised. Minor-only findings need no second pass. A reviewer blocks
only on substantive problems (correctness, missing or wrong tests for changed behaviour, security or
data loss, a broken contract, documentation made untrue); wording, style, naming and optional
refactors are non-blocking notes the author may decline in one line. A review has eight ordinary
turns without anyone's approval, counting the initial review and incomplete turns. A follow-up
resolves a blocked turn, continues after an incomplete one, or spends a remaining turn on a late
correction after clearance, named by its scope reason. Any follow-up may be taken by a fresh
reviewer when the earlier session timed out or cannot be resumed; its `handoff` names every earlier
finding it was given, and a handed-over blocked turn names its findings in `blockedOn`, so
replacement cannot drop what an earlier reviewer found. Unresolved substantive disagreements,
incomplete review, exhausted budgets and a correction needed after the last turn leave the PR
open and flagged, with auto-merge disabled. Each ordinary turn after the eighth needs an explicit
human exception, recorded as `humanAuthorization` (approver, ISO timestamp and reason),
preserving the full history and all other checks; one authorization never permits subsequent
turns. One automatic
finalization-only turn per PR is allowed outside the count, at five minutes, recorded as `finalization` with the
reviewer's attested paths, evidence and scope; an ordinary turn may follow it only as a late
correction. Its original scope and predecessor stay checked. It cannot resolve a
substantive finding, and is checked against the commits it covers: the worklog, already-conditioned
paths, and explanatory Markdown only — never normative policy files. Records from the three-turn
contract keep their bounded `verification` fourth turn valid. Every verdict, incomplete ones
included, stays in the record; a cleared or blocked turn must satisfy its budget, while a turn
that ran out of time is recorded incomplete with its real duration and the next turn continues. Incidental pre-existing bugs are recorded
separately; related unchanged code is blocking only when causally relevant to the PR or acceptance.

Initial risk-based ceilings are 10/15/30 minutes, with a 30-second floor at normal and high risk, with one justified initial extension of at most
50%; the follow-up ceiling is half the initial budget, except that a fresh reviewer taking over
gets the initial ceiling because it reads the change from scratch. One reviewer per turn, no
reviewer subagents. The
provider's authoring session owns enforcement and any available usage ceiling; CI validates the
reported evidence without making a model call. The canonical provider-neutral prompt ships in
`src/review/local-prompt.ts`. Project instructions and learned failures supply local context.
The author records actual per-turn runner duration or clock readings, never a reviewer workload
estimate. New version 2 records require a timing source, duration in milliseconds and evidence for
each turn; conventions checks the conversion to elapsed minutes without rounding. Historical
version 1 records stay compatible. Provider evidence remains a human-auditable attestation.

**The worklog is the durable review record.** A short visible paragraph plus a structured
`morpheus-review` JSON block records sessions, base/reviewed/covered commits, findings, author
responses and any original-reviewer follow-up. The PR links it with `review-record:` and carries
`agent-reviewed` only on completion. `check pr` validates those facts, unresolved findings, budgets,
ancestry and coverage; `review validate` runs the same record check locally before a push. The
caller skips an unlabelled draft, leaving the required check unreported, which blocks merge without
reporting a failure; the check itself never passes a PR without the label. A follow-up that inspected a trunk integration records its new base and
scope reason with the original base/reviewed SHA retained. Only the named worklog may change after
the covered commit, avoiding the self-referential commit hash problem, and merging trunk never
invalidates the review: native Git must reproduce an integration merge's tree exactly, or the
author names the hand-resolved merge and its reason in `trunkIntegrations` so the unreviewed
resolution stays visible. CI must still pass. Any other commit after coverage, or a merge of
anything but trunk, invalidates coverage. Author-only minor fixes are constrained to finding paths.
This is an auditable attestation, not proof against a dishonest author. Records/board-only PRs and
exact dependency-only Dependabot changes and marked dependency-only Morpheus Security App changes
retain narrow authoring/review exceptions; neither bot exception bypasses repository checks.
When a reviewer discovers an incidental finding after the reviewed commit, a new roadmap item
named by the deferred or open finding may land before covered when an author commit first
added a valid item file; existing item edits and unrelated paths remain subject to review coverage.

**GitHub validates; it does not schedule the model.** The authoring agent owns dispatch,
responses, evidence and merge; no standing agent monitors PRs to supply this review.
`review prepare` only prints the packet and does not launch a reviewer. Body and label events rerun deterministic
conventions, and reruns fetch live metadata. Existing callers need those event types added (or a
manual CI rerun after metadata edits). The old GitHub action remains opt-in with `enabled: false`
as its default; retain its caller when branch protection requires its skipped delivery status.
`review prompt`, its delivery sentinel and `.github/agent-review-prompt.md` serve that legacy path.
Legacy `review-waived:` does not waive the new independent-review gate.

Full record format, failure handling and rollout instructions:
[`docs/runbooks/independent-review.md`](docs/runbooks/independent-review.md).

**Rung 3's input is `RoadmapItem.acceptance`** — a path into `qa/acceptance/`. An item that declares
one has its criteria handed to the reviewer; an item that declares one pointing nowhere is reported
as a defect rather than read as "no criteria", which is the distinction that kept the field dead
from MO-001 until MO-051 first set it.

**A self-written waiver is not verification.** `check pr` accepts `skip-tests:` and `records-only:`
from the author of the PR it is checking. Both are legitimate, and both stay — but they surface as
waived findings carrying their stated reason, rather than passing silently into a clean report. The
waiver is a fact the next rung needs, not an exemption from being looked at.

### The human review artifact

Every front-end PR carries a Vercel preview or build link when available, a screen recording when
practical (screenshots otherwise), and a "what to test" list. The author attaches captures to the
PR under `## Visual evidence`; `check pr` verifies either a stable GitHub attachment reference or an
HTTPS URL under a repository-approved `allowedUrlPrefixes` location. External locations are exact
path prefixes, so approving one bucket on a shared provider does not approve every bucket there.
Approved `storage.googleapis.com` media may include one `authuser=<email>` selector to
honor the Google-link account policy. Other queries, including signed URLs and duplicate or
numeric account selectors, remain refused; other providers still require query-free URLs.
The check does not fetch the URL, classify its pixels, or claim it meaningfully demonstrates the
UI. The author captures the final build and the independent reviewer opens and inspects the
evidence; missing or inaccessible required captures leave review incomplete. Recording is a
warning-level preference so a screenshot-only change is never blocked merely
because video was impractical. Web feedback returns as Vercel comments anchored to page elements
and synced into the PR (§10.2).

### iOS: agents QA their own work

**Local iOS testing: focused tests only.** Run tests covering the feature under development
and directly affected features or shared dependencies. Do not run the full iOS test suite
locally unless Chris explicitly requests it: CI runs the full suite and must pass before
merge. Use the repository's build/test wrapper when available, with explicit test filters.
In the PR test plan and worklog, record the actual focused commands and why that scope was
selected. Continue adding or updating tests and performing relevant simulator/visual QA.

The project scaffold includes this rule in `AGENTS.md` so future iOS projects inherit it.

The shared `morpheus qa preview ios` lifecycle accepts mode-specific build identity. A mode
that selects a different app declares its build command, product path and bundle identifier
together; the built product's embedded identifier must match before install. One checkout still
owns one simulator, lease and comment overlay, and status/stop identify the mode that started it.
The overlay runs in a supervised child process because native macOS accessibility can crash its
Node process. One unexpected exit restarts the overlay in screenshot-pin mode without stopping
the simulator stream; `--no-ax` selects that mode explicitly. A second exit requires a deliberate
restart rather than an unbounded retry.
An open overlay tab detects the changed health mode and reloads, restoring unsent pins from local
browser storage so a crash recovery does not require manual intervention.

This works today with the standard Xcode toolchain and no special infrastructure — `xcodebuild` to
build, `xcrun simctl` to boot/install/launch, **XCUITest** to drive the UI (the tests double as the
QA script), `simctl io` to screenshot and record video, and Firebase App Distribution or TestFlight
via `fastlane` for real builds. So an agent can implement a change, run it in a simulator, drive
the flow, and attach a screenshot per step plus a video to the PR.

The reusable `ios-ci.yml` owns the runner contract, exact Xcode and simulator destination, locked
SwiftPM resolution, opt-in `swift-format` linting for changed Swift sources,
build-for-testing/test-without-building split, result bundles, logs, and rendered XCTest
attachments. The formatter ships in the selected Xcode toolchain; callers provide the checked-in
configuration and opt in, so no third-party install or implicit style policy reaches existing
consumers. Firebase-backed clients opt into a secret-free emulator boundary and
may name one repository script to seed local fixtures; that script runs after the emulators start
and before XCTest, so it never has to race a separately managed service.

Native CI may select explicit test identifiers and retain a caller-generated selection manifest.
It exports structured results and logs on both success and failure; an optional caller result
validator can fail the job when selected coverage is missing. The full nightly caller forwards
validation without narrowing coverage.

Callers may select either a GitHub-hosted image or a repo-scoped self-hosted runner label. The
workflow accepts GitHub's versioned Xcode application layout and a dedicated Mac's canonical
`/Applications/Xcode.app`, but verifies the toolchain's reported version in both cases. Persistent
self-hosted runners are restricted to private repositories and isolated operating-system accounts;
public-repository pull-request code never receives a route to an operator workstation.
Public Swift package candidates are validated by a private caller on the Mac pool against an
exact reviewed source commit. Morpheus's direct Mac lane takes over once its repository is private
and enrolled in the pool.

A Swift package opts in with `swift-package: true`: xcodebuild opens the `Package.swift` in the
working directory instead of a project, with the same simulator, build/test split and evidence.
Resolution stays locked: a package declaring dependencies needs its committed `Package.resolved`,
and only one declaring none may omit it. Morpheus's own `swift-packages.yml` caller tests its
shared packages with Xcode 27.2 on an iOS 26.5 simulator, on the `xcode-27.2` Mac pool label, for
pushes to `main` and same-repository pull requests; a fork's pull request skips the job.

Physical devices additionally need a provisioning profile and a connected device, so simulator is
the default for the review loop.

**Feedback convention.** iOS has no anchored-comment equivalent, so screenshots are emitted with
stable numbered names tied to the test step that produced them — `MO-014-03-paywall-presented.png`
— and a comment saying "03 — the CTA is too low" is unambiguous. The `ios-ci` workflow enforces the
naming. Deliberately lower-tech than Vercel Comments and good enough.

---

# Part IV — The system

## 10. Runtime architecture and hosting

### 10.1 Runtime

```mermaid
flowchart TB
    subgraph clients [Clients]
        WEB[Browser]
        IOS[iOS app<br/>App Store / TestFlight]
    end

    subgraph vercel [Vercel]
        NEXT["Next.js — apps/web<br/>public site · /brand<br/>/hq dashboard<br/>route handlers"]
    end

    subgraph gcp [Firebase / Google Cloud — one project per app]
        AUTH[Firebase Auth<br/>custom claims: employee/investor]
        FS[(Firestore<br/>app data · runtime flags)]
        ST[(Firebase Storage<br/>user-generated content)]
        FN[Cloud Functions 2nd gen]
        SM[Secret Manager]
        BQ[(BigQuery<br/>shared company warehouse)]
    end

    subgraph cf [Cloudflare]
        DNS[DNS]
        R2[(R2 — cdn.domain<br/>public media)]
    end

    PH[PostHog Cloud<br/>analytics · replay · flags]
    CW[Chatwoot<br/>support.domain]
    ST2[Stripe]

    WEB --> NEXT
    IOS --> AUTH
    IOS --> FS
    IOS --> FN
    NEXT --> AUTH
    NEXT --> FS
    NEXT --> FN
    NEXT --> SM
    FN --> ST2
    FS -.export.-> BQ
    PH -.export.-> BQ
    WEB --> R2
    IOS --> R2
    WEB --> PH
    IOS --> PH
    DNS --> NEXT
    DNS --> CW
    NEXT -.API.-> CW
    NEXT -.API.-> PH
```

Both surfaces talk to the same Firebase backend. The web app additionally does server-side work in
Next.js route handlers (Firebase Admin SDK) for anything needing a secret. The iOS app talks to
Firebase directly and to Cloud Functions for privileged operations. `/hq` reads PostHog and
Chatwoot over REST to render summary tiles, linking out for depth.

### 10.2 Hosting: Vercel

> **Every web surface deploys to Vercel. Every project, every size.** A marketing page, a landing
> page, a one-route redirect: Vercel. This is the default, not the recommendation — an agent
> reading this section does not weigh it against alternatives, it follows it.

**Decided on the review loop, not on hosting quality.** Two reasons:

1. **Next.js gaps elsewhere.** Cache Components and the Proxy (formerly Middleware) still present
   architectural hurdles on non-Vercel providers — exactly the features a `/hq` dashboard with auth
   middleware uses.
2. **Vercel Comments.** Enabled by default at no cost, they let a reviewer click any element on a
   staged page and leave a threaded comment anchored to it, then **sync those comments into the
   GitHub pull request**. The agent ingests visual feedback as PR comments with enough context to
   know which part of the page each note refers to. Nothing in the Firebase or Cloudflare stack has
   an equivalent.

The cost is one more provider; it buys the most important human-in-the-loop mechanism in the
system.

#### The small-site trap

The argument above reads as being *about* `/hq` dashboards and auth middleware, so a one-page
marketing site looks like a case it does not cover. It reliably produces this reasoning:

> This project is a single static page. It has no `/hq`, no middleware, and its only reviewer is
> the person who wrote it, so preview commenting earns nothing. Cloudflare already holds the
> registrar and DNS, so Pages is one fewer account in the path.

Every sentence of that is true, and the conclusion is still wrong. Lakina reached it and filed
`hosting-cloudflare-pages` as a deviation; Heinrich LLC reached the same fork six weeks later.
Two projects out of three is not a judgement call being exercised, it is a default that does not
hold.

**What the local reasoning cannot see:**

- **The uniformity is the product.** An agent arriving at any project should not have to ask where
  the site deploys, how a preview URL is produced, or which CLI is installed. One answer across
  every repo is worth more than the marginal correctness of picking the ideal host per project —
  and *more* so on trivial projects, where nobody will remember the exception.
- **"It is only one page" is a statement about today.** Sites grow a contact form, then a route
  handler to receive it, then `/hq`. Lakina's own deviation records the cost it had already
  accepted: no server runtime, so `/hq` cannot be gated by edge middleware and the gate is
  client-side. That is a real capability given up in exchange for one fewer account.
- **The account is not the cost it appears to be.** Vercel is already in the stack. Adding the
  eleventh project to an existing account is not "one more provider"; declining to is what creates
  a second deployment story to remember.

**A deviation here needs a reason the next project would not also have.** "Small site" is not one:
it describes most projects, and a default that fails on the common case is not a default.

**Reconsider if:** Vercel pricing becomes painful at scale, or Firebase App Hosting ships
equivalent preview commenting. Both are reasons to change the default **for everything**, in this
file — not to except one project from it.

```mermaid
flowchart LR
    RM["hq/product/<br/>roadmap/MO-014.md"] --> AG[Agent<br/>Claude / Codex]
    AG --> BR["morpheus pm claim MO-014<br/>branch mo-014-slug"]
    BR --> CI["CI — reusable workflow<br/>lint · typecheck · unit · morpheus check pr"]
    CI --> PREV[Vercel preview]
    CI --> SIM["iOS simulator build<br/>screenshots + video"]
    PREV --> PR[Pull request]
    SIM --> PR
    PR --> Q["/hq/review<br/>view over GitHub API"]
    Q --> H{Human<br/>1–2x per day}
    H -->|anchored comments<br/>on preview| PR
    H -->|approve| MERGE[Merge → deploy]
    PR -->|comments sync| AG
    MERGE --> J[".agent/worklog/"]
```

Human feedback re-enters as PR comments the agent already knows how to read, so review never
requires a separate system or a handoff.

### 10.3 Analytics: PostHog Cloud

PostHog bundles product analytics, session replay, feature flags, experiments, surveys, and error
tracking behind one SDK — five vendors collapsed into one, and one place for an agent to look. SDK
coverage is complete for our surfaces (React, iOS, Android, React Native), and **it has an official
MCP server**, so an agent queries trends, funnels, and raw HogQL without a bespoke integration.
That is the mechanism for the analytics ingestion loop in §7.6.

Cost is not a factor: the free tier covers 1M events/month with no base fee, and beyond it events
are $0.00005 each. A successful project pays tens of dollars a month.

**Self-hosting is rejected.** Paid-plan features are Cloud-only, so self-hosting gets *fewer*
features rather than the same ones cheaper; there is no support or uptime guarantee; updates come
continuously from `main` and **they publish no CVEs**; and it is recommended only below ~300K
events/month — a ceiling below the free Cloud tier.

`/hq/analytics` renders a handful of KPIs pulled server-side and cached, each linking out to the
corresponding PostHog dashboard. We do not rebuild PostHog's UI.

#### 10.3.1 Event contracts

Every user-facing project owns one provider-neutral event contract at
`packages/shared/schema/analytics.ts`. It is in `packages/shared/`, not an app: web, iOS, Android
and backend surfaces should import or conform to the same product vocabulary even when their SDKs
differ. PostHog configuration and transport code stay in the consuming app.

The contract follows five rules:

1. Custom event names are lower snake case and describe a semantic outcome or state
   (`account_created`, not `signup_button_clicked`). Provider-native lifecycle events such as
   `$pageview` and `$screen` remain provider-native rather than being wrapped under new names.
2. Every event has an explicit property allowlist and a numeric `event_version`, conventionally a
   positive integer literal. TypeScript enforces the numeric shape; review enforces the integer
   convention. Common metadata is limited to `schema_version`, `surface`, `environment`, and
   optional `release`; SDK-supplied browser, device, session, acquisition, and geographic properties
   are not copied into events.
3. Event properties are low-cardinality dimensions used by a named decision or metric. They never
   include personal or sensitive data, health inputs or results, free text, raw URLs, or query
   strings. Analytics is not a shadow product database.
4. Projects extend their own event map. Morpheus does not impose universal `signup`, `activation`,
   or `purchase` events whose meanings would differ between products. Cross-project reporting is
   built from explicit project-to-metric mappings in `/hq/analytics`, not false name equivalence.
5. `morpheus init` scaffolds the dependency-free TypeScript contract for company and personal
   projects without overwriting an existing file. Non-TypeScript clients conform manually until
   repeated implementations justify schema generation.

Runtime adapters remain project-owned for now. A `morpheus-kit/analytics` helper is extracted only
after a second real client proves the common initialization, privacy, and validation behavior; it
will consume the project contract rather than own the event vocabulary.

`morpheus doctor` reports missing, unreadable, duplicate, and still-empty analytics contracts as
warnings. These are adoption signals rather than governed-command failures.

`hq/marketing/analytics.md` is the companion initialization brief. It begins with the decisions
measurement must serve, then drives the project-owned contract, privacy boundary, current PostHog
organization/project resolution, provider settings, per-surface integration, production payload
inspection and decision-linked reporting. The brief distinguishes provider setup from verified
instrumentation: its existence is not evidence that events arrive or that privacy controls are
active. `morpheus init` writes the analytics, website SEO and launch briefs only when missing and
never overwrites project-specific records; `morpheus doctor` reports both missing briefs and briefs
still carrying their initialization marker.

## 11. The `/hq` dashboard

Mounted at `<domain>/hq` in the project's own Next.js app — not a separate deployment — so it
inherits the domain, auth, and deploy pipeline. Shipped as `morpheus-kit/hq`.

```
/hq                     Overview — KPIs, what agents did since last check-in
/hq/review              Review queue: PRs, staging links, decisions awaiting approval
/hq/product             Goals, roadmap, requests (rendered from hq/product/)
/hq/finance             Revenue, expenses, runway
/hq/analytics           PostHog KPIs, links out to PostHog dashboards
/hq/support             Chatwoot summary, links out to support.<domain>
/hq/qa                  Test status, CI health, known defects
/hq/infra               Deploy status, environments, costs
/hq/docs                Rendered engineering documentation (§15)
/hq/design              Internal design system reference
/hq/vendors             Suppliers, procurement, contracts (hardware projects)
/hq/investors           Restricted subset, second allowlist
```

Public counterpart: `<domain>/brand` — see §12.4.

### 11.0 Repository content is a deployment input

An HQ is **static by default**. Markdown and other repository-owned records are read, validated and
compiled during the deployment build; request-serving code never walks the repository or parses
those source files. Repository-backed dynamic segments declare their complete route inventory with
`generateStaticParams`. The generated HTML, search index and route inventory name the same source
commit, so a deployment and a rollback always move them together.

The verified session-cookie proxy remains the gate in front of shared static HQ material. That
material must be visible to every role admitted by the gate and must contain no email, uid, role,
account reference, portfolio value or other viewer-specific field. Static generation changes when
the content is computed, not who may receive it: unauthenticated HTML, RSC and prefetch requests are
still redirected before filesystem routing or cached content is served.

Identity, accounts, portfolios, writes and other genuinely live data use an explicit dynamic page
or a small client island backed by a narrow endpoint. Each such boundary verifies the session and
its own authorization again and returns personalized responses as private, non-cacheable data. The
static HQ layout never calls `cookies()`, `headers()`, Firestore or a repository filesystem API just
to render shared chrome. A person's email is not sufficiently valuable in the rail to make every
content page dynamic.

Immutable external artifacts are not silently promoted to build inputs. A result stored in a
private bucket stays behind its independently authorized, digest-verified loader unless its exact
bytes and identity are declared reproducible deployment inputs. Builds and previews must not gain
production data access merely to make a route static.

Projects keep generated content split by use: a small metadata/link/search index, per-document
compiled payloads, a static route inventory, and only the narrow fragments required by an explicit
dynamic page. One manifest containing every document body recreates the server-bundle problem in a
different file. CI derives the actual static/dynamic route inventory from the framework build,
refuses undeclared dynamic HQ routes, and inspects runtime traces for Markdown anywhere under the
canonical repository root outside dependency trees. A concrete URL emitted by a catch-all does not
prove an overlapping explicit page static;
the route inventory attributes each prerender entry to its source route. A prerender entry is not
enough by itself: repository-backed routes must record `initialRevalidateSeconds: false`, because
ISR may execute the repository loader again after the revalidation interval.

Build-only content also makes deployment freshness part of correctness. A repository-content-only
change must trigger the web deployment, and the deployed source commit must be observable in both
pages and search. Large prerendered HTML still has a transfer and parsing cost; static generation is
not permission to render an unbounded archive into one response.

### 11.1 Access control: Firebase Auth with custom claims

**Canonical: Firebase Auth + custom claims. Not Auth.js, not Cloudflare Zero Trust.**

Firebase is already the identity system for the product, so a second one means two session models,
two logout paths, and two places to revoke someone. Custom claims collapse that: staff are ordinary
Firebase users carrying a role claim of `employee | investor | admin`.

The decisive advantage: **the same claim gates the route and the data.** Zero Trust is a
network-layer gate — it can stop someone loading `/hq`, but it cannot stop a Firestore read, so it
would still need a second rule system underneath.

**Access as code.** The allowlist in `morpheus.json` is the declarative source of truth — in git,
reviewable in a PR, diffable. The generated HQ session route reconciles a verified Google
account's claim on first sign-in against the deployed manifest. `morpheus access sync` applies
bulk changes promptly, including revocations for accounts that do not sign in again. The
refreshed ID token and session cookie retain the same claim that Firestore rules read.
The consumer-auth session route keeps this reconciliation while allowing ordinary consumers
to sign in without an HQ role.

Keep Zero Trust only for defence-in-depth on genuinely sensitive infrastructure such as the
Chatwoot admin panel; it is redundant in front of `/hq`.

#### One vocabulary, three readers

"The same claim gates both" only holds if all three parts agree on what the roles *are*. They are
derived from one exported list rather than restated:

| Reader | Consumes | Kept honest by |
|---|---|---|
| The claim **writers** — `morpheus access sync` and generated Google sign-in route | `Role` zod enum, built from `ROLES`; deployed `morpheus.json` | typecheck and generated-route tests |
| The **route** gate — a project's `proxy.ts` | `canAccessHq()` from `morpheus-kit/hq` | typecheck |
| The **data** gate — `firestore.rules` | generated helpers | `morpheus hq rules --rules-path <deployed path> --check` |

Projects using the data gate enable that last check in the reusable PM workflow instead of
rebuilding the CLI in a second job:

```yaml
jobs:
  pm:
    uses: morpheus-enterprises/morpheus-workflows/.github/workflows/pm-check.yml@main
    with:
      hq-rules-path: infra/firebase/firestore.rules
```

The empty default leaves the check off because a project with no `firestore.rules` has no data
gate to verify. The explicit path keeps the check attached to the file Firebase actually deploys;
`morpheus hq rules --rules-path infra/firebase/firestore.rules` uses the same contract locally.

Darwin's first cut carried a comment asking the next reader to keep two lists identical by hand.
An invariant a comment is asking for is one the code should be enforcing — a role added on one
side and missed on the other grants nothing, or keeps granting after removal, and neither is
visible at the time.

```ts
// morpheus-kit/hq — the whole of what a project's proxy.ts needs
const decision = await decideHqAccess({ cookie, projectId });
// → { kind: "allow" } | { kind: "sign-in", path } | { kind: "no-access", path }
```

The gate returns a decision rather than a `NextResponse`: the kit would otherwise depend on Next,
pinning every project to one framework and major version to reuse forty lines. The project adapts
it in about fifteen. `no-access` is separate from `sign-in` because redirecting a signed-in
investor to the sign-in page loops.

Verification happens at the edge, against Google's published certificates — `firebase-admin`
cannot run in middleware. **Session cookies use a different key set and issuer than ID tokens**;
using the ID-token keys fails to verify every cookie silently, which reads as a broken login
rather than a wrong constant.

#### The session cookie is not the ID token

The credential a project stores is the whole of how long a login lasts, and the two candidates look
interchangeable until they are not.

| | Firebase **ID token** | Firebase **session cookie** |
|---|---|---|
| Minted for | the client, by Google, at sign-in | **your server**, by Google, on request |
| Lifetime | **1 hour**, fixed | **5 minutes – 14 days**, you choose |
| Issuer | `securetoken.google.com/<project>` | `session.firebase.google.com/<project>` |
| Signing keys | the ID-token certificates | **a different certificate endpoint** |
| Created by | nothing — it arrives from the client | `createSessionCookie(idToken, { expiresIn })` |

Storing the ID token directly is the mistake that looks like it works. `cpheinrich.com` did exactly
that, and its session was one hour — which presented as being signed out again on every visit.
**Raising the cookie's `maxAge` does not fix it**: the cookie outlives the token inside it,
verification fails on `exp`, and the sign-in page returns on the same schedule. The fix is a
different credential, not a longer one.

```ts
// morpheus-kit/hq — the mint half
const { value, expiresInMs } = await createHqSessionCookie(adminAuth, idToken);
response.cookies.set({ ...hqSessionCookieOptions({ expiresInMs }), value });
```

`HqCookieOptions` is deliberately Next's `ResponseCookie` minus `value`, so the two spread into the
object form of `cookies.set`. That is the call that works: the two-argument overload is
`(name, value)`, so passing the session JWT first sets a cookie *named* after the JWT — nothing
lands under `hq_session`, the gate reads no cookie, and the visitor is signed out by the very code
meant to sign them in.

Sign-out is the same spread with an empty value — `set({ ...hqSessionClearOptions(), value: "" })`
— rather than `cookies.delete("hq_session")`, which reintroduces the hardcoded name that
`HQ_SESSION.cookieName` exists to prevent.

`createHqSessionCookie` takes the caller's initialised Admin `Auth` **as a parameter and never
imports `firebase-admin`** — the same argument as the gate returning a decision rather than a
`NextResponse`. The kit is imported by edge middleware, and `firebase-admin` is Node-only; depending
on it to reuse three lines of call would pin every consumer's runtime. The three lines are not the
valuable part. The policy is: the 14-day ceiling is Firebase's and rejects anything longer, the
floor is five minutes, and `sameSite` must be `lax` rather than `strict` or the cookie is withheld
on the return from Google and the visitor arrives signed in while reading as signed out.

**Renewal, not duration, is what makes a session permanent.** Two weeks is a ceiling per mint; a
session re-minted whenever it is used never reaches it.

Be precise about what the window costs when it is exceeded, because it is smaller than it looks.
**A visitor returning within five days is renewed in place. One gone longer bounces through the
sign-in page and is re-minted there** — the browser SDK still holds its refresh token, the
`onIdTokenChanged` subscription fires on that page like any other, and the route re-mints from the
ID token it posts. `safeReturnTo` carries them onward. Nobody sees Google again unless the refresh
token itself was revoked or cleared.

So the window buys a page bounce, not a re-authentication, and that is the argument for keeping the
default short: a longer one trades a longer stale-authorization window — the thing the edge cannot
close — for the removal of a redirect. A project that wants that removal passes ten days or so and
owns the trade, which is why the value is a parameter.

Renewal has two halves, in two places, and they are easy to conflate:

- **The client supplies the material.** The browser SDK holds a long-lived refresh token and mints a
  fresh ID token roughly hourly. A ~20-line `onIdTokenChanged` subscription re-posts each one to the
  session route. The kit stays framework-free, so this is a convention rather than a component.
- **The session route decides whether to act on it.** That route is the only place all three things
  exist at once: the Admin `Auth`, a fresh ID token, and the current cookie.

```ts
// the session route — a Node handler, not middleware
const decision = await decideHqAccess({ cookie, projectId });
if (decision.kind === "allow" && !renewalDue(decision.claims)) {
  return Response.json({ ok: true });   // still fresh; don't re-mint
}
const { value, expiresInMs } = await createHqSessionCookie(adminAuth, idToken);
```

**Not in middleware.** `decideHqAccess` is the edge call everywhere else in this section, and the
re-mint cannot happen there: `firebase-admin` is Node-only, and there is no server-side path from a
session cookie back to a fresh ID token — the refresh token that could mint one lives in the
browser. Middleware holds the cookie and nothing else, so its job is to gate, not to renew.

**What `renewalDue` is actually for**, given the client posts hourly: without it the route re-mints
on every post — sixty times a day for a five-day cookie. It is a server-side rate limit on
re-minting, so the cookie is re-issued at 2.5 days rather than continuously. The client loop keeps
the session alive; this keeps that loop from being expensive.

`SessionClaims` carries the verified `iat` and `exp` so the check composes directly with the gate's
output — renewal reads the window already checked, which is what "no second store to keep
consistent" has to mean. A predicate the gate's own output could not be passed to would leave a
consumer re-verifying the cookie to recover two numbers, or decoding it unverified on the one path
where that is least acceptable.

Two consequences, both load-bearing and neither obvious:

- **Minting needs a service-account key.** A project that had none now has one. That is a real
  change to its secret posture and belongs in its own `infra/` notes rather than arriving as a side
  effect of a session fix.
- **Long sessions weaken revocation, and the edge cannot close that.** A one-hour credential
  re-checks Google constantly by construction. A multi-day one does not, and the gate reads the role
  out of the cookie payload — baked in at mint time — so **the window is also how long a revoked or
  demoted account keeps working.**

  Be precise about the mitigations, because the obvious one does less than it sounds like.
  `revokeRefreshTokens(uid)` stops the *client* minting fresh ID tokens, which ends a renewal loop
  within about an hour; it does **not** invalidate a session cookie already issued, and it does
  nothing at all for a demotion. `checkRevoked` catches that, and structurally cannot run in
  `verifySessionCookie`, which is edge-only by design — it needs the Admin SDK, on a server route.

  So: the default window is five days rather than the fourteen-day ceiling, because defaulting to
  the ceiling hands every project the most permissive value by accident. A project wanting a
  same-session authorization check runs `checkRevoked` on its server routes, and one wanting instant
  demotion re-reads the allowlist per request rather than trusting the payload's role. Both are
  consumer-side by necessity, and both are worth knowing about before the window is chosen.

The client half is a convention rather than a component, since the kit stays framework-free: the
browser SDK holds a long-lived refresh token and mints a fresh ID token roughly hourly, so a
~20-line `onIdTokenChanged` subscription that re-posts to the session endpoint keeps renewal
supplied with material even on a page nobody is clicking.

`safeReturnTo()` narrows the `next` parameter the gate produces back to a path under the route. It
ships here rather than per project because the read side is where the open redirect lives, and
`raw.startsWith("/")` — the check most people write — admits `//evil.example`.

```sh
morpheus hq rules --rules-path infra/firebase/firestore.rules
morpheus hq rules --check --rules-path infra/firebase/firestore.rules
```

Only the role helpers are generated, between markers. The `match` blocks stay the project's own:
which roles exist is a shared fact, what each collection allows is a per-project decision, and a
generator people have to work around stops being run. Implication — that an admin may do what an
employee may — is deliberately not generated either; it belongs in the `match` block where a
reviewer can see which door it opens.

`pnpm test:rules` runs the generated rules against the Firestore emulator and asserts what they
actually permit. Generating a security boundary and testing only that the text looks right is the
failure mode that check exists to close.

### 11.2 Theming

`/hq` uses the same kit components and token CSS as the public site, so each project's dashboard is
themed by that project's brand with no per-project styling work. Dashboards want higher information
density than marketing pages, so the kit defines a small set of `--hq-*` tokens (density, table row
height, muted surface) that *derive from* brand colours rather than introducing a parallel palette.

The [HQ product and design standard](docs/runbooks/hq-product-design.md) defines the presentation
contract above those tokens: executive-first hierarchy, page-type templates, local navigation,
appendices, accessible tables/charts, responsive validation and the shared/project ownership line.

## 12. Brand and design

**Brand is what changes in a rebrand; the design system is what changes in a redesign.**

```
hq/brand/
├── README.md              # workflow, reading order, and final package index
├── brand-vibes.md         # optional scratchpad for visual exploration (§12.6)
├── moodboard/             # Git-ignored raw visual inspiration; README stays tracked
├── research/
│   ├── brand.html         # five-direction comparison surface, retained as evidence
│   └── assets/            # Git-ignored heavyweight concept media; README stays tracked
├── strategy.md            # positioning, mission, vision, audiences
├── voice.md               # tone, vocabulary, patterns
├── visual-system.md       # color, type, layout, imagery, logo usage
├── decisions.md           # session record: Settled / Rejected / Open (§12.7)
├── tokens.json            # primitives — the raw palette and type scale
├── messaging.json         # taglines, mission, audience — structured (§12.3)
├── moodboards.md          # selected references and what survived from each
├── imagery.json           # approved art, source/provenance, alt text, placements
├── application.md         # image-to-surface plan for web and product
└── assets/                # logo.svg, logo-reverse.svg, monogram.svg, icon.png, og-image.png
```

Assets live in git: small, versioned, diffable, needed at build time. Large media does not (§14.3).

### 12.1 Token ownership — one canonical owner per layer

| Layer | Canonical owner | Changes when |
|---|---|---|
| **Primitives** — raw palette and type scale | `hq/brand/tokens.json` | You rebrand |
| **Semantic mapping** — `action.primary → electricRed` | `packages/shared/tokens/semantic.json` | You redesign |
| **Generated bindings** — CSS vars, JS, Swift | `packages/shared/generated/` | Never by hand |
| **Components** | `morpheus-kit/design` | — |

Primitives live with the brand because they *are* the brand. Semantic mapping lives with the design
system because it is a design decision, not a brand one. Generated output is derived.

**The kit generates primitives only.** `morpheus tokens build` emits CSS custom properties, a
typed module, and opt-in Swift colors from `hq/brand/tokens.json`; the semantic layer stays per project.
Only one project has a semantic layer today, and inventing a shared vocabulary from a sample of one
would be guessing — principle 10 applies with particular force to a vocabulary, since a wrong one
propagates into every project that adopts it.

**A project that already has a token system keeps it.** `morpheus brand init` never overwrites an
existing final record, so adopting the brand format cannot destroy or duplicate a working visual
system. The selected direction records whether its live token source is a tracked `tokens.json` or
an established project module in `visual-system.md` and `application.md`.

### 12.2 How the design system is split

**Reusable structure in the kit, project-specific values in the project.**

| Layer | Where it lives | Project-specific? |
|---|---|---|
| Primitives | `hq/brand/tokens.json` | **Yes** |
| Semantic mapping | `packages/shared/tokens/semantic.json` | **Yes** |
| Generated bindings | `packages/shared/generated/` | **Yes** — derived |
| Components (`Button`, `Card`, `DataTable`) | `morpheus-kit/design` | **No** |
| Showcase renderer | `morpheus-kit/design/showcase` | **No** |
| Showcase route | `apps/web/app/brand/page.tsx` | Yes, but ~5 lines |
| One-off components | `apps/web/components/` | **Yes** |

The mechanism that makes this work: **kit components never hardcode a colour, font, or radius.**
They reference CSS custom properties the project defines.

```tsx
// morpheus-kit/design — ships once, used everywhere
export function Button({ variant = "primary", ...props }) {
  return <button className={styles[variant]} {...props} />;
}
// styles.primary → background: var(--ac-color-action-primary);
```

```css
/* the project — packages/shared/generated/web/tokens.css */
:root { --ac-color-action-primary: #e63946; }
```

Same component; it looks like Evo in Evo and Lakina in Lakina, with no forking and no per-project
copies. The token prefix is a two-letter project code.

**There is no "populated design system" as a separate artifact.** It is the kit's components
rendered with the project's token CSS loaded — it exists only at runtime, which is why the showcase
route is worth having: it is the only place you can *see* it.

```mermaid
flowchart LR
    A["hq/brand/tokens.json<br/>primitives"] --> B["morpheus tokens build"]
    B --> C["generated/web/tokens.css"]
    B -->|"--swift"| D["generated/ios/BrandPalette.swift"]
    E["morpheus-kit/design<br/>components + showcase"] --> F["apps/web"]
    C --> F
    D --> G["apps/ios"]
    E --> H["apps/web/app/brand/page.tsx<br/>public showcase route"]
    C --> H
```

**One token generator, not one per project.** `morpheus tokens build` exists because three projects
independently hand-rolled the same twenty lines, and the three differed in ways that matter — one
threw on arrays, one silently dropped them, one hardcoded every variable name. Two properties worth
keeping: it **writes nothing when the source has problems** and reports every problem at once,
because a stylesheet built from a half-read token file still renders, which is how the mistake
survives to production; and it **emits a TS module as well as CSS**, because a deleted custom
property renders as nothing while a deleted key does not compile.

Web consumers can pass `adaptiveColors: true` to `renderCss` from `morpheus-kit/design`.
Set CSS `color-scheme: light dark` on the token selector and override that scheme for
a manual preference. Matched color pairs follow the scheme on that selector.
Unpaired primitives and unsupported browsers retain their original values.
Default CLI and API output remains stable.

**Swift is opt-in:** `morpheus tokens build --swift packages/shared/generated/ios/BrandPalette.swift`.
Add `--css ''` for Swift-only generation; otherwise existing CSS defaults and explicit `--ts`
outputs remain unchanged. Repeat the same options with `--check` in CI: missing or stale output
fails without writing. The generated `BrandPalette` exposes adaptive SwiftUI colors on iOS and
macOS (including high-contrast dark appearances). Add the generated file to the app's target.

The palette reads `color.*` and optional matching `theme.dark.color.*` overrides; a missing dark
override inherits the light color. Other groups remain web-only. Names are lower camel case from
the existing flattened kebab names (`inkMuted` and `ink-muted` both produce `inkMuted`); numeric
names gain `color` (`500` becomes `color500`). Keywords are escaped. Output is sorted by Swift
name. Collisions, empty names, orphan dark overrides and unsupported colors are reported together
before **any** output is written. Supported literals are `#RGB`, `#RGBA`, `#RRGGBB`, `#RRGGBBAA`,
and comma-separated numeric `rgb()`/`rgba()` (channels 0–255, alpha 0–1). CSS references,
percentages, named colors and other expressions are not evaluated. Swift channels use sRGB,
rounded to six decimal places; CSS and TS retain their original literal values and order.

### 12.3 Import, don't sync

Facts that appear both in `hq/brand/` and on the website live once in `hq/brand/messaging.json`,
are re-exported through `packages/shared/`, and are *imported* by the web app:

```ts
import { tagline, mission, primaryAudience } from "@acme/shared/messaging";
```

Changing the tagline is a one-line edit; the site picks it up at build. A skill that copied text
between the two would drift within weeks. Page-specific prose stays in `apps/web/content/`. The
remaining skill (`.claude/skills/brand-review`) checks *consistency and application* rather than
copying strings.

### 12.4 Public design system route

`<domain>/brand` — a public page rendering the live design system: palette, type scale, component
gallery, logo downloads, usage rules. **The rendering code is in the kit; the route is in the
project**, about five lines mounting `BrandShowcase`.

Because it reads the same tokens the product renders with, it cannot go stale, and improvements to
the showcase arrive with a kit upgrade for every project at once. This is the link you send a
vendor or contractor. It excludes strategy, audiences, and positioning, which stay internal;
`/hq/design` is the internal counterpart and may include them.

### 12.5 The brand workflow has a declared required set

`src/brand/package.ts` declares what a visual-first brand workflow must contain. It is the **single
source of that list** for the agent handoff, `morpheus brand status`, onboarding, and the generated
`hq/brand/README.md`. Written separately, a prompt can ask for a comparison page or image mapping
that nothing checks; that looks identical to a real requirement until the selected brand vanishes
in the first site build.

The workflow is deliberately staged:

| Stage | Required evidence | Why it exists |
|---|---|---|
| Input | substantive notes in `brand-vibes.md`, at least one image under `moodboard/` | Visual exploration needs a loose human brief and actual material, not a forced form. |
| Exploration | `research/brand.html` | Five comparable directions let the team choose a system rather than accidentally choose a single pleasant hero. |
| Final package | strategy, voice, messaging, tokens, visual system, moodboards, imagery, application, logo, and decisions | The winning direction can be applied by an agent who was not in the review. |

**Existence is not completeness.** `tokens.json` must carry real values under `color`, `font`, and
`space`; `visual-system.md` may not retain scaffold copy; `imagery.json` must parse, name a source,
provenance, alt text, and a live placement for every approved asset. `application.md` must cover
both Public web and Product surfaces and map every manifest id to a real use. A package that has
good tokens but leaves its diagrams on disk is incomplete. An asset may also carry an optional
non-empty `editorialBoundary`: the project-owned explanation of where visual material must not
influence editorial or product judgment. Morpheus preserves that contract without requiring it of
projects whose imagery has no such boundary.

**Optional entries carry a trigger, not a deadline** — `motion.md` when transitions start being
invented per screen, `components.md` when the same pattern is rebuilt a third time. Nothing
optional affects the exit code: treating an unmet trigger as a failure trains people to ignore the
output.

### 12.6 Start visual exploration with a scratchpad and moodboard

`hq/brand/brand-vibes.md` is an optional Markdown scratchpad, seeded with four questions about
adjectives, audience, felt experience, and any other useful context. A founder may answer one,
several, or none of them; it can hold product intent, audiences, references, half-formed visual
instincts, materials, colours, typography, hard no's, and future scope in ordinary language.
`hq/brand/moodboard/` holds the associated photographs, scans, screenshots, and source images.
Together they are exploration input, **not** a second final strategy or asset library. An agent may
use the scratchpad to make initial concept decisions, but final canonical records state the resulting
decisions directly and never cite, link to, or name `brand-vibes.md`.

`morpheus init` creates these inputs and the durable handoff for every company and personal project,
so a founder never has to remember a separate brand-initialization step. The folder itself is
present because its README is tracked, while the raw visual-inspiration files inside
`hq/brand/moodboard/` are Git-ignored by default. `morpheus brand init` remains a safe,
idempotent repair and retrofit command for an older or partial project. After the scratchpad or
moodboard changes, `morpheus brand explore` refreshes `explore-prompt.md`; the agent reads the
actual files and creates `research/brand.html`.

The retrofit reads `name` and the two-letter token prefix from `morpheus.json` before falling back
to the working-directory name; explicit `--name` and `--prefix` flags still win. This matters in the
recommended worktree workflow, where the directory is a branch handle rather than the product.
`brand init` also appends only the missing moodboard and concept-media rules to `.gitignore`, keeping
every existing project rule intact and making the READMEs' local-media promise true on a retrofit.

That page is one standalone, locally readable comparison surface, with at least five stable,
genuinely distinct initial packages. It must provide:

1. **Brand System** — palette, type, logo or icon direction, UI primitives, motif, and imagery.
2. **Home** — a usable product or app-home mock, not only an expressive splash screen.
3. **Marketing** — a public landing-page mock with the same information hierarchy and CTA.
4. **Typography** — controlled large and small specimens using the actual product name.
5. **Graphics** — multiple illustration, diagram, icon, or image-language candidates at a
   consistent scale, including restrained and dense compositions with placement context.
6. **Compare All** — substantial side-by-side art, palette, type, UI, and product snapshots.

The same representative product content, hierarchy, screens, and CTA appear in every direction so
the visual system is the independent variable. A row of colour rectangles is not a comparison
surface. The page declares a small `morpheus-brand-review` metadata contract and marks each package
with `data-morpheus-concept` and each view panel with `data-morpheus-view`; status can then verify
five concepts and all six views without prescribing a framework or aesthetic.

`answers.md` is retired from new projects. `morpheus brand migrate` copies an existing legacy
answers file into `brand-vibes.md` and leaves the original intact, so migration is reversible. An
older `vibes.txt` is also copied forward if the new scratchpad is absent; it remains untouched.
There is no replacement structured discovery record: the canonical structured files are written
only when a person selects a direction.

### 12.7 Exploration is durable; finalization promotes rather than flattens

The review page is not throwaway mockup work. It remains at `hq/brand/research/brand.html` through
and after selection, alongside a running `decisions.md` with `## Settled`, `## Rejected`, and
`## Open`. **Scrollback is not a design record.** Stable direction names and rejected components
matter because the useful result is often a hybrid — *keep Direction B's framing but reject its
palette* — rather than the page that won a vote.

`research/brand.html` is intentionally versioned so the review is readable after a clone. Its
heavy local images, generated diagrams, and temporary fonts live in
`hq/brand/research/assets/`, which is Git-ignored except for a tracked README. The page may refer
to them with relative `assets/...` paths during review. When an asset becomes part of the selected
brand, its delivery source belongs in `imagery.json`; do not turn `hq/brand/assets/` into a dump
for heavyweight concept media.

Once a person selects a named direction or intentional hybrid, `morpheus brand finalize --selection
"Name"` writes a finalization handoff. The agent reads the full review, input, and decisions, then
writes the authoritative package. It does not overwrite a person's current prose merely to make a
generator report green.

| Ownership | Files | On explore or finalize |
|---|---|---|
| `derived` | `README.md`, `explore-prompt.md`, `moodboard/README.md`, `research/README.md`, `research/assets/README.md`, `assets/README.md` | Refreshed from the workflow contract; never hides edited input. |
| `authored exploration` | `brand-vibes.md`, `research/brand.html`, `decisions.md` | Preserved; the review is evidence, not a build artifact. |
| `local exploration media` | `moodboard/*`, `research/assets/*` (except their READMEs) | Git-ignored so raw inspiration and heavyweight temporary media stay local; selected deliverables graduate through the manifest. |
| `authored final` | `strategy.md`, `voice.md`, `messaging.json`, `tokens.json`, `visual-system.md`, `moodboards.md`, `imagery.json`, `application.md`, `assets/*` | Written after selection and retained as the canonical package. |

`morpheus brand check` writes nothing and is safe in CI. It exits non-zero until the workflow has
both its review evidence and a complete final package; an early exploration is intentionally not
reported as a final brand.

### 12.8 The selected brand owns imagery, not just visual tokens

`moodboards.md` records the one or two source boards that influenced the selected direction and
what survived from each. `imagery.json` is the final asset manifest: every approved diagram,
illustration, photograph, texture, or other art gets a stable id, source or delivery key, useful alt
text, provenance or licence note, and named intended placements. Small build-time assets remain in
Git; heavy source or delivery media can live in the project's public-media store, with its stable
key recorded in the manifest. The final package takes conclusions from exploration; it does not
refer back to `brand-vibes.md` as though a scratchpad were an authoritative record.

`application.md` is the last guard against the most common loss during a concept-to-code handoff.
It maps every image id to a concrete **Public web** and/or **Product** surface. The first home page
must visibly use the selected imagery and follow its cropping, contrast, and hierarchy rules; it
may not import only `tokens.json` and `messaging.json` while leaving the asset library unused.

This is an import boundary, not a copy exercise. Page-specific prose still belongs in the app, but
the site consumes the approved messaging, tokens, and imagery manifest as source records. A later
site rebuild therefore preserves the direction's orbital diagram, alchemical geometry, or material
photography instead of silently reducing it to "warm beige plus serif."

### 12.9 Convergence needs evidence beyond a good hero

A hero section flatters almost any direction. The Brand System, Home, Marketing, Typography,
Graphics, and Compare All views require a leading direction to hold across expressive and dense
surfaces, at both desktop and mobile widths. This is where a palette without a quiet neutral or a display face that
cannot set small labels becomes visible. *If it holds on both it is a direction; if it only holds on
the hero it is a poster.*

A fuller acceptance set (interactive states, dark mode, contrast, reduced motion, imagery
provenance) is named in the exploration and finalization handoffs as things to inspect, with the
instruction to say which were not checked rather than imply they were. `## Completion` in
`decisions.md` names the selected direction, rejected or retained components, production asset
replacements, reviewed surfaces, and checks run or not run. That makes "first working version" a
claim with evidence and named gaps rather than the note a conversation happened to end on.

The repository-level `.agents/skills/motion-design-exploration` procedure applies the same
comparison discipline to loading, upload, scanning, analysis, processing, and transition graphics.
It defaults to six genuinely different motion systems in the real product shell, holds one theme
and the surrounding UI constant, and prefers an interactive HTML review surface when timing is the
thing being judged. Where stills are more honest, each direction gets matched entry, mid-loop, and
transition or exit frames. Determinate progress is shown only when the product knows it; every
direction carries a static or reduced-motion state; and the procedure stops before production
implementation so selection remains a separate human decision.

### 12.10 Setup is a checklist, not a wizard

`morpheus init status` reports how far through setup a project is, writing the full list to
`hq/onboarding.md`.

**Nothing is sequential and nothing is lost.** The defining failure of a setup wizard is that it is
a transaction: quit at step nine and begin again at step one. Here the state is a markdown file, so
closing the terminal costs nothing, steps happen in any order over as many days as it takes, and a
note under a task survives.

**Anything Morpheus can see, Morpheus checks.** Roughly half the list is detected by reading the
repository — manifest, `.agent/` records, registry membership, reusable workflows, branch
protection via `gh`, a goal, a roadmap item, an inbox, brand completeness, a linked Vercel project,
a committed `.env.example`. Those checkboxes are rewritten every run and ticking one by hand is
undone, because **a checklist that can be wrong about something it could have verified stops being
read.** Manual state exists only for work outside the repo.

Detection returns `true`, `false`, or **`null` for "could not check"**, and `null` must never
collapse into "not done" — a missing `gh` rendering as an unprotected branch sends someone to fix
what was never broken.

The list is filtered by `kind`, so Morpheus itself is never asked about a brand, a domain, or a
billing account.

### 12.11 `init` scaffolds the repository and nothing else

`morpheus init` writes the manifest, `README.md`, `AGENTS.md` with `CLAUDE.md` symlinked to it,
the `.agent/` records, the repository-level motion-design, agentic-CTO and research-engineer skills, the `hq/` tree for the project's
kind, an inbox, a CI workflow delegating to the reusable ones, and `.gitignore` entries. When the
repository has an Xcode project under `apps/ios`, it also writes the nightly TestFlight caller
(§18.2's `ios-nightly-build` upload job as a checkout of the verified SHA plus one `ios-testflight-upload` step, the
06:00 Pacific slot commented out until the release secrets exist, and `TODO` markers for the four
identifiers it cannot know). A company
scaffold also writes the deny-by-default Firestore gate at `infra/firebase/firestore.rules` and a
minimal `firebase.json` that deploys that same file. Then it registers the prefix and prints
`init status`.

The Firestore branch is migration-aware because a second security file is worse than no generated
one. A fresh company gets the canonical rules file, deployment config and matching
`hq-rules-path` CI input together. A pre-existing canonical file goes through the same adoption
check. When an existing `firebase.json` names one string rules path, that path is authoritative: a
missing file receives the starter with an explicit deployment warning; a complete generated block
is wired (and reported if stale); an unmarked or partial file is preserved with CI left off and an
explicit `hq rules --print` migration. Unreadable, malformed, multi-database or otherwise ambiguous
configurations are preserved and reported rather than guessed. Without `firebase.json`, an
established root `firestore.rules` is likewise preserved and
left unwired until its deployed path is confirmed. Existing CI files are never overwritten; the
result repeats the exact input block until the deployed path is wired.

**Every project points back here.** `README.md` and `AGENTS.md` both carry a Morpheus callout —
the repo link, `architecture.md`, and these operating principles — and `AGENTS.md` carries it
*above* the project's own conventions, because read-Morpheus-first is only true if it is read
first. The callouts are exported from `init/templates.ts` as `morpheusCalloutForReadme` and
`morpheusCalloutForAgents` rather than inlined, so the projects carrying this text cannot drift
into different answers to "what is this repo".

The audience is the reader nobody can brief: a code review agent starts with no memory by design,
and an agent working for a collaborator has never seen Morpheus. To them the structure looks
arbitrary, and arbitrary-looking structure gets confidently corrected — a generated file
hand-edited, an id renamed out from under its branch, `pm claim` bypassed into a collision.

Both callouts also tell such an agent to open an **issue or pull request on Morpheus** when it
finds a gap here, rather than working around it locally. A local workaround fixes one project and
hides the defect from every other one, so this is what turns projects built on Morpheus into a
source of improvements to it.

**It never overwrites.** Anything present is skipped and reported, which makes it safe on an
established repository — so *initialise a new project* and *bring an old one up to the standard*
are the same command rather than two that drift apart.

**It provisions nothing.** Repository-local deployment configuration and a deny-by-default rules
file are scaffolding, not a cloud mutation. No GCP, no DNS, no Vercel — those live in someone else's
console and need credentials this command should not hold. Drawing the seam there means `init` can
never be blocked on a token. Provisioning lives in `morpheus web init` (§12.12), which is allowed
to be blocked on one.

> **Gotchas.** `CLAUDE.md` is a **symlink**, not a copy; two files would drift invisibly until an
> agent acted on the stale one. Every company and personal project starts with the brand workflow,
> including tracked `hq/brand/moodboard/README.md` and `hq/brand/research/assets/README.md`; raw
> inspiration and heavyweight concept media next to them are intentionally ignored so they stay
> local without either directory disappearing on clone.

The scaffold was written after two retrofits rather than before, and every template in it exists
because Evo or Darwin needed it.

### 12.12 `morpheus web init` provisions the cloud, then scaffolds the site

The website initializer. It is a separate command from `init` precisely so that §12.11's property
survives: `init` scaffolds a repository and can never be blocked on a credential, and this one
provisions real resources and is allowed to be.

**Two halves, in this order.** Provision, then write the code that depends on what was
provisioned:

| Provisioned | Scaffolded |
|---|---|
| GCP project, required APIs | A Next.js app, if there is none |
| Firebase enabled on it | Email waitlist capture — form, route handler, record schema |
| Firestore in `nam5` | `/hq` behind Google sign-in, its private search index, and the route gate |
| A registered web app, and its public SDK config | The Firestore deny block for `waitlist` |
| Workload Identity Federation for Vercel | `.env.example`, and the dependencies the code imports |

New Next.js apps scaffold an app-local `.oxlintrc.json` and a pinned Oxlint dev dependency.
Their `lint` script checks JavaScript and TypeScript using correctness, React hooks, Next.js,
and JSX accessibility rules. The shared web CI runs that script alongside typecheck, tests,
and build. Established apps keep their existing lint config during scaffolding.

Then it calls `firebase auth setup` (§ Firebase Google sign-in), which is the only step that can
need a human at a consent screen — and is therefore last, so everything before it survives a stop.

**The order is the whole design.** The Firebase-dependent half is written only once a project is
real and its SDK config has been *read* — `apiKey` and `appId` cannot be derived, and a config with
a guessed field fails at sign-in naming none of it. With `--no-provision`, or when provisioning is
blocked, the waitlist and `/hq` are skipped and reported rather than written against placeholders.
A sign-in page holding a placeholder config looks finished and cannot work, which is the same shape
as *a check that skips what is absent reports the empty thing as correct*.

**Every step detects, acts, then reports what is true** — `already`, `created`, `skipped` or
`blocked`. Nothing returns success on the strength of a command exiting zero, and a permission
error is never read as absence: *refused a look at the project* and *the project does not exist*
are different answers, and only the second may lead to a create. That distinction is what stops a
duplicate project being made under the wrong identity, which is a mistake with no clean undo.

**It never overwrites**, so it is the same command for a new site and for a live one. Evo had a
home page, a token pipeline and a Vercel link before it had any of this. Three files are *merged*
rather than skipped, because skipping them would leave the generated code unable to resolve — the
app's `package.json` dependencies, the shared package's `exports` map (an explicit map is a closed
list, so an unnamed subpath resolves nowhere), and the Firestore rules. The rules merge is anchored
on the generated catch-all comment and refuses to insert at a guessed position, for the reason
`updateRoleHelpers` refuses a file with no markers: rules are a security boundary, and a `match`
block written outside the scope it was meant to be inside does not fail loudly.

**The waitlist is a default, not a feature request.** A launch page that asks for nothing captures
nothing, and the list is the only asset a pre-product site can build. The write is server-side:
a browser write needs a rule letting anyone create documents in the collection, the web config is
committed (correctly), and a rule cannot see an IP, cannot throttle, and cannot reduce a referrer
to its origin. The endpoint answers identically whether an address is new or already present,
because any variation is a free oracle for testing who is on the list.

**Generated components carry no semantic tokens.** Tailwind core utilities only — `border`, not
`border-line`. §12.1 assigns the semantic layer to each project, so a template reaching into it
would render unstyled everywhere the vocabulary differs, and would look finished doing it.

**A statically exported app is refused, not worked around.** `output: "export"` builds HTML and
nothing else: no route handlers, no route gate, no server rendering. Both halves would compile and
then fail the project's own `next build` — which is how Evo's was found. The command says so in a
sentence and writes nothing, because the fix is a decision about how the site deploys and a
scaffold does not get to take it.

**The generated test is the one file a bundler does not resolve**, and it took two goes to get
right: `@/` is a tsconfig-paths alias that `node --test` reads as a package name, and node ESM then
wants a real extension that `tsc` refuses without `allowImportingTsExtensions`. So a vitest project
gets a `.ts` test with an extensionless relative import, and a `node --test` project gets a `.mjs`
one importing `../lib/waitlist/record.ts` — which is exactly what such projects already write, and
what their tsconfig `include` leaves out.

Scaffolded projects get a `website-init` skill alongside `brand-review`, for the same reason: a
command is only useful if it is found at the moment it is needed, and that is exactly when an agent
is least likely to go looking for a CLI it has never run.

The templates were extracted from Darwin — the waitlist from
[darwin-health/darwin#35](https://github.com/darwin-health/darwin/pull/35), the `/hq` gate from
DW-002, whose sign-in Chris verified renders `chris@darwin.health · admin`. Same rule as the
repository scaffold: the retrofit is the specification.

#### `morpheus web add-consumer-auth` extends it with consumer accounts

The same extraction rule, one project later: Evo shipped consumer accounts on this stack
(darwin-health/evo#58, #62), two agent-review rounds found fifteen real security and correctness
issues, and the scaffold carries all of it (cpheinrich/morpheus#135). Four layers: verbatim
plumbing (edge cookie verification with the emulator's `alg:none` branch dead unless the emulator
env var is present; the CSRF origin check; backslash-proof redirect validation; the oobCode
rewrite; the revocation-checked writer; the Firestore REST store), codified policy (two Firebase
projects with **staging as the default** — §13.2; mail-your-own action links, because Firebase
refuses a custom action URL with `EMAIL_TEMPLATE_UPDATE_NOT_ALLOWED`; Firestore over REST, because
google-gax rejects the federated credential; route-based profile provisioning, because Spark has
no Functions; the readable hint cookie that keeps marketing pages static; scoped sign-out; the
five-minute `auth_time` recency window with its same-account re-issue exception), starter surfaces
the project owns afterwards, and **the three test suites as the contract** — unit, Firestore
rules, and Playwright E2E, all emulator-backed, all secret-free, wired into CI through the
standalone `morpheus-enterprises/morpheus-workflows/.github/workflows/firebase-tests.yml@main`.
Existing callers stay unchanged when the scaffold runs again.
`--check` reports drift between a project's shared auth files and
the current templates. The console half lives in `docs/runbooks/consumer-auth.md`.

#### `morpheus research-library` publishes private books without owning acquisition

Babel remains an independent package and owns acquisition plus conversion into canonical Docling
JSON and Markdown. Morpheus begins at that stable directory boundary. Its research-library
capability creates deterministic ZIPs, generates an inert self-contained HTML reader from
`docling/source.json`, uploads both objects create-only, verifies their size and SHA-256, and only
then advances the checked-in catalog pointer.

The reusable runtime is split deliberately:

- `morpheus research-library init` records the Firebase project/bucket, creates an empty catalog,
  and ignores `local/research-library/`. It never creates, deletes, moves, or replaces a local book.
- `push`, `pull`, and `verify` use the shared publisher shipped with the CLI. Pull refuses a
  divergent directory unless the operator explicitly passes `--replace`.
- `morpheus-kit/research-library` holds shared contracts, while explicit `/server` and `/client`
  entries isolate filesystem catalog loading from browser verification and preparation of
  verified HTML for sandboxed `srcdoc`. A client import must never reach `node:fs`.
- Each project still owns its routes, Firebase rules, catalog entries, and visual shell. The kit
  owns integrity, transport and chapter navigation within the document. The host owns the
  iframe sandbox and referrer policy. See [reader integration](docs/runbooks/research-library.md#web-surface).

Objects have no floating name: `research-library/books/<slug>/<sha256>.zip` and `.html`. The
shape id is `research-library-book-2`, not a sequence disguised as a schema version. The browser
may read only through its existing Firebase HQ role; browser writes remain denied. Provisioning and
the exact rules merge are documented in `docs/runbooks/research-library.md`.

The implementation uses Python's archive/hash standard library, the already-required Google Cloud
CLI, and Docling through Babel's managed environment. No third-party archive or upload dependency
was adopted: the maintained packages considered would add a second implementation of capabilities
already present at these boundaries without reducing the security-critical code.

#### `morpheus-kit/product-research` shows host app research without owning capture

A project captures its own app (screens, controls, transitions, screenshots, accessibility text)
into a private study directory: `study.json` (schema version 1) plus exactly the assets its
inventory names. Morpheus owns the contract and the surfaces around that boundary, not capture:

- `morpheus product-research validate <dir>` proves a directory is importable offline — schema,
  unique ids, resolving references, confined relative paths, no symlinks, no unlisted or missing
  files, and every byte count and SHA-256.
- `morpheus product-research aso` remains a legacy Appeeky REST snapshot command, not an AppTweak
  MCP client. It writes a compact snapshot read-only. It spends only
  included plan credits (never the wallet), keeps the previous file on any failure, and records
  whether a term was ranked, verified unranked, or not checked.
- The root entry parses both shapes and throws a typed validation error; `/server` holds the Node
  validator and fetcher; `/react` is a `"use client"` viewer that reads assets only through the
  project's authenticated callback, verifies them before display, and never renders supplied HTML.

The project owns publication: create-only object uploads of the validated directory, its storage
rules, routes and brand. The ASO snapshot is a separate, mutable, small document because rankings
change daily and the study is an immutable capture. `docs/runbooks/product-research.md` has the
details.

## 13. Secrets and credentials

Production and sensitive values never enter application Git repositories. Their manifest declares
which secrets exist and where they live. Low-risk local companions are an explicit exception to
the blanket no-Git storage rule, described in §13.0 below.

```jsonc
// secrets.manifest.json
{
  "STRIPE_SECRET_KEY": {
    "purpose": "Server-side Stripe API calls",
    "scope": ["production", "preview"],
    "store": "gsm",
    "consumers": ["apps/web"]
  }
}
```

### 13.0 Private local credentials companions

Local commands select one provider from the tracked pointer. With
`provider: google-secret-manager`, the project names a Google Cloud project and a list of
text or file bindings. A trusted operator can use the same cloud project across repositories.
Google IAM controls access. The CLI resolves declared versions at invocation time through
gcloud and never synchronizes values into Git. See [local credentials](docs/runbooks/local-credentials.md).
Without a provider, the Git companion contract below remains the default.

Low-risk, rotatable local credentials may live in a separate private `.credentials-<name>`
repository. They remain plaintext in that repository and its history; sensitive secrets stay in
GSM. The consuming project tracks `.morpheus/credentials.json` with `repository`, a relative
`path` (default `local/.credentials-<project>`) and `command` (default `bin/credentials`).
Project access never implies companion access. Multiple projects may reference the same remote;
each defaults to its own clone, with optional per-device shared path overrides or symlinks.
Linked worktrees resolve paths against the primary checkout and share its local clone.

`morpheus init` scaffolds metadata and instructions offline. `credentials setup` explicitly
verifies privacy and clones a missing store; `setup --create` provisions a new private remote and
an empty portable companion. `status` is local metadata only; `sync` updates a clean default
branch with fast-forward only. `list`, `doctor`, and `run --` invoke the declared checkout's own
wrapper directly, without changing global launchers or displaying secret values. Child programs
are trusted and can disclose values; this is discovery and injection, not a security boundary.
Declared legacy URLs can migrate only after GitHub repository-ID equality is verified. Existing
clones and edits are preserved. Collaborator setup and migration are documented in
[the runbook](docs/runbooks/local-credentials.md).

### 13.1 Three stores, split by who reads the secret

| | **Google Secret Manager** | **GitHub Actions secrets** | **1Password** |
|---|---|---|---|
| Read by | The **deployed software** | **CI**, and only CI | A **human** |
| Examples | DB URLs, service account JSON, Stripe live keys | `ANTHROPIC_API_KEY`, deploy tokens | Bank logins, vendor portals, 2FA recovery codes |
| Access | Cloud Run and Functions mount directly | Native in a workflow | Awkward for code — fetch-at-boot |
| Agent access | `gcloud secrets` — full lifecycle | `gh secret set` | `op` CLI with a service account |

**The axis is who reads it, not when it is used.** An earlier version of this section split on
code-versus-human and folded CI into "code", which made GitHub Actions secrets a *delivery surface*
for GSM — with a `morpheus secrets push --ci` sync keeping them aligned. That sync was never built
and should not be: for a secret only CI reads, the source and the destination are the same place,
so it is ceremony with no product. Naming the third store is what stops a future agent trying to
"fix" a divergence that is the intended design.

Reaching GSM from CI without a stored credential is possible — Workload Identity Federation
exchanges GitHub's OIDC token for short-lived GCP credentials — and it is deliberately **not** used.
It costs a pool, a provider, a service account and an IAM binding per project plus an auth step in
every workflow, to remove one encrypted value from GitHub. At one CI secret and one operator that
is not a trade worth making. Revisit if CI ever needs a secret that the deployed software also
reads, since that is the case the split genuinely strains.

**The boundary case, and the rule for it.** When both CI and the runtime need the same *capability*
— a Stripe key for a smoke test, say — do not copy the value into both stores. **GSM owns it, and CI
gets its own credential minted for CI**, with narrower scope. That keeps one rotation point per
credential and gives CI a blast radius of its own. Two copies of one secret is the thing to avoid;
two credentials for one capability is the thing to want.

Worth knowing, because it decides where a secret can be used at all: **GitHub does not pass secrets
to `pull_request` runs from forks.** So a CI secret is unavailable on exactly the pull requests
external contributors open — the agent review rung (§9) reports itself unconfigured there, which is
honest but means outside contributions get no rung 2. The contributor flow itself lives in
`AGENTS.md` rather than here.

| Context | Mechanism |
|---|---|
| Local development | `.env.local`, gitignored, populated by `morpheus secrets pull` |
| CI | GitHub Actions secrets, set directly with `gh secret set` |
| Runtime | Cloud Run and Functions mount GSM directly; **Vercel does not read GSM** — values are pushed into its own encrypted environment store, or fetched at boot |

> `morpheus secrets pull` is **specified but not built** — there is no `secrets` command in the CLI
> today, and populating `.env.local` is a manual `gcloud` step. Recorded rather than quietly
> implied, because a command named in the architecture reads as a command that exists.

`morpheus doctor` verifies every manifest entry resolves in every declared scope, so a missing
secret fails before deploy rather than at runtime.

### 13.2 Scoping

**One GCP project per app.** A Firebase project *is* a GCP project, one-to-one, and Darwin and Evo
have separate user bases and therefore separate Auth pools and Firestore databases — so they must
be separate GCP projects. This falls out of how Firebase is built rather than being a design
choice.

**An app with consumer accounts gets a second Firebase project for staging** — `cph-evo` and
`cph-evo-staging` — because the alternative to a staging user pool is testing sign-up against real
users. The pair is recorded in the manifest as `accounts.gcpProjectStaging` /
`accounts.firebaseStaging`, with the staging origin in `stagingDomain`. **Staging is the default
and production is the exception**: only a Vercel *Production* build resolves to the production
project — previews, local dev, and any unrecognised environment name all land on staging with
nothing to configure. Defaulting the other way round means the day someone forgets, test rows land
in the real database, which is exactly what the second project exists to prevent. (Evo shipped
this with consumer accounts; cpheinrich/morpheus#135 tracks lifting the rest.)

Grouping happens at the **billing account**, not the project: `darwin` and `evo` roll up to the
Darwin billing account while personal projects roll up to a personal one.

IAM is per-project, so an agent's service account gets `roles/secretmanager.secretAccessor` on its
own project and nowhere else — blast radius is one app. For 1Password the equivalent is **one vault
per company**, with a service account granted read access to only that vault. Agents never hold
personal 1Password credentials; they hold a scoped token that is itself stored in GSM.

GitHub Actions secrets scope the same way, one level up: repository, organisation, or environment.
A CI secret set on one repo cannot be read by another. The review key sits on `cpheinrich/morpheus`
alone because *the review rung proves itself on one repo first* — organisation secrets are not an
alternative there in any case, since `cpheinrich` is a personal account rather than an org.

An agent can manage essentially all of GSM — creating projects, enabling APIs, creating secrets,
granting IAM, rotating versions. Only the initial billing-account link and first OAuth consent need
a human. Firebase Google sign-in is not left as an implied console click: immediately after creating
a Firebase project, the agent runs `morpheus firebase auth setup --project <id> --domain <origin>`.
The public origin is also recorded as `publicDomain` in `morpheus.json`, so later checks prove the
real app domain is authorized rather than silently checking only Firebase's generated domains. That
command writes the provider configuration as code, deploys it, then records the normalized public
origin and user-visible OAuth support identity only after success. Later runs reuse both values, so
another operator does not silently replace the consent-screen support address with their active
gcloud account. Firebase's CLI schema enables Google Sign-In through the presence of the
`googleSignIn` provider object; the remote-only `enabled` field is verified after deploy rather than
written into `firebase.json`. Setup adds missing authorized domains. Intentional preview or
secondary hosts belong in the manifest's `authorizedDomains`; any remote host outside the
generated, public, and declared set is reported for manual review and never auto-revoked.
Read-path CLI and API calls time out after
ten seconds so `init status` cannot hang on a blackholed network. It uses browser-backed
`gcloud`/Firebase CLI login automatically when their sessions are absent; when the console still
needs a human ToS or consent acceptance, it opens Firebase Authentication and stops with that
explicit state.

### 13.3 Credential bootstrap

**Generate credentials once, broadly, at setup — then let the agent run.** Every mid-project token
request is a stall that costs more than the marginal security a narrow token buys.

Broad tokens are defensible here because **isolation happens at the account boundary, not the token
boundary.** Each company already has its own Cloudflare account, GCP project, and GitHub org. A
deliberately broad Darwin token cannot touch Lakina, because it is scoped to an account with no
Lakina resources in it.

| Tier | What | How often | Who |
|---|---|---|---|
| **0** | `gh auth login`; install `gcloud`, `wrangler`, `firebase-tools`, `op`; run `morpheus codebase-memory install` | Once per device, then idempotent repair | You or the local agent |
| **1** | `gcloud auth login` + named configuration per Google identity | Once per Google account | You |
| **2** | Cloudflare API token (broad), Vercel token | Once per account | You — paste into wizard |
| **3** | OpenSEO, AppTweak, Stripe, Slack, PostHog | Optional, skippable | You — or skip |
| **4** | GCP projects, service accounts, Firebase projects, PostHog projects, R2 buckets, DNS records, Vercel projects, GitHub repos, Chatwoot inboxes | Continuously | **Agent** |

**Google Cloud and Firebase need no separate token.** `gcloud auth login` as an Owner is
sufficient: the Firebase CLI reads Application Default Credentials, and Firebase projects are
creatable through the Management API via `gcloud`. The Firebase Google-auth bootstrap first uses
those existing sessions and only attempts the interactive browser handoff when either CLI does not
have a usable login. Multiple Google identities are handled by
**named `gcloud` configurations**, selected per repo via `CLOUDSDK_ACTIVE_CONFIG_NAME` in
`.env.local`, so opening a repo puts the agent on the right account with no switching ritual.

**Cloudflare — one broad token per account, the only genuinely manual step.** The first token must
be created in the dashboard, because minting a token through the API requires a token. Create one
per account (Zone:Edit, DNS:Edit, Workers Scripts:Edit, R2:Edit, Account Settings:Read); the agent
handles everything after, including minting narrower tokens later. Darwin's token serves both
`darwin` and `evo`.

**Vercel — one token, scoped per invocation** with `vercel --scope <team-slug>`.

**GitHub — one identity covers everything.** Repos live under three owners but one authenticated
user.

**Google Drive per project — use a service account, not the claude.ai connector.** The connector
authenticates one Google account, so it cannot give personal projects your Drive and Darwin its
own. Create a service account in that company's GCP project and share the relevant folders with its
email address.

```mermaid
flowchart TB
    A["1. gcloud auth login<br/>(human, per Google identity)"] --> B["2. Agent creates GCP project<br/>enables APIs, creates Secret Manager"]
    B --> C["3. Human pastes Cloudflare token<br/>(the only manual paste)"]
    C --> D["4. Agent writes it to GSM"]
    D --> E["5. Agent provisions everything else<br/>Firebase · DNS · R2 · Vercel · GitHub · PostHog"]
    E --> F["6. morpheus secrets pull<br/>populates .env.local"]
    F --> G["7. .mcp.json resolves — agent fully enabled"]
```

**Net: one interactive login per Google identity, one pasted token per Cloudflare account.**

> **Git dependencies need no package credential.** `morpheus-kit` is installed from the public
> `cpheinrich/morpheus` repository, including by repos under other owners. No registry or
> `read:packages` PAT sits in a consuming project's Actions secrets.

### 13.4 MCP credentials

The consumer is **the agent**, not the application — a third population. Three cases:

**Remote MCP authenticated by the active client.** OpenSEO, AppTweak, Linear, Asana, Figma, Slack, Sentry: you
authorise once and the credential lives with that client, never in the repo. The catch is that
these are **account-scoped, not project-scoped**.

**MCP servers needing an API key.** `.mcp.json` at the project root **is designed to be committed**
and supports `${VAR}` expansion, so the file documents *which* servers the project uses while
holding no values. Values live in gitignored `.env.local`, populated by `morpheus secrets pull`
from that org's Secret Manager — the same command and store as application secrets.
`secrets.manifest.json` gains a `consumers: ["agent"]` entry so `doctor` checks it.

**Per-project identity for the same service.** Because claude.ai connectors authenticate per
*account*, they cannot give a different Cloudflare identity per project. **When you need
per-project scoping, use a project-scoped `.mcp.json` server with a scoped API token instead of the
connector.** Claude Code's scope precedence is local → project → user → plugin → claude.ai
connector, so a project-scoped entry pointing at the same URL as a connector wins.

> **Gotchas.** Project-scoped servers require one-time approval per repo, and in a freshly cloned
> repo stay pending until you trust the workspace — worth knowing so it does not look like a bug.
> There is also no such thing as an "MCP token": MCP is a transport, and the credential is whatever
> the underlying service already uses, so "configure MCP for this project" always reduces to "get
> this project's normal API credentials into the environment."

## 14. Data and media

### 14.1 Firestore schema — staged

Firestore is schemaless, so the convention is a choice. **Zod schemas in one file with TypeScript
types inferred from them** — validation at boundaries and types for free. A generator emitting
Swift structs and Firestore rules from the same source is deferred until iOS actually starts.

**Most of the value comes from having one file, not from the codegen.** A single
`packages/shared/schema/user.schema.ts` that every surface must conform to already prevents drift,
because there is an unambiguous answer to "what shape is this document." A non-TypeScript backend
conforms to that contract manually as described in §3. Codegen removes the manual transcription
step, which matters once a second consumer exists and not before — and a codegen pipeline is
another CI step that can break.

```ts
// packages/shared/schema/entry.schema.ts — the source of truth
export const Entry = z.object({
  id: z.string(),
  userId: z.string(),
  imageKey: z.string(),          // R2/Storage object key, never a URL
  calories: z.number().int(),
  loggedAt: z.string().datetime(),
});
export type Entry = z.infer<typeof Entry>;
```

Stage 2 adds `generated/ios/Models.swift` and `infra/firebase/firestore.rules` emitted from the
same file, so rules cannot drift from the shape they guard.

### 14.2 `infra/`

Configuration for everything that runs, kept at the root because it spans surfaces — the same
Firebase project backs web and iOS, and the same DNS zone fronts the site, the CDN, and Chatwoot.

```
infra/
├── environments/              # production.json, preview.json, local.json
├── firebase/                  # firestore.rules (generated), indexes, storage.rules
├── vercel.json
├── cloudflare/                # DNS records, R2 buckets, cache rules
├── gcp/                       # project setup, IAM, enabled APIs, Secret Manager
├── chatwoot/                  # docker-compose + Coolify config
└── README.md                  # what runs where, and how to reach it
```

Recreating the entire runtime from an empty cloud account should be a scripted operation an agent
can perform, not tribal knowledge.

### 14.3 Media assets

| Content | Store | Why |
|---|---|---|
| Brand assets (logo, icon) | Git | Small, versioned, build-time |
| Public marketing media | **R2**, `cdn.<domain>` | Read-heavy — free egress |
| User-generated content | **Firebase Storage** | Upload-heavy, read-cold, needs Security Rules + lifecycle tiering |
| Source files (raw video, PSD) | Google Drive | Never needed by the build |

Marketing media is written once and read constantly, which is exactly the profile where R2's zero
egress fees win: $0.015/GB-month with no transfer cost, against $0.08–0.12/GB egress on Google
Cloud.

Always store **object keys** in the database, never full URLs, and always serve through
`cdn.<domain>`, so the backing store can change without touching data or shipped clients.

## 15. Documentation

One source of truth: **markdown in `docs/`**, rendered at `/hq/docs`.

```
docs/
├── README.md              # index
├── architecture/          # system design, with Mermaid diagrams
├── decisions/             # ADRs — one file per significant choice
├── runbooks/              # how to do operational things
└── api/                   # generated where possible
```

**Diagrams are Mermaid in fenced code blocks**, not image files. Mermaid renders natively on GitHub
*and* in the web app, so one text source serves both, diagrams live in PR diffs, and agents can
edit them. No Figma-export-to-PNG step that goes stale.

The markdown is canonical; the web page is a view. Company documentation is different in kind — it
*is* the `hq/` tree, which is why it does not live in `docs/`.

## 16. Customer support: Chatwoot

**Self-hosted from the start**, rather than building first-party email handling and migrating
later. Volume is expected to grow, and Chatwoot is a well-trodden deployment: a few hours once
instead of a migration under pressure.

A Linux VPS with **2 cores and 4 GB RAM minimum**, running Docker Compose with PostgreSQL and
Redis behind Nginx with Let's Encrypt — roughly $20–40/month on Hetzner. **Deploy via Coolify**
rather than hand-rolled Compose: it handles TLS, environment variables, backups, and updates behind
a consistent API, which turns a bespoke server into a surface an agent can operate.

**One instance, many inboxes.** One deployment serves every company through separate accounts and
inboxes — one server to patch instead of five — and each project's `/hq` reads only its own inbox
via a scoped API token. Custom domains still work per company by pointing multiple hostnames at the
same instance. One Chatwoot per company would buy a stronger boundary at roughly 5× the operating
cost.

Chatwoot's **Application API** is account-scoped REST with full CRUD over conversations, contacts,
messages, and agents, plus reporting covering first-response time, resolution time, volume, and
CSAT — so `/hq/support` renders live summary tiles and links out for conversation work. Agents use
the same API plus webhooks to triage messages and draft replies for approval.

Worth knowing for later: Chatwoot supports **Dashboard Apps**, which embed your app inside its
agent view with the conversation and contact passed as context — the reason not to plan on
replacing Chatwoot's UI.

**Reconsider if:** volume stays trivially low for a year. The cost of being wrong in that direction
is $30/month, versus a migration in the other.

## 17. Companies with multiple repos

One repo per product, not per company. Darwin Health operates `darwin` and `evo` as separate repos
with separate brands and analytics, but shared HR and legal.

**Grouping:** `morpheus.json` carries an `org` field; sibling repos share a value.

**Inheritance:** the `inherits` block declares which `hq/` subtrees come from the parent rather
than being owned locally. `evo` inherits `legal` and `hr` from `darwin`; it owns `brand`,
`product`, `marketing`, and `support`. The CLI does not copy these — `/hq` resolves them by reading
the parent repo, and `AGENTS.md` tells agents where the canonical copy lives.

**Cross-project dashboards.** `darwin.health/hq` needs Evo's numbers. Both projects export metrics
to a **designated warehouse project** — one GCP project per company holding the BigQuery datasets —
and `darwin`'s `/hq` queries across both. The rejected alternative was Evo exposing an
authenticated export endpoint that Darwin calls, which adds a service dependency, an auth surface,
and a failure mode. PostHog projects stay separate, since separate products deserve separate
funnels, but both export to the same warehouse.

So a company has *n+1* GCP projects: one per app plus a warehouse. Cross-project BigQuery reads are
an explicit IAM grant, which makes the rollup opt-in per dataset rather than implicit.

---

# Part V — Building Morpheus

## 18. Distribution: three mechanisms

| Mechanism | Examples | Who carries the next change |
|---|---|---|
| Project-owned files | Initializer output, generated starting points and the [Work Station source kit](work-station/README.md) | The consuming project reviews and integrates the update. The installer skips existing files. |
| Versioned dependencies | TypeScript kit and [Swift products](docs/swift-packages.md) | Morpheus publishes a change. Each consumer upgrades its dependency, checks its lockfile and verifies its supported targets. |
| Reusable workflows | Build, test and release jobs | A branch reference follows that branch. A fixed revision changes when the caller updates it. Test compatibility before changing a live default. |

The [device CLI](README.md#install) has its own installation receipt. Updating it
does not change an app’s package lock. A host operator separately owns runner
enrollment, devices, credentials and release duties. Verify the installed tool,
the consuming revision and the observed result independently.

### 18.0 Optional personal agent plugins

`plugins/factory/` has a separate installation and update path.
It is an experimental personal Codex/Claude Code integration installed separately from company repositories. It owns its
manifest, skill, hooks, runtime, lockfile, tests and installation documentation. Neither
`morpheus init` nor the CLI installer activates it. Explicit per-device installation copies
the package into a personal marketplace; execution remains off until enabled. Personal
settings and session records stay outside the repository. Before replacing an installed copy or
plugin cache, the installer holds the bridge's existing startup lock, requests idle-only shutdown
and serves a temporary refusal socket through commit or rollback. Active work refuses before
marketplace changes; old clients cannot start a replacement during the swap. Default legacy
migration reserves its store too. No worker is killed and unknown startup/worker state is retained.
The release status (`experimental`,
default `off`) is repository-owned; the only per-machine switch is the private settings
file's `mode`, which reinstalling never overwrites. `manual` and the legacy `automatic` value both
mean model-directed delegation: hooks never dispatch a user prompt. Both roots see the same
provider-neutral `factory_*` tools, with root identity injected by the MCP host. The controller
owns the outcome and decides whether and how much to delegate. Use the [delegation
guidance](plugins/factory/README.md#model-directed-delegation) to weigh worker benefits against
handoff costs. Honor explicit routing requests and existing workflow rules. The first successful
primary launch pins provider and gateway for that root session. Agent discovery uses gateway
workers only; Paperclip pool tools are not exposed.
One worker owns a cohesive implementation through focused tests and rendered evidence of the
exact candidate. The controller arranges independent review through an eligible fresh reviewer
where the project requires it, owns publishing, and returns concrete
corrections to the same worker where the route permits. When choosing a provider for new work,
coordinators softly prefer Codex for frontend and visual work and Claude for unusually complex
backend work. Existing ownership, scope, capacity, enrollment and explicit user choice come
first. This preference is skill guidance, not routing code. Ordinary local, standalone and Fleet
workers share one handoff template. Only the question channel and report wording vary: live
AskUserQuestion for a local Claude worker and the structured `needs_input` report otherwise.
Each brief states the run limit given to its guardian and invents no other budget.

The bridge works in both directions. Whichever agent holds the conversation is the
coordinator, on this host's native login; it keeps explicit task/operation overrides and starts
workers on the same host. A worker is the
other agent on its native login, or either agent behind a pooled-subscription gateway
(sub2api), reached as an API with its own key. A gateway of the coordinator's own provider
is a valid delegate because it is a separate subscription; the coordinator's own native
login never is, because that would be circular. Before a root session is pinned, routing picks
the gateway with the most headroom below its threshold (90% used by default). For a
sub2api Simple Mode pool, this is the headroom of the roomiest schedulable OAuth account
with usable usage data. Sub2api selects the serving account and manages OAuth, stickiness
and failover. Without eligible gateway capacity the other provider's native login on this
host is the fallback. An explicit provider or recognized model request prefers that provider's
eligible gateway; for the coordinator's own provider with no eligible gateway it is refused,
never handed to the coordinator's own login. After the first successful primary launch the
pinned route is used as-is: an ineligible pinned gateway refuses and nothing silently switches.
The coordinator consumes its own allowance while supervising. Workers execute on the bridge's
own host; a gateway supplies model access, not remote execution, and multi-machine worker
onboarding is out of scope. Permissions depend on the coordinator and are never widened. A Codex
coordinator must run with verified full access for any delegation, one repository or many: its
`never` approval maps to a bypass-permissions Claude worker or a full-access Codex gateway
worker, `on-request` to Claude's default mode or read-only, and other policies refuse; an
unloaded desktop task additionally needs an active recorded turn with permissions disabled and
a danger-full-access sandbox. A Claude coordinator needs no full access: plan/default map to a
read-only Codex sandbox, acceptEdits/auto to workspace-write, and only an explicit bypass to full
access; a same-provider Claude worker inherits its mode. Delegated workers are marked
so neither side's hooks or tools delegate back. Native Claude session ids
provide persistence; a leased process guardian bounds live workers. Cross-agent memory consists of explicitly selected read-only excerpts,
with native memory controls respected and separate write ownership. See the package README
for exact compatibility, subscription-overage and remote-host boundaries.

One task has one persistent primary worker conversation across repositories. Delegation names
its targets explicitly (`cwd`, `repos`); each resolves to a checkout the task owns: a repository
already mapped keeps its checkout, an unowned linked worktree (the root's own included) is
adopted, and every original checkout, the root's own included, becomes a detached worktree at
its committed HEAD under the private Factory home, so uncommitted edits are never copied and
originals stay reference only. Directories outside Git are refused. The map persists per task and
adding a repository resumes the same native session; the conversation keeps the working
directory of its first launch. One registry with one writer records ownership at launch, refuses
another task's checkout, idle or not (including subdirectories, aliases and containing
checkouts), and is released only when a checkout is confirmed absent, so independent tasks in the
same repositories, even two roots starting in one original, get different checkouts. A fresh
conversation gets its own map on the pinned route; a target the primary maps becomes a separate
worktree. Ownership is per root task, not per conversation, so conversations of one task are not
isolated from each other (an idle fresh conversation's adopted linked worktree may later be
adopted by the primary or another fresh one); active writers are still serialized across every
mapped checkout. One writer, the edit guard
and per-repository `off` cover every mapped checkout; extra checkouts reach a worker as Claude
`--add-dir` or Codex writable roots under `workspace-write` only, never widening a permission.
Under full access this is ownership enforced at delegation, not an OS sandbox. Records from
before workspaces migrate when their primary checkout is a linked worktree; one bound to an
original or non-Git directory is refused with the remedy to start a new root session.

Fleet placement is available through the ordinary Factory
tools with `placement: "fleet"` and a clean, claimed linked checkout. The
controller resolves the commit. A repository enrolled for Git checkout lets
an enrolled supervisor fetch that commit into its read-only shared mirror and
the executor materialize an attempt-owned checkout. Upstream credentials
stay with the supervisor. The controller owns PR review, CI and merge after
the worker returns its artifacts. The direct `factory_remote` tool also
supports the original pinned checkout and artifact retrieval.
A Codex-only collaborator can configure these tools with the operator's nonsecret profile
and their own Firebase sign-in. The controller CLI matches canonical local Git roots to
the profile's GitHub origins and checks Codex readiness for each project before creating
an owner-only local configuration. Factory activation remains a separate device choice.
A Firebase-authenticated HTTPS service verifies enrollment and owns the
Firestore task, message, and lease transactions. Native listeners watch
per-client wake documents. Workstations fetch the authoritative snapshot from
the service after a wake or a timed reconciliation. A Codex controller MCP process
shares one in-memory Firebase session for its current authentication configuration.
Each operation rereads private enrollment and carries its own Codex root and authority
checks. The Firebase SDK refreshes ID tokens and active calls drain when a session retires.
Each supervisor journals admissions before launching the enrolled gateway worker as a
separate OS user. The slot and checkout remain held until cleanup is verified.

Live QA source inspection can use a separate HTTPS route on the mirror host.
A dedicated Firebase identity can inspect only its enrolled repositories and
the exact revision approved by the caller. The service verifies the signed
token for the configured project, then checks the enrolled account and token
revocation through Identity Platform with that project's Web API key. Commits
reachable from the warm main ref are read from Git objects. The same scoped operation serves
bounded regular-file listings and inclusive line ranges. An enrolled off-main revision uses
private detached worktree metadata over the same read-only objects. Supervisors refresh
refs independently, so inspection does not acquire a development slot or start
a model. The voice relay can start while the source provider is preparing.

The same source-reader route can opt enrolled projects into Context record and
Codebase Memory queries. After the existing revision check, the service
materializes a separate detached snapshot and verifies the source blobs before
querying the installed read-only MCP tools. Operators can raise the per-blob and
per-snapshot byte budgets within fixed ceilings. Replies carry project, exact
revision and repository-relative source lines. Preparation and expiry run
outside the request handler. Cached results still require the current mirror ref grant.
See the [deep source contract](plugins/factory/README.md#pinned-context-and-graph).

Operator-enrolled related workspaces extend the same launch binding. Both interactive
and service controllers supply an exact source revision for every declared repository;
the service fixes the complete set, profile, comparison refs and credential-companion
references before placement. Projects without a workspace policy keep their existing submission
contract; opting a registered project into a policy requires migrating every consumer to the
exact source set and related patch handling first, or using separate explicit enrollments. No legacy fallback bypasses policy.
A normalized policy digest and all revisions survive resume,
recovery and receipts. The supervisor fetches full ancestry without forwarding its Git
credentials. The dedicated account creates writable attempt-owned repository checkouts,
with a local pinned comparison remote for ordinary Git and complexity tools. Workspace-write
receives every authorized writable root. Workspace policies require protected root-managed
worker configuration. Declared manifests bind to pinned, pre-provisioned companions and their
protected trusted wrappers under that account's authorization; secret values never travel
in task bindings. Full Access remains an OS-account boundary. Undeclared repositories,
credential references, altered manifests and comparison refs refuse before invocation.
Fixed sanitized diagnostics distinguish source fetch, executor invocation and checkout
failures in the existing settlement journal and receipt; uncertain cleanup still holds the
shared workspace. Synthetic source qualification and actual host/profile canaries are
separate evidence. See the [workspace enrollment contract](plugins/factory/README.md#enroll-a-related-repository-workspace).
Single-repository Git enrollments can opt into a workspace lease per task
when each attempt materializes its own private checkout. Fixed and related
workspaces use the shared lease. Each authenticated slot has its own supervised
admission, even when multiple slots share a physical host. Stable submission
replay preserves the task's originally recorded lease and eligible slots.
An ordinary single-project Git worker can also opt into the same protected companion
attachment via its operator-managed `fleetCredentials` configuration. The worker matches
the source project and exact committed pointer to the protected checkout before linking
it under `local/`; both providers use the same worker gate. The enrollment digest is part
of the local admission binding, and continuation and completed-result recovery recheck
the pin and link. Unenrolled profiles attach nothing. This does not change controller
project grants, OS-account access, or the model environment. See the
[single-project enrollment contract](plugins/factory/README.md#enroll-a-single-project-credential-companion).
Artifacts are private Cloud Storage generations referenced by Firestore.
Private controller inputs use a separate create-only object prefix scoped to authenticated
context, project and submission message. Admission binds the exact generation and digest
manifest, not the bytes, to the task and its submission replay record. Only a capable
supervisor can claim such a task, and only its exact worker identity, attempt and live lease
can read an input. Outside the source checkouts the executor writes verified owner-read-only
files (`0400`) and seals the populated attempt directory (`0500`) before handing out paths.
Continuation requires the sealed directory and rechecks the files' permissions and contents.
The executor restores directory write permission for removal only after verified termination
and attempt binding, before settlement. This prevents ordinary writes and rename-over
replacements, not deliberate permission changes by a full-access process under the same
account. It does not automatically include inputs in result artifacts or the dashboard.
Sub2API selects the upstream account within the provider bound to the task. Codex is
the existing default. One optional service-wide Codex speed default stamps Fast into newly
admitted Codex selections and is the only way Fleet admits Fast; Standard keeps the legacy
selection, and a replayed submission keeps its recorded speed. Workers apply the recorded
speed to launch arguments only, outside the continuation binding. A local controller keeps a
separate operator default for Codex gateway workers; native fallback and Claude stay Standard.
One optional service-wide Claude binding applies to each Git-backed
execution grant. Pinned checkouts and viewer grants do not admit Claude tasks. A slot advertises scoped quota for both providers, shares
one lease and journal between them, and checks quota again before invocation. Windows in the
same indexed queue let both providers advance; capable slots alternate priority between legacy
and private input tasks within each provider based on the last successful claim. A verified
prelaunch quota hold releases the initial slot and workspace under the same task identity. Restricted
Claude workers share the same guardian under an OS write sandbox. A per-invocation
loopback relay restricts their network access to the configured model endpoint.
The unattended stream relay denies native tool-permission requests in the current turn.
Malformed or unsupported native control requests fail closed. The durable Fleet
question path still consumes only structured clarification results from terminated turns.
A retryable submit replays the same stable message ID, and existing status reports the
current queue condition for the workspace, eligible slots, or selected provider.
The pilot keeps the A2A task semantics and uses the Factory transport described
in the [operator instructions](plugins/factory/README.md#authenticated-studio-pilot).
The supervisor journals attested invocation evidence before settlement. The service
commits it beside the task and returns it to the owning controller. The evidence
binds the Fleet attempt to the latest gateway admission and records the CLI session
and guardian timing when available. The controller can separately read each
eligible slot's heartbeat and compatible quota observation for its enrolled project.
The existing claim and pre-invocation checks determine whether work actually runs.
For a verified invocation deadline, the worker can return partial evidence from its
own artifact directory. An explicit checkpoint manifest selects finished files under
the ordinary artifact limits. The task settles as failed with the deadline diagnostic,
and the controller reads the partial artifacts through the same private download API.

The nested `plugins/factory/src/host/` package holds the host and fleet tooling imported from
the public `morpheus-factory` repository (source and commit only, no history): the TypeScript
placement/admission/broker core and the Python/shell worker setup, Xcode host-update
controller, fleet pin coordinator, storage watchdog and sub2api install, in their original
languages. It owns its own manifest, lockfile and workspace file; Factory CI installs it and
runs its check, typecheck, vitest and unittest suites and build, while root typecheck, lint
and compile never see it. The plugin installer copies it without build output or private
files and runs none of it; heavy capabilities (Xcode, runners, Docker/Colima, Tart, provider
CLIs) run only from its explicit setup commands. Personal fleet configuration is one
owner-only local JSON file, `$FACTORY_HOME/hosts.json`, holding references rather than
secrets and validated by one boundary (`worker/host_config.py`) that a later Firestore source
can feed. The hourly host-update tick no longer fetches its own code; a reinstall moves it,
and its LaunchAgent installer keeps the previous service for rollback and never replaces a
running tick. The external `agent-host-setup` repository stays separate; its reviewed ci-vm
build/verify/activate/prune scripts are called by path from the private manifest.
On shared Macs, that dispatcher owns the optional local five-minute load threshold for
starting a second VM. Existing jobs finish normally. Agent instructions require an
independent recovery path before a host reboot and verification from another machine afterward.

The optional host package's `reporting/` directory adds strictly read-only observation and
one-shot outbound HTTPS reporting. It reads desktop and explicitly registered unattended state
roots directly; inspection/status/reconciliation helpers can mutate or stop work and are not
reporting APIs. Shared gateway quota is keyed by registered instance/account identity and reads
stored snapshots by default. Explicit direct-only enrollment can read supported vendor usage
using an exact singleton credential export in memory and pinned authenticated transport. It
never performs OAuth refresh, account maintenance or model probes. An optional separate GitHub
organization credential reads exact enrolled runner IDs only. Source authority includes those
IDs and eligible projects. Dispatcher observation is an additive owner export that preserves
legacy ownership-write failure semantics. Current Factory process evidence and history warnings
remain separate. Phone readiness means observed host prerequisites, with lease and device identity
checked around passive native reads. Each source preserves its data time
separately from collection and server receipt. Operational host configuration stays local
authority. Consumer-owned ingestion validates host/source/project/account scope and transactional
ordering before storing bounded latest state outside employee-readable HQ collections. The
consumer authenticates its admin or current founder-operator again for private/no-store reads. The reporter has no remote
job controls, inbound port, retry ledger or log/transcript copying. Its pinned systeminformation
and Zod dependencies remain inside the optional host package. Explicit installation retains a
previous plist and verifies standalone imports; it never loads the service automatically.

The separate opt-in `plugins/factory/scripts/gateway-worker.mjs` entrypoint serves
trusted unattended services without desktop identity, native login, quota discovery or
Paperclip. An owner-only configuration outside workspaces fixes the claimed checkout,
Codex gateway, credential reference, model, effort and exact sandbox/never approval.
The caller durably saves each invocation UUID before calling; exclusive reservation
precedes credential resolution, and status/same-ID replay only reconstruct evidence.
The existing guardian owns the one-writer workspace lock, bounded lease and descendant
cleanup. Caught preparation failures before spawn and definitive guardian ENOENT refusals
retain phase-specific `never-launched` proof and a terminal failure with no native session.
Corrected setup requires a fresh UUID without resume; the failed UUID never launches.
Possible launches, dead guardians and missing proof remain unverified and held. Native
continuation requires verified termination, a real session and the identical binding.
The authenticated Fleet supervisor may run the existing non-signaling late process
census during recovery of its exact retained task, attempt and admission. It can
release the slot only on verified proof, with the original guardian evidence preserved.
Fleet Git enrollments can opt into the existing full-access mode for toolchains
that depend on host services unavailable inside the Codex sandbox. The worker still
runs as its dedicated non-root OS account with a private home. Fleet accepts this
mode only from a root-managed config that the worker cannot replace or edit.
Its working checkout, resource admission and downstream review stay separate.
Fleet also offers a dedicated, operator-enrolled read-only Codex inspection
profile for one Git repository per task. Its exclusive controller and slot
admit text-only findings, and its protected worker pins Codebase Memory to the
exact canonical checkout and verified Git revision in a private admission cache.
Codex requires the native scout tool profile and pinned Morpheus Context from a
private scratch directory. The admitted root provides a regular `morpheus.json`,
and staging qualifies the installed Tantivy search runtime separately. The worker
passes cancellation through graph preparation and reaps its private daemon.
The inspection enrollment cannot attach project
credentials or substitute for a write-enabled implementation route.
See the [inspection enrollment contract](plugins/factory/README.md#enroll-a-read-only-graph-inspection-route).
Source/fake-provider qualification is distinct from runtime adoption and live gateway proof.
The guardian retains UTC invocation bounds and monotonic duration through owned cleanup.
Verified terminal results with a native session expose that optional runner timing through
status/replay so lost caller replies do not lose review-duration evidence. Legacy, unknown
and never-launched results invent no measurement; deadline and lease semantics stay unchanged.

### 18.1 Morpheus's own structure

**One package, not many.** `morpheus-kit` ships everything with subpath exports, so a project
imports only what it uses: one ref, one install, no registry. Heavy or
surface-specific dependencies are **optional peer dependencies**, so a web-only project never
installs iOS tooling. Splitting one package into several later is mechanical; starting split and
merging later is not.

The git dependency includes committed `dist/` output and exposes no install-time or npm git-build
script. Consumers therefore unpack ready-to-run JavaScript rather than compiling Morpheus inside
their own install. Morpheus contributors run `pnpm compile`; CI rebuilds and rejects any diff so the
committed artifacts cannot drift from `src/`.

**Native runtime code is the Swift package counterpart.** The root `Package.swift` declares
opt-in Swift products with sources and tests under `packages/swift/`.
`MorpheusScreenQA` hosts the comment interface. `MorpheusSubscriptions` and the
`morpheus-kit/subscriptions` module share [subscription timing rules](docs/swift-packages.md#subscription-status)
and one set of examples. The host verifies the provider, identifies the account,
groups events by subscription and decides which features membership allows.
For one verified subscription, a server can use the TypeScript
[period selector](docs/swift-packages.md#server-ledger-ordering) before evaluating access.
The host still owns event deduplication, atomic updates and provider overrides.
Swift products use Apple frameworks only and share this repository’s SemVer release tags, because SwiftPM
reads a dependency's manifest from the repository root. Apps pin a release tag; shared behavior
changes upstream, never in an app's copy. The project-facing `morpheus-swift-packages` skill
carries that procedure, and [`docs/swift-packages.md`](docs/swift-packages.md) the boundary.

```
morpheus/
├── architecture.md            # this file — the specification
├── AGENTS.md                  # + CLAUDE.md symlink
├── morpheus.json              # kind: "internal"
├── hq/product/                # Morpheus's own goals and roadmap
├── src/
│   ├── cli/                   # init, add, upgrade, doctor, secrets
│   ├── hq/                    # dashboard routes + components
│   ├── design/                # tokens + React components
│   ├── agent/                 # AGENTS.md fragments, skills, review tooling
│   ├── integrations/          # Stripe, Firebase, PostHog, Chatwoot, Slack adapters
│   ├── analytics/             # event schema + PostHog helpers
│   ├── pm/                    # roadmap/goal schemas + parsers
│   └── qa/                    # test harness, CI actions
├── templates/                 # base, web, ios, hardware, brand, android
├── .github/workflows/         # reusable workflows called by every project
├── .agent/  ·  tests/  ·  docs/
```

As `kind: internal` Morpheus gets the minimal subtree — `hq/product/` and nothing else, because it
has no customers and bills nobody. This is the smallest honest instance of the structure, which
makes it a useful test: if the roadmap schema is awkward here, it is awkward everywhere.

`src/hq/` (the renderer, shipped in the package) and `hq/` (Morpheus's own data) sit side by side
without colliding — one is code the kit exports, the other is content this repo owns.

#### Native and delegated HQs

A project may host an HQ, delegate its presentation to a host, or have no HQ.
A host can present its own records alongside delegated children. A child may
have children of its own. An existing standalone HQ needs no migration.
Web remains supported, including alongside native clients.

Keep the placement map in the host's private repository. Document it in
`docs/hq-placement.md` for agents and link it from the host instructions.
Use a stable project ID, parent ID (empty for the host), display name,
authoritative repository and record paths, and supported surfaces. For example:

| ID | Parent | Name | Source | Surfaces |
|---|---|---|---|---|
| personal | | Personal | example/home · hq | Mac, iOS, web |
| studio | personal | Studio | example/studio · hq/ops | Mac, iOS |
| notes | studio | Notes | example/notes · hq/product | Mac, iOS |

The map describes presentation only. Keep IDs unique, give each child one
parent, and require every path to reach the host without a cycle. A host
with a static menu can express this directly in its view hierarchy. Validate
these invariants before rendering a dynamic map. Keep private parent links
out of public children. This convention requires no CLI settings or submodules.

When filing a record, follow the responsible project's ownership and
`inherits` rules first. Then consult the map for where to surface it.
Link to the authoritative record or use an authorized read service.
Parent membership grants no child credentials, access, or write permission.
The source must enforce access on every protected request. Scope any local
copies to the account and source and clear them on sign-out or account change.

For an Apple host, keep shared views and models in a project Swift package.
A standalone Mac app, standalone iOS app or an authorized area embedded
inside an existing app can supply the session, navigation entry, window
lifecycle and platform services. Keep app-specific policy and third-party
SDKs in the host. Preserve working web routes while migrating one feature
at a time. See [Swift package boundaries](docs/swift-packages.md) before
moving common behavior upstream.

#### HQ search

Repository-backed HQs use build-time lexical search rather than sending private company material to
a hosted search service. `morpheus-kit/hq-search` owns the MiniSearch document contract, ranking,
snippets and browser loader; `/build`, `/pdf` and `/react` subpaths isolate build-time conversion,
optional embedded-PDF-text extraction, and the interaction shell. OCR and image search are outside
the first version. A PDF with no embedded text is indexed honestly by filename and path.
The full normalized document text feeds MiniSearch's term postings but is not duplicated in stored
result fields. Each build adapter stores one bounded precomputed excerpt for display, preserving
full-text match coverage while keeping the private browser payload proportional to the index rather
than the index plus another raw copy of every source document.
Approved pages and sections use title, route, aliases, short summary and real fragment IDs.
Default ranking puts exact destination titles first, then exact record identities (complete
title, path, filename or roadmap ID), then other matching destinations and finally file
matches. Within each group token scores retain source weighting. Duplicate URLs collapse
before applying the result limit.
An explicit project `sourceWeight` callback replaces that default ranking policy.

Each project still owns the consequential boundaries: its allowlisted content catalogue, route
mapping, authorization gate, and visual system. It emits a versioned static index during the web
build, serves that file only behind the HQ gate with `private, max-age=31536000, immutable`, and
keys the URL to the deployment commit. The dialog and MiniSearch chunk are present in the page
bundle only as a lazy import, and the private index is fetched only when an authorized user opens
search. At the current repository scale this avoids a service and operational state; consumers
should revisit the architecture when the compressed index becomes materially large.

#### Section links

Every section of an HQ page is addressable and shareable without any page opting in.
`morpheus-kit/section-links/react` is mounted once in the HQ layout. It gives each `h2`–`h4` that
lacks an `id` GitHub's slug of its text, the same address the heading has in the repository's
Markdown, and leaves authored ids alone. Hovering a heading or its left gutter, tapping the
heading, or tabbing to its link shows a link icon. A separate link per visible heading keeps
the action available before a pointer moves. Activating the link copies `page#section` and replaces the address-bar URL without adding a history entry.
The behaviour is a property of the layout rather than of each page: a component every page had
to use would cover only the pages someone remembered to change. The icon floats beside the
heading instead of being injected into it, because React owns heading children and an injected node
is erased on re-render. A missing `id` is the only write. Adding one before a Suspense boundary
hydrates logs a development-only attribute mismatch. See `src/section-links/README.md`.

#### Infrastructure desk display

Darwin's Operations Desk and Lakina's Infra tab read different sources under different
authorization, but must show delivery evidence the same way. `morpheus-kit/ops-desk` holds only
that shared display contract: compact browser-local times (`Nov 12, 9:19pm PST`), GitHub run,
attempt, job, commit and pull-request links built solely from validated identifiers, dated
terminal outcomes kept when a source goes stale while live states become unknown, latest-attempt
ordering by start time, and URL-fragment views. `morpheus-kit/ops-desk/react` adds the
fragment-view hook behind shareable tabs, drilldowns, Back and Forward. Factory Work uses a
short title and summary supplied by the controller at submission, with the ID only in details
and exact links from the authorized repository. The optional Factory plugin stores that display
metadata apart from the brief and exposes a bounded, project-scoped read-only projection.
Display-only edits do not alter the submission's execution identity. Sources, readers,
authorization, copy and pipeline topology stay in each project. See `src/ops-desk/README.md`.
Layout and interaction (Overview → Devices → Work → Deployments, full-row hit areas, linked rows,
operator-gated cross-owner health, and the browser checks every desk passes) are in the
[Infra dashboard design runbook](docs/runbooks/infra-dashboard-design.md).

`morpheus web init` includes this path whenever it scaffolds `/hq`: the visible search control,
private static index route, deployment-versioned URL, neutral styling, and a working overview
document. The starter catalogue is intentionally explicit rather than a repository-wide scan.
Projects extend it from the same allowlisted catalogue that renders their HQ pages, because search
is another publication surface and must not discover content the dashboard itself withholds.

The CLI separates process exit (`src/cli/index.ts`), invocation (`run.ts`), argument
parsing (`args.ts`), help text (`help.ts`), and command-family handlers (`dispatch.ts`).
Parsing preserves existing defaults, repeated-value behavior, unknown positionals and
missing-value semantics. Invocation tests cover routing, errors, help precedence and
provisioning guards before changing this contract. Shared internal `file-io.ts` helpers
separate best-effort discovery from content reads that propagate non-absence errors;
`markdown.ts` shares table rendering while callers choose empty-state text.

#### Session profiling

`morpheus profile extract|report` measures the workflow from transcripts both agent runtimes
already write — `~/.claude/projects/**` (with subagent transcripts attributed to their parent),
`~/.codex/sessions/**` and `~/.codex/archived_sessions/`. Codex compresses older rollouts in place to
`.jsonl.zst` and moves some to the archive, so both directories and both encodings are read, a session
found in two files is counted once (the copy written last), and the report opens with how many
sessions came from each source. Nothing is self-reported by an agent and nothing leaves the machine:
self-reporting costs every session tokens and measures what an agent believes it did, and the
transcripts already hold timestamps, model, effort, token usage and every tool call. `extract`
emits one JSONL `session` row per transcript and one `span` row per tool call; `report` sums them
by phase, repository, role, model × effort, first-turn context, and slowest and most-repeated
commands. The phase of a shell command comes from an ordered rule table in
`src/profile/classify.ts` — priority, not position, so `git push && gh pr checks --watch` is CI
wait. Active time caps each idle gap at five minutes unless a running tool call covers it, and a
tool result arriving more than four hours late is reported as an outlier rather than counted as
work. Time blocked on a person — an `AskUserQuestion` or `ExitPlanMode` call, or a permission
prompt the person refused (`toolDenialKind: "user-rejected"`) — is phase `human-wait` and never
active time, however short. An *approved* permission prompt leaves no marker in the transcript, so
its wait stays inside that tool call's duration. `--since` must be a real calendar date. Skipped lines are reported by file and line number, never as
a bare count. Rows never carry prompt text, file contents read or written by a tool, or tool output. A command
is kept to its first 120 characters with credential-shaped values masked and any heredoc body cut;
arguments typed on the command line itself can still appear within that prefix.

#### Waiting on CI

`morpheus wait-ci [<pr|branch>] [--repo] [--timeout 45m] [--required-only]` exists because the
profile showed polling running processes and CI as about a quarter of agent busy time: each
`gh run view` or `gh pr checks` poll re-reads the whole session context to learn "still running".
It blocks in one tool call, polling one GraphQL query with backoff (10 s growing to 60 s) and
printing nothing, then prints a digest: the verdict, one line per failed or cancelled check, and
each failed Actions job's failing step — the lines between that step's echoed script and its
`##[error]`, de-duplicated, ANSI-stripped and cut to a head and tail. Exit 0 green, 1 failed,
2 timeout or no checks, 3 usage or `gh` error. The head SHA and checks come from the same response;
a head that moves mid-wait is followed and named in the digest. A `conventions` failure whose only
blocking line is the missing `agent-reviewed` label is labelled as that race, not as a code
failure. Before the default all-checks wait reports green, it also confirms that current-head
Actions runs have finished and rereads the check rollup. A run can be queued before its job check
appears; visible passing checks alone do not prove completion. `--required-only` retains its
required-check scope. Check-run identity includes the stable Actions workflow ID and job name, so a
metadata workflow cannot replace another workflow's failed required job. Only rerun attempts
inside the same workflow supersede each other; missing suite identity refuses the receipt.
A required-check pass and GitHub accepting the protection state are separate facts: when
`--required-only` is green but the same response's `mergeStateStatus` is `BLOCKED`, the digest adds
an advisory and the exit stays 0. It names, as a possible cause only, required jobs whose cancelled
run a newer attempt replaced on the same head — rerunning such runs cleared a block in #723 —
because GitHub does not say which rule blocks. The advisory adds no merge gate.
Pure logic lives in `src/wait-ci/` behind an injectable `gh` runner.

`morpheus wait-ci --run <id>` and `--workflow <name|file> [--branch <b>] [--sha <s>]` wait the
same way on one Actions run that no pull request owns — TestFlight, release, nightly — because the
most repeated polls in the transcripts were `gh run view <id> --json status,conclusion,jobs`. The
run's own conclusion decides the verdict (a `continue-on-error` job can fail inside a green run,
and a run can fail before any job starts); the jobs supply the digest. By workflow, every poll
re-selects the newest matching run, following and naming a newer one; with no match the
no-checks grace applies. A latest run that had already finished when the wait began is held for
20 seconds unless `--sha` pinned it, because a run just dispatched or pushed lists within
seconds and the previous run's exit code would otherwise answer for it; if none appears, the
digest flags it. `--sha` must be a full SHA, the only form `gh run list --commit` matches.
`--run <id> --attempt <n>` exists because `gh run rerun` returns before GitHub reports the new
attempt, and an immediate wait answered with the previous attempt's conclusion: while the run's
`attempt` is below `n` the wait continues whatever its status, and at the timeout it exits 2 naming
the attempt it saw. A later attempt is accepted, since `gh run view` reports only the latest.
Without `--attempt` the behaviour is unchanged.

Instructions alone did not stop the polling — sessions polled more after `wait-ci` existed — so
`morpheus context install` (and `init`) also wires a **poll guard**: a PreToolUse hook on `Bash`
in `.claude/settings.json` and `.codex/hooks.json`, running the checked-in
`.morpheus/poll-guard.sh`. A shell prefilter keeps non-poll commands free of a Node start; a
candidate goes to `morpheus poll-guard`, which counts `gh run view|run watch|pr checks` per
target (run id or PR, with `--repo`) per session and exits 2 — both providers' "block" — on the
third, printing the exact `wait-ci` command. `--log`/`--log-failed`/`--web` are diagnosis and never
counted; a refused call is not recorded. State is `local/sessions/poll-guard-<session>.json` in the
**primary** checkout, because `pm cleanup` refuses a task worktree holding any ignored file but its
lease. Every failure path — no CLI, an older CLI, no repository, unreadable state — allows the call.
`MORPHEUS_POLL_GUARD=off` disables it. `doctor` reports a project without the guard, and an
`AGENTS.md` missing the template's key rules (`src/doctor/instructions.ts`), since the scaffold
is written once and guidance added later reaches a project only by hand.

### 18.2 Reusable GitHub workflows

Projects keep thin callers for reusable workflows. New projects use
[`morpheus-enterprises/morpheus-workflows`](https://github.com/morpheus-enterprises/morpheus-workflows)
for hosted checks. When a pnpm lockfile or workspace file is present, the scaffold includes
`node / check` alongside the PM and PR checks. The job needs a root lockfile and runs the
project’s `typecheck`, `test` and `build` scripts in order. Existing workflow files stay in place.

```yaml
# Node job in a generated .github/workflows/ci.yml
jobs:
  node:
    permissions:
      contents: read
    uses: morpheus-enterprises/morpheus-workflows/.github/workflows/node-ci.yml@main
```

Generated callers follow `@main` so a reviewed update reaches projects together.
Security remediation uses [Morpheus Security](https://github.com/morpheus-enterprises/morpheus-security)
and a separate private operations repository for the schedule, App key, logs and raw scan receipts.

**Runner selection.** Standalone Node and web checks run on GitHub-hosted Ubuntu.
The core `node-ci`, `web-ci` and `python-ci` workflows also accept a `runner` input, a single
label defaulting to `ubuntu-latest`, as `ios-ci` already does. A private project may pass an isolated
self-hosted label (`with: runner: linux-vm`), under the isolation rules for repo-scoped self-hosted
runners in the iOS CI section above (never the operator's account, never a public repository). Three
consequences stay with the caller:

- A reusable workflow cannot retry a job on another runner, so any fallback to a hosted image is the
  caller's.
- An offline self-hosted label leaves the job queued for up to GitHub's 24-hour limit rather than
  failing, so a fallback needs a probe job whose result feeds `runner`.
- `web-ci`'s optional Playwright step runs `playwright install --with-deps`, which needs root or
  passwordless sudo, so `run-e2e` on a self-hosted runner needs that or a prepared image.

Deployment follows the same boundary as validation. `vercel-deploy.yml` owns the Vercel CLI
sequence, fork guard, environment receipt and pull-request preview comment. Each project owns
its triggers, application directory and encrypted `VERCEL_TOKEN`, `VERCEL_ORG_ID` and
`VERCEL_PROJECT_ID` values. Deployment and agent review run independently.

Pushes deploy to production with domain assignment by default. A caller can set
`stage-production: true` to build a production-target artifact on GitHub-hosted Linux x64 and
deploy it with `--prod --skip-domain`, leaving production domains on the current deployment.
After a successful deployment, the workflow returns the exact artifact URL as `deployment-url`.
A dependent caller job can read `${{ needs.deploy.outputs.deployment-url }}` when the reusable
workflow job is named `deploy`. The caller owns smoke checks at that URL and any later promotion.
Pull-request runs still use the preview path and publish their URL in the preview comment.

`python-ci` checks out a single commit by default. Callers whose tests consult Git history
can request full history with `checkout-fetch-depth: 0`.

Shipped: `node-ci`, `web-ci`, `python-ci`, `ios-ci`, `ios-nightly-build`, `firebase-tests`,
`pm-check`, `pr-check`, `vercel-deploy`, `heartbeat`,
`agent-review`, and `dependabot-maintainer`, plus composite actions `ios-testflight-upload` and `firebase-release`. Planned:
`agent-triage`, `agent-analytics-review`, and `release-kit`.

Routine version maintenance splits policy, judgment, and authority. The project owns a versioned list
of exact dependency/update-type auto-merge rules and explicit holds. `dependabot-maintainer`
applies those deterministic rules first and sends only unmatched dependency-only changes to a
low-cost Codex model. The model runs read-only, receives no GitHub write permission, and may return
only auto-merge or human-review advice. A separate job with no model credential re-reads the live
pull request and checks the exact Dependabot App author, head SHA, file scope, and current check
rollup before it changes a label, comment, pull-request state, or auto-merge setting. A model can
never close a pull request; that requires an explicit project rule.
When an approved head is behind a strict protected base, delivery enables auto-merge and requests
GitHub's guarded branch update with the revalidated head SHA. The resulting CI completion invokes
the fast path again, so several simultaneous updates converge one merge at a time as `main` moves.

Security remediation is a separate deterministic lane distributed from the standalone public
repository. A public-but-unlisted GitHub App combines active OSV findings with open GitHub reviewed
alerts, deduplicates aliases, and opens one dependency-only PR per lockfile at a time. npm, pnpm and
uv adapters select the smallest reachable fixed line; resolver credentials are scrubbed, builds and
scripts are disabled, and registry provenance, lockfile integrity, diff scope, and a candidate OSV
rescan fail closed before delivery. The creation run writes an App-owned Check Run attestation for
the exact candidate. Reconciliation can mark a validated bot draft ready when the current policy
permits it. An explicit project hold leaves it open. A later run merges only the attested head
after every repository-configured check passes. If strict protection makes a candidate stale, the
bot recreates it from a freshly verified default branch and repeats all validation. No AI model or OpenAI credential participates. `MAL-*` findings
additionally create or update an issue in the affected repository. Public issues contain only
non-secret advisory, dependency, manifest/version, and completion-checklist data; sensitive
investigation records remain private.

The private operations repository invokes an exact reviewed standalone revision for approved
installations every six hours. A maintainer can also use a default-branch repository dispatch.
Each pass reads the open pull requests and reconciles them against current policy.

Every reusable job carries a `timeout-minutes` ceiling set well above its honest runtime, so it
fires only on a hang. Without one a stuck step runs to GitHub's six-hour default on billed
minutes, which is how a hung Playwright install once cost forty. Most jobs that gate a pull
request carry a job-level concurrency group so a superseded push cancels rather than running
beside its replacement. The required `pr / conventions` job in `pr-check.yml` and its `CI` and
`Review metadata` callers are exempt: every required check run must finish. GitHub replaces a
pending run in a concurrency group even when `cancel-in-progress` is false; a cancelled required
run can leave an otherwise green pull request blocked. Job-level grouping governs a called job;
a called workflow's top-level `concurrency` does not govern the caller's run.

Artifact uploads use source-owned private snapshots with a checked ZIP byte envelope,
not the size of a directory that another process can still grow. The reusable iOS
workflow stages every selected native channel after its writers and requires one
all-selected barrier plus each uploader's own successful admission. The upload action
similarly stages accepted/resource receipts; persistence failure preserves uncertain
Apple acceptance. Receipt namespaces bind the existing canonical per-invocation receipt
directory, so two apps remain independent while the same successful/refused invocation
stays spent even when outputs change. Optional audit absence does not admit dangling links. Names, archive layout and existing native/tool/controller policy stay
independent of byte admission. A separate exact `artifact-stage-ref` is required for CD;
ordinary callers retain `main`. Morpheus's browser failure diagnostics have a 64 MiB,
one-day role, and a bounded synthetic Node 24/Python ABI job qualifies the artifact
transport. The [artifact snapshot contract](docs/artifact-snapshots.md) states byte math,
writer/ABI/provider limits and the separate consumer adoption requirements.

`ios-ci` is the secret-free native Apple workflow. Its defaults follow the current
[GitHub-hosted macOS 26 image](https://github.com/actions/runner-images/blob/main/images/macos/macos-26-Readme.md):
Xcode 26.6, the iOS 26.5 simulator runtime, and an iPhone 17 Pro Max destination.
The optional `runner-labels-json` string selects a conjunction of runner labels,
for example `["self-hosted","macos-vm","validation-specific-label"]`. Empty keeps
the existing `runner` string. A small hosted Ubuntu job runs only for a nonempty
selector, parses it with Node's built-in JSON support, and rejects nonarrays,
empty arrays, nonstring or blank labels, surrounding whitespace, control characters,
and case-insensitive duplicates before the native job can queue. Its canonical JSON
output reaches `runs-on` through Actions' `fromJSON`; every label must match.
Invalid input fails validation and skips native work, with no ordinary-runner fallback.
Ordinary callers see a skipped validation check and retain their native job, concurrency,
test selection and evidence requirements. A selector changes placement only; it does
not establish runner absence, authorize cancellation, or prove hosted delivery.
An optional `watch-paths` list uses Git pathspecs to compare the verified pull-request merge
checkout to its first parent. When nothing matches, the same job reports success after checkout
without Xcode, simulator, package, build or test work; there is no separate change-scope or aggregate
check. Scoped PR checkouts fetch full history to verify that the merge's base descends from the
event base, allowing GitHub to regenerate the merge after trunk advances. Its head must still match
the event exactly. The diff uses the actual first parent, so changes already on trunk do not count
as PR changes. Wrong parents or missing history fail with diagnostics. Other callers keep a
depth-two checkout. Manual/nightly calls and an empty list retain normal execution. Invalid comparison evidence
fails instead of bypassing. The job still briefly acquires its runner, so this avoids native work,
not runner queue time. Callers own the path policy and still require independent review for changes.
Callers may opt into a changed-source style gate with `swift-format-lint`; it validates the
caller-owned `.swift-format` configuration and runs the selected Xcode toolchain's formatter in
strict lint mode against added, copied, modified, and renamed Swift files in the checked-out
commit. Which files those are is `scripts/swift-changed-files.sh`, reached by the workflow through
the `swift-changed-files` composite action, shipped in the package, and exposed as
`morpheus ios changed-swift` — one definition, because the first consumer that reimplemented it
for a local pre-check drifted inside a single commit, omitting Swift files directly under the
working directory and dropping filenames outside ASCII, and a local pass that CI contradicts is
worse than no local check at all. `tests/swift-changed-files.test.ts` pins the two modes against one
repository state, so a pathspec or delimiter that drifts in either is caught there rather than in
a consumer's pull request. The base a consumer compares against stays the consumer's: CI asks
about a commit and its first parent, a developer asks what a branch changed since the trunk, and
only the second has a merge base to speak of. The formatter only requires the commit and its first
parent, enough to cover a pull request's synthetic merge commit and a push to `main`; scoped PRs
fetch full history separately for native-scope ancestry validation. Existing Swift is adopted incrementally: enabling the gate does
not create a repository-wide formatting rewrite, while any Swift file being changed must leave the
commit fully formatted.
The caller supplies a shared Xcode scheme; that scheme or its optional test plan remains the source
of truth for which unit and UI targets run. The workflow refuses an absent or uncommitted
`Package.resolved`, passes `-onlyUsePackageVersionsFromResolvedFile` to resolution and every build
action, disables automatic package resolution after the explicit locked resolve, and separates
SourcePackages, DerivedData, logs, screenshots, and `.xcresult` bundles under the runner's temporary
directory. Each job invocation allocates a fresh results/logs/screenshots directory with a run/attempt label
and a unique suffix. A canceled process can keep writing its old path without contaminating a
replacement job, including retries or multiple calls in the same attempt. Artifact export/upload
uses only that invocation's paths and is skipped if preparation failed; SourcePackages and
DerivedData retain their stable cache paths. Output directories remain under the runner temporary
directory and follow its normal lifecycle; preparation never deletes another invocation's files.
Both build actions pass `COMPILER_INDEX_STORE_ENABLE=NO`: index-while-building serves
Xcode's editor, and a runner has no editor and discards the store with the machine. The
SourcePackages cache carries a prefix `restore-keys`, so bumping one dependency reuses the
unchanged checkouts instead of re-cloning every package — the locked-resolution flags keep the
restored result exact either way. `optimize-test-build` overrides both build actions'
optimization settings with what Xcode actually resolves for a configuration literally named
Release — `-O` for Swift, `-Os` for C/Objective-C, whole-module compilation — confirmed by
grepping a real Release build's compiler invocations rather than assumed from the project file,
since an unset build setting can still carry an Xcode-internal default tied to the configuration's
name. Off by default: a command-line override on `xcodebuild` reaches only that invocation, so a
caller opts in without touching its project file or its developers' own Debug builds in Xcode.
Measured on Evo with it on, the build itself got faster, not slower — Debug's default `-Onone`
was costing more in per-file compile overhead than whole-module optimization added back — and
every UI test that exercises real rendering work ran faster too. `skip-testing` takes
newline-separated `xcodebuild -skip-testing:` identifiers, applied only to the run step — the
build-for-testing step compiles the whole scheme regardless of which subset will execute, so a
build-time exclusion would be a no-op. The intended use is a per-PR caller keeping an expensive
`XCTMeasureOptions` performance test out of every pull request while a separate nightly caller
(which never sets this input) runs the full scheme; empty by default, so an existing caller's
selection is unchanged. `test-plan`, `only-testing` and `skip-testing` are the whole scope
surface: a staging caller names a smoke plan or selection, and production leaves them empty to
run the full suite.
A caller whose jobs land on hosts of different sizes can pass `simulator-lanes-from-host: true`
instead of `parallel-testing`, and the two cannot be combined. The runner's host then declares
attempt 1's test parallelism in its own environment as `MORPHEUS_IOS_SIMULATOR_LANES`, which gives
two generic runner profiles:

- **Serial** — unset or `1`: Xcode's parallel testing off. Swift Testing then runs one test at a
  time as well. The default for any host that has not been qualified for more.
- **Parallel-capable** — `2` or `4`: Xcode parallel testing capped at the declared number of workers
  (`-parallel-testing-enabled YES -maximum-parallel-testing-workers N`, where N is the declaration). Xcode clones the job's
  prepared simulator for its workers, decides how to spread the selection (a small or unit-only
  selection may use one worker), and Swift Testing and XCTest parallelize inside each worker as they
  would locally. The host must qualify its guests at the selected cap.

Any other value fails before the pre-test script or a test runs. The build is not affected: the
`build-for-testing` step always uses every CPU the runner has; only test execution follows the
profile. Selection, the pre-test script (which prepares the job's simulator before Xcode clones
it), evidence and retries are the same in both profiles: one xcodebuild, one result bundle, and a
failed test retried serially on the erased job simulator. `test-attempts.json` records
`simulatorLanes` and attempt 1's `timing`, its pre-test and xcodebuild intervals on the runner's
monotonic clock (`clock` keeps the start's epoch as metadata), so wall time never comes from a
result bundle's summary.

The profile belongs to the macOS CI runner's host, never to the workflow or to Morpheus. Morpheus
names no host and holds no fleet sizes: each operator records which hosts are parallel-capable, and
their VM sizes, in private host configuration that writes the variable into the runner's
environment. Only macOS hosts whose jobs test on simulators should set it; the script honours it
for any caller that opts in, so physical-device runners (one device, serial) and Linux runners (no
simulators) leave it unset.
Failed tests are retried in a clean simulator, never in the session that failed them.
`test-iterations` is the total number of attempts (default 3; 0 or 1 runs once). Attempt 1 runs
the caller's selection unchanged. When it fails, `scripts/ios-test-retry.py` erases the job-owned
simulator in place (`simctl shutdown`, then `erase`, same UDID, so the post hook still owns
cleanup), runs the caller's `pre-test-script` again with `RESULTS` and `LOGS` pointing at
`attempt-<n>/`, and starts a new serial `xcodebuild test-without-building` with `-only-testing`
for the tests still failing and, where the selected Xcode has it, `-collect-test-diagnostics
never`, without which Xcode 27 spends 600 seconds collecting diagnostics after each failure. A
test that passes on a retry is flaky: a warning annotation, a job-summary line and the
`flaky-tests` workflow output (a JSON array) report it, and the job does not fail. A test that
fails every attempt fails the job. Only a test seen passing counts: one missing from a retry's
results stays failing, and a nonzero exit that no named test failure explains (a crashed or
unbootstrapped bundle, or an exit contradicting all-passing results) is never retried away. A
bundle whose test runner or host app could not start has no results, only Xcode's placeholder
`Test Case` (a sentence such as "App encountered an error" under `System Failures`, neither a
`Class/method()` identifier nor a top-level Swift Testing `test()`); retrying `-only-testing` by that name runs nothing and exits 0. Such
a bundle is retried with the caller's own `only-testing` entries inside it, or the whole bundle
when the caller selected all of it, never wider; a bundle the caller selected nothing in fails
rather than being retried unbounded. Every retry carries the caller's `skip-testing`. The bundle
counts as running again only when the retry has results for its tests, which then stand in for
it in `tests.json` and `summary.json`; failures among them are retried like any test. A recovered
bundle warns, and one that ran none of its tests in any attempt fails the job by name.
`test-attempts.json` lists them under `recoveredBundles` and `failedBundles`, never as test ids,
so `flaky-tests` stays test ids only. With no job-owned simulator to erase there is one attempt. Xcode's in-process
`-retry-tests-on-failure` is gone: it kept the simulator and the app's data, so Evo's
leftover-state UI failures failed all three iterations, and relaunching per repetition re-ran
whole UI bundles (2026-10-05). `Tests.xcresult` stays the first attempt's bundle and each retry
keeps its own under `attempt-<n>/`; `test-attempts.json` records each attempt's selection, exit
status and failures, the flaky tests and the verdict. A caller's `test-evidence-script` still reads
`tests.json` and `summary.json`: they are the first attempt's export, except that when the retries
recovered every failure each recovered test reads as passed with its attempts as `Repetition`
children and the summary passes, the shape Xcode's in-process retry gave them. Without that, Evo's
validator would fail a run the retries had cleared; `xcresulttool merge` cannot produce it,
because it reports a test that failed and then passed as failed. The script is reached through
`actions-ref`, so a caller pinning this workflow pins that to the same commit.
Rendered XCTest attachments are retained on every run; a failed run additionally keeps
both result bundles and raw `xcodebuild` logs. Firebase-backed apps can opt into an exact
`firebase-tools` version, a repository config, an explicit synthetic project id and emulator list,
plus one repository-relative fixture script that runs inside the live emulator environment before
XCTest; failures retain Firebase's debug log with the Xcode evidence. Every service input is
validated, the boundary stays secret-free, and apps without Firebase pay none of its JDK or CLI
setup cost. A superseding push cancels the older bounded simulator job; the default is 30 minutes
and consumers with broader UI suites can explicitly request more headroom. The concurrency group
names the calling workflow as well as the repository, ref and scheme, because a release workflow
calls this same job on `refs/heads/main` where a push-to-main CI run is already using it; without
the caller in the group one would cancel the other. Selecting the requested
`/Applications/Xcode_<version>.app` through `DEVELOPER_DIR` is deliberately inlined: the operation
is small enough to audit here and does not put a third-party setup action in every consumer's CI
trust path.

`ios-nightly-build` composes `release-preflight` and `ios-ci`, then exposes the build decision and
the exact verified main SHA. The caller owns the cron, watched app paths, environment policy, app
identifiers, TestFlight beta-group targets, build-number allocation, and credentials. GitHub does
not pass a caller repository's environment secrets into a cross-repository reusable workflow, so
those callers disable the workflow's upload job and use its outputs to gate a caller-owned upload
job inside their protected environment. Same-repository callers may retain the built-in upload job.
That job checks signing-credential presence before checkout or tool installation, reports only
missing secret names, and points cross-repository callers to the protected caller-owned job.
Only boolean presence flags enter this diagnostic; credential values remain confined to the
final upload step. A blank P12 password and absent optional Firebase/Sentry credentials are valid.
The workflow forwards the complete secret-free test contract — including
parallel-test policy and optional maximum simulator-worker count, Firebase Emulator Suite
configuration, the pre-test fixture script, and any `only-testing` or `skip-testing` identifiers
the caller names (both empty by default, so a release runs everything its scheme selects) — to
`ios-ci`. Release builds default to the
five-core M2 Pro `macos-26-xlarge` runner with parallel testing enabled and at most six simulator
workers; callers may dial those inputs down after observing resource pressure. An app that needs
an ignored Google service plist for its signed archive may keep its
base64 value in the protected environment as `IOS_GOOGLE_SERVICE_INFO_PLIST_BASE64`; only the
caller-owned upload script receives it. The built-in upload path installs `asccli` but does not
derive a build number from GitHub metadata; the caller's upload script must allocate against App Store
Connect so manual and automated uploads share one sequence. Scheduled runs compare
those paths from the caller workflow's latest successful upload to the current `main` SHA; an empty
diff reports the release skip from a Linux job and provisions no release runner (the optional
visual capture still runs simulator tests). A missing, unavailable, or
non-ancestor baseline builds conservatively. Manual callers may force a build. Keeping the caller
workflow filename stable makes its successful runs the durable release cursor without a second
state store.

For a release build, callers can opt into `check-app-store-version` and pass explicit
`app-store-connect-app-id` and `ios-bundle-id`, plus `app-store-storefront` when the listing is
outside the default `us` storefront. After source verification and before simulator tests, the
selected runner and exact Xcode version query archive build settings at the verified SHA without
building or signing. The tracked `project.pbxproj` must describe one native application target
and no subproject references. Other target types are allowed. The supplied scheme and explicit
`archive-configuration` (default `Release`) must resolve to that project's one installable app
for `generic/platform=iOS`. Its resolved bundle must match `ios-bundle-id`.

Before comparing with the storefront, the check reads the project and app target's exact archive
configuration. Neither may inherit an `.xcconfig`, and `XCODE_XCCONFIG_FILE` must be unset or empty.
Use direct, unconditional numeric `MARKETING_VERSION` and literal `PRODUCT_BUNDLE_IDENTIFIER`
assignments matching Xcode's resolved values. Any assignments for `SKIP_INSTALL`, plist generation,
preprocessing, or expansion must be unconditional literal `YES` or `NO`. Leave the derived project,
target, source-root, and processed plist path settings to Xcode. Other configurations and unrelated
settings may still use conditionals and macros.

Use `GENERATE_INFOPLIST_FILE=YES` without `INFOPLIST_FILE`, or a direct, unconditional relative
`INFOPLIST_FILE` pointing to a tracked regular `.plist` under the project directory, without symlinks.
The latter must resolve to the same file in Xcode. Its `CFBundleShortVersionString` and
`CFBundleIdentifier` must match the resolved values literally or expand `MARKETING_VERSION` and
`PRODUCT_BUNDLE_IDENTIFIER` directly, respectively, with `INFOPLIST_EXPAND_BUILD_SETTINGS=YES`.
Preprocessing, ambiguous keys, and `INFOPLIST_KEY_` overrides of those two fields refuse delivery.
This subset rules out build-number-dependent plist selection without sampling build numbers or
interpreting xcconfigs. The uploader still allocates the build number and verifies the final
packaged app; arbitrary build scripts and other archive-time mutations are outside the metadata
check. The comparison uses Morpheus's action at `actions-ref` (pass the workflow's pin when pinning).
The runner must be able to load the project and any locked package dependencies for this metadata
query. Equality proposes a patch bump and stops delivery; a behind version or an unavailable or
invalid result stops delivery without a proposal. Visual-only runs do not consult the store.

Without opt-in, `build` and `sha` retain the change decision and preflight SHA respectively. With
opt-in, they expose `true` and the verified SHA only after preflight, version comparison and tests
pass, with both source and version verified in the current run attempt; otherwise they are `false`
and empty. Opted-in, caller-owned upload jobs (`run-upload: false`)
must use the following job guard (for a reusable workflow job named `nightly`):

```yaml
needs: nightly
if: >-
  ${{ needs.nightly.result == 'success' && needs.nightly.outputs.build == 'true'
      && needs.nightly.outputs.sha != '' && needs.nightly.outputs.archive-version != ''
      && needs.nightly.outputs.check-attempt == github.run_attempt }}
```

Check out that exact `sha`. Both upload paths must archive the qualified app with the same Xcode,
project, scheme, configuration, iOS destination, bundle ID, and App Store Connect app ID as the
check. Pass `archive-version` as `MARKETING_VERSION` to the caller-owned `ios-testflight-upload`
step and pass the same identity and configuration inputs to it. Do not override this identity
through archive build settings, environment, plist, or scripts. The built-in upload passes the
qualified `BUILD_CONFIGURATION` and `MARKETING_VERSION` to its script and rejects a different
effective `IOS_BUNDLE_ID` (including a `vars.IOS_BUNDLE_ID` override) before invoking it. The
script must honor these settings and the supplied `PROJECT_PATH`, `SCHEME_NAME`, and `ASC_APP_ID`.

[GitHub supports rerunning only failed jobs](https://docs.github.com/en/actions/managing-workflow-runs-and-deployments/managing-workflow-runs/re-running-workflows-and-jobs),
and [`github.run_attempt` increases on rerun](https://docs.github.com/en/actions/learn-github-actions/contexts#github-context).
A selective retry can retain a successful source or version check from an earlier attempt, after
main or the storefront has moved. The version job refuses retained source verification, and
neither upload path accepts eligibility unless both checks ran in the same, current attempt.
Start a fresh complete workflow invocation from current `main` instead of retrying selected jobs.

The [version action and CLI](.github/actions/ios-app-store-version/README.md) are credential-free.
The caller owns the repair: plan against the candidate, apply only an equal-version proposal on
the claimed repair branch, reset every governed Xcode build setting to `0`, and land the change
through independent review and protected merge before admitting a new release SHA. Build-number
allocation at upload remains with App Store Connect and the caller's upload action.

`ios-nightly-build` requires caller-supplied project and scheme. Callers opting into
`capture-every-night` run simulator tests even when the release change detector skips an upload.
Callers should keep their 06:00 local trigger and add off-hour recovery triggers at 06:17,
07:17, 08:17, and 09:17: GitHub cron can be delayed or dropped and is not an exact-time guarantee.
Set `schedule-timezone` to the caller's IANA timezone. Morning retries reuse successful,
unexpired screenshots only for the same source commit and local calendar day; changed iOS
sources still build, failed runs retry, and manual forced builds always run. An explicit
`ios-nightly-noop-<run>-<attempt>` artifact records an intentional skip, so a run with no
screenshots is distinguishable from one that failed to capture them. This is bounded recovery,
not an independent scheduler.

**Stateless iOS delivery (CD V3) — historical proposal, 2026-10-30.**

The [original design record](.agent/worklog/2026-10-30-record-stateless-cd-design.md)
describes the proposal. See the [correction](.agent/worklog/2026-11-09-correct-delivery-owner-docs.md)
before using it to reason about a release.

**Current consumer authority (checked 2026-11-09):** Evo's
[pipeline map](https://github.com/darwin-health/evo/blob/main/docs/runbooks/ios-cicd-pipeline.md#release-owner)
owns its current release model. The CD steward is one release owner on the CD host,
observing at load and every 60 seconds and starting its repair worker when needed.
The GitHub delivery watchdog (`ios-delivery-watchdog.yml`) has been deleted.
The proposal, actor list, stages and rollback instructions below retain historical design
context; they are not the current operating or installation instructions. Use the consumer
pipeline map for its current cadence, admission, promotion and recovery rules.

**Shared V3 decisions (MO-26-11-29-21.29.00, draft).** `morpheus-kit/cd-v3` (`src/cd-v3/`)
holds the side-effect-free parts that two consumers' V3 adapters share: Ed25519 admission and rerun
grants over a caller-supplied lane header, admission-history checks, lost-dispatch
reconciliation by the scheduler run-name suffix, and staging-receipt promotion eligibility.
It makes no provider calls and keeps no state. Hosts keep persistence, dispatch, key custody,
receipt storage, ancestry and App Store Connect reads; see [the runtime guide](docs/cd-v3-runtime.md).
It is a library, not a host runtime, so the rule below that hosts run no Morpheus delivery
runtime still holds.

CD V2 (`src/cd/`,
[its design](docs/cd-pipeline-v2.md)) put a deterministic controller, a Git ledger and a repair
queue between `main` and TestFlight. In its first ten days it failed 17 deliveries and stalled
staging for four days. Most of its machinery existed only to serve its own ledger: configuration
digests and their guarded migrations, reserved and burned build numbers, ownership fences and
leases, per-file pins with import manifests, a validation campaign with fault drills, and quota
gates on the repair worker. Chris's decisions of 2026-10-30 (`.agent/decisions.md`) remove the
reasons for all of it. Delivery is therefore rebuilt as **one stateless run per slot** and V2 is
deleted rather than slimmed. Until the stages below land, V2 keeps delivering and its code and
documents remain. These were the original migration assumptions; the current consumer guide above supersedes them.

**One run, one channel, fresh `main`.** Evo's `ios-delivery.yml` is the whole pipeline.
Staging runs every six hours when watched inputs changed; production runs daily. Both are GitHub
cron triggers, and the workflow can also be dispatched with a `channel` and an `upload` switch.
Each run builds the current `main`, and the two channels differ only in how many automated tests
they run: a smoke scope for staging, the full suite for production. There is no source-age wait and
no intent or lineage that outlives a run. A failed run blocks nothing, and the next slot builds
newer `main`. A per-channel concurrency group keeps one run per channel. It never cancels a run in
progress, but GitHub replaces an already-pending run when a newer one queues, so at most one slot
waits.
Its jobs:

1. `plan` reads `.morpheus/cd.json` at the source commit. It records what the run uses: the source,
   the Morpheus `main` SHA, a configuration digest and an input digest. A scheduled staging slot
   skips only when no watched input changed since its last receipt tag.
2. `preflight` calls Morpheus `release-preflight`. It confirms the source is a reviewed merge, and by
   default also requires it to be the current head of `main`, so a run that waited behind another
   or raced a merge fails and loses its slot. The preflight's `allow-pinned-source: true` opt-in
   (MO-26-11-04-00.19.43) accepts a reviewed merge `main` contains instead. That suits a caller
   whose own controller pins the source and refuses older ones. Evo's release controller adopts
   it in its own change.
3. `tests` runs Morpheus `ios-ci`, with a fresh simulator per retry.
4. Staging Firebase rules are deployed for this source. The phone gate exercises staging for
   both channels, so this runs on every run.
5. The physical-iPhone gate runs.
6. Production rules are deployed for this source, on production runs only. A dry run checks them
   instead of deploying.
7. The app is signed and uploaded with the next App Store Connect build number.
8. A readback confirms internal availability.
9. External distribution and the receipt tag are handled; neither blocks.
10. A summary lists stage results, warnings and flaky tests.

**What blocks and what warns.** A check that protects users blocks; a check that only protects the
process warns or is deleted.

| Check today (V2 location) | Target |
|---|---|
| Tests, and test integrity: every enumerated test ran, an undocumented skip fails (`ios-ci`, consumer verifier) | **Blocks** |
| A test that failed then passed on retry | Warns. The steward or a person may add a quarantine entry in a reviewed PR (one test, a linked issue, expiry ≤ 14 days); a quarantined test runs outside the blocking suite and its failure warns until the entry expires, then blocks again. |
| Physical-iPhone gate (collector evidence rules) | **Blocks** |
| Firebase rules: V2 preflight required live rules to equal the client source; 7 of the 17 failures | Replaced by deploying the source's rules before upload. **Blocks** on what protects users: forward only (never roll back), refuse rules `main` never held, every index READY. |
| Source is a reviewed merge on `main` | **Blocks**. Being the current head of `main`, which `release-preflight` requires by default, is relaxed only for a caller that opts in with `allow-pinned-source` and owns source ordering itself (MO-26-11-04-00.19.43). |
| Signing, entitlement/IPA verification, app validation script | **Blocks** |
| Apple VALID, internally ready, held by the internal group | **Blocks**: this is delivery |
| External groups, Beta App Review | **Warns** |
| Sentry release configuration | **Warns** |
| Receipt tag written; Morpheus SHA recorded | Tag **warns**. An unresolvable Morpheus SHA fails the plan, because ios-ci needs an exact commit. |
| Ledger ownership, CAS, fences, leases, attempt immutability and invariants | Deleted: no ledger |
| Configuration digest equality and guarded config migrations | Deleted: digest recorded, never enforced |
| Build-number reservation and burning | Deleted: App Store Connect next number |
| Slot admission, production source age, source floor, strict repair descent | Deleted: fresh `main` every run |
| Quota admission/stop, usage readers, budget reservations, spending policy, source finance | Deleted. Running out of agent quota is a warning in the steward's log. |
| Parking in `repairing`, repair holds, human-approved continuations | Deleted: a failure never holds the channel |
| Pinned-runtime and import-manifest verification; trusted re-verification of test and device evidence in separate qualify jobs; artifact-root admission | Deleted. The producing job's own verdict stands; the bounded artifact helper inside Morpheus `ios-ci` stays. |
| Post-resume, native-admission, fault drills, campaign holds, wake probes, reply-loss audit | Deleted |

**The ledger is the run history plus one tag per delivered build.** GitHub keeps every attempt.
A delivered build gets an annotated tag `testflight/<channel>/<version>-<build>` on its source
commit, carrying the receipt JSON: source, Morpheus SHA, digests, run, build id and states. Staging
change detection reads the latest tag. Nothing else is stored: no state file, CAS or polling, so
nothing writes when nothing happens.

Moving off V2 rewrites no history:

1. Stop V2's writers. Unload the Pro tick and the Mini worker, disable the `cd-v2` workflows, and
   wait for or cancel any V2 delivery or repair run in flight. Those runs also write the ledger and
   can upload a reserved build number.
2. Tag the `morpheus-cd-state` head as `archive/cd-v2-state-final` and lock the branch.
3. Seed one receipt tag per channel from `state.json`'s last delivered receipt.
4. Delete the branch only after the archive tag is verified.

**Build numbers come from App Store Connect.** With no reserved number, Morpheus's
`ios-testflight-upload` asks for the next number. Its host-local floor covers an upload Apple has
not listed yet. A lost reply costs at most a skipped number. The only collision risk is with V2's
ledger-reserved numbers, so V3 uploads begin at cutover, never alongside V2.

**One Morpheus version: `main`.** Evo references Morpheus only at `@main`: no per-file pins and no
import manifests. GitHub requires `uses:` lines to be literal, so the one value is `main` itself,
and an Evo test asserts that no Morpheus reference is anything else. Each run resolves `main` to a
SHA once in `plan` and uses it for ios-ci's composite actions and artifact helper. It records that
SHA in the summary and the receipt. The reusable workflows called at `@main` resolve when the run
is created. The upload action resolves when its job starts, possibly hours later, so S4 runs it
from a checkout at the plan's SHA, as ios-ci does with its actions; until then the recorded SHA
may not be the upload code that ran.

Hosts run no Morpheus delivery runtime of their own. The Mac runners check Morpheus out per run.
The global `morpheus` CLI on each machine follows `main` through `morpheus self update`. Xcode
versions and runner images are Chris's separate pin; the workflow states them, and they are not
delivery configuration.

**Configuration is read from `main` and recorded, never enforced.** `.morpheus/cd.json` holds
channels, app and group identities, watched inputs and native settings. The cron schedule lives in
the workflow. A change merges like any
other file, and the next run uses it. Its digest goes into the receipt, so every attempt says what
it used, and there are no migrations.

**One repair owner, one independent alarm (historical proposal, superseded).**

- The **CD steward** is a cheap, credential-free health check on the always-on host, run every
  few hours. It reads only the delivery runs. When a channel is failing, stuck or stale, it starts
  one fresh, time-boxed agent session that diagnoses, repairs through the normal PR path, records
  what it did and exits. Nothing carries over between sessions except the written record. If the
  health check cannot read state three times in a row, it texts Chris.
- **`ios-delivery-watchdog.yml`** is an independent GitHub cron. When an eligible change misses its
  delivery SLO it opens one issue and texts Chris. It never repairs.

Historical retirement plan: the Pro controller tick, the Mini repair worker, the recovery watchdog, and
long-lived supervising sessions. The GitHub Manager stays a PR backstop and has no delivery role.

**Stages.** Each stage keeps real delivery working.

| Stage | Repo | Goal | Group |
|---|---|---|---|
| A (MO-26-10-30-15.16.58) | Morpheus | `ios-ci` retries in a fresh simulator and reports flaky tests (`flaky-tests` output) | now |
| B (EV-26-10-30-15.20.47) | Evo | CD steward plus a re-enabled delivery watchdog that measures V2 and V3 | now |
| S1 (EV-26-10-30-15.28.38) | Evo | Staging smoke scope vs production full suite; quarantine list and verifier semantics | now |
| S2 (EV-26-10-30-15.29.26) | Evo | Every non-CD Morpheus reference at `@main` | merged (evo#704) |
| S3 (EV-26-10-30-15.25.08) | Evo | `ios-delivery.yml`, dispatch-only with dry runs until cutover; the phone gate admits it | now; merges after the rules contract and the Xcode pin |
| Rules (EV-26-10-30-14.56.33) | Evo | `firebase-deploy.yml` delivery contract (`environment`, `source-sha`, `deploy`) | now |
| S4 (EV-26-10-30-16.14.48) | Evo | Cutover: cron on, V2 workflows and host agents off, ledger archived, receipt tags seeded, Evo #702 closed | after S3, Rules, B |
| S5 (EV-26-10-30-16.14.52) | Evo | Delete V2 and the legacy lanes from Evo | after S4 and its soak; parallel with M1 |
| M1 (MO-26-10-30-16.06.29) | Morpheus | Delete `src/cd`, its tests and docs, the `morpheus cd` command and V2-only upload inputs, after confirming no remaining consumer needs its quota reader | after S4 and its soak; parallel with S5 |

Acceptance for S4 is one scheduled staging and one scheduled production delivery through V3. S5 and
M1 wait for two consecutive V3 deliveries per channel.

Rollback before S5: re-enable V2's workflows and agents. V2's next reservation must first be
raised past App Store Connect's latest build number, so forward fixes are preferred. After S5,
rollback is a revert.

The deletions remove about 150 files and 28,500 lines from Evo:

- `ops/macos/evo-cd-v2/`: 95 files, 20,500 lines. Of these, 44 files and 8,200 lines are campaign,
  fault, drill, proof, admission, post-resume and migration code, and 7,000 lines are runtime
  manifests.
- The `cd-v2` workflows and legacy lanes, `cd-v2-*`, the recovery and nightly scripts, their tests
  and nine runbooks.

They remove about 13,400 lines from Morpheus: `src/cd` (3,800), `tests/cd` (7,500), the CD
documents (2,100), plus `dist/cd`.

Apps whose nightly release is dispatched from the Mac mini share one admission core,
`src/ios/nightly-core.ts`, extracted from Evo's controller (darwin-health/evo #307, #309). It
admits at most one automated release per local calendar day in a configured window, whatever
became of it, and writes the reservation before dispatching so a lost response never buys a second
attempt. It reconciles each reservation to its run by the run title the release workflow gives an
`automated-day` dispatch, and judges the last upload from the upload step inside every attempt: a
failed rerun cannot hide a build an earlier attempt uploaded, and a step that started without
finishing blocks admission until a later upload is confirmed. Competing schedulers cannot share that
daily limit, so a caller using the core drops any independent release cron. The core has no imports
because it runs from a pinned runtime copy on the host, where no `node_modules` is reachable:
`morpheus ios nightly-core write <file>` vendors it with a digest of the exact module, and `check`
tells a hand edit from an upgrade. Each app's adapter owns its upload job and step names, window,
run-title format, incident hook, notifications and installer.

The adapter also owns `runTimeoutMinutes` (240 by default), set above the sum of sequential
job timeout ceilings plus scheduling/preflight overhead. A running attempt ages from GitHub's
`run_started_at`, falling back to `created_at` for legacy adapters; retries do not inherit the
original attempt's age. A queued, pending or requested run waits while another run of the same
release workflow is in progress. With no active predecessor it still has the configured age
limit, and a stuck running predecessor is never masked by a queued pair. Callers supply runs
from one release workflow. All active runs still prevent another automated dispatch; timeout
configuration does not relax reservations or uncertain-upload refusal. To adopt, re-vendor the
module and set the timeout in the app's admission config (Evo tracks this in EV-26-10-01-13.30.14).

Screenshots are reviewed from the nightly run itself: every named XCTest attachment is exported
from the run's `.xcresult` into its `ios-screenshots-<run>-<attempt>` artifact, kept for 14 days.
The full `.xcresult` is uploaded only when tests fail. Apps own a screen inventory
(`qa/ios-screens.json`: `id`, `title`, `attachment`) and synthetic XCTest fixtures; new
full-screen destinations require both an inventory entry and a named capture. Modals and external
websites are optional. Morpheus no longer publishes these screenshots into a standing
`nightly-ios-visual-qa` draft PR: that gallery never merged, lived permanently in each app's
open-PR list, and was retired on 2026-09-28 (MO-26-09-28-18.35.26). Apps keep a contract test so
a caller of the removed publisher does not return.

`apple-clients.yml` runs iOS and tvOS launch tests and unsigned archives on isolated
`xcode-27.2` guests. Callers provide a CI executable accepting platform and operation
(`test` or `archive`) and an output root with per-platform `screens/` and zip files.
Reviewed main runs select the same pool for release preflight. Only that gate supplies the
SHA for the caller's signing job. The upload action defaults to iOS. Set `platform: tvOS`
and supply a tvOS distribution profile for Apple TV. The destination, device metadata checks,
build numbering, upload and processing lookup follow that platform. The optional
`internal-only` group policy rejects external groups before upload and limits the export
to internal testing.

`ios-testflight-upload` uses a composite action because of the same constraint that shapes
`ios-nightly-build`: a cross-repository reusable workflow receives none
of the caller's environment secrets, so the signing job has to stay in the caller. A composite
action runs inside that caller-owned job, where `secrets.*` resolve normally and can be handed in
as inputs — which is what makes the *implementation* shareable even though the job cannot be. It
selects the exact Xcode, downloads the Metal toolchain on request, restores the SwiftPM cache,
installs `openssl@3`, `asccli` and optionally `sentry-cli`, then archives, exports, verifies and
uploads. A caller is reduced to a checkout of the verified SHA and one `uses:` block of
identifiers. The optional `configuration` input defaults to `Release` and is used consistently
for both build-settings queries and archive; scheme/configuration names may contain spaces but
not CR/LF, and remain single argv values. The pinned ASC CLI installer tries the public GitHub
release download first, then the same release asset through GitHub’s API if the download fails.
Both routes require the architecture-specific SHA-256 before running the binary.

Binary acceptance and distribution are separate action steps. Acceptance requires the pinned
asccli upload state PROCESSING or COMPLETE with a valid id and no errors; AWAITING_UPLOAD is
confirmed within the existing processing timeout, while absent/unknown states stay uncertain.
Automatic build numbers take the greater of Apple's next number and the account's persistent
per-app/version reservation plus one, under the signing lock, so the phase split cannot reuse
an accepted number before Apple exposes it in builds. Failed attempts may leave number gaps. A sanitized, create-only
`accepted.json` records the exact checked-out SHA, run/attempt/job, app/bundle identity,
version/build number, upload id and acceptance time. The pinned artifact action persists it
under a unique per-invocation name before processing, group assignment or beta review; later
failure cannot overwrite a prior attempt. Retention is 90 days subject to repository limits.
Missing evidence remains uncertain (including interruption before artifact persistence), never
proof of no upload. This exposes a receipt contract for consumer adoption without changing
nightly admission policy or activating a release. See the action README.

Its contract is deliberately narrow: typed inputs for the project shape, the Apple identifiers, the
beta-group policy (`any`, or `one-internal-one-external` for a project whose every release must
reach outside testers), newline-separated `archive-build-settings`, an optional Firebase client
plist materialized from a secret for the archive only, and one optional caller hook —
`validate-app-script`, a repository-relative executable that receives the archived `.app` bundle and
runs with every release credential stripped from its environment. That hook is where a project
asserts what only it knows: which Firebase project is pinned, which purpose strings must be
present, which build environment was compiled in. Anything a second project would also want belongs
in the action instead.

Releases under the same macOS user serialize through an account-wide kernel file lock before
starting the upload script, including its keychain/profile snapshot and EXIT cleanup. The lock
file is in the account's canonical home, not a repository or runner temporary directory. Its
descriptor survives exec and shell children, so killing a parent cannot release a child's active
lease. No lock-file deletion or PID-based stale recovery is needed. Waiting defaults to 600
seconds (the caller may choose 1–3600) and counts toward the job timeout; expiry fails before any
signing state is touched. This preserves Xcode's existing keychain search-list/export behavior.
Older pinned actions and other signing tools still require the host-wide job lease until migrated;
a hard kill can leave keychain/profile artifacts requiring inspection even after the lease releases.

Three properties are not negotiable, because each has already cost releases. The archive is
**unsigned** — `CODE_SIGN_IDENTITY=""`, `CODE_SIGNING_REQUIRED=NO`, `CODE_SIGNING_ALLOWED=NO`, and
`-allowProvisioningUpdates` appears nowhere. Automatic signing needs a development identity a clean
runner never has, so Xcode minted a permanent one through the App Store Connect API on every run;
eleven accumulated before the shared team hit its account-wide certificate limit and archiving
stopped for two projects at once. Manual signing is not the alternative either: command-line build
settings apply to every target, and Swift package targets reject a specified provisioning profile
outright. Second, the distribution checks run on the **exported IPA**, never the archive — the
archive has no signature to check, and `get-task-allow` must be strict on the artifact that ships.
Third, the file that is verified is the file that is uploaded: the export writes an IPA locally, the
signature and entitlements are asserted against it, and `asccli builds upload` sends that same path.
Before export, the action resolves the app target’s `CODE_SIGN_ENTITLEMENTS` from Release build
settings and seeds those claims in an ad-hoc signature. The profile grants permission to claim
capabilities; it does not add missing claims to an unsigned app. After export, every declared
capability entitlement must retain its value or the upload stops. APS and iCloud environment
claims are normalized to production only when the pinned profile permits that value. Unresolved entitlement build variables fail
closed. This covers the single main app; extension entitlement preservation is not supported.
Exporting with `destination: upload` hands the build to Apple with nothing having inspected it.

`firebase-release` runs inside caller-owned protected jobs. It checks exact tested main source,
reads policy/rules/index definitions from immutable Git blobs, optionally deploys only declared
rules through the official CLI, then verifies live rule content and READY indexes. Receipt names
hash the exact credential-free bytes. Project IDs and compatibility policy remain in the consumer;
production approval and one non-cancelling lock spanning backend writes and complete client
publication remain explicit caller obligations. No consumer is activated by shipping this action.
The [runbook](docs/runbooks/firebase-releases.md) defines the contract, supported index shapes,
scope limits, and adoption examples extracted from Evo's held first-consumer proposal.

`firebase-tests` is the one workflow a project opts into rather than getting by default: it runs
the emulator-backed suites (unit, Firestore rules, Playwright E2E) against the Firebase Emulator
Suite, needs no secrets — so it passes on fork pull requests — and is deliberately not folded into
`web-ci`, because most projects have no Firebase and would pay for a JRE, a 100 MB emulator jar and
a boot to run nothing.

`morpheus-security` is a public reviewed engine invoked by a separate private operations repository.
The App id and private key, schedule, logs, and raw receipts live only in that private caller. A
target opts in only when its installation, the reviewed central repository allowlist, and its
committed policy agree. The workflow owns full-tree
OSV plus GitHub-alert ingestion, one-dependency PR creation, deterministic artifact and scope
gates, reconciliation, and guarded merge. The schedule matters: a dependency can become vulnerable
without any repository change. Missing evidence never counts as clean. Its normal dependency-only
lane uses no model. A separate, explicitly opted-in import-only replacement lane requires a
distinct Manager model review of the exact App-attested head before Security can merge; the model
does not hold Security's write token. See [the execution contract](docs/runbooks/osv-maintenance.md).

New project instructions and the Firebase examples use
`morpheus-enterprises/morpheus-workflows/.github/workflows/release-preflight.yml@main`.
This hosted workflow uses the same source checks and outputs as the core workflow.
The optional `self-hosted-apple` runner selection stays in the core workflow.

`release-preflight` is the secret-free gate before any job that publishes outside GitHub. It accepts
no caller-selected source: the workflow requires `refs/heads/main`, checks out `github.sha`, refuses
a dirty tree, confirms the SHA is still the repository's current `main`, and requires GitHub to
associate that exact commit with a merged pull request into `main`. It returns the verified SHA;
the release job depends on the preflight and checks out that output rather than resolving a branch
again. A direct push, stale main run, branch run or modified checkout therefore cannot reach a
properly wired release job.

Current-head equality is the default for every invocation and every re-run. A re-run keeps its
original SHA, and re-running failed jobs reuses earlier jobs' outputs, such as a change detector's
`build=true` computed before a newer build shipped. Equality at preflight time is therefore what
stops an older source from reaching a release after a newer one. A caller whose own controller
pins a source and refuses older ones may pass `allow-pinned-source: true` (MO-26-11-04-00.19.43).
The preflight then also accepts a reviewed merge that current `main` strictly contains: GitHub's
compare must report `ahead`, and anything else, including an unreadable `main`, refuses. The
exact checkout, merged-PR binding and read-only permissions are the same in both modes, and there
is still no caller-selected source. A manual dispatch has no inputs, so it keeps the default.
The additive `current-main-attempt` output is set only when successful preflight verified equality
with the current head of `main`; existing SHA consumers do not need to use it.

The workflow is only the middle of the external-action contract:

1. **Intake.** Requests from Messages, Slack, email, voice and browser conversations become normal
   roadmap work. The trusted sender may authorize the work, but the channel does not replace the
   item, claim, branch, tests, PR or merge.
2. **Execution.** A manual mutation is delivered as a one-shot CLI command with the account,
   project and full resource named explicitly. Console directions are a fallback. The same handoff
   includes a caller-perspective read or probe and its expected result.
3. **Acceptance.** Archive, upload and deploy receipts prove delivery only. Completion requires the
   requested user-visible evidence — for TestFlight, for example, the processed build number plus
   the control or behavior observed in that build on the target device.

This stays deliberately small. A project may keep a credential-free scheduled production probe;
it becomes a Morpheus workflow only after a second project needs the same probe contract.

> **Gotcha.** Cross-repo workflow access is not on by default. In Morpheus's **Settings → Actions →
> Access**, the policy must allow access from your other repositories, or calling repos fail with a
> permissions error that does not obviously point at this setting.

### 18.3 Templates and `morpheus add`

`morpheus add <template>` applies a template to an existing project — `morpheus add android`,
`add hardware`, `add legal`. It refuses to overwrite, writes only what is missing, prints a summary,
and updates `morpheus.json`. Because templates are additive and file-scoped this stays simple: it
is `init` restricted to a subset, run against a non-empty directory.

`morpheus upgrade` is the narrower operation: bump the kit, and *offer diffs* for template files
that changed upstream without ever applying them automatically.

GitHub's template-repo feature is not used because it is one-shot and monolithic — it cannot
compose optional surfaces or bolt on later.

## 19. Build plan

The risk is building Morpheus as a speculative platform. Principle 10 is the counter-rule: extract
on the second use, never the first. Real projects come first, and Morpheus is the residue of what
they had in common.

### 19.1 Stages

These stages record the original development sequence. For current installation
and available commands, use the [README](README.md) and `morpheus --help`.

**Stage 0 — Documentation only.** ✅ This file. The value is that decisions are settled before
anything encodes them.

**Stage 1 — Extract what is already needed twice.** Each item has two consumers today: reusable
workflows (`web-ci`, `pr-check`) across all repos; `morpheus-kit/pm` for Darwin and Evo;
`morpheus-kit/analytics` for both, since the wrong event schema is expensive to fix later; and
`morpheus-kit/hq` for Darwin, then Evo. Git-dependency packaging comes with this stage. **The
`/hq` auth model (§11.1) lands first within it**, because everything else in `/hq` sits behind it
and retrofitting auth is materially harder than starting with it.

**Stage 2 — Retrofit by hand, then codify.** Retrofit Evo manually before writing `morpheus init`:
move it to `apps/` + `hq/`, wire the kit, switch auth, adopt the workflows, and take notes. That
retrofit *is* the specification for `init` — writing the initializer first would encode guesses
about a structure no project has lived in. Darwin follows as the second retrofit, which is where
templates get validated: anything needing hand-editing the second time is a template bug.

**Stage 3 — The CLI.** `init` and `add`, built from stage 2's notes, then `doctor`, then `upgrade`.
`init` earns its keep on the *third* project.

**Stage 4 — Extract on encounter, indefinitely.** Firebase helpers, Stripe adapters, design system
components, Chatwoot integration, schema codegen. There is no completion date; Morpheus is a
permanent byproduct of building companies.

### 19.2 How Morpheus uses itself

| Uses itself for | How | Why it is genuine |
|---|---|---|
| Project management | `hq/product/roadmap/` in this repo | Proves the format immediately |
| Documentation | `docs/` with Mermaid | Already true of this file |
| Agent records | `.agent/` | Multi-session work starts now |
| CI | Calls its own reusable workflows | If they break, they break here first |
| Conventions | Its own `AGENTS.md` + `check pr` | The gate must survive contact with its author |

**What it should not do yet: have a web surface.** A `/hq` for a repo with no customers, revenue,
or analytics would render empty tiles — a worse test of the dashboard than Darwin, which has real
data and real stakes.

### 19.3 Where Morpheus's own data lives

"It uses itself for roadmap and docs but has no web surface" is not a contradiction, because
**GitHub is already a hosted, authenticated, searchable web view of exactly this data.**

| Data | Source of truth | How you view it |
|---|---|---|
| Roadmap | `hq/product/roadmap/*.md` | GitHub's file list, `grep`, or a project's `/hq` roadmap |
| Goals | `hq/product/goals/*.md` | GitHub renders the generated goals `README.md` as a table |
| Docs | `docs/**.md` | GitHub renders markdown and Mermaid natively |
| Worklog | `.agent/worklog/*.md` | GitHub, or `grep` |
| Code review queue | Open pull requests | GitHub PR list |
| Decision queue | Issues labeled `decision` | GitHub issue list, filtered |

**`/hq` is a nicer view of the same files, not a different source of truth.** That is the point of
keeping state in markdown and GitHub: the data is readable with or without the dashboard.

**The trigger for building a Morpheus web surface is cross-project rollup**, not "Morpheus needs a
dashboard." Once four or five projects each have a roadmap, one page showing what every agent is
working on everywhere becomes valuable, and GitHub cannot span repositories. That is a genuinely
different product — an aggregator reading several repos via the API — and the natural home for the
kit's design system showcase and rendered docs as well. Until then, buying a domain would be buying
a placeholder.

## 20. What Morpheus is not

- Not multi-tenant, not a product, not currently sold. Licensed PolyForm Noncommercial so that
  option stays open; commercial use requires a separate licence.
- Not a way to avoid choosing a stack — it *is* the choice, made once.
- Not a replacement for Stripe, Firebase, or Gusto. Those moats are real.
- Each project runs its own services. Imported package code can run in the request path
  without a central Morpheus server.

## 21. Open questions

**Q1 — Which agent does what.** Codex is better at image asset generation. Should `AGENTS.md`
encode a division of labour (Codex for assets and bulk mechanical edits, Claude for architecture
and review), or stay agent-agnostic and let you route by hand?

**Q2 — `hq/` for non-software businesses.** The structure assumes a software product. If a company
is purely hardware or services, `apps/` is nearly empty. Support it, or explicitly out of scope?

**Q3 — Worklog growth.** `.agent/worklog/` grows monotonically. When does it need compaction, and
should a scheduled agent fold old entries into `learned.md`?

**Q4 — `personal` projects that handle sensitive data.** `heinrich.money` is `kind: personal` by
collaborator count but handles financial data, which implies real auth, bank-aggregator
credentials, and a stricter security posture than `cpheinrich.com` needs. Does `personal` need a
`sensitive: true` flag that pulls in the security scaffolding a `company` project gets, or is that
a fourth kind?

**Q6 — Account-scoped consumer connectors.** Granola, and any other claude.ai connector without a
service-account path, cannot be made per-project. Accept one identity across all projects, or route
those through a per-project integration where the vendor offers an API key?

### Single-owner credential management from HQ

The [local credentials runbook](docs/runbooks/local-credentials.md#single-owner-hq-catalogs)
defines the managed pointer and deployment boundary. A manager spans trusted repositories.
One Google Secret Manager metadata resource holds its revision and field references.
Values remain in versioned secrets. Publishing one catalog update selects all fields
together. The HQ writer does not need payload read access. CLI callers use their own
Google identity. Shared team administration requires separate enrollment and IAM policy.

```mermaid
flowchart TB
  Owner[Verified HQ owner] --> Writer[HQ writer]
  Writer -->|Stage versions| GSM[Secret Manager]
  Writer -->|Publish pins| Catalog[Catalog metadata]
  CLI[Local CLI] -->|Resolve project| Catalog
  CLI -->|Read pinned versions| GSM
```

### Team catalog extension

The host passes the approved project roster and verified actor to the same
handler. Publish new entries only after Google grants are in place. All team secrets are available to every primary admin and their agents. The editor lists the roster. A requested subset is invalid. Google enforces payload
access and the CLI filters by the configured operator and project. Administrators
share catalog metadata. Roster changes require explicit IAM reconciliation.

Teams can commit a shared HQ enrollment alongside the retained companion.
The CLI pins the active Google account and only uses the companion for an
explicit github-fallback invocation when enrolled.

### Stable HQ secret names

The server allocates manager-wide IDs from titles and unique HQ-prefixed environment
variables from field labels. The editor previews IDs. The catalog revision serializes
allocation with writes, including names reserved by aliases and recoverable deletions.
An atomic display annotation keeps the existing strict entries contract for CLI clients.
See [named fields in HQ](docs/runbooks/local-credentials.md#named-fields-in-hq).
