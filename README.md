# ravendb-double-save-dirty-bug

Minimal repro: calling `saveChanges()` a second time on a session, with no changes, sends a PUT for the loaded document and moves its `@last-modified`.

## What the script does (`repro.js`)

1. Session 1: create `example-doc`.
2. Session 2: load it, print `@last-modified`.
3. Session 3: load it, call `saveChanges()` twice. Nothing is modified. Print last-modified (fresh read) after the first save.
4. Session 4: load it, print `@last-modified`, compare with the value from step 2.
5. Delete the document (also on failure).

Exit code `0` if the two times are identical, `1` if they differ (bug reproduced).

## Run

Needs a RavenDB server you can reach without auth (a local dev server is fine) and [Bun](https://bun.sh).

```sh
bun install
RAVEN_URL=http://127.0.0.1:8080 bun repro.js   # RAVEN_URL defaults to http://127.0.0.1:8080
```

It creates a database named `double-save-repro` if it does not exist. Plain objects only, no entity classes, no revisions needed.

## Expected

The document was not changed, so nothing should be written: `@last-modified` before and after is identical, exit code 0.

## Actual

`@last-modified` moves, exit code 1:

```
last modified (before):       2026-12-01T20:26:29.7726249Z
last modified (after 1 save): 2026-12-01T20:26:29.7726249Z
last modified (after 2 saves): 2026-12-01T20:26:29.8607040Z
BUG REPRODUCED: last-modified changed although nothing was modified.
```

Reproduced twice in a row. The first `saveChanges()` is a no-op (last-modified unchanged). The second one writes the document again (etag and change vector advance too; a document with revisions enabled did not get a new revision in an earlier, longer test, so the write is visible only in etag, change vector and last-modified).

## Versions

- Node client: `ravendb` 7.2.0 (pinned)
- Server: RavenDB 7.0.9 (`FullVersion` 7.0.9, commit fc3c3f6), local, unsecured
- Runtime: Bun 1.4.2

Not tested against a 7.2.x server.

## Suspected cause (client side)

In `EntityToJson.js` (around line 93), converting an entity runs `metadataInstance["Raven-Node-Type"] ??= ...` through the metadata proxy. The proxy's set trap marks the metadata as modified even when the value is `null`. The "metadata dirty" flag is read before that conversion, so the next `saveChanges()` in the same session treats the document as dirty and PUTs it. Stored documents end up with `Raven-Node-Type: null`.
