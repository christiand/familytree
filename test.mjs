import { familyPlanes } from "./orbit.mjs";
import { DatabaseSync } from "node:sqlite";
import { chromium } from "playwright-core";
import { readFileSync, mkdtempSync, cpSync, symlinkSync } from "node:fs";
import { spawn, execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { layout } from "./atlas.mjs";
import { sample } from "./seed.mjs";
import { parseGed, exportGed } from "./ged.mjs";
// Exercise a wider tree and an isolated record without using private records.
const synthetic = Array.from({ length: 200 }, (_, i) => ({ id: String(i) }));
const edges = synthetic.slice(2, -1).flatMap(({ id }, i) => {
  const a = 2 * Math.floor(i / 6);
  return [a, a + 1].map((x) => ({ a: String(x), b: id, kind: "Parent" }));
});
// Adjacent families must remain distinguishable even where their spans overlap.
for (const spatial of [false, true]) {
  const { lines } = layout(synthetic, edges, spatial);
  const rows = new Map();
  for (const {
    path,
    tone,
    edges: [edge],
  } of lines.filter((l) => l.tone !== undefined)) {
    const y = Number(path.match(/V([^H]+)/)[1]);
    const { b } = edge;
    const a = Number(path.slice(1).split(" ")[0]);
    if (!rows.has(b.y)) rows.set(b.y, new Map());
    const row = rows.get(b.y);
    if (!row.has(a)) row.set(a, { y, tone, left: b.x, right: b.x });
    const run = row.get(a);
    assert.equal(run.y, y);
    assert.equal(run.tone, tone);
    run.left = Math.min(run.left, b.x, a);
    run.right = Math.max(run.right, b.x, a);
  }
  assert(rows.size > 0);
  for (const row of rows.values()) {
    const runs = [...row.values()].sort((a, b) => a.left - b.left);
    for (const [i, run] of runs.entries()) {
      if (i) assert.notEqual(run.tone, runs[i - 1].tone);
      for (const older of runs.slice(0, i))
        if (older.right >= run.left) assert.notEqual(older.y, run.y);
    }
  }
}
const graph = layout(synthetic, edges);
assert.equal(new Set(graph.all.map((n) => [n.x, n.y].join(","))).size, 200);
for (const { a, b } of edges)
  assert(graph.nodes.get(a).y < graph.nodes.get(b).y);
const data = {
  people: ["me", "parentA", "parentB", "grandA", "grandB", "mate", "inlaw"].map(
    (id) => ({ id, name: id }),
  ),
  links: [
    ...[
      ["parentA", "me"],
      ["parentB", "me"],
      ["grandA", "parentA"],
      ["grandB", "parentB"],
      ["inlaw", "mate"],
    ].map(([a, b]) => ({ a, b, kind: "Parent" })),
    { a: "me", b: "mate", kind: "Spouse" },
  ],
  claims: [],
};
const model = familyPlanes(data, "me");
const side = (id) => model.gateway(id, model.home);
assert(side("parentA").members.has("grandA"));
assert(!side("parentA").members.has("grandB"));
assert(side("parentB").members.has("grandB"));
assert(side("mate").members.has("inlaw"));
assert(!model.visible(side("parentB"), new Set(["parentB"])).has("me"));
data.claims.push({
  fact: "Gender",
  person: "parentA",
  preferred: 1,
  value: "Male",
});
data.people[3].birthName = "Test Example";
const paternal = familyPlanes(data, "me");
assert.equal(paternal.byPerson.get("me").title, "Example family");
data.planes = [{ anchor: "me", first: "grandB", name: "Other" }];
assert.equal(familyPlanes(data, "me").byPerson.get("me").title, "Other");
const demoModel = familyPlanes(sample(), "1");
assert(!demoModel.gateway("2", demoModel.home));
const opened = demoModel.visible(demoModel.home, new Set(["13"]));
for (const id of ["13", "14", "16", "17"]) assert(opened.has(id));
assert(!opened.has("15"));
assert(!demoModel.visible(demoModel.home, new Set()).has("16"));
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
  await p.waitForSelector(".exit-demo");
  await p.waitForSelector(".pin.current");
  await p.emulateMedia({ reducedMotion: "reduce" });
  assert.deepEqual(await p.locator(".fc-switch button").allTextContents(), [
    "Tree",
    "Family",
    "List",
  ]);
  await p.waitForSelector(".plane-toolbar");
  await shot("tree-home");
  assert((await p.locator(".viewport").boundingBox()).height >= 680);
  assert.equal(await p.locator(".fc-switch").isVisible(), false);
  const searchByName = async (name) => {
    await p.waitForSelector("[type=search]", { state: "attached" });
    if (!(await p.locator("[type=search]").isVisible()))
      await click("findPerson");
    await p.fill("[type=search]", name);
  };
  const childToggle = p.locator('.child-toggle[aria-label*="Petar"]');
  const childPosition = await childToggle.boundingBox();
  await childToggle.click();
  assert.deepEqual(await childToggle.boundingBox(), childPosition);
  assert.equal(await p.locator(".departing").count(), 0);
  assert.equal(await p.locator('.pin[aria-label^="Sofija"]').count(), 1);
  assert.equal(await p.locator('.pin[aria-label^="Irena"]').count(), 1);
  assert.equal(await p.locator('.pin[aria-label^="Martin"]').count(), 1);
  assert.equal(await p.locator(".pin").count(), 11);
  assert.equal(await childToggle.getAttribute("aria-expanded"), "true");
  await p.click(".plane-home");
  assert.equal(await p.locator(".pin").count(), 11);
  await childToggle.click();
  assert.equal(await p.locator(".pin").count(), 8);
  await p.waitForFunction(() =>
    [...document.querySelectorAll(".pin img")].every(
      (img) => img.naturalWidth > 0 && img.src.startsWith("blob:"),
    ),
  );
  assert.equal(await p.locator(".pin").count(), 8);
  const coords = () =>
    p.locator(".pin").evaluateAll((els) => els.map((n) => n.style.cssText));
  const positions = await coords();
  assert.equal(new Set(positions).size, 8);
  const camera = () => p.locator(".world").evaluate((el) => el.style.transform);
  const initialCamera = await camera();
  const action = (key) => p.click('[data-map="' + key + '"]');
  await action("fit");
  assert.notEqual(await camera(), initialCamera);
  await shot("overview");
  await p.click(".plane-home");
  assert.equal(await camera(), initialCamera);
  await p.locator(".gateway").first().click();
  await searchByName("Stefan Petrov");
  await p.click("#mapMatches .person");
  await p.waitForSelector(".map-sheet:not([hidden])");
  assert.match(await p.locator(".map-sheet").innerText(), /Stefan Petrov/);
  assert((await p.locator(".map-sheet").boundingBox()).height <= 48);
  assert.equal(await p.locator("[data-map=route]").isVisible(), false);
  await action("details");
  assert(await p.locator("[data-map=route]").isVisible());
  await action("details");
  const pane = await p.locator(".map-sheet").boundingBox();
  await p.mouse.move(pane.x + 60, pane.y + 24);
  await p.mouse.down();
  await p.mouse.move(pane.x + 60, pane.y - 45, { steps: 4 });
  await p.mouse.up();
  await action("route");
  await p.waitForSelector(".map-path");
  assert.match(await p.locator(".map-path").innerText(), /Aleksandar/);
  await action("profile");
  await p.waitForSelector(".bio");
  await p.keyboard.press("Escape");
  await action("close");
  await p.click(".plane-home");
  assert.equal(await camera(), initialCamera);
  await action("expandMap");
  await p.waitForSelector(".expanded-map");
  assert((await p.locator(".viewport").boundingBox()).height >= 840);
  await action("expandMap");
  assert.deepEqual(await coords(), positions);
  const box = await p.locator(".viewport").boundingBox();
  const beforeDrag = await camera();
  await p.mouse.move(box.x + 32, box.y + 180);
  await p.mouse.down();
  await p.mouse.move(box.x + 95, box.y + 200, { steps: 5 });
  await p.mouse.up();
  assert.notEqual(await camera(), beforeDrag);
  await p.click(".plane-home");
  assert.equal(await camera(), beforeDrag);
  assert.equal(await p.locator(".fc-switch .chosen").innerText(), "Tree");
  await p.locator(".gateway").first().click();
  await p.waitForSelector(".fold");
  assert.equal(await p.locator(".pin").count(), 24);
  await p.click(".plane-menu");
  await p.fill("#familySearch", "Petrov");
  assert((await p.locator("#familyList button").count()) > 0);
  await p.keyboard.press("Escape");
  await p.click(".plane-back");
  await p.waitForSelector(".fold", { state: "detached" });
  assert.equal(await p.locator(".pin").count(), 8);
  await p.locator(".gateway").first().click();
  await p.emulateMedia({ reducedMotion: "no-preference" });
  const fold = p.locator(".fold").first();
  const position = await fold.boundingBox();
  const motion = await fold.evaluate((button) => {
    button.click();
    const world = document.querySelector(".viewport > .world");
    return {
      camera: world.getAnimations().length,
      exiting: !!world.querySelector(".departing .pin")?.getAnimations().length,
      inert: world.querySelector(".departing")?.inert,
    };
  });
  assert.deepEqual(motion, { camera: 0, exiting: true, inert: true });
  await p.waitForSelector(".departing", { state: "detached" });
  const afterFold = await fold.boundingBox();
  assert(Math.hypot(afterFold.x - position.x, afterFold.y - position.y) < 0.1);
  await p.emulateMedia({ reducedMotion: "reduce" });
  const collapsed = await p.locator(".pin").count();
  assert(collapsed < 24);
  await p.click(".plane-home");
  await p.locator(".gateway").first().click();
  assert.equal(await p.locator(".pin").count(), collapsed);
  await searchByName("Stefan Petrov");
  await p.click("#mapMatches .person");
  await p.waitForSelector(".map-sheet:not([hidden])");
  await action("profile");
  await p.waitForSelector(".bio");
  await p.keyboard.press("Escape");
  await p.click(".plane-home");
  await click("layouts");
  await p.click(".fc-switch [data-action=family]");
  await p.click(".fc-switch [data-action=atlas]");
  assert.equal(await p.locator(".plane-toolbar").count(), 1);
  assert.equal(await camera(), beforeDrag);
  await click("layouts");
  await p.click(".fc-switch [data-action=family]");

  await shot("demo");
  const toolbar = await p.locator(".fc-switch").elementHandle();
  const settled = () =>
    p.waitForFunction(
      () => !document.documentElement.classList.contains("panning-family"),
    );
  await p.emulateMedia({ reducedMotion: "no-preference" });
  await p.click('.fc-down [data-id="3"]');
  await p.waitForSelector(".fc-pair.former");
  assert(await toolbar.evaluate((el) => el.isConnected));
  await settled();
  assert.equal(await p.locator(".fc-group").count(), 2);
  assert.equal(
    await p
      .locator(".fc-group")
      .first()
      .locator(".fc-down [data-id='22']")
      .count(),
    1,
  );
  const strip = p.locator(".fc-generation").first();
  assert.deepEqual(
    await strip
      .locator(".fc-card")
      .evaluateAll((nodes) => nodes.map((n) => n.dataset.id)),
    ["3", "21", "5"],
  );
  assert.equal(await p.locator(".fc-generation [data-id='6']").count(), 0);
  assert.equal(await p.locator(".fc-pair.former [data-id='4']").count(), 1);
  assert(
    await strip.evaluate((el) => {
      const p = el.querySelector(".fc-pair").getBoundingClientRect(),
        r = el.getBoundingClientRect();
      return (
        Math.abs(p.x + p.width / 2 - r.x - r.width / 2) < 2 &&
        el.scrollWidth > el.clientWidth
      );
    }),
  );
  await shot("pairs");
  await strip.evaluate((el) => (el.scrollLeft = el.scrollWidth));
  await strip.locator('[data-id="5"]').click();
  await p.waitForSelector('.fc-pair .selected[data-id="5"]');
  assert.deepEqual(
    await strip
      .locator(".fc-card")
      .evaluateAll((nodes) => nodes.map((n) => n.dataset.id)),
    ["3", "5", "6"],
  );
  await settled();
  await p.emulateMedia({ reducedMotion: "reduce" });
  await click("familyBack");
  assert.equal(await p.locator(".panning-family").count(), 0);
  await p.waitForSelector('.fc-pair .selected[data-id="3"]');
  await click("homeCentre");
  await p.waitForSelector('.selected[data-id="1"]');
  await p.emulateMedia({ reducedMotion: "no-preference" });
  await click("tree");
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
  await searchByName("Stefan Petrov");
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
  await p.waitForSelector(".pin.current");
  assert.deepEqual(requests, []);
  await p.click(".exit-demo");
  await p.waitForSelector("#login");
  assert.equal((await p.request.get(base + "/api/tree")).status(), 401);
  await p.fill("[name=token]", token("token"));
  await p.click("#login .primary");
  await p.fill("#startSearch", "Александар");
  await p.click("#startOptions [data-id='1']");
  await p.waitForSelector(".pin.current");
  await shot("tree");
  // Simulate a snapshot created before birth names were introduced.
  const legacy = new DatabaseSync(cwd + "/private/family.sqlite");
  legacy.exec(
    "ALTER TABLE invitations DROP COLUMN admin; ALTER TABLE people DROP COLUMN birthName; ALTER TABLE people DROP COLUMN birthNative; ALTER TABLE people DROP COLUMN formerSurnames; UPDATE people SET aliases='Elena Naumova' WHERE id='2'",
  );
  legacy.close();
  await p.reload();
  await searchByName("Naumova");
  await click("profile");
  await click("edit");
  await p.click("[data-id=profile]");
  assert.equal(await p.inputValue("[name=aliases]"), "Elena Naumova");
  assert.equal(await p.inputValue("[name=birthName]"), "");
  await p.keyboard.press("Escape");
  await searchByName("");
  await click("stopSearch");
  await click("layouts");
  await click("tree");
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
  await searchByName("Александар");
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
  await p.click('[data-id="@browse"]');
  await p.waitForSelector(".pin.current");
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

  await p.waitForSelector(".pin.current");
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
  assert.equal(
    (await post(member, "plane", { anchor: "1", first: "1" })).status(),
    403,
  );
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
  const editPlane = {
    anchor: "1",
    first: "18",
    second: "19",
    name: "Founders",
  };
  assert.ok((await post(a, "plane", editPlane)).ok());
  assert.deepEqual(
    (await (await a.request.get(base + "/api/tree")).json()).planes,
    [editPlane],
  );
  assert.ok((await post(a, "plane", { anchor: "1", reset: true })).ok());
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
  await p.selectOption("#invite [name=startPerson]", "1");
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
  await editorPage.waitForSelector(
    '.pin.current[aria-label="Aleksandar Petrov"]',
  );
  await editorPage.click("[data-action=tree]");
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
  await searchByName("Stefan Petrov");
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
  await searchByName("Elena Naumova");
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
  await p.waitForSelector("#scene", { timeout: 45000 });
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
  await p.waitForSelector("#scene", { timeout: 45000 });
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
  await p.waitForSelector("#scene", { timeout: 45000 });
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
  // Relative creation, reuse and review are one atomic operation.
  const familyMember = await member.newPage();
  familyMember.setDefaultTimeout(7000);
  familyMember.on("pageerror", console.error);
  await familyMember.setViewportSize({ width: 375, height: 812 });
  const openKin = async (page, person, role) => {
    await page.goto(base);
    await page.click("[data-action=people]");
    await page.click('.person[data-id="' + person + '"]');
    await page.click("[data-action=addRelative]");
    await page.click('[data-action=relation][data-id="' + role + '"]');
    await page.waitForSelector(".kin-form");
  };
  const field = (k) => '#change [name="' + k + '"]';
  const saveKin = async (page) => {
    await page.click(".kin-form .primary");
    await page
      .waitForSelector(".kin-form", { state: "detached", timeout: 6000 })
      .catch(async (e) => {
        console.log(await page.locator("dialog .error").allTextContents());
        throw e;
      });
  };
  await openKin(familyMember, "1", "child");
  const back = "dialog [data-action=dialogBack]";
  await familyMember.click(back);
  await familyMember.waitForSelector("[data-action=relation][data-id=child]");
  await familyMember.click(back);
  await familyMember.click("dialog [data-action=edit]");
  await familyMember.click("[data-action=form][data-id=profile]");
  await familyMember.click(back);
  await familyMember.waitForSelector("[data-action=form][data-id=claim]");
  await familyMember.click(back);
  await familyMember.click("[data-action=addRelative]");
  await familyMember.click("[data-action=relation][data-id=child]");
  assert.equal(await familyMember.inputValue(field("second")), "2");
  await familyMember.fill(field("name"), "Naumova");
  assert.equal(await familyMember.locator('[data-person="2"]').count(), 1);
  await familyMember.fill(field("name"), "New Child");
  await familyMember.fill(field("birthDate"), "Around 1980");
  await familyMember.screenshot({ path: cwd + "/child-form.png" });
  assert(
    await familyMember.evaluate(
      () =>
        document.querySelector("dialog").scrollWidth <=
        document.querySelector("dialog").clientWidth,
    ),
  );
  await saveKin(familyMember);
  const beforeApproval = await tree();
  assert.equal(beforeApproval.people.length, 25);
  const proposals = (await details()).queue;
  assert.equal(proposals.length, 1);
  assert.equal(JSON.parse(proposals[0].body).extra[0].person, "2");
  await p.reload();
  await click("menu");
  await click("admin");
  await click("review");
  assert.equal(await p.inputValue(field("name")), "New Child");
  assert.equal(await p.inputValue(field("second")), "2");
  await saveKin(p);
  await p.waitForSelector("#invite");
  const approved = await tree();
  const child = approved.people.find((x) => x.name === "New Child").id;
  assert.deepEqual(
    approved.links
      .filter((l) => l.b === child)
      .map((l) => l.a)
      .sort(),
    ["1", "2"],
  );
  assert(
    approved.claims.some(
      (c) => c.person === child && c.value === "Around 1980",
    ),
  );
  assert.equal((await details()).queue.length, 0);
  await openKin(p, "3", "child");
  assert.equal(await p.inputValue(field("second")), "");
  await p.selectOption(field("second"), "21");
  await p.fill(field("name"), "Test Smith");
  await p.click("[data-person]");
  await saveKin(p);
  const reuse = await tree();
  assert.equal(reuse.people.length, 26);
  const reused = reuse.people.find((person) => person.name === "Test Person");
  assert.deepEqual(
    reuse.links
      .filter((l) => l.b === reused.id)
      .map((l) => l.a)
      .sort(),
    ["21", "3"],
  );
  await openKin(p, child, "sibling");
  assert.equal(await p.locator(".kin-extra input:checked").count(), 2);
  await p.selectOption(field("kind"), "Half-sibling");
  assert.equal(await p.locator(".kin-extra input:checked").count(), 0);
  await p.check(field("extra0"));
  await p.fill(field("name"), "Half sibling");
  await saveKin(p);
  const siblingTree = await tree();
  const sib = siblingTree.people.find((x) => x.name === "Half sibling").id;
  assert.equal(
    siblingTree.links.filter((l) => l.b === sib && l.kind === "Parent").length,
    1,
  );
  assert(
    siblingTree.links.some(
      (l) => l.kind === "Half-sibling" && l.a === sib && l.b === child,
    ),
  );
  await openKin(p, "1", "partner");
  assert.equal(await p.locator(".kin-extra input:checked").count(), 0);
  await p.check(field("extra0"));
  await p.selectOption(field("kind"), "Former partner");
  await p.fill(field("name"), "New partner");
  await saveKin(p);
  const married = await tree();
  const partner = married.people.find((x) => x.name === "New partner").id;
  assert.equal(married.links.filter((l) => l.a === partner).length, 2);
  await openKin(p, child, "parent");
  assert((await p.locator(".kin-extra").count()) >= 1);
  await p.check(field("extra0"));
  await p.selectOption(field("kind"), "Adoptive parent");
  await p.fill(field("name"), "Added parent");
  await saveKin(p);
  const withParent = await tree();
  const added = withParent.people.find((x) => x.name === "Added parent").id;
  assert(
    withParent.links.some(
      (l) => l.a === added && l.b === child && l.kind === "Adoptive parent",
    ),
  );
  assert.equal(withParent.links.filter((l) => l.a === added).length, 2);
  await openKin(p, "1", "other");
  await p.selectOption(field("kind"), "Stepchild");
  await p.fill(field("name"), "Stepchild");
  await saveKin(p);
  const resultTree = await tree();
  assert(
    resultTree.links.some(
      (l) =>
        l.kind === "Stepparent" &&
        l.a === "1" &&
        l.b === resultTree.people.find((x) => x.name === "Stepchild").id,
    ),
  );
  await click("close");
  await click("add");
  await p.click("[data-id=new]");
  await p.fill(field("name"), "Standalone");
  await saveKin(p);
  const solo = (await tree()).people.find((x) => x.name === "Standalone");
  assert.equal(solo.root, 1);
  const snapshot = await tree();
  const cycle = {
    type: "relative",
    anchor: "1",
    existing: child,
    role: "parent",
    kind: "Parent",
    extra: [],
  };
  assert.equal((await post(member, "submit", cycle)).status(), 400);
  assert.equal((await details()).queue.length, 0);
  assert.equal(
    (
      await post(a, "submit", {
        ...cycle,
        existing: solo.id,
        role: "child",
        extra: [{ person: solo.id, kind: "Parent" }],
      })
    ).status(),
    400,
  );
  // The first parent would be valid, but the second parent would create a loop.
  assert.equal(
    (
      await post(a, "submit", {
        ...cycle,
        anchor: solo.id,
        existing: "1",
        role: "child",
        extra: [{ person: child, kind: "Parent" }],
      })
    ).status(),
    400,
  );
  assert.deepEqual((await tree()).links, snapshot.links);
  assert.equal((await tree()).people.length, snapshot.people.length);
  await familyMember.close();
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
