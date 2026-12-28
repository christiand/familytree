import { roles, parentKinds, relativeLinks, relatedChoices } from "./types.mjs";
import { DatabaseSync } from "node:sqlite";
import { createHash, randomBytes } from "node:crypto";
import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  existsSync,
  renameSync,
  rmSync,
} from "node:fs";
import { createServer } from "node:http";
import { origin, port, enrollment } from "./provision.mjs";
import * as wa from "@simplewebauthn/server";
import { sample, id, types, facts } from "./seed.mjs";
import { parseGed, exportGed } from "./ged.mjs";
const hash = (x) => createHash("sha256").update(x).digest("hex"),
  secret = () => randomBytes(32).toString("base64url");
const adminSite = origin;
const [codeHash, deadline] = enrollment().split(".");
const expires = Number(deadline);
const fixture =
  process.env.NODE_ENV === "test" &&
  origin === "http://localhost:3456" &&
  process.env.FAMILY_TEST === "1";
function check(ok, message = "Invalid request", status = 400) {
  if (!ok) throw Object.assign(Error(message), { status });
}
function str(v, n = 200) {
  check(typeof v === "string" && v.trim() && v.length <= n);
  return v.trim();
}
const opt = (v, n) => (v ? str(v, n) : "");
async function get(key) {
  return { body: readFileSync("private/" + key) };
}
async function put(key, body) {
  const file = "private/" + key;
  writeFileSync(file + ".tmp", body, { mode: 0o600 });
  renameSync(file + ".tmp", file);
}
function nameHistory(x, previous = {}) {
  const names = x.formerSurnames ?? previous.formerSurnames ?? [];
  check(
    Array.isArray(names) && names.length <= 50,
    "Use up to 50 former surnames",
  );
  return {
    birthName: opt(x.birthName ?? previous.birthName),
    birthNative: opt(x.birthNative ?? previous.birthNative),
    formerSurnames: [...new Set(names.map((n) => str(n)))],
  };
}
const tables = ["people", "links", "claims", "media", "tags"];
async function data(path, body, headers, out, site) {
  const rpID = new URL(site).hostname;
  const challengeId = (token) =>
    hash("admin-v2|" + site + "|" + codeHash + "|" + token);
  const db = new DatabaseSync("private/family.sqlite");
  let enrolled = false;
  const all = (q, ...a) => db.prepare(q).all(...a),
    one = (q, ...a) => db.prepare(q).get(...a),
    run = (q, ...a) => db.prepare(q).run(...a);
  const insert = (t, row) => {
    if (t === "people")
      row = {
        ...row,
        formerSurnames: JSON.stringify(row.formerSurnames ?? []),
      };
    let cols = all("pragma table_info(" + t + ")").map((c) => c.name);
    run(
      "insert into " + t + " values (" + cols.map(() => "?") + ")",
      ...cols.map((k) => row[k] ?? null),
    );
  };
  const tree = () => {
    const data = Object.fromEntries(
      tables.map((t) => [t, all("select * from " + t)]),
    );
    for (const p of data.people)
      p.formerSurnames = JSON.parse(p.formerSurnames);
    return { version: 1, ...data };
  };
  function link(l) {
    check(
      types.includes(l.kind) && l.a !== l.b && person(l.a) && person(l.b),
      "Select two different people",
    );
    if (types.indexOf(l.kind) < 3)
      check(
        !one(
          "with recursive descendants(x) as (select ? union select b from links join descendants on a=x where kind in ('Parent','Adoptive parent','Stepparent')) select 1 from descendants where x=?",
          l.b,
          l.a,
        ),
        "That would create an ancestry loop.",
      );
    else
      check(
        !one(
          "select 1 from links where a=? and b=? and kind=?",
          l.b,
          l.a,
          l.kind,
        ),
        "Already linked",
      );
    insert("links", l);
  }
  const person = (k) => one("select * from people where id=?", k);
  function load(d) {
    check(
      d.version === 1 && d.people.length && d.people.some((p) => p.root),
      "Include at least one starting person",
    );
    for (let t of ["people", "links", "claims"])
      for (let row of d[t]) {
        check(/^[a-zA-Z0-9_-]{1,80}$/.test(str(row.id, 80)));
        if (t === "people") {
          str(row.name);
          Object.assign(row, nameHistory(row));
          check([0, 1].includes(row.root));
          for (let k of ["aliases", "native", "story"]) opt(row[k], 12000);
          check(!row.avatar || Number.isInteger(row.avatar));
        }
        if (t === "claims") {
          check(facts.includes(row.fact));
          str(row.value, 500);
        }
        if (t === "links") link(row);
        else insert(t, row);
      }
  }
  const now = Date.now(),
    sessionToken = headers.cookie?.match(/(?:^|; *)family=([^;]+)/)?.[1] || "",
    sid = hash(
      sessionToken.startsWith("admin.")
        ? site + "|" + sessionToken
        : sessionToken,
    );
  const cookie = (token, seconds) =>
    (out["set-cookie"] =
      "family=" +
      token +
      "; Path=/; SameSite=Strict; HttpOnly; Max-Age=" +
      seconds +
      (origin.startsWith("https") ? "; Secure" : ""));
  try {
    db.exec("PRAGMA foreign_keys=ON; BEGIN IMMEDIATE");
    const old = one("SELECT 1 FROM sqlite_master WHERE name='people'");
    if (!old) {
      db.exec(readFileSync("schema.sql", "utf8"));
      if (fixture) {
        load(sample());
        const token = secret();
        writeFileSync("private/token", token, { mode: 0o600 });
        run(
          "insert into invitations(id,label,hash) values('sample','Sample family',?)",
          hash(token),
        );
      }
    }
    if (
      old &&
      !one("SELECT 1 FROM pragma_table_info('people') WHERE name='birthName'")
    ) {
      db.exec(`ALTER TABLE people ADD COLUMN birthName TEXT DEFAULT '';
               ALTER TABLE people ADD COLUMN birthNative TEXT DEFAULT '';
               ALTER TABLE people ADD COLUMN formerSurnames TEXT DEFAULT '[]';`);
    }
    if (!one("SELECT 1 FROM pragma_table_info('passkeys') WHERE name='rp'")) {
      db.exec("ALTER TABLE passkeys ADD COLUMN rp TEXT");
      run("update passkeys set rp=?", new URL(origin).hostname);
    }
    if (
      !one("select 1 from pragma_table_info('invitations') where name='admin'")
    )
      db.exec(
        "alter table invitations add column admin INTEGER NOT NULL DEFAULT 0 CHECK(admin IN (0,1))",
      );
    if (
      !one(
        "select 1 from pragma_table_info('invitations') where name='startPerson'",
      )
    )
      db.exec(
        "alter table invitations add column startPerson TEXT REFERENCES people(id) ON DELETE SET NULL",
      );
    let session = one(
      "select s.*,i.admin as invitedAdmin,i.startPerson from sessions s left join invitations i on i.id=s.invitation where s.hash=? and expires>? and (s.invitation is null or i.revoked=0)",
      sid,
      now,
    );
    const owner =
      !!session &&
      !session.invitation &&
      sessionToken.startsWith("admin.") &&
      site === adminSite;
    // Resolve the current invitation on every request, including revocation.
    if (session && !session.invitation && !owner) session = null;
    const delegated = session?.invitedAdmin === 1 && !!session.invitation;
    if (delegated && site !== adminSite) session = null;
    const admin = owner || (delegated && site === adminSite);
    db.exec(
      "CREATE TABLE IF NOT EXISTS family_planes(anchor TEXT PRIMARY KEY REFERENCES people(id) ON DELETE CASCADE, first TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE, second TEXT REFERENCES people(id) ON DELETE CASCADE, name TEXT NOT NULL)",
    );
    db.exec(
      "CREATE TABLE IF NOT EXISTS used_enrollments(digest TEXT PRIMARY KEY)",
    );
    db.exec(`CREATE TABLE IF NOT EXISTS album(id TEXT PRIMARY KEY,digest TEXT UNIQUE,bytes INTEGER,parts TEXT,preview TEXT,thumb TEXT,charged INTEGER,ready INTEGER DEFAULT 0,title TEXT,mime TEXT,revision INTEGER DEFAULT 0,faces TEXT DEFAULT '[]',caption TEXT DEFAULT '',taken TEXT DEFAULT '',place TEXT DEFAULT '');
    CREATE TABLE IF NOT EXISTS portraits(person TEXT PRIMARY KEY REFERENCES people,photo TEXT REFERENCES album);
    CREATE TABLE IF NOT EXISTS photo_config(gigabytes INTEGER);
    INSERT INTO photo_config SELECT 10 WHERE NOT EXISTS(SELECT 1 FROM photo_config);`);
    // One-time migration. A later explicit opt-out must survive reloads.
    if (one("PRAGMA user_version").user_version === 0) {
      db.exec(`
        INSERT OR IGNORE INTO portraits(person, photo)
        SELECT p.id, min(a.id)
        FROM album a JOIN json_each(a.faces) f
        JOIN people p ON p.id=json_extract(f.value,'$.person')
        WHERE a.ready=1 AND NOT EXISTS (
          SELECT 1 FROM tags t JOIN media m ON m.id=t.media
          WHERE t.person=p.id AND m.portrait=1
        )
        GROUP BY p.id HAVING count(DISTINCT a.id)=1;
        PRAGMA user_version=1;
      `);
    }
    const rate = 1 / 1e9,
      chunkSize = 3000000,
      previewBudget = 2600000;
    const storage = () =>
      one(
        "select coalesce(sum(charged),0) used,coalesce(sum(ready),0) count,count(*)-coalesce(sum(ready),0) pending from album",
      );
    const budget = () => one("select gigabytes from photo_config").gigabytes;
    async function immutable(key, b) {
      if (existsSync("private/" + key)) return;
      try {
        await put(key, b);
      } catch (e) {
        if (e.status !== 409 || hash((await get(key)).body) !== hash(b))
          throw e;
      }
    }
    function available() {
      return (
        site === adminSite &&
        /^[a-f0-9]{64}$/.test(codeHash) &&
        expires > now &&
        !one("SELECT 1 FROM passkeys WHERE rp=?", rpID) &&
        !one("SELECT 1 FROM used_enrollments WHERE digest=?", codeHash)
      );
    }
    const audit = (event, detail = "") =>
      run(
        "insert into audit values(?,?,?,?)",
        now,
        session?.invitation || "Admin",
        event,
        detail,
      );
    function login(invitation, elevated = false) {
      const privileged = !invitation || elevated;
      const token = privileged ? "admin." + secret() : secret(),
        seconds = privileged ? 3600 : 2592000;
      run("delete from sessions where hash=? or expires<=?", sid, now);
      run(
        "insert into sessions values(?,?,?)",
        hash(privileged ? site + "|" + token : token),
        invitation,
        now + seconds * 1000,
      );
      cookie(token, seconds);
      return { ok: true };
    }
    async function route() {
      if (path === "setup-status") return { available: available() };
      if (["enroll", "options", "verify"].includes(path))
        check(
          site === adminSite,
          "Use the configured site for administrator access.",
          403,
        );
      if (path === "login") {
        let t = one(
          "select id,admin from invitations where hash=? and revoked=0",
          hash(str(body.token)),
        );
        check(t, "Invitation token invalid or revoked", 401);
        check(
          !t.admin || site === adminSite,
          "Use the main site for administrator access.",
          403,
        );
        run("update invitations set lastUsed=? where id=?", now, t.id);
        run("insert into audit values(?,?, 'Signed in','')", now, t.id);
        return login(t.id, t.admin === 1);
      }
      if (path === "options" || path === "enroll") {
        check(!("setup" in body), "Unsupported request", 403);
        const enroll = path === "enroll";
        const keys = all("select id from passkeys where rp=?", rpID);
        if (enroll) {
          check(
            available() && hash(str(body.token)) === codeHash,
            "Invalid code or setup unavailable.",
            403,
          );
        } else
          check(
            keys.length,
            "Administrator sign-in is unavailable on this domain.",
            403,
          );
        const options = enroll
          ? await wa.generateRegistrationOptions({
              rpID,
              rpName: "Our Family",
              userName: "Administrator",
              authenticatorSelection: {
                residentKey: "required",
                userVerification: "required",
              },
            })
          : await wa.generateAuthenticationOptions({
              rpID,
              userVerification: "required",
              allowCredentials: keys,
            });
        const nonce = secret();
        run("delete from challenges where expires<=?", now);
        run(
          "insert into challenges values(?,?,?,?)",
          challengeId(nonce),
          options.challenge,
          enroll ? 5 : 0,
          now + 120000,
        );
        return { options, nonce };
      }
      if (path === "verify") {
        let c = one(
          "select * from challenges where hash=? and expires>?",
          challengeId(str(body.nonce)),
          now,
        );
        check(c, "Passkey request expired");
        let opts = {
          response: body.response,
          expectedRPID: rpID,
          expectedOrigin: site,
          expectedChallenge: c.challenge,
          requireUserVerification: true,
        };
        try {
          if (c.setup) {
            check(c.setup === 5 && available());
            let r = await wa.verifyRegistrationResponse(opts);
            check(r.verified);
            let k = r.registrationInfo.credential;
            enrolled = true;
            run("INSERT INTO used_enrollments VALUES(?)", codeHash);
            run("DELETE FROM challenges WHERE setup<>0");
            run(
              "insert into passkeys(id,key,counter,rp) values(?,?,?,?)",
              k.id,
              Buffer.from(k.publicKey).toString("base64url"),
              k.counter,
              rpID,
            );
          } else {
            let k = one(
              "select * from passkeys where id=? and rp=?",
              body.response.id,
              rpID,
            );
            let r = await wa.verifyAuthenticationResponse({
              ...opts,
              credential: { ...k, publicKey: Buffer.from(k.key, "base64url") },
            });
            check(r.verified);
            run(
              "update passkeys set counter=? where id=?",
              r.authenticationInfo.newCounter,
              k.id,
            );
          }
        } catch {
          check(false, "Passkey verification failed", 403);
        }
        run("delete from challenges where hash=?", challengeId(body.nonce));
        audit("Passkey verified");
        return login(null);
      }
      check(session, "Sign in to continue", 401);
      if (path === "logout") {
        run("delete from sessions where hash=?", sid);
        cookie("", 0);
        return {};
      }
      if (path === "tree")
        return {
          ...tree(),
          planes: all("SELECT * FROM family_planes"),
          startPerson: session.startPerson || null,
          preferenceKey: hash("family-view:" + (session.invitation || "owner")),
          admin,
          ...(admin
            ? { storageWarning: storage().used * rate >= budget() * 0.8 }
            : {}),
          photos: all(
            "select id,title,mime,bytes,parts,revision,faces,caption,taken,place from album where ready=1 order by rowid desc",
          ).map((p) => ({
            ...p,
            parts: JSON.parse(p.parts).length,
            faces: JSON.parse(p.faces),
          })),
          portraits: all("select * from portraits"),
        };
      if (path === "history")
        return all(
          "select a.rowid as cursor,time,coalesce(i.label,'Administrator') actor,event,detail from audit a left join invitations i on i.id=a.actor where event like 'Photo %' and a.rowid<? order by a.rowid desc limit 30",
          Number(body?.cursor) || Number.MAX_SAFE_INTEGER,
        );
      if (path === "storage" || path === "budget") {
        check(admin, "Administrator access required", 403);
        if (path === "budget") {
          check(
            Number.isInteger(body.limit) &&
              body.limit >= 1 &&
              body.limit <= 1000,
          );
          run("update photo_config set gigabytes=?", body.limit);
          audit("Photo budget", JSON.stringify({ limit: body.limit }));
        }
        return { ...storage(), limit: budget() };
      }
      if (path === "reserve") {
        const { digest, bytes, hashes } = body;
        check(
          Number.isInteger(bytes) && bytes > 0 && bytes <= 50000000,
          "Use photos up to 50 MB",
        );
        check(
          Array.isArray(hashes) &&
            hashes.length === Math.ceil(bytes / chunkSize) &&
            [digest, ...hashes].every(
              (s) => typeof s === "string" && /^[a-f0-9]{64}$/.test(s),
            ),
        );
        let existing = one("select * from album where digest=?", digest);
        if (existing) {
          if (existing.ready) return { id: existing.id, duplicate: true };
          check(
            existing.bytes === bytes &&
              JSON.parse(existing.parts).every((p, i) => p.hash === hashes[i]),
          );
          return { id: existing.id };
        }
        check(
          (storage().used + bytes + previewBudget) * rate <= budget(),
          "Photo storage limit reached. Ask an administrator to raise it.",
          413,
        );
        const key = id();
        run(
          "insert into album(id,digest,bytes,parts,preview,thumb,charged) values(?,?,?,?,?,?,?)",
          key,
          digest,
          bytes,
          JSON.stringify(hashes.map((hash) => ({ key: id(), hash }))),
          id(),
          id(),
          bytes + previewBudget,
        );
        return { id: key };
      }
      if (
        path.startsWith("image/") ||
        ["piece", "finish", "editPhoto"].includes(path)
      ) {
        const [, key, which] = path.split("/");
        let m = one("select * from album where id=?", key || body?.id || "");
        check(m, "Photo unavailable", 404);
        const parts = JSON.parse(m.parts);
        if (key) {
          check(m.ready, "Photo unavailable", 404);
          if (which === "preview" || which === "thumb") {
            out["content-type"] = "image/jpeg";
            return (await get(m[which])).body;
          }
          check(/^\d+$/.test(which) && parts[which]);
          out["content-type"] = "application/octet-stream";
          out["content-disposition"] = "attachment";
          return (await get(parts[which].key)).body;
        }
        if (path === "piece") {
          let part = parts[body.index];
          check(!m.ready && Number.isInteger(body.index) && part);
          const buf = Buffer.from(str(body.data, 4100000), "base64");
          check(
            buf.length ===
              Math.min(chunkSize, m.bytes - body.index * chunkSize) &&
              hash(buf) === part.hash,
            "Upload interrupted",
          );
          await immutable(part.key, buf);
          return {};
        }
        if (path === "finish") {
          if (m.ready) return { duplicate: true };
          const buf = Buffer.alloc(m.bytes);
          for (let i = 0; i < parts.length; i += 4)
            await Promise.all(
              parts.slice(i, i + 4).map(async (p, j) => {
                const b = (await get(p.key)).body;
                check(hash(b) === p.hash);
                b.copy(buf, (i + j) * chunkSize);
              }),
            );
          check(hash(buf) === m.digest);
          const title = str(body.title);
          const sharp = (await import("sharp")).default;
          sharp.cache(false);
          sharp.concurrency(1);
          let preview, thumb, mime;
          try {
            const image = sharp(buf, { limitInputPixels: 80000000 });
            const meta = await image.metadata();
            if (
              !["jpeg", "png", "webp"].includes(meta.format) ||
              meta.pages > 1
            )
              throw Error();
            mime = "image/" + meta.format;
            preview = await image
              .rotate()
              .resize(1800, 1800, { fit: "inside", withoutEnlargement: true })
              .jpeg({ quality: 84 })
              .toBuffer();
            if (preview.length > 2200000)
              preview = await sharp(preview)
                .resize(1350, 1350, { fit: "inside" })
                .jpeg({ quality: 75 })
                .toBuffer();
            thumb = await sharp(preview)
              .resize(520, 520, { fit: "inside", withoutEnlargement: true })
              .jpeg({ quality: 78 })
              .toBuffer();
            if (preview.length + thumb.length > previewBudget) throw Error();
          } catch {
            check(false, "Use a valid JPEG, PNG or WebP under 80 megapixels");
          }
          await immutable(m.preview, preview);
          await immutable(m.thumb, thumb);
          run(
            "update album set ready=1,charged=?,title=?,mime=? where id=?",
            m.bytes + preview.length + thumb.length,
            title,
            mime,
            m.id,
          );
          audit("Photo uploaded", JSON.stringify({ id: m.id, title }));
          return {};
        }
        check(
          m.ready && m.revision === body.revision,
          "Another edit was saved. Reopen the photo.",
          409,
        );
        let { faces } = body;
        check(Array.isArray(faces) && faces.length <= 150);
        let found = new Set();
        const clean = faces.map(({ person: k, x, y, w, h, portrait }) => {
          check(
            [x, y, w, h].every(Number.isFinite) &&
              x >= 0 &&
              y >= 0 &&
              w > 0 &&
              h > 0 &&
              x + w <= 1.000001 &&
              y + h <= 1.000001,
          );
          if (k) {
            check(
              person(k) && !found.has(k),
              "Each person can be tagged once per photo",
            );
            found.add(k);
          }
          return { person: k || "", x, y, w, h };
        });
        const title = str(body.title),
          caption = opt(body.caption, 1500),
          taken = opt(body.taken, 80),
          place = opt(body.place);
        // A metadata-only edit can omit portrait flags. Retain existing choices.
        for (const f of faces) {
          if (!f.person || Object.hasOwn(f, "portrait")) continue;
          const choice = one(
            "select photo from portraits where person=?",
            f.person,
          );
          f.portrait = choice
            ? choice.photo === m.id
            : !one(
                `select 1 from album a, json_each(a.faces) f
             where a.ready=1 and json_extract(f.value,'$.person')=?
             union all select 1 from tags t join media m on m.id=t.media
             where t.person=? and m.portrait=1 limit 1`,
                f.person,
                f.person,
              );
        }
        for (const f of faces)
          if (f.person && f.portrait && Object.hasOwn(f, "expectedPortrait")) {
            const portrait =
              one("select photo from portraits where person=?", f.person)
                ?.photo || null;
            check(
              f.expectedPortrait === portrait,
              "The portrait changed. Refresh and try again.",
              409,
            );
          }
        const previous = all(
          "select person from portraits where photo=?",
          m.id,
        ).map((t) => t.person);
        run("delete from portraits where photo=?", m.id);
        for (let f of faces)
          if (f.person && f.portrait)
            run("insert or replace into portraits values(?,?)", f.person, m.id);
        run(
          "update album set revision=revision+1,title=?,caption=?,taken=?,place=?,faces=? where id=?",
          title,
          caption,
          taken,
          place,
          JSON.stringify(clean),
          m.id,
        );
        const labels = (items) =>
          items.filter((f) => f.person).map((f) => person(f.person).name);
        const names = labels(clean);
        audit(
          "Photo edited",
          JSON.stringify({
            id: m.id,
            title,
            people: names,
            portraits: labels(faces.filter((f) => f.portrait)),
            previousPortraits: previous.map((k) => person(k).name),
            previousPeople: labels(JSON.parse(m.faces)),
            changed: ["title", "caption", "taken", "place"]
              .filter((k) => m[k] !== { title, caption, taken, place }[k])
              .map(
                (k) =>
                  k +
                  " · " +
                  (m[k] || "—") +
                  " → " +
                  { title, caption, taken, place }[k],
              ),
            cropChanged: JSON.stringify(clean) !== m.faces,
            boxes: clean.length,
          }),
        );
        return {};
      }

      if (path.startsWith("file/")) {
        const key = path.slice(5);
        let media = one("select mime from media where id=?", key);
        if (!media && admin)
          media = one(
            "select json_extract(body,'$.mime') mime from proposals where state='Pending' and json_extract(body,'$.file')=?",
            key,
          );
        check(media && /^[a-f0-9-]{36}$/.test(key), "Missing file", 404);
        out["content-type"] = media.mime;
        if (media.mime === "application/pdf")
          out["content-disposition"] = 'attachment; filename="document.pdf"';
        return (await get(key)).body;
      }
      async function validate(x, stored) {
        if (x.type === "relative") {
          const role = str(x.role, 20),
            anchor = opt(x.anchor, 80),
            existing = opt(x.existing, 80);
          check(
            Object.hasOwn(roles, role) && roles[role].kinds.includes(x.kind),
            "Choose a relationship.",
          );
          check(
            role === "standalone"
              ? !anchor && !existing
              : anchor && person(anchor),
            "Choose a starting person.",
          );
          check(
            !existing || (existing !== anchor && person(existing)),
            "Choose a different person.",
          );
          const extras = x.extra ?? [];
          check(Array.isArray(extras) && extras.length <= 500);
          const allowed = relatedChoices(
            all("select a,b,kind from links"),
            anchor,
            role,
          );
          const seen = new Set([anchor, existing]);
          const extra = extras.map((e) => {
            const k = str(e.person, 80);
            check(
              !seen.has(k) && person(k) && parentKinds.includes(e.kind),
              "Check the selected relatives.",
            );
            check(
              role === "child" || allowed.some((o) => o.person === k),
              "Relationships changed. Reopen this form.",
            );
            seen.add(k);
            return { person: k, kind: e.kind };
          });
          check(
            role !== "child" || extra.length <= 1,
            "Choose one second parent.",
          );
          check(
            role !== "sibling" ||
              x.kind !== "Half-sibling" ||
              extra.length <= 1,
            "Choose at most one shared parent for a half-sibling.",
          );
          let profile = null;
          if (!existing) {
            const v = x.profile || {};
            const fields = await validate({
              ...v,
              type: "new",
              person: undefined,
              status: v.status || "Unknown",
            });
            profile = {
              ...fields,
              birthDate: opt(v.birthDate, 500),
              birthplace: opt(v.birthplace, 500),
              source: opt(v.source, 500),
            };
          }
          return {
            type: "relative",
            role,
            anchor,
            existing,
            profile,
            kind: x.kind,
            extra,
            detail: opt(x.detail),
          };
        }

        const personId = x.person;
        if (x.type !== "new") check(person(personId), "Unknown person");
        const base = { type: x.type, person: personId };
        if (["new", "profile"].includes(x.type)) {
          const previous = x.type === "profile" ? person(personId) : {};
          if (previous.formerSurnames)
            previous.formerSurnames = JSON.parse(previous.formerSurnames);
          check(["Living", "Deceased", "Unknown"].includes(x.status));
          return {
            ...base,
            name: str(x.name),
            ...nameHistory(x, previous),
            native: opt(x.native),
            aliases: opt(x.aliases, 500),
            story: opt(x.story, 12000),
            status: x.status,
            root: +!!x.root,
          };
        }
        if (x.type === "link") {
          check(person(x.b) && x.b !== personId && types.includes(x.kind));
          return { ...base, b: x.b, kind: x.kind, detail: opt(x.detail) };
        }
        if (x.type === "claim") {
          check(
            facts.includes(x.fact) &&
              ["Low", "Medium", "High"].includes(x.confidence),
          );
          return {
            ...base,
            fact: x.fact,
            value: str(x.value, 500),
            confidence: x.confidence,
            source: str(x.source, 500),
            preferred: !!x.preferred,
          };
        }
        if (x.type === "media") {
          let { file, mime } = stored || {};
          if (!stored) {
            let buf = Buffer.from(str(x.data, 4400000), "base64");
            mime =
              buf.subarray(0, 3).toString("hex") === "ffd8ff"
                ? "image/jpeg"
                : buf.subarray(0, 8).toString("hex") === "89504e470d0a1a0a"
                  ? "image/png"
                  : buf.subarray(0, 5).toString() === "%PDF-"
                    ? "application/pdf"
                    : null;
            check(
              mime && buf.length <= 3200000,
              "Use a JPEG, PNG or PDF under 3 MB",
            );
            file = id();
            await put(file, buf);
          }
          let tags = [...new Set([personId, ...(x.tags || [])])];
          check(tags.every((k) => person(k)));
          return {
            ...base,
            tags,
            file,
            mime,
            title: str(x.title),
            portrait: mime !== "application/pdf" && !!x.portrait,
          };
        }
        check(false);
      }
      function apply(x) {
        const k = x.person;
        switch (x.type) {
          case "relative": {
            const target = x.existing || id();
            if (!x.existing) {
              const p = x.profile;
              insert("people", {
                ...p,
                id: target,
                root: one("select 1 from people") ? p.root : 1,
              });
              for (const [fact, value] of [
                ["Birth date", p.birthDate],
                ["Birthplace", p.birthplace],
              ]) {
                if (value)
                  apply({
                    type: "claim",
                    person: target,
                    fact,
                    value,
                    source: p.source || "Source not recorded",
                    confidence: p.source ? "Medium" : "Low",
                    preferred: true,
                  });
              }
            }
            const additions = relativeLinks(x, target);
            let added = 0;
            for (const l of additions) {
              const { a, b, kind } = l;
              if (parentKinds.includes(kind)) {
                const prior = one(
                  "select kind from links where a=? and b=? and kind in ('Parent','Adoptive parent','Stepparent')",
                  a,
                  b,
                );
                if (prior) {
                  check(
                    prior.kind === kind,
                    "A different parent role already exists. Check the selected links.",
                  );
                  continue;
                }
              } else {
                const prior = one(
                  "select kind from links where ((a=? and b=?) or (a=? and b=?)) and kind=?",
                  a,
                  b,
                  b,
                  a,
                  kind,
                );
                if (prior) continue;
                if (roles.sibling.kinds.includes(kind))
                  check(
                    !one(
                      "select 1 from links where ((a=? and b=?) or (a=? and b=?)) and kind in ('Sibling','Half-sibling')",
                      a,
                      b,
                      b,
                      a,
                    ),
                    "A sibling relationship already exists.",
                  );
                check(
                  !one(
                    "with recursive family(a,b) as (select a,b from links where kind in ('Parent','Adoptive parent','Stepparent') union select family.a,l.b from family join links l on l.a=family.b where l.kind in ('Parent','Adoptive parent','Stepparent')) select 1 from family where (a=? and b=?) or (a=? and b=?)",
                    a,
                    b,
                    b,
                    a,
                  ),
                  "An ancestor cannot be a sibling or partner.",
                );
              }
              link({ ...l, id: id() });
              added++;
            }
            check(!x.existing || added, "These people are already linked.");
            return target;
          }
          case "new":
            insert("people", {
              ...x,
              id: id(),
              root: one("select 1 from people") ? x.root : 1,
            });
            break;
          case "profile":
            run(
              "update people set name=?,native=?,aliases=?,birthName=?,birthNative=?,formerSurnames=?,story=?,status=?,root=? where id=?",
              x.name,
              x.native,
              x.aliases,
              x.birthName,
              x.birthNative,
              JSON.stringify(x.formerSurnames),
              x.story,
              x.status,
              x.root,
              k,
            );
            check(
              one("select id from people where root=1"),
              "Keep at least one starting person",
            );
            break;
          case "link":
            link({ ...x, id: id(), a: k });
            break;
          case "claim": {
            let pref =
              x.preferred ||
              !one(
                "select 1 from claims where person=? and fact=? and preferred=1",
                k,
                x.fact,
              );
            if (pref)
              run(
                "update claims set preferred=0 where person=? and fact=?",
                k,
                x.fact,
              );
            insert("claims", { ...x, id: id(), preferred: +pref });
            break;
          }
          case "media":
            insert("media", { ...x, id: x.file, portrait: +x.portrait });
            for (let p of x.tags)
              run("insert into tags values(?,?)", x.file, p);
            break;
        }
      }
      if (path === "submit") {
        check(body.type !== "media", "Upload photographs through Gallery");
        let x = await validate(body);
        if (admin) {
          const personId = apply(x);
          audit("Published " + x.type, JSON.stringify({ ...x, personId }));
          return personId ? { personId } : {};
        }
        if (x.type === "relative") {
          // Exercise all link constraints before queuing. No provisional rows survive.
          db.exec("SAVEPOINT proposed_relative");
          apply(x);
          db.exec("ROLLBACK TO proposed_relative; RELEASE proposed_relative");
        }
        run(
          "insert into proposals(id,sender,body,created) values(?,?,?,?)",
          id(),
          session.invitation,
          JSON.stringify(x),
          now,
        );
        return {};
      }
      check(admin, "Administrator access required", 403);
      if (path === "plane") {
        const anchor = str(body.anchor, 80);
        check(person(anchor));
        if (body.reset === true)
          run("DELETE FROM family_planes WHERE anchor=?", anchor);
        else {
          const first = str(body.first, 80),
            second = opt(body.second, 80) || null;
          check(
            person(first) && (!second || (first !== second && person(second))),
            "Choose distinct founders",
          );
          run(
            "INSERT OR REPLACE INTO family_planes(anchor,first,second,name) VALUES(?,?,?,?)",
            anchor,
            first,
            second,
            opt(body.name, 80),
          );
        }
        audit(
          body.reset ? "Reset family plane" : "Edited family plane",
          anchor,
        );
        return {};
      }
      if (path === "admin")
        return {
          owner,
          tokens: all(
            "select id,label,lastUsed,revoked,admin from invitations",
          ),
          queue: all(
            "select p.*,i.label from proposals p join invitations i on p.sender=i.id where state='Pending'",
          ),
          audit: all("select * from audit order by time desc limit 100"),
        };
      if (path === "invite" || path === "revoke")
        check(
          owner,
          "Sign in with the owner passkey to manage invitations.",
          403,
        );
      if (path === "invite") {
        check(body.admin === undefined || typeof body.admin === "boolean");
        const token = secret(),
          elevated = body.admin === true;
        const start = opt(body.startPerson, 80) || null;
        check(!start || person(start), "Select an existing starting person.");
        run(
          "insert into invitations(id,label,hash,admin,startPerson) values(?,?,?,?,?)",
          id(),
          str(body.label),
          hash(token),
          Number(elevated),
          start,
        );
        audit(
          elevated ? "Issued admin invitation" : "Issued invitation",
          body.label,
        );
        return { token };
      }
      if (path === "revoke") {
        run("update invitations set revoked=1 where id=?", body.id);
        run("delete from sessions where invitation=?", body.id);
        audit("Revoked", body.id);
        return {};
      }
      if (path === "review") {
        let p = one(
          "select * from proposals where id=? and state='Pending'",
          body.id,
        );
        check(p, "Already reviewed");
        let x = JSON.parse(p.body);
        if (body.approve) {
          check(body.change.type === x.type);
          apply(await validate(body.change, x));
        }
        run(
          "update proposals set state=? where id=?",
          body.approve ? "Approved" : "Rejected",
          p.id,
        );
        audit(
          body.approve ? "Approved" : "Rejected",
          p.id + " " + JSON.stringify(body.change || {}),
        );
        return {};
      }
      if (path === "removeClaim") {
        const c = one("select * from claims where id=?", str(body.id, 80));
        const stale = "This fact changed. Refresh the profile and try again.";
        check(
          c &&
            c.person === body.person &&
            c.fact === body.fact &&
            c.value === body.value &&
            c.source === body.source &&
            c.preferred === body.preferred,
          stale,
          409,
        );
        const next = c.preferred
          ? one(
              "select id from claims where person=? and fact=? and id<>? order by rowid limit 1",
              c.person,
              c.fact,
              c.id,
            )
          : null;
        check((next?.id ?? null) === body.replacement, stale, 409);
        run("delete from claims where id=?", c.id);
        if (next) run("update claims set preferred=1 where id=?", next.id);
        audit(
          "Removed claim",
          JSON.stringify({
            id: c.id,
            person: c.person,
            fact: c.fact,
            replacement: next?.id,
          }),
        );
        return {};
      }
      if (path === "prefer") {
        let c = one("select * from claims where id=?", body.id);
        check(c);
        run(
          "update claims set preferred=0 where person=? and fact=?",
          c.person,
          c.fact,
        );
        run("update claims set preferred=1 where id=?", c.id);
        audit("Preferred claim", c.id);
        return {};
      }
      if (path === "unlink") {
        run("delete from links where id=?", body.id);
        audit("Removed relationship", body.id);
        return {};
      }
      if (path === "ged") return { ged: exportGed(tree()) };
      if (path === "import") {
        let d = body.text.trimStart().startsWith("{")
          ? JSON.parse(body.text)
          : parseGed(body.text);
        if (body.replace) {
          check(
            !one("select 1 from proposals where state='Pending'") &&
              !one("select 1 from media") &&
              !one("select 1 from album where ready=1"),
            "Resolve pending submissions first. Replacement disabled after media uploads.",
          );
          db.exec("delete from links;delete from claims;delete from people");
        }
        load(d);
        audit("Imported", String(d.people.length));
        return {};
      }
      check(false, "Unknown endpoint", 404);
    }
    const result = await route();
    db.exec("COMMIT");
    if (enrolled) rmSync("private/admin-link.txt", { force: true });
    return result;
  } finally {
    db.close();
  }
}
const limits = new Map();
let tail = Promise.resolve();
async function serve(path, method, headers, raw, ip, site = origin) {
  let out = {
    "cache-control": "no-store",
    "content-security-policy":
      "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'; img-src 'self' blob:",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    "content-type": "application/json",
  };
  try {
    if (!path.startsWith("/api/")) {
      const setupPage = ["/admin-setup", "/admin-setup/"].includes(path);
      if (setupPage) {
        check(site === adminSite, "Not found", 404);
        out["x-robots-tag"] = "noindex, nofollow";
      }
      let name =
        setupPage || ["/", "/demo", "/demo/"].includes(path)
          ? "index.html"
          : path.slice(1);
      let mime = {
        bin: "application/octet-stream",
        json: "application/json",
        txt: "text/plain",
        html: "text/html; charset=utf-8",
        js: "text/javascript",
        css: "text/css",
        svg: "image/svg+xml",
        woff2: "font/woff2",
      }[name.split(".").pop()];
      check(
        mime &&
          /^(licenses\/)?[\w-]+\.\w+$/.test(name) &&
          existsSync("public/" + name),
        "Not found",
        404,
      );
      out["content-type"] = mime;
      return [200, out, readFileSync("public/" + name)];
    }
    const action = path.slice(5);
    let body;
    if (method === "POST") {
      check(
        headers.origin === site &&
          headers["content-type"] === "application/json",
        "Origin denied",
        403,
      );
      check(raw.length < 4500000, "File too large");
      if (["login", "options", "verify", "enroll"].includes(action)) {
        let key = ip + Math.floor(Date.now() / 60000);
        if (limits.size > 5000) limits.clear();
        limits.set(key, (limits.get(key) || 0) + 1);
        check(limits.get(key) <= 18, "Try again in a minute", 429);
      }
      body = JSON.parse(raw);
      check(body && typeof body === "object");
    } else
      check(
        method === "GET" &&
          (["tree", "admin", "ged", "setup-status"].includes(action) ||
            action.startsWith("image/") ||
            action.startsWith("file/")),
      );
    const job = tail.then(() => data(action, body, headers, out, site));
    tail = job.catch(() => {});
    let value = await job;
    return [
      200,
      out,
      Buffer.isBuffer(value) ? value : Buffer.from(JSON.stringify(value)),
    ];
  } catch (e) {
    delete out["set-cookie"];
    out["content-type"] = "application/json";
    if (!e.status) console.error(e.name, e.code);
    return [
      e.status || 400,
      out,
      Buffer.from(
        JSON.stringify({
          error: e.status
            ? e.message
            : "Could not process this request. Check the data and try again.",
        }),
      ),
    ];
  }
}
await data("setup-status", undefined, {}, {}, origin);
createServer(async (req, res) => {
  let chunks = [],
    size = 0;
  for await (const c of req) {
    if ((size += c.length) > 4600000) {
      res.writeHead(413);
      res.end();
      return;
    }
    chunks.push(c);
  }
  let [status, h, b] = await serve(
    req.url.split("?")[0],
    req.method,
    req.headers,
    Buffer.concat(chunks),
    process.env.TRUST_CADDY === "1"
      ? req.headers["x-real-ip"] || req.socket.remoteAddress
      : req.socket.remoteAddress,
  );
  res.writeHead(status, h);
  res.end(b);
}).listen(port, process.env.HOST || "127.0.0.1", () => console.log(origin));
