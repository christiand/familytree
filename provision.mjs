import { randomBytes, createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  renameSync,
} from "node:fs";
import { DatabaseSync } from "node:sqlite";
process.umask(0o077);
export const port = Number(process.env.PORT || 3000);
export const origin = process.env.ORIGIN || "http://localhost:" + port;
const site = new URL(origin);
if (
  site.origin !== origin ||
  !(
    site.protocol === "https:" ||
    (site.protocol === "http:" && site.hostname === "localhost")
  )
)
  throw Error(
    "Use an HTTPS origin without a path or trailing slash, or http://localhost:3000",
  );
mkdirSync("private", { recursive: true, mode: 0o700 });
const link = "private/admin-link.txt";
const file = "private/family.sqlite";
export function enrollment(renew = false) {
  if (existsSync(file)) {
    const db = new DatabaseSync(file, { readOnly: true });
    try {
      if (
        db.prepare("SELECT 1 FROM sqlite_master WHERE name='passkeys'").get() &&
        db.prepare("SELECT 1 FROM passkeys").get()
      ) {
        if (renew) throw Error("Administrator already enrolled");
        return "";
      }
    } finally {
      db.close();
    }
  }
  if (!existsSync(link) || renew) {
    const url =
      origin + "/admin-setup#enroll=" + randomBytes(24).toString("base64url");
    writeFileSync(link + ".tmp", url + "\n", { mode: 0o600 });
    renameSync(link + ".tmp", link);
  }
  const url = new URL(readFileSync(link, "utf8").trim());
  if (url.origin !== origin)
    throw Error(
      "Origin changed. Renew the setup link for the intended hostname.",
    );
  const token = url.hash.match(/^#enroll=([\w-]{32})$/)?.[1];
  if (!token) throw Error("Invalid setup file");
  return (
    createHash("sha256").update(token).digest("hex") +
    "." +
    (Math.floor(statSync(link).mtimeMs) + 7 * 86400000)
  );
}
import { statSync } from "node:fs";
if (import.meta.main) {
  enrollment(process.argv.includes("--renew"));
  console.log("Check private/admin-link.txt for pending first enrollment.");
}
