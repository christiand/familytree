// Offline recovery, with the server stopped and write traffic disabled.
import { DatabaseSync } from "node:sqlite";
import { existsSync } from "node:fs";
const path = process.argv[2];
if (!path || !existsSync(path))
  throw Error("Specify a local copy of family.sqlite");
const db = new DatabaseSync(path);
db.exec(
  "BEGIN IMMEDIATE; DELETE FROM sessions; DELETE FROM challenges; DELETE FROM passkeys; INSERT INTO audit VALUES(unixepoch()*1000,'Owner','Reset passkeys','Offline recovery'); COMMIT",
);
db.close();
