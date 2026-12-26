---
name: deploy-our-family
description: Install and verify Our Family on a cloud Linux VM or local Docker host. Use for a new private genealogy site with a public fictional demo, HTTPS and first-owner passkey setup.
---

## Gather the deployment target

Read README.md and OPERATIONS.md. Use the connected provider and DNS tools. Confirm the intended account or project, region, hostname, authorized spend and existing infrastructure. For a local trial use the README local commands and skip cloud provisioning. Do not create paid resources without authorization. Never request family records, passkeys or cloud keys in chat.

## Prepare a host

1. If an instance is needed, create one persistent Linux VM in the agreed region. Start with 2 vCPUs, 2 GB RAM, a stable public address and at least 25 GB encrypted storage. Size for photos and backups. Use the provider's managed shell or SSH keys and restrict administrator access to the operator. Open public TCP 80 and 443 only. Keep the application port private.
2. Install Docker Engine and the Compose v2 plugin using the vendor's documented packages. Check Git, curl, disk capacity and ports. Use a dedicated host. Avoid replacing existing services or DNS records. Configure an A record, and AAAA only if IPv6 works. Verify public DNS resolves to this host.
3. Clone this repository into a dedicated directory on the host. Use the approved revision. Verify the checkout is clean. On an existing installation follow the backup and upgrade procedure before changing it. Never mix the local and public installation in one Compose project.
4. From the checkout root run `.agents/skills/deploy-our-family/scripts/deploy.sh family.example.org` with the real hostname. This provisions the application volume, first-owner setup link and Caddy TLS. Repeat with the same name if DNS propagation caused certificate delays. On failure inspect `docker compose -f compose.cloud.yaml ps` and proxy logs, redacting sensitive details. Keep all volumes.
5. Run `./check.sh https://family.example.org` from outside the host. Verify HTTP redirects to HTTPS. In a fresh browser open /demo, search for Stefan Petrov and view ancestors. Confirm the demo uses only fictional people and anonymous /api/tree returns 401. Verify the app survives a restart on the new, unused instance.
6. Configure encrypted scheduled backups using the agreed provider facilities. Document retention, restore steps and cost. State anything unverified. Do not import real data as part of setup.
7. Return the site, demo URL, deployment revision, provider, estimated costs, backup details and any outstanding steps. Give the owner the retrieval command in README.md for their private terminal. Never print the setup URL in logs, commits, issues or chats. The owner must register their own passkey on the final HTTPS hostname. Do not enroll for them. After registration the setup status should show available false.

For providers without VM support use a single persistent container as described in OPERATIONS.md. Decline ephemeral-only hosting for live data. Do not claim a deployment succeeded until the public checks pass.
