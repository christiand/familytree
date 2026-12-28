# Our Family

<img src="docs/demo.png" width="245" align="right" alt="Mobile demo showing the fictional Petrov family">

A self-hosted family tree and photo archive designed for phones. Explore either parent's branch, follow ancestors, and keep competing accounts of dates and events with their sources. Search names in English or Cyrillic, including birth names and former surnames.

The **public demo** at `/demo` contains 24 fictional people. The **private tree** starts empty. Its first administrator uses a passkey and gives each relative a revocable invitation. There is no shared password or default invitation.

## Ask an agent to deploy it

Give your agent access to the repository, cloud account and DNS provider. Replace the placeholders in this prompt.

> Clone https://github.com/christiand/familytree. Use the deploy-our-family skill in .agents/skills/deploy-our-family/SKILL.md to install it on [provider] in [region] at [hostname]. My monthly budget is [amount]. Show me the cost before creating paid resources. Verify HTTPS, the fictional demo, private access controls and persistence. Give me the site URL and the command to retrieve my first-owner link privately. I will register my own passkey.

Agents that discover repository skills can use `$deploy-our-family` from the checkout. Other agents can [read the same instructions](.agents/skills/deploy-our-family/SKILL.md). The portable deployment uses one Linux server, Docker Compose, Caddy and a persistent volume. It works with providers offering those facilities. A static site host alone cannot run the API.

## Try it on your computer

Install Docker with Compose v2. Run these commands in a terminal.

```sh
git clone https://github.com/christiand/familytree.git
cd familytree
docker compose up -d --build --wait
```

