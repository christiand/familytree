import { DatabaseSync } from "node:sqlite";
import { chromium } from "playwright-core";
import { readFileSync, mkdtempSync, cpSync, symlinkSync } from "node:fs";
import { spawn, execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { sample } from "./seed.mjs";
import { parseGed, exportGed } from "./ged.mjs";
const restored = parseGed(exportGed(sample())).people;
assert.equal(restored.length, 24);
assert.equal(restored[1].birthNative, "Елена Наумова");
assert.equal(restored[2].birthName, restored[2].name);
assert.deepEqual(restored[3].formerSurnames, ["Markovska", "Trajkovska"]);
const cwd = mkdtempSync("/tmp/family-test-");
for (let path of ["schema.sql", "public"])
  symlinkSync(process.cwd() + "/" + path, cwd + "/" + path);
const port = 3456,
  base = "http://localhost:" + port;
let server = spawn(process.execPath, [process.cwd() + "/server.mjs"], {
  cwd,
  env: {
    ...process.env,
    PORT: port,
    NODE_ENV: "test",
    FAMILY_TEST: "1",
    ORIGIN: base,
    HOST: "127.0.0.1",
  },
  stdio: ["ignore", "pipe", "inherit"],
});
await new Promise((r) => server.stdout.once("data", r));
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  let p = await browser.newPage({ viewport: { width: 390, height: 844 } });
  p.setDefaultTimeout(4000);
  p.on("pageerror", console.error);
  let client = await p.context().newCDPSession(p);
  await client.send("WebAuthn.enable");
  await client.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  const click = (a) =>
    p
      .locator('[data-action="' + a + '"]')
      .first()
      .click();
  const shot = async (name) => {
    await p.waitForTimeout(250);
    await p.screenshot({ path: cwd + "/" + name + ".png", fullPage: true });
    assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
  };
  const token = (k) => readFileSync(cwd + "/private/" + k, "utf8");
  await p.goto(base);
  await p.waitForSelector("#login");
  await shot("gate");
  const requests = [];
  p.on("request", (r) => {
    if (new URL(r.url()).pathname.startsWith("/api/")) requests.push(r.url());
  });
  await p.click('a[href="/demo"]');
  await p.waitForSelector(".demo-label");
  await shot("demo");
  assert.match(await p.locator(".coparent").first().innerText(), /née Naumova/);
  for (const q of [
    "Naumova",
    "НАУМОВА",
    "Marija Markovska",
    "Trajkovska",
    "Илиевска",
  ]) {
    await p.fill("[type=search]", q);
    assert.equal(await p.locator(".person").count(), 1);
  }
  await click("profile");
  assert.match(await p.locator(".bio").innerText(), /Markovska, Trajkovska/);
  await shot("names");
  await p.keyboard.press("Escape");
  await p.fill("[type=search]", "Stefan Petrov");
  await click("profile");
  assert.equal(
    await p
      .locator('[data-action="edit"],[data-action="add"],[data-action="menu"]')
      .count(),
    0,
  );
  await p.click("dialog .ancestors");
  assert.equal(await p.locator(".person").count(), 3);
  await p.reload();
  await p.waitForSelector(".row");
  assert.deepEqual(requests, []);
  await p.click(".exit-demo");
  await p.waitForSelector("#login");
  assert.equal((await p.request.get(base + "/api/tree")).status(), 401);
  await p.fill("[name=token]", token("token"));
  await p.click("#login .primary");
  await p.waitForSelector(".row");
  await shot("tree");
  // Simulate a snapshot created before birth names were introduced.
  const legacy = new DatabaseSync(cwd + "/private/family.sqlite");
  legacy.exec(
    "ALTER TABLE invitations DROP COLUMN admin; ALTER TABLE people DROP COLUMN birthName; ALTER TABLE people DROP COLUMN birthNative; ALTER TABLE people DROP COLUMN formerSurnames; UPDATE people SET aliases='Elena Naumova' WHERE id='2'",
  );
  legacy.close();
  await p.reload();
  await p.fill("[type=search]", "Naumova");
  await click("profile");
  await click("edit");
  await p.click("[data-id=profile]");
  assert.equal(await p.inputValue("[name=aliases]"), "Elena Naumova");
  assert.equal(await p.inputValue("[name=birthName]"), "");
  await p.keyboard.press("Escape");
  await p.fill("[type=search]", "");
  const group = (id) =>
    p.locator(
      '.family-group:has(> .coparent[data-id="' +
        id +
        '"]) > .children > .branch > .row .person',
    );
  const ids = async (id) =>
    group(id).evaluateAll((nodes) => nodes.map((n) => n.dataset.id));
  assert.deepEqual(await ids(2), ["3", "5"]);
  await p.click('.toggle[data-id="3"]');
  assert.deepEqual(await ids(4), ["7", "8"]);
  assert.deepEqual(await ids(21), ["22"]);
  await shot("couples");
  await p.click('.coparent[data-id="4"]');
  assert.deepEqual(await ids(3), ["7", "8"]);
  await group(3).first().click();
  assert.equal(await p.locator(".bio h2").innerText(), "Stefan Petrov");
  await p.click("dialog .ancestors");
  const visible = () =>
    p
      .locator("#results .person")
      .evaluateAll((nodes) => nodes.map((n) => n.dataset.id));
  assert.deepEqual(await visible(), ["7", "3", "4"]);
  await p.click('.toggle[data-id="3"]');
  assert.deepEqual(await visible(), ["7", "3", "1", "2", "4"]);
  await shot("ancestors");
  await p.click('.person[data-id="7"]');
  await p.click("dialog .descendants");
  assert.equal(await p.locator(".solo").count(), 1);
  assert.match(await p.locator(".role").innerText(), /Adoptive parent/);
  await p.click(".back");
  await p.click('.coparent[data-id="2"]');
  assert.deepEqual(await ids(1), ["3", "5"]);
  await p.click('.toggle[data-id="5"]');
  assert.match(await p.locator(".role").innerText(), /Stepparent/);
  await p.click(".back");
  await p.setViewportSize({ width: 1220, height: 880 });
  await shot("wide");
  await p.fill("[type=search]", "Александар");
  assert.equal(await p.locator(".person").count(), 1);
  await click("profile");
  await click("edit");
  await p.click("[data-id=claim]");
  await p.fill("[name=value]", "1933");
  await p.fill("[name=source]", "A book");
  await p.click("#change .primary");
  await p.waitForSelector("dialog", { state: "hidden" });
  await click("menu");
  await click("logout");
  await p.waitForSelector("#login");
  assert.equal(await p.locator("[data-action=setup]").count(), 0);
  const authPost = (action, data) =>
    p.request.post(base + "/api/" + action, {
      headers: { Origin: base },
      data,
    });
  assert.equal(
    (await authPost("options", { setup: "old-code" })).status(),
    403,
  );
  assert.equal((await authPost("enroll", { token: "invalid" })).status(), 403);
  assert.equal((await authPost("transfer", {})).status(), 401);
  const fragment = new URL(token("admin-link.txt").trim()).hash;
  const setupCode = fragment.split("=")[1];
  await p.goto(base + "/admin-setup");
  await p.getByText(/Open your private setup link/).waitFor();
  assert.equal(await p.locator("form").count(), 0);
  await p.goto(base + "/admin-setup" + fragment);
  await p.waitForSelector("#registration");
  assert.equal(p.url(), base + "/admin-setup");
  assert.equal(await p.locator("input").count(), 0);
  assert.match(await p.locator(".warning").innerText(), /cannot retrieve/);
  await shot("button");
  assert.equal((await authPost("enroll", { token: setupCode })).status(), 200);
  await p.click("#registration .primary");
  await p.waitForSelector(".row");
  await click("menu");
  await click("admin");
  await click("review");
  await p.click("#change .primary");
  await p.waitForSelector("#invite");
  await click("close");
  await click("menu");
  await click("logout");
  await p.waitForSelector("#login");
  await click("pass");

  await p.waitForSelector(".row");
  assert.equal((await authPost("enroll", { token: setupCode })).status(), 403);
  const closed = await browser.newPage();
  await closed.goto(base + "/admin-setup");
  await closed.getByText("Administrator setup is closed.").waitFor();
  assert.equal(await closed.locator("#registration").count(), 0);
  await closed.close();
  const member = await browser.newContext();
  let post = (ctx, path, data) =>
    ctx.request.post(base + "/api/" + path, {
      data,
      headers: { Origin: base },
    });
  assert.equal((await member.request.get(base + "/api/tree")).status(), 401);
  assert.ok((await post(member, "login", { token: token("token") })).ok());
  assert.equal((await post(member, "invite", { label: "no" })).status(), 403);
  assert.equal(
    (await (await member.request.get(base + "/api/tree")).json()).claims.at(-1)
      .value,
    "1933",
  );
  assert.equal((await post(member, "removeClaim", { id: "1" })).status(), 403);
  assert.ok((await post(p.context(), "revoke", { id: "sample" })).ok());
  assert.equal((await member.request.get(base + "/api/tree")).status(), 401);
  const a = p.context();
  assert.equal(
    (
      await post(a, "submit", {
        type: "link",
        person: "9",
        b: "1",
        kind: "Parent",
      })
    ).status(),
    400,
  );
  const tree = async () =>
    await (await a.request.get(base + "/api/tree")).json();
  // Issue an admin invitation in the UI, then verify server-side authority.
  await click("menu");
  await click("admin");
  const flag = p.locator("#invite [name=admin]");
  await flag.waitFor();
  assert.equal(await flag.isChecked(), false);
  await p.fill("#invite [name=label]", "Editor");
  await flag.check();
  p.once("dialog", (dialog) => dialog.accept());
  await p.click("#invite button");
  const editorToken = await p.locator("dialog textarea[readonly]").inputValue();
  await click("close");
  const editor = await browser.newContext();
  const editorPage = await editor.newPage();
  await editorPage.goto(base);
  await editorPage.fill("[name=token]", editorToken);
  await editorPage.click("#login .primary");
  await editorPage.waitForSelector(".row");
  assert.equal(
    (await (await editor.request.get(base + "/api/tree")).json()).admin,
    true,
  );
  await editorPage.click("[data-action=menu]");
  await editorPage.click("[data-action=admin]");
  await editorPage.waitForSelector("#import");
  assert.equal(await editorPage.locator("#invite").count(), 0);
  const details = async () => (await a.request.get(base + "/api/admin")).json();
  const invited = (await details()).tokens.find((t) => t.label === "Editor");
  assert.equal(invited.admin, 1);
  assert.equal(
    (await post(editor, "invite", { label: "other", admin: true })).status(),
    403,
  );
  assert.equal(
    (await post(editor, "revoke", { id: invited.id })).status(),
    403,
  );
  const target = (await tree()).people.find((person) => person.id === "1");
  assert.ok(
    (
      await post(editor, "submit", {
        ...target,
        type: "profile",
        person: target.id,
        story: "Edited directly",
      })
    ).ok(),
  );
  assert.equal(
    (await tree()).people.find((person) => person.id === target.id).story,
    "Edited directly",
  );
  assert.equal((await details()).queue.length, 0);
  assert(
    (await details()).audit.some(
      (r) => r.actor === invited.id && r.event === "Published profile",
    ),
  );
  await editorPage.setViewportSize({ width: 390, height: 844 });
  await editorPage.click("dialog [data-action=close]");
  await editorPage.click('.person[data-id="1"]');
  const dates = editorPage.locator('details[data-fact="Birth date"]');
  await dates.locator("summary").click();
  const remove = dates.locator(".remove-claim");
  const count = await remove.count();
  assert(count >= 3);
  editorPage.once("dialog", (prompt) => prompt.dismiss());
  await remove.first().click();
  assert.equal(await remove.count(), count);
  const currentDates = (await tree()).claims.filter(
    (c) => c.person === "1" && c.fact === "Birth date",
  );
  const chosen = currentDates.find((c) => c.preferred);
  const fallback = currentDates.find((c) => !c.preferred);
  assert.equal(
    (
      await post(editor, "removeClaim", { ...chosen, replacement: null })
    ).status(),
    409,
  );
  editorPage.once("dialog", async (prompt) => {
    assert(prompt.message().includes(fallback.value));
    await prompt.accept();
  });
  await dates.locator('.remove-claim[data-id="' + chosen.id + '"]').click();
  await dates
    .locator(".fact-row")
    .nth(count - 1)
    .waitFor({ state: "detached" });
  assert.equal(
    await dates.locator("summary strong").innerText(),
    fallback.value,
  );
  assert.equal(await dates.getAttribute("open"), "");
  editorPage.once("dialog", (prompt) => prompt.accept());
  await dates
    .locator(".fact-row")
    .filter({ has: editorPage.locator("[data-action=prefer]") })
    .first()
    .locator(".remove-claim")
    .click();
  await dates
    .locator(".fact-row")
    .nth(count - 2)
    .waitFor({ state: "detached" });
  assert.equal(
    await dates.locator("summary strong").innerText(),
    fallback.value,
  );
  const job = editorPage.locator('details[data-fact="Occupation"]');
  await job.locator("summary").click();
  editorPage.once("dialog", (prompt) => prompt.accept());
  await job.locator(".remove-claim").click();
  await job.waitFor({ state: "detached" });
  assert(
    !(await tree()).claims.some(
      (c) => c.person === "1" && c.fact === "Occupation",
    ),
  );
  assert(
    (await details()).audit.some(
      (r) => r.actor === invited.id && r.event === "Removed claim",
    ),
  );
  assert.ok((await post(a, "revoke", { id: invited.id })).ok());
  assert.equal((await editor.request.get(base + "/api/tree")).status(), 401);
  assert.equal(
    (await post(editor, "login", { token: editorToken })).status(),
    401,
  );
  await editor.close();
  // Add a second pair of grandparents in the isolated test database only.
  for (const person of ["11", "12"]) {
    assert.ok(
      (
        await post(a, "submit", {
          type: "link",
          person,
          b: "4",
          kind: "Parent",
        })
      ).ok(),
    );
  }
  await p.reload();
  await p.fill("[type=search]", "Stefan Petrov");
  await click("profile");
  await p.click("dialog .ancestors");
  for (const id of [3, 4]) await p.click('.toggle[data-id="' + id + '"]');
  assert.deepEqual(await visible(), ["7", "3", "1", "2", "4", "11", "12"]);
  await p.click('.toggle[data-id="3"]');
  assert.deepEqual(await visible(), ["7", "3", "4", "11", "12"]);
  await p.click("#expand");
  assert.deepEqual(await visible(), ["7"]);
  await p.click("#expand");
  assert.ok((await visible()).includes("18"));
  await p.click(".back");
  assert.deepEqual(await ids(2), ["3", "5"]);
  await p.fill("[type=search]", "Elena Naumova");
  await click("profile");
  await click("edit");
  await p.click("[data-id=profile]");
  await p.fill("[name=birthName]", "Elena Naumova");
  await p.fill("[name=birthNative]", "Елена Наумова");
  await p.fill("[name=formerSurnames]", "Smith, Jones");
  await p.click("#change .primary");
  await p.waitForSelector("dialog", { state: "hidden" });
  let records = await tree();
  const elena = records.people.find((x) => x.id === "2");
  assert.deepEqual(elena.formerSurnames, ["Smith", "Jones"]);
  assert.equal(elena.birthNative, "Елена Наумова");
  assert.ok(
    (
      await post(a, "import", { text: JSON.stringify(records), replace: true })
    ).ok(),
  );
  assert.deepEqual(
    (await tree()).people.find((x) => x.id === "2"),
    elena,
  );
  await p.setViewportSize({ width: 390, height: 844 });
  const jpg = readFileSync(
    "node_modules/@vladmandic/face-api/demo/sample1.jpg",
  );
  const image = {
    name: "Reunion.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.concat([jpg, Buffer.alloc(3100000)]),
  };
  p.setDefaultTimeout(12000);
  p.on("console", (m) => {
    if (m.type() === "error") console.log(m.text().slice(0, 150));
  });
  await click("gallery");
  await click("upload");
  await p.setInputFiles("#files", image);
  await click("sendPhotos");
  await p.waitForSelector("#scene");
  await shot("tagging");
  const photo = (await tree()).photos[0];
  console.log("Detected faces", photo.faces.length);
  assert(photo.faces.length);
  await click("face");
  await p.selectOption("#tagName", "1");
  assert(await p.isChecked("#portrait"));
  await click("addBox");
  await p.click("#scene", { position: { x: 10, y: 10 } });
  await p.selectOption("#tagName", "2");
  assert(await p.isChecked("#portrait"));
  await p.uncheck("#portrait");
  await click("savePrint");
  await p.waitForSelector("[data-action=original]");
  await shot("tagged");
  const saved = await tree();
  assert.deepEqual(saved.portraits, [{ person: "1", photo: photo.id }]);
  assert.equal(saved.photos[0].faces.filter((f) => f.person).length, 2);
  const url = base + "/api/image/" + photo.id + "/";
  for (const part of ["thumb", "preview", "0", "1"]) {
    assert.equal((await member.request.get(url + part)).status(), 401);
    assert.equal((await a.request.get(url + part)).status(), 200);
  }
  assert(
    Buffer.concat(
      await Promise.all(
        [0, 1].map(async (i) => (await a.request.get(url + i)).body()),
      ),
    ).equals(image.buffer),
  );
  await click("close");
  await click("history");
  await p.waitForSelector(".change");
  await click("close");
  await click("upload");
  await p.setInputFiles("#files", image);
  await click("sendPhotos");
  await p.waitForSelector("#scene");
  assert.equal((await tree()).photos.length, 1);
  await click("close");
  await shot("gallery");
  await click("people");
  await p.waitForSelector(".crop");
  await p.click('.person[data-id="1"]');
  await p.waitForSelector("dialog .prints");
  await click("close");
  const invitation = await (
    await post(a, "invite", { label: "Household" })
  ).json();
  assert.ok((await post(member, "login", { ...invitation, admin: true })).ok());
  assert.equal(
    (await (await member.request.get(base + "/api/tree")).json()).admin,
    false,
  );
  assert.equal((await post(member, "budget", { limit: 3 })).status(), 403);
  assert.equal(
    (
      await post(member, "editPhoto", {
        ...saved.photos[0],
        caption: "New caption",
      })
    ).status(),
    200,
  );
  assert.equal(
    (await post(member, "editPhoto", saved.photos[0])).status(),
    409,
  );
  assert.equal((await tree()).photos[0].caption, "New caption");
  assert.deepEqual((await tree()).portraits, saved.portraits);
  // Simulate a pre-feature snapshot with one unselected single-photo tag.
  const prePortraits = new DatabaseSync(cwd + "/private/family.sqlite");
  prePortraits.exec("PRAGMA user_version=0");
  prePortraits.close();
  assert.deepEqual((await tree()).portraits.map((t) => t.person).sort(), [
    "1",
    "2",
  ]);
  await click("gallery");
  await click("upload");
  await p.setInputFiles("#files", {
    ...image,
    name: "Second.jpg",
    buffer: jpg,
  });
  await click("sendPhotos");
  await p.waitForSelector("#scene");
  await click("face");
  await p.selectOption("#tagName", "1");
  assert.equal(await p.isChecked("#portrait"), false);
  await p.selectOption("#tagName", "3");
  assert(await p.isChecked("#portrait"));
  await p.selectOption("#tagName", "1");
  assert.equal(await p.isChecked("#portrait"), false);
  await click("savePrint");
  await p.waitForSelector("[data-action=original]");
  assert.equal(
    (await tree()).portraits.find((t) => t.person === "1").photo,
    photo.id,
  );
  await click("close");
  assert.equal((await post(member, "history", {})).status(), 200);
  for (let proposal of [
    {
      type: "new",
      name: "Test Person",
      status: "Unknown",
      birthName: "Test Smith",
      formerSurnames: ["Jones", "Green"],
    },
    { type: "link", person: "9", kind: "Sibling", b: "10" },
  ]) {
    assert.ok((await post(member, "submit", proposal)).ok());
    let q = await (await a.request.get(base + "/api/admin")).json();
    assert.equal(q.queue.length, 1);
    assert.ok(
      (
        await post(a, "review", {
          approve: true,
          id: q.queue[0].id,
          change: proposal,
        })
      ).ok(),
    );
  }
  assert.deepEqual((await tree()).people.at(-1).formerSurnames, [
    "Jones",
    "Green",
  ]);
  assert.equal((await tree()).people.length, 25);
  await p.goto(base + "/demo");
  await click("people");
  assert.equal(await p.locator(".person").count(), 24);
  await p.click(".exit-demo");
  await p.waitForSelector(".account");
  assert.equal((await tree()).people.length, 25);
  // Simulate the quota boundary without writing a large file.
  const quota = new DatabaseSync(cwd + "/private/family.sqlite");
  const prior = quota.prepare("select charged from album").get().charged;
  quota.prepare("update album set charged=?").run(4999999750);
  const reservation = {
    digest: "a".repeat(64),
    hashes: ["a".repeat(64)],
    bytes: 1000,
  };
  assert.equal((await post(member, "reserve", reservation)).status(), 413);
  assert.equal((await member.request.get(url + "0")).status(), 200);
  assert.equal((await post(a, "budget", { limit: 12 })).status(), 200);
  assert.equal((await post(member, "reserve", reservation)).status(), 200);
  quota.close();
  const restoredQuota = new DatabaseSync(cwd + "/private/family.sqlite");
  restoredQuota.prepare("update album set charged=? where ready=1").run(prior);
  restoredQuota.close();
  assert.equal(
    (
      await post(member, "reserve", { ...reservation, bytes: 50000001 })
    ).status(),
    400,
  );
  assert.equal(
    (
      await post(a, "revoke", {
        id: (
          await (await a.request.get(base + "/api/admin")).json()
        ).tokens.find((t) => t.label === "Household").id,
      })
    ).status(),
    200,
  );
  assert.equal((await member.request.get(url + "0")).status(), 401);
  assert.equal((await member.request.get(url + "thumb")).status(), 401);
  console.log("All tests passed");
} finally {
  await browser.close();
  server.kill();
}
