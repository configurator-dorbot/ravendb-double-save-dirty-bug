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
  const s1 = store.openSession();
  await s1.store({ name: "example" }, "example-doc");
  await s1.saveChanges();

  // session 2: load, print last-modified
  const first = await lastModified();
  console.log("last modified (before):", first);

  // session 3: load, saveChanges twice, change nothing
  const s3 = store.openSession();
  await s3.load("example-doc");
  await s3.saveChanges();
  await s3.saveChanges();

  // session 4: load, print last-modified, compare
  const second = await lastModified();
  console.log("last modified (after): ", second);

  if (first === second) {
    console.log("OK: last-modified is identical, nothing was re-saved.");
  } else {
    console.log("BUG REPRODUCED: last-modified changed although nothing was modified.");
    exitCode = 1;
  }
} finally {
  const s = store.openSession(); // delete the document
  s.delete("example-doc");
  await s.saveChanges();
  store.dispose();
}
process.exit(exitCode);