Open [the demo](http://localhost:3000/demo) or [the sign-in page](http://localhost:3000). To create the administrator on this local installation, run this command privately.

```sh
docker compose exec -T app cat private/admin-link.txt
```

Open the entire link, including its fragment, on the same computer. Register a passkey. The link expires after seven days and is removed after registration. Keep the link out of chat, logs, screenshots and issues.

Use `docker compose down` to stop the local trial. The volume survives. **Adding `-v` deletes the volume.** Use a separate deployment for a public hostname. Passkeys are bound to the site where they were registered.

## Host it on a domain

On a fresh Linux server with Docker Compose v2, Git and curl, point your chosen hostname to the server and allow incoming TCP ports 80 and 443. Use a stable address and an encrypted disk. See [operations](OPERATIONS.md) for sizing, backups and recovery. From a fresh checkout on that server run the following, replacing the example hostname.

```sh
.agents/skills/deploy-our-family/scripts/deploy.sh family.example.org
```

The script saves the hostname in a local `.env`, builds the app, starts Caddy for HTTPS and checks access controls. Once it succeeds, use a **private terminal on the server** to retrieve the link.

```sh
docker compose -f compose.cloud.yaml exec -T app cat private/admin-link.txt
```

Open it on your own device and save your passkey. After enrollment, sign in from the home page. The public `/admin-setup` page alone cannot grant access.

## Start your tree

1. Choose **Add first person** or go to **Administration → Import records**. See [the JSON and GEDCOM guide](IMPORT.md). Keep all real records outside this repository. The demo is bundled into the public JavaScript, so never put real people in `demo.json`.
2. In **Administration → Invitations**, issue one token per relative. Copy each token once and send it privately. Members submit tree changes for review. The passkey owner can select **Grant admin access** when issuing a token. Anyone with that token can publish edits immediately, review suggestions, import and export records, and manage photo storage. Admin sessions last one hour. Only the passkey owner can issue or revoke tokens. Revocation ends all sessions for the token.
3. In **Gallery**, upload JPEG, PNG or WebP files, up to 50 MB each and 50 files per selection. Face detection runs on the viewer's device. People choose identities and can adjust or add boxes. On the first tag, **Use as portrait** is checked automatically. Uncheck it to skip the portrait, or check it on another photo to change the portrait. Every invited member can edit tags, see photo history and download originals, which may include GPS data. Photo changes appear immediately.
4. Set the photo quota below the available disk capacity. It defaults to 10 GB, warns at 80% and counts previews and incomplete uploads. It does not measure cloud charges. Set up provider billing alerts separately.

## Explore your family

**Tree** opens on the person selected when the owner issued your invitation. If there is no starting person, search for yourself or choose **Just browsing**. From any profile choose **Set as my starting person** to override the default. This choice is saved in this browser per invitation. It never changes access rights. A shared token on a shared browser shares that preference.

On phones, tap the layers icon to switch between **Tree**, **Family** and **List**. Tap the magnifying glass to search, the plus to add a relative or the menu for account options. Primary navigation sits along the bottom.

Drag the tree to pan and pinch to change scale. Desktop also has zoom buttons. **Fit** shows everyone visible in the current family. Tap the square corners to fill the screen with the tree and floating controls. Tap again to restore navigation. Zoom out for dots or first names and zoom in for portraits, dates and relationship labels. Each person has a fixed position while browsing. Changes to records can alter the layout.

Tap a person to highlight their immediate family. Double-tap for a closer view. Tap the name in the bottom panel for the full profile. On phones, swipe up or tap the chevron to reveal connection options when available. Swipe down or tap × to dismiss the panel. **Show connection to me** traces a shortest path through recorded relationships, including partners. Search by name and tap a result to move to that person. Keyboard users can pan with the arrow keys and zoom with + and −.

**Family** shows the immediate family. Tap a relative to centre the tree on them. Each partner or co-parent appears in a separate group with their children. Swipe sideways to see siblings in birth order, with unknown years last. Only the selected person’s partners appear, with dashed outlines for former partners. Roles are relative to the highlighted person. Tap **View profile** for details, **Back** to retrace your steps, or **Return to me** to go home. **List** opens the original expandable branches. Use **People** to find someone, then **Centre tree here** on their profile.

### Explore branches in Tree

**Tree** opens by default with your immediate family. A coloured ring and branch button indicate another family with more relatives. Zoom in for the birth surname or family name and the number of other people in that family. Tap the button to turn to that family around the connecting person. Reduced motion skips the turn.

**Back** restores the previous family and camera. **Home** returns to the starting household. Tap the family name for history and a directory searchable by family or founder. The main search finds people across families. On Home, tap the numbered chevron beside a sibling or child to show their children and co-parents. Tap again to hide them. On a wider family view, tap the chevron beside a parent to hide or show descendants. Wider family views begin expanded. The browser remembers these choices locally for each viewer and starting person.

Family views update from accepted relationships. The app follows a single known parent or a uniquely identified male parent, favouring biological parent links. When uncertain it keeps the known parents together. Each view includes descendants and their partners or co-parents. One person can appear in several views through the same record. Surnames label families and never establish relationships.

Admins can open a wider family, tap its name and choose **Edit family** to name the view and choose one or two founders. **Use automatic grouping** clears that override. These shared settings live in SQLite and leave the underlying relationships unchanged.

## Add a relative

Open a profile and choose **Add relative → Child**. Enter a name or select an existing match. Check the suggested second parent, choose a different person or leave it unknown. Expand **Parent roles** for adoptive parents and stepparents. Only the name is required for a new child. Add optional birth details now or open the saved profile later for photos and facts.

The same menu adds parents, partners, siblings and other relationships. Choose which children or siblings share a new parent. For half-siblings, select at most one shared parent. Check the connection preview before saving. An admin publishes immediately. For members, one review covers the person and all of the selected relationships. Use the main **Add** or **Contribute** menu for a new person whose relationships are unknown.

## Development

Use Node.js 24. Run `npm ci`, `npm run build`, then `npm start`. Open `http://localhost:3000` and read the link from `private/admin-link.txt`. Run `npm test` with Chromium installed. Set `CHROMIUM` if the executable is outside `/usr/bin/chromium`. Tests use isolated fictional data and a simulated passkey.

## License

[MIT](LICENSE). Third-party packages, fonts, icons, avatar artwork and model assets retain their own licenses. See [notices](public/licenses) and package metadata.
