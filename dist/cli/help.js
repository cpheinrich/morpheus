export const HELP = `Credentials companions:
  morpheus credentials init <repository-url> [--path <relative-path>] [--command bin/<wrapper>]
  morpheus credentials init --gsm <project-id> <NAME[:file]> ...
  morpheus credentials setup [--create]
  morpheus credentials set <NAME> [--create] < private-file  (Google Secret Manager)
  morpheus credentials status | sync | list | doctor
  morpheus credentials run -- <trusted-command> [args...]

morpheus — an operating system for building and running companies

Usage
  morpheus pm validate [--dir <hq/product>]
  morpheus pm index    [--dir <hq/product>] [--check]
  morpheus pm new <roadmap|goals|requests> <title> [--priority P1] [--goal G-2026-Q3-01] [--tag engineering --tag devops]
                            [--slug fix-photo-picker] [--issue 123] [--qa-batch UUID,REFERENCE,PROJECT,PLATFORM]
                            — name the slug like a branch; derived otherwise
  morpheus pm tagged <tag> [<tag> ...] [--json]     Read roadmap/worklogs matching all subject tags
  morpheus pm claim <ID> [--ios]
  morpheus pm resume <ID>   reuse an existing task worktree or its remote branch
  morpheus pm unbind <ID>   clear this session’s association to a missing task worktree
  morpheus pm cleanup <ID> [--dry-run|--check] [--release-stale-sessions]
                                            prove a merge, then remove its idle task worktree
  morpheus pm worktrees [prune] [--dry-run]    inventory / prune only missing registrations
  morpheus pm station                          show local Work Station enrollment and queue depth
  morpheus pm claims
  morpheus pm link-issue <RM-014> <123>
  morpheus pm link-qa-batch <ID> UUID,REFERENCE,PROJECT,PLATFORM
  morpheus pm qa-batch <UUID> [--json]
  morpheus pm block <MO-051> --needs "<what would unblock this>" [--owner <handle>]
                            [--context "<where it stopped>"]
  morpheus pm unblock <MO-051>
  morpheus pm ship [--check]  — reconcile merged PRs; --check reports without writing
  morpheus pm ship <MO-020> ...  — mark explicit items shipped; cannot use --check
  morpheus pm migrate-ids   [--check] — integer roadmap ids to the dated scheme (MO-057)
  morpheus check pr    [--dir <hq/product>] [--base origin/main]
  morpheus review prepare   independent local review handoff and worklog template [--base <ref>]
  morpheus review validate  [<worklog>] [--pr-body-file <file>] [--base <ref>]
                            run CI's review-record check on the committed record
                            before pushing; finds the branch's record if unnamed
  morpheus review prompt    assemble the rung-2 reviewer prompt for this branch
  morpheus review needed    [--base <ref>] [--prior-review <file>]
                            is this change worth a review, or a re-review?
  morpheus review delivery  [--before-comment-id <id>] [--comment-id <id>]
                            [--body-file <file>] [--pr-body-file <file>]
                            confirm the review was posted; the PR body may
                            carry "review-waived: <reason>" when it was not
  morpheus inbox validate   [--dir <hq/team>]
  morpheus team validate    the roster and every meeting note
  morpheus brand init             [--dir <hq/brand>] [--name <Acme>] [--prefix <ac>]
                            — repair or retrofit the optional brand-vibes scratchpad and moodboard input
  morpheus brand explore          refresh the agent handoff for five concept packages
  morpheus brand finalize --selection "Name"
                            — write the finalization handoff after a concept wins
  morpheus brand migrate          copy legacy answers.md into brand-vibes.md, retaining the original
  morpheus brand build            legacy alias for brand explore
  morpheus brand status           [--dir <hq/brand>] [--name <Acme>]
  morpheus brand check            [--dir <hq/brand>] — required workflow and final package
  morpheus web init         [--project <gcp-project>] [--domain <public-origin>]
                            [--account <google-email>] [--organization <gcp-org-id>]
                            [--vercel-team <slug>] [--no-provision]
                            [--no-waitlist] [--no-hq] [--no-browser]
                            provision the cloud resources, then scaffold the site:
                            a Next.js app, waitlist email capture, and /hq behind
                            Google sign-in. Never overwrites an existing file.
  morpheus web add-consumer-auth  [--staging-project <id>] [--account <google-email>]
                            [--no-provision] [--check]
                            consumer accounts on the two-project stack contract:
                            auth plumbing, policy routes, starter pages, and the
                            three emulator-backed test suites. --check reports
                            drift against the current templates and writes nothing.
  morpheus web status       what the web surface has, and what it is missing
  morpheus access sync      [--project <firebase-project>] [--dry-run]
  morpheus firebase auth setup [--project <firebase-project>] [--domain <public-origin>]
                            [--support-email <email>] [--brand <name>] [--no-browser]
  morpheus firebase auth check [--project <firebase-project>] [--domain <public-origin>]
  morpheus hq rules         --rules-path <path> [--check]
                            — role helpers in the deployed rules file, from the vocabulary
  morpheus hq rules --print print the generated block, to paste into existing rules
  morpheus research-library init --project <firebase-project> --bucket <bucket>
                            configure the immutable private library without touching local books
  morpheus research-library publish <source-directory> --slug <slug> --title <title> --author <name>
  morpheus research-library push|pull|verify|bundle|verify-bundle [arguments]
                            publish, restore, and verify canonical Babel book directories
  morpheus product-research validate <study-directory>
                            check study.json, exact asset inventory, sizes and SHA-256 before import
  morpheus product-research aso --app <id> --country us --device iphone --terms <a,b,c>
                            [--branded-terms <x,y>] --out <path>
                            legacy read-only Appeeky snapshot (APPEEKY_API_KEY, plan credits only)
  morpheus registry list | add [--prefix XX] | remove <name>
  morpheus init             [--name <Acme>] [--prefix XX] [--kind company|personal|internal]
  morpheus init status      [--offline]
  morpheus init done | doing | todo <task-id>
  morpheus skills list      [--json] — discover reusable Morpheus project skills
  morpheus skills lifecycle <stage> <surface> [--gstack --host codex|claude] [--json]
                            opt-in gstack handoffs from the project root
  morpheus skills guide visual-design — early diagrams for relationship-heavy planning
  morpheus skills guide morpheus-swift-packages — change or update a shared Swift package upstream
  morpheus skills guide sentry-bug-triage — check Sentry for bugs and performance; capture important iOS errors
  morpheus skills sync      [--check] — add missing loader-native skill entrypoints;
                            existing project-owned skill files are never overwritten
  morpheus meeting-intake guide
                            shared Gemini note-intake procedure and delivery boundaries
  morpheus meeting-intake index --source <absolute-repo> --revision <ref> [--check]
                            project an exact canonical Git revision when the profile declares one
  morpheus meeting-intake search [--query <text>] [--topic <slug>] [--limit 1-20]
                            bounded metadata search; same-repo profiles need no projection
  morpheus meeting-intake notification --state <journal> --meeting <source-id>
                            format, but never send, a fully verified current-intake notice
  morpheus scheduler tick --config <host.json> [--backup] [--dry-run]
                            dispatch due repository-owned schedules (.morpheus/schedules.json)
  morpheus scheduler status --config <host.json>
                            last tick's status and health; exits 1 when stale or failing
  morpheus scheduler admit --scheduler-id <id> --scheduled-for <instant>
                            receiver guard: admitted=true|false to GITHUB_OUTPUT
  morpheus tokens build     [--source hq/brand/tokens.json] [--css <path>] [--ts <path>]
                            [--swift <path>] — opt-in iOS/macOS BrandPalette
                            [--prefix brand] [--check]
  morpheus context refresh  take a receipt — after reading the records; idempotent, and where
                            the read hook is wired it certifies only what the read log covers
  morpheus context check    exit non-zero unless context is fresh; for hooks and scripts
  morpheus context status   what the current lease says, and how old it is
  morpheus context brief    session start: fetches trunk, updates clean trunk, identifies task
  morpheus context mcp                   # Local stdio MCP server
  morpheus context twin prepare|apply     # Enrolled private curator host only
  morpheus context profile [YYYY-MM-DD]  # Local pilot traces grouped by transport and arm
  morpheus context task-read <indexed-path> [start-line] [--session-id <id>]
  morpheus context search <query> [--max-tokens <n>] [--session-id <id>] [--json]
  morpheus context runtime install       # Install the pinned Tantivy runtime
  morpheus context coverage [--json]
  morpheus context record-read
                            the read hook: logs a tool result's record lines (stdin JSON)
  morpheus codex hooks approve   approve pending committed hooks for this Morpheus project once
  morpheus codex hooks enable    opt this project in to future auto-approval (macOS)
  morpheus codex hooks disable [checkout]   stop future automatic approvals
  morpheus codex hooks status    list projects with automatic approval enabled
  morpheus context install  [--check] [--handle <github-handle>]
                            wire .claude/settings.json, .codex/hooks.json and context.handle
                            — the repair path for a project scaffolded before they existed
                            Governed commands (pm claim|new|link-issue|block, access sync) refuse without
                            a fresh receipt. --offline, or MORPHEUS_OFFLINE=1, permits local
                            work on an unverified trunk and still refuses anything external.
  morpheus codebase-memory install [--check]
                            install the pinned official package when absent,
                            configure detected agent clients, enable auto-index
                            and auto-watch, and fully index this exact checkout
  morpheus complexity install [--check]
                            install the pinned Lizard analyzer (commit + hashed wheels in a
                            venv under ~/.morpheus/tools); --check runs its canary
  morpheus complexity check [--base <ref>] [--all] [--json] [--ci]
                            measure the functions your changes touch (committed, staged,
                            unstaged, untracked) against morpheus.json complexity; exit 1 only
                            in enforce mode, 2 when it could not run
  morpheus complexity prompt
                            print the canonical behaviour-preserving refactoring prompt to
                            use on a finding, with how to supply its task inputs
  morpheus self check       verify the installed CLI contains current Morpheus main
  morpheus self update      install current main from a disposable clean checkout
  morpheus self install     install this clean current-main checkout as a copied package
  morpheus self ensure      update if consented and stale; used by managed Git hooks
  morpheus self auto-update enable|disable|status
                            manage consented post-pull updates across the local registry
  morpheus doctor           [--all] [--offline]
                            --offline skips project-trunk and Morpheus-main network checks
  morpheus ios changed-swift <dir> [--base <ref>] [--worktree] [--nul]
                            the Swift files a change touched, repository-relative
                            — the same answer iOS CI's swift-format lint asks for.
                            Without --base, HEAD against its first parent, as CI
                            asks; with it, what the branch changed since that ref
  morpheus ios swift-pin check|update
                            validate or update the exact Xcode pin for .morpheus/swift-pin.json
  morpheus ios nightly-core write|check <file>
                            vendor the shared nightly TestFlight admission core into an app
  morpheus cd config|init|tick|request|status|worker [--config .morpheus/cd.json]
                            durable native delivery and repair; cd --help for evidence/hooks
  morpheus heartbeat        [--ceiling N] [--json] [--dispatch]
                            what should happen next, and whether anything should
  morpheus gh-manager sweep <owner/repo> [--out file]
                            route every open pull request from facts; no model
  morpheus gh-manager check-record <base-ref> --body-file <file>
                            validate the committed Manager record against a proposed PR body
  morpheus gh-manager routes|prompt|apply|digest ...
                            the steps the GitHub Manager operations workflow runs;
                            see docs/runbooks/gh-manager.md
  morpheus profile extract  [--since YYYY-MM-DD] [--repo <substring>] [--out <file>]
                            session and tool-call rows from local Claude Code and Codex
                            transcripts (live, archived and .zst), as JSONL; read-only,
                            nothing leaves the machine
  morpheus profile report   [--since YYYY-MM-DD] [--repo <substring>] [--json]
                            where time and tokens went: by source, phase, provider, repo,
                            role, model×effort
  morpheus wait-ci [<pr|branch>] [--repo owner/name] [--timeout 45m] [--required-only]
                            block once until the PR head's checks finish, then print a
                            digest with failing-step logs; exit 0 green, 1 failed,
                            2 timeout, 3 usage or gh error. Never poll gh in a loop
  morpheus wait-ci --run <id> [--attempt <n>] [--repo owner/name] [--timeout 45m]
  morpheus wait-ci --workflow <name|file> [--branch <b>] [--sha <commit>] [--repo owner/name]
                            the same, for one Actions run (TestFlight, release, nightly):
                            by id, or the latest run of a workflow, following a newer one;
                            --attempt waits past an older attempt, e.g. right after gh run rerun
  morpheus poll-guard       PreToolUse hook (wired by context install): refuses the 3rd
                            gh run view|run watch|pr checks of one target in a session
  morpheus voice knowledge  the standing explainer, to upload once as project knowledge
  morpheus voice brief ["<topic>"] [--slug x] [--notes "..."] [--full]
                            today's state, to paste into a voice session

  morpheus qa comments pending
                            list pending visual-QA comment batches under local/qa-comments/
  morpheus qa comments claim --agent <identity>
                            reserve the oldest unclaimed batch for one responder
  morpheus qa comments show <batchId>
                            print one batch.json
  morpheus qa comments resolve <batchId> [ids...] [--agent <identity>]
                            mark batch(es) resolved (moves pending → resolved)
  morpheus qa comments release <batchId> --agent <identity> [--force]
                            return failed work to the queue; --force recovers an abandoned claim
  morpheus qa comments responder start|status|stop [--root <project>]
  morpheus qa comments responder recover --confirm-no-agent-process [--root <project>]
                            separate serial queue consumer using local responder.json
  morpheus qa comments serve --preview <url> [--port 3456] [--root <project>]
                            local overlay: tap → multi-comment → Send into local/qa-comments/
  morpheus qa preview ios [start|status|stop|doctor|help] [--mode <name>] [--port <n>] [--no-build] [--no-ax] [--root <project>]
                         One simulator preview per checkout with the comment overlay; app declared in morpheus.json qa.ios
  morpheus qa preview web [start|status|stop|help] [--path </page>] [--port <n>] [--root <project>]
                         The local website behind the comment overlay; dev server declared in morpheus.json qa.web
  morpheus qa watch help  Register or manage Firestore QA delivery into an existing chat
  morpheus qa guide       The comment-QA instructions every agent follows
  morpheus cto guide [<topic>]  How an agent runs a delegated outcome under a written
                         mandate and budget; topics print its references (mandate, provenance)
                         and the skills under it (research-engineer, research-engineer/<reference>)
  morpheus product guide [<topic>]  Product leadership and design guidance; topics print the
                         CPO references and VP Design skill (vp-design, vp-design/<reference>)

Options
  --dir <path>   Product directory (default: hq/product)
  --base <ref>   Base ref for the PR diff (default: origin/main)
  --name <str>   Display name for brand init
  --prefix <str> Two-letter token prefix for brand init
  --project <id> Firebase project id for access and Auth commands
  --domain <url> Public app origin/hostname for Firebase Google sign-in
  --support-email <email> OAuth support email; successful setup records it in morpheus.json
                            (defaults to the recorded value, then active gcloud account)
  --brand <name> OAuth brand name (defaults to the project display name)
  --account <email> Google account to provision as; passed to gcloud explicitly
  --organization <id> GCP organisation that should own a newly created project
  --vercel-team <slug> Vercel team slug, for the Workload Identity issuer
  --no-provision Scaffold only; create nothing in GCP, Firebase or Vercel
  --no-waitlist  Skip email capture
  --no-hq        Skip /hq and Google sign-in
  --no-browser   Do not open browser-backed login or Firebase-console recovery
  --check        Verify indexes are current without writing; exits non-zero if stale
  --json         Print machine-readable output where the command supports it
  --offline      Declare the context-freshness offline exception (same as
                 MORPHEUS_OFFLINE=1), and skip the network checks in "init status",
                 "doctor" and "context refresh|check|status" that it would answer
  -h, --help     Show this message
`;
//# sourceMappingURL=help.js.map