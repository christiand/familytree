# Operations

## Hosting requirements

Use a single application instance and a persistent filesystem with SQLite locking and atomic renames. A small Linux VM with 2 GB RAM and 25 GB of encrypted disk is a starting point. Allow headroom for previews, image processing, temporary files, backups and OS updates. Watch free space and configure provider spending alerts. Keep SSH access restricted. Do not expose port 3000 publicly.

For a container platform, build the Dockerfile and mount a persistent volume at `/app/private` writable by UID 1000. Set `ORIGIN=https://family.example.org` to the exact HTTPS origin with no trailing slash. Forward traffic to port 3000. Allow request bodies of at least 5 MB. Use one replica with stop-before-start updates. Leave `TRUST_CADDY` unset unless the proxy overwrites X-Real-IP and the application can be reached only through that proxy. Health checks can use `/api/setup-status`. The JSON field `available` describes enrollment, so false is normal after setup.

The commands below run from the production checkout. Use the same directory and Compose project name for updates so the volume stays attached. For local deployments omit `-f compose.cloud.yaml`.

## Backups and recovery

Enable scheduled encrypted snapshots or equivalent backups in a separate failure domain. Back up the **entire app volume** including the SQLite database and UUID-named photo files. The database contains credentials and session information. The gallery ZIP export has a 250 MB limit for originals. Keep JSON exports and archives private. A JSON import alone cannot restore images or authentication.

For a consistent offline copy, stop the app during a maintenance window. Write to a protected directory outside the checkout.

```sh
set -eu
umask 077
dest="$HOME/family-backups/$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$dest"
docker compose -f compose.cloud.yaml stop app
trap 'docker compose -f compose.cloud.yaml start app' EXIT
docker compose -f compose.cloud.yaml cp app:/app/private/. "$dest/"
test -s "$dest/family.sqlite"
docker compose -f compose.cloud.yaml start app
trap - EXIT
```

Encrypt the copy before transfer. Test restoration into a separate empty volume with the service offline. Copy all files to the root of that volume with owner UID 1000 and private permissions. Check SQLite integrity and sample downloads. Restored snapshots can re-enable old invitations, setup links and sessions. Before restoring public traffic, remove stale enrollment files, clear sessions and challenges and review or revoke old invitations. Keep the original volume until recovery is verified.

## Upgrade

Record the current commit and back up the volume. Review release changes, then run the following in the same checkout.

```sh
git pull --ff-only
docker compose -f compose.cloud.yaml up -d --build --wait
./check.sh https://family.example.org
```

If an update fails, inspect `docker compose -f compose.cloud.yaml ps` and service logs. Restore the known-good commit and rebuild. Use the corresponding backup if the database is incompatible. Never use `down -v` during upgrades.

## First-owner access

For an expired, unused link, stop the service and renew the file, then restart. Retrieve the new link using the private command in README.md.

```sh
docker compose -f compose.cloud.yaml stop app
docker compose -f compose.cloud.yaml run --rm --no-deps app node provision.mjs --renew
docker compose -f compose.cloud.yaml start app
```

Renewal refuses an existing administrator. If the owner loses their passkey, take a verified offline backup, stop the app, and run `docker compose -f compose.cloud.yaml run --rm --no-deps app node reset.mjs private/family.sqlite` on the authorized host. This clears all passkeys, sessions and challenges. Renew the link before resuming service. Review invitations separately.

## Troubleshooting

- A certificate failure usually means an incorrect A or AAAA record, another service using ports 80 or 443, or a firewall blocking validation.
- If sign-in fails, check that the exact public URL matches ORIGIN. Changing a hostname requires a passkey recovery plan.
- Retry a partial upload by selecting the same file. Its reservation is already counted. An unfinished upload can keep storage reserved.
- If storage is empty after a restart, stop and verify the project name and mount before enrolling a new owner.
