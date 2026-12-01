import { DocumentStore, CreateDatabaseOperation } from "ravendb";

const store = new DocumentStore(process.env.RAVEN_URL ?? "http://127.0.0.1:8080", "double-save-repro");
store.initialize();
await store.maintenance.server.send(new CreateDatabaseOperation({ databaseName: "double-save-repro" })).catch(() => {}); // ignore "already exists"

const lastModified = async () => {
  const session = store.openSession();
  const doc = await session.load("example-doc");
  return session.advanced.getMetadataFor(doc)["@last-modified"];
};

let exitCode = 0;
try {
  // session 1: create the document
  const session = store.openSession();
  await session.store({ name: "example" }, "example-doc");
  await session.saveChanges();

  // session 2: load, print last-modified
  const first = await lastModified();
  console.log("last modified (before):     ", first);

  // session 3: load, saveChanges twice, change nothing
  const session2 = store.openSession();
  await session2.load("example-doc");
  await session2.saveChanges();
  console.log("last modified (after 1 save):", await lastModified());
  await session2.saveChanges();

  // session 4: load, print last-modified, compare
  const second = await lastModified();
  console.log("last modified (after 2 saves):", second);

  if (first === second) {
    console.log("OK: last-modified is identical, nothing was re-saved.");
  } else {
    console.log("BUG REPRODUCED: last-modified changed although nothing was modified.");
    exitCode = 1;
  }
} finally {
  const session3 = store.openSession(); // delete the document
  session3.delete("example-doc");
  await session3.saveChanges();
  store.dispose();
}
process.exit(exitCode);
