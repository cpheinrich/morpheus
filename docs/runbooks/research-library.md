# Private research library

This runbook adds an uploadable, authenticated book library to an existing Morpheus `/hq`.
Babel is the independent acquisition/conversion tool; it must finish a canonical directory with
`docling/source.json` before Morpheus publishes it.

## Initialize

```sh
morpheus research-library init \
  --project <firebase-project-id> \
  --bucket <firebase-default-bucket>
```

Initialization merges `researchLibrary` into `morpheus.json`, creates
`hq/research/library/catalog/`, and ignores `local/research-library/`. It does not inspect or
write anything inside that local directory, so a partially converted or hand-curated book is
preserved.

## Project-owned storage boundary

The project's Firebase Storage rules must allow HQ roles to read the immutable prefix and deny
browser writes:

```text
match /research-library/books/{slug}/{artifact} {
  allow read: if canAccessHq();
  allow write: if false;
}
```

Keep the project's existing `canAccessHq()` helper and default deny. Configure the default bucket
with uniform bucket-level access, public-access prevention, seven-day soft delete, versioning off,
and a GET-only CORS origin list containing the production HQ origin and localhost. Operators who
publish need a prefix-scoped `roles/storage.objectAdmin` binding; read-only CI needs
`roles/storage.objectViewer`. The project owns those principals because accounts and repository
names are not reusable configuration.

## Catalog and publish

Publish a completed Babel directory by its one directory name under the configured local root.
The command creates the `research-library-book-2` catalog manifest only after both immutable
remote objects verify; it never writes within the source directory.

```sh
morpheus research-library publish <source-directory> \
  --slug <slug> --title "<title>" --author "<author>"
morpheus research-library push <slug>       # omit slug for the complete catalog
morpheus research-library verify --remote
morpheus research-library pull <slug>
```

Push is idempotent and uploads with generation-match zero. Pull leaves a matching local directory
alone and refuses a divergent one unless `--replace` is explicitly supplied. Neither command
deletes a remote object.

## Web surface

Import shared types and parsing from `morpheus-kit/research-library`, filesystem catalog loading
from `morpheus-kit/research-library/server`, and browser verification from
`morpheus-kit/research-library/client`. The explicit split prevents a client component from
pulling `node:fs` into its bundle. The project supplies its repository root and bucket contract on
the server, and a Firebase-authenticated `getBlob` callback in the browser.

For the publisher's self-contained HTML, verify the bytes before preparing the document.
Use `srcdoc` so chapter links stay inside the book. Keep the empty sandbox and referrer
policy on the iframe in the host.

```ts
import { prepareBookReaderHtml, verifiedResearchLibraryBlob } from "morpheus-kit/research-library/client";

const blob = await verifiedResearchLibraryBlob(reader, load);
frame.setAttribute("sandbox", "");
frame.referrerPolicy = "no-referrer";
frame.srcdoc = prepareBookReaderHtml(await blob.text());
```

In React use `srcDoc`, `sandbox=""` and `referrerPolicy="no-referrer"`. The helper replaces
inherited base URLs and targets and appends scrolling styles. It preserves the publisher's
content security policy. It does not sanitize arbitrary HTML. Never put the book into
the parent page's DOM or enable scripts or same-origin access.

Run `pnpm exec playwright test tests/browser/research-library.spec.ts --workers=1`
to check navigation and sandbox isolation in Chromium and WebKit.
