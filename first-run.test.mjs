// Run only against an isolated, freshly created test Compose project.
import { chromium } from "playwright-core";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
const project = process.env.TEST_PROJECT;
assert.match(project || "", /^family-check(-[a-z0-9]+)?$/);
const compose = (...args) =>
  execFileSync("docker", ["compose", "-p", project, ...args], {
    encoding: "utf8",
  });
const base = "http://localhost:3000";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const p = await browser.newPage();
  p.setDefaultTimeout(8000);
  const c = await p.context().newCDPSession(p);
  await c.send("WebAuthn.enable");
  await c.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  const link = compose(
    "exec",
    "-T",
    "app",
    "cat",
    "private/admin-link.txt",
  ).trim();
  assert(new URL(link).origin === base);
  await p.goto(link);
  await p.click("#registration .primary");
  await p.waitForSelector("[data-id=new]");
  await p.click("[data-id=new]");
  await p.fill("#change [name=name]", "Example Ancestor");
  await p.click("#change .primary");
  await p.waitForSelector(".fc-card.selected");
  assert.equal(
    (await (await p.request.get(base + "/api/setup-status")).json()).available,
    false,
  );
  compose("restart", "app");
  execFileSync("./check.sh");
  await p.reload();
  await p.waitForSelector(".fc-card.selected");
  assert.equal(
    (await (await p.request.get(base + "/api/tree")).json()).people.length,
    1,
  );
  await p.goto(base + "/demo");
  await p.click("[data-action=people]");
  assert.equal(await p.locator(".person").count(), 24);
  console.log("Fresh install, first owner, restart and isolated demo passed");
} finally {
  await browser.close();
}
