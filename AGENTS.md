# Working on Our Family

For new deployments, follow [.agents/skills/deploy-our-family/SKILL.md](.agents/skills/deploy-our-family/SKILL.md). Its deploy.sh script runs on the target Docker host. Use a separate checkout and volume for each installation. The owner registers the passkey.

For code changes, use Node 24, run `npm ci`, `npm run build`, and `npm test`. Test with fictional data. Never publish real genealogy records, login links, tokens, photos, secrets or database files. The public demo is part of the frontend bundle.

For a fresh Docker integration test on an unused laptop or CI runner, use an unused Compose project name starting with family-check and the default port 3000. Run this only on a disposable test volume. It registers a simulated administrator, writes one fictional person and restarts the test container.

```sh
docker compose -p family-check-demo up -d --build --wait
TEST_PROJECT=family-check-demo node first-run.test.mjs
docker compose -p family-check-demo down
```
