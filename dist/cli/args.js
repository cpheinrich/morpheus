const stringOptions = {
    "--project": (flags, value) => { flags.project = value; },
    "--bucket": (flags, value) => { flags.bucket = value; },
    "--object-prefix": (flags, value) => { flags.objectPrefix = value; },
    "--catalog-dir": (flags, value) => { flags.catalogDir = value; },
    "--local-root": (flags, value) => { flags.localRoot = value; },
    "--gcloud": (flags, value) => { flags.gcloud = value; },
    "--domain": (flags, value) => { flags.domain = value; },
    "--support-email": (flags, value) => { flags.supportEmail = value; },
    "--brand": (flags, value) => { flags.brand = value; },
    "--staging-project": (flags, value) => { flags.stagingProject = value; },
    "--account": (flags, value) => { flags.account = value; },
    "--organization": (flags, value) => { flags.organization = value; },
    "--vercel-team": (flags, value) => { flags.vercelTeam = value; },
    "--name": (flags, value) => { flags.name = value; },
    "--prefix": (flags, value) => { flags.prefix = value; },
    "--kind": (flags, value) => { flags.kind = value; },
    "--source": (flags, value) => { flags.source = value; },
    "--css": (flags, value) => { flags.css = value; },
    "--ts": (flags, value) => { flags.ts = value; },
    "--swift": (flags, value) => { flags.swift = value; },
    "--owner": (flags, value) => { flags.owner = value; },
    "--handle": (flags, value) => { flags.handle = value; },
    "--priority": (flags, value) => { flags.priority = value; },
    "--goal": (flags, value) => { flags.goal = value; },
    "--slug": (flags, value) => { flags.slug = value; },
    "--needs": (flags, value) => { flags.needs = value; },
    "--session-id": (flags, value) => { flags.sessionId = value; },
    "--max-tokens": (flags, value) => { flags.maxTokens = value; },
    "--context": (flags, value) => { flags.context = value; },
    "--notes": (flags, value) => { flags.notes = value; },
    "--prior-review": (flags, value) => { flags.priorReview = value; },
    "--before-comment-id": (flags, value) => { flags.beforeCommentId = value; },
    "--comment-id": (flags, value) => { flags.commentId = value; },
    "--body-file": (flags, value) => { flags.bodyFile = value; },
    "--pr-body-file": (flags, value) => { flags.prBodyFile = value; },
    "--selection": (flags, value) => { flags.selection = value; },
    "--title": (flags, value) => { flags.title = value; },
    "--edition": (flags, value) => { flags.edition = value; },
    "--publisher": (flags, value) => { flags.publisher = value; },
    "--year": (flags, value) => { flags.year = value; },
    "--language": (flags, value) => { flags.language = value; },
    "--rules-path": (flags, value) => { flags.rulesPath = value; },
    "--out": (flags, value) => { flags.out = value; },
    "--since": (flags, value) => { flags.since = value; },
    "--repo": (flags, value) => { flags.repo = value; },
    "--timeout": (flags, value) => { flags.timeout = value; },
    "--run": (flags, value) => { flags.run = value; },
    "--attempt": (flags, value) => { flags.attempt = value ?? ""; },
    "--workflow": (flags, value) => { flags.workflow = value; },
    "--branch": (flags, value) => { flags.branch = value; },
    "--sha": (flags, value) => { flags.sha = value; },
};
const booleanOptions = {
    "--check": (flags) => { flags.check = true; },
    "--all": (flags) => { flags.all = true; },
    "--offline": (flags) => { flags.offline = true; },
    "--print": (flags) => { flags.print = true; },
    "--dry-run": (flags) => { flags.dryRun = true; },
    "--no-browser": (flags) => { flags.openBrowser = false; },
    "--no-provision": (flags) => { flags.provision = false; },
    "--no-waitlist": (flags) => { flags.waitlist = false; },
    "--no-hq": (flags) => { flags.hq = false; },
    "--json": (flags) => { flags.json = true; },
    "--worktree": (flags) => { flags.worktree = true; },
    "--nul": (flags) => { flags.nul = true; },
    "--full": (flags) => { flags.full = true; },
    "--ci": (flags) => { flags.ci = true; },
    "--dispatch": (flags) => { flags.dispatch = true; },
    "--required-only": (flags) => { flags.requiredOnly = true; },
};
/**
 * Every flag the global parser consumes before a subcommand sees its arguments. A subcommand that
 * lets a project declare its own flags (qa preview modes) must refuse these, or the flag is
 * silently swallowed and the command runs as if it were never given.
 */
export function globalFlags() {
    return new Set(["--help", "-h", ...Object.keys(stringOptions), ...Object.keys(booleanOptions), ...Object.keys(valueOptions)]);
}
/**
 * Flags whose value needs more than a plain assignment: a default kept when the value is missing,
 * a list, a validated number, or a value taken only when present. Each returns the index of the
 * last argument it consumed.
 */
const valueOptions = {
    "--dir": (flags, argv, i) => { flags.dir = argv[++i] ?? flags.dir; return i; },
    "--base": (flags, argv, i) => {
        const value = argv[++i];
        if (value !== undefined) {
            flags.base = value;
            flags.baseGiven = true;
        }
        return i;
    },
    "--issue": (flags, argv, i) => { flags.issue = argv[++i] ?? ""; return i; },
    "--ceiling": (flags, argv, i) => {
        const n = Number(argv[++i]);
        if (Number.isInteger(n) && n > 0)
            flags.ceiling = n;
        return i;
    },
    "--author": (flags, argv, i) => {
        const author = argv[++i];
        if (author)
            flags.authors.push(author);
        return i;
    },
    "--tag": (flags, argv, i) => { flags.tags.push(argv[++i] ?? ""); return i; },
    "--qa-batch": (flags, argv, i) => { (flags.qaBatches ??= []).push(argv[++i] ?? ""); return i; },
    "--isbn": (flags, argv, i) => { if (argv[i + 1])
        flags.isbns.push(argv[++i]); return i; },
};
export function parseArgs(argv) {
    const flags = {
        dir: "hq/product",
        base: "origin/main",
        baseGiven: false,
        worktree: false,
        nul: false,
        check: false,
        dryRun: false,
        all: false,
        offline: false,
        full: false,
        ci: false,
        requiredOnly: false,
        json: false,
        dispatch: false,
        print: false,
        openBrowser: true,
        provision: true,
        waitlist: true,
        hq: true,
        positional: [],
        authors: [],
        tags: [],
        isbns: [],
    };
    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        const stringOption = Object.hasOwn(stringOptions, arg) ? stringOptions[arg] : undefined;
        if (stringOption) {
            stringOption(flags, argv[++i]);
            continue;
        }
        const booleanOption = Object.hasOwn(booleanOptions, arg) ? booleanOptions[arg] : undefined;
        if (booleanOption) {
            booleanOption(flags);
            continue;
        }
        const valueOption = Object.hasOwn(valueOptions, arg) ? valueOptions[arg] : undefined;
        if (valueOption) {
            i = valueOption(flags, argv, i);
            continue;
        }
        flags.positional.push(arg);
    }
    return flags;
}
//# sourceMappingURL=args.js.map