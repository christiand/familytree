import { mountPlanes } from "./orbit.mjs";
import demoFamily from "./demo.json";
const demo = ["/demo", "/demo/"].includes(location.pathname);
if (demo) document.title = "Family tree demo · Our Family";
import {
  startAuthentication,
  startRegistration,
} from "@simplewebauthn/browser";
import { zipSync, strToU8 } from "fflate";
import {
  roles,
  parentKinds,
  relatedChoices,
  relativeLinks,
  types,
  facts,
} from "./types.mjs";
import {
  Minus,
  Maximize,
  Minimize,
  House,
  TreePine,
  Network,
  Users,
  Images,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  Search,
  Plus,
  ArrowRight,
  LockKeyhole,
  KeyRound,
  UserRound,
  Layers,
  Heart,
  ChevronsDownUp,
  ChevronsUpDown,
  X,
  Settings,
  LogOut,
  FileText,
  Pencil,
  ShieldCheck,
  Eye,
  EyeOff,
  Menu,
  Flower2,
  MapPin,
  Camera,
  Download,
  ArrowLeft,
} from "lucide";
const icons = {
  Minus,
  Maximize,
  Minimize,
  House,
  TreePine,
  Network,
  Users,
  Images,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  Search,
  Plus,
  ArrowRight,
  LockKeyhole,
  KeyRound,
  UserRound,
  Layers,
  Heart,
  ChevronsDownUp,
  ChevronsUpDown,
  X,
  Settings,
  LogOut,
  FileText,
  Pencil,
  ShieldCheck,
  Eye,
  EyeOff,
  Menu,
  Flower2,
  MapPin,
  Camera,
  Download,
  ArrowLeft,
};
const I = (n) =>
  '<svg aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round">' +
  icons[n]
    .map(
      ([tag, a]) =>
        "<" +
        tag +
        " " +
        Object.entries(a)
          .map(([k, v]) => k + '="' + v + '"')
          .join(" ") +
        "/>",
    )
    .join("") +
  "</svg>";
const logo =
  '<span class="brand"><svg viewBox="0 0 42 44" aria-hidden="true" fill="currentColor"><path d="M18 40q3-8 1-14L9 17l11 6 1-12 2 12 11-7-11 11q-1 8 2 13z"/>' +
  [
    [21, 7, 0],
    [12, 10, -40],
    [30, 10, 40],
    [6, 17, -58],
    [36, 17, 58],
    [7, 25, -75],
    [35, 25, 75],
    [12, 31, -60],
    [30, 31, 60],
  ]
    .map(
      ([x, y, r]) =>
        '<ellipse cx="' +
        x +
        '" cy="' +
        y +
        '" rx="3" ry="5.5" transform="rotate(' +
        r +
        " " +
        x +
        " " +
        y +
        ')"/>',
    )
    .join("") +
  "</svg>Our Family</span>";
const $ = (s) => document.querySelector(s),
  main = $("main"),
  header = $("header"),
  dialog = $("dialog");
const h = (v) =>
  String(v ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
let d,
  view = "family",
  ascending = false,
  branchRoot = null,
  expanded = new Set(),
  query = "",
  timer,
  adminData,
  current,
  pending,
  first = true;
const btn = (action, label, cls = "", arg = "") =>
  '<button type="button" class="' +
  cls +
  '" data-action="' +
  action +
  '" data-id="' +
  h(arg) +
  '">' +
  label +
  "</button>";
const icon = (a, n, label, arg = "", cls = "") =>
  '<button type="button" class="icon ' +
  cls +
  '" data-action="' +
  a +
  '" data-id="' +
  h(arg) +
  '" aria-label="' +
  h(label) +
  '" title="' +
  h(label) +
  '">' +
  I(n) +
  "</button>";
function toast(t) {
  let e = $("[role=status]");
  e.textContent = t;
  e.hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => (e.hidden = true), 5000);
}
function modal(title, html, onBack = null) {
  dialog.innerHTML =
    '<div class="bar">' +
    (onBack ? icon("dialogBack", "ArrowLeft", "Back") : "") +
    "<h2>" +
    h(title) +
    "</h2>" +
    icon("close", "X", "Close") +
    "</div>" +
    html;
  if (onBack)
    dialog.querySelector("[data-action=dialogBack]").onclick = (event) => {
      event.stopPropagation();
      execute(onBack);
    };
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}
async function api(path, data) {
  if (demo) throw Error("The demo is read-only.");
  let r = await fetch(
    "/api/" + path,
    data
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }
      : {},
  );
  let v = await r.json();
  if (!r.ok) {
    if (r.status === 401 && d) login();
    throw Error(v.error);
  }
  return v;
}
function login() {
  disposeAtlas();
  mapState = null;
  d = null;
  dialog.close();
  dialog.innerHTML = "";
  header.innerHTML = "";
  first = true;
  query = "";
  view = "family";
  ascending = false;
  branchRoot = null;

  main.className = "gate";
  main.innerHTML =
    '<section class="welcome"><div class="land"></div><div class="intro">' +
    logo +
    '<p>Enter your invitation token to view the family tree.</p><form id="login"><label>Invitation token' +
    '<span class="entry">' +
    I("KeyRound") +
    '<input name="token" type="password" autocomplete="off" required placeholder="' +
    "Paste your token" +
    '">' +
    icon("eye", "Eye", "Show token") +
    '</span></label><button class="primary">' +
    "View family tree" +
    I("ArrowRight") +
    "</button></form>" +
    '<a class="demo-link" href="/demo">' +
    I("Network") +
    "Explore the demo family tree</a>" +
    btn("pass", I("LockKeyhole") + "Administrator sign in", "plain") +
    "</div></section>";
}
async function pass(token) {
  const { options, nonce } = token
    ? await api("enroll", { token })
    : await api("options", {});
  const response = await (token ? startRegistration : startAuthentication)({
    optionsJSON: options,
  });
  await api("verify", { nonce, response });
  await refresh();
}
const P = (k) => d.people.find((p) => p.id === k),
  C = (k, f) =>
    d.claims.find((c) => c.person === k && c.fact === f && c.preferred)
      ?.value || "";
const kin = (k, min, max, reverse = false) =>
  d.links.filter(
    (l) =>
      types.indexOf(l.kind) >= min &&
      types.indexOf(l.kind) <= max &&
      (reverse ? l.b === k : l.a === k),
  );
const kids = (k) => kin(k, 0, 2).map((l) => l.b),
  parents = (k) => kin(k, 0, 2, true).map((l) => l.a);
const partners = (k) => [...kin(k, 3, 6), ...kin(k, 3, 6, true)];
const other = (l, k) => (l.a === k ? l.b : l.a);
const media = (k) =>
  d.media.filter((m) => d.tags.some((t) => t.person === k && t.media === m.id));
// Reuse the locally generated illustrations without a request per portrait.
const illustrations = new Map();
function illustration(index) {
  const key = Number(index);
  if (!illustrations.has(key)) {
    const svg = FAMILY_ILLUSTRATIONS[key] || FAMILY_ILLUSTRATIONS[1];
    illustrations.set(
      key,
      URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" })),
    );
  }
  return illustrations.get(key);
}
function avatar(p) {
  const record = d.portraits?.find((t) => t.person === p.id);
  if (record) {
    const photo = album().find((m) => m.id === record.photo),
      face = photo?.faces.find((f) => f.person === p.id);
    if (face) return headshot(photo, face);
  }

  let m = media(p.id)
    .filter((m) => m.portrait)
    .at(-1);
  return m || p.avatar
    ? '<img alt="" class="avatar" src="' +
        (m ? "/api/file/" + m.id : illustration(p.avatar)) +
        '">'
    : '<span class="avatar">' + h(p.name[0]) + "</span>";
}
function birthLabel(p) {
  const birth =
    p.birthName && p.birthName !== p.name
      ? p.birthName
      : p.birthNative && p.birthNative !== p.native
        ? p.birthNative
        : "";
  if (!birth) return "";
  const given = p.name.split(" ")[0] + " ";
  const gender = C(p.id, "Gender").toLowerCase();
  const label =
    ["female", "f"].includes(gender) && birth.startsWith(given)
      ? "née " + birth.slice(given.length)
      : "Birth name · " + birth;
  return '<small class="birth">' + h(label) + "</small>";
}
function nameDetails(p) {
  const birth = [p.birthName, p.birthNative].filter(Boolean);
  const former = p.formerSurnames || [];
  return (
    (birth.length
      ? '<div class="names">Birth name<strong>' +
        birth.map(h).join("<br>") +
        "</strong></div>"
      : "") +
    (former.length
      ? '<div class="names">Former surnames<strong>' +
        h(former.join(", ")) +
        "</strong></div>"
      : "")
  );
}
function years(p) {
  let year = (f) => C(p.id, f).match(/\d{4}/)?.[0] || C(p.id, f);
  let a = year("Birth date"),
    b = year("Death date");
  return h(
    b || p.status === "Deceased"
      ? (a || "?") + " – " + (b || "?")
      : a
        ? "b. " + a
        : p.status,
  );
}
const roots = () => d.people.filter((p) => p.root);
const nextGeneration = (k) => (ascending ? [...new Set(parents(k))] : kids(k));
function ancestorRows(k, ids, depth) {
  const links = kin(k, 0, 2, true);
  const rows = ids.map((id) => {
    const roles = links.filter((l) => l.a === id).map((l) => l.kind);
    return row(P(id), true, depth + 1, roles.join(" · ") + " of " + P(k).name);
  });
  return (
    '<div class="children ' +
    (depth >= 3 ? "deep" : "") +
    '">' +
    rows.join("") +
    "</div>"
  );
}
function lineage(k, seen = new Set()) {
  if (seen.has(k)) return seen;
  seen.add(k);
  for (let c of nextGeneration(k)) lineage(c, seen);
  return seen;
}
// Use the recorded parent set, never infer parentage from a partnership.
function familyGroups(k, children, depth) {
  const groups = new Map();
  for (const child of new Set(children)) {
    const others = [...new Set(parents(child))].filter((id) => id !== k).sort();
    const key = JSON.stringify(others);
    if (!groups.has(key)) groups.set(key, { others, children: [] });
    groups.get(key).children.push(child);
  }
  return [...groups.values()]
    .map((group) => {
      const heading = group.others.length
        ? group.others
            .map((id) => {
              const union = partners(k).find((l) => other(l, k) === id);
              const symbol =
                union && ["Spouse", "Partner"].includes(union.kind)
                  ? "Heart"
                  : "Users";
              return btn(
                "descend",
                I(symbol) +
                  "<span>With <strong>" +
                  h(P(id).name) +
                  "</strong>" +
                  birthLabel(P(id)) +
                  "</span>" +
                  I("Network"),
                "coparent",
                id,
              );
            })
            .join("")
        : '<div class="solo">' +
          I("UserRound") +
          "No other parent recorded</div>";
      const rows = group.children
        .map((child) => {
          const labels = kin(child, 0, 2, true)
            .filter((l) => l.kind !== "Parent")
            .map((l) => l.kind + ": " + P(l.a).name);
          return row(P(child), true, depth + 1, labels.join(" · "));
        })
        .join("");
      return (
        '<section class="family-group">' +
        heading +
        '<div class="children ' +
        (depth >= 3 ? "deep" : "") +
        '">' +
        rows +
        "</div></section>"
      );
    })
    .join("");
}
function row(p, tree = true, depth = 0, role = "") {
  let k = p.id,
    relatives = nextGeneration(k),
    open = expanded.has(k),
    mate = partners(k).find((l) => ["Spouse", "Partner"].includes(l.kind));
  return (
    '<div class="branch"><div class="row">' +
    (tree
      ? relatives.length
        ? icon(
            "toggle",
            open ? "ChevronDown" : "ChevronRight",
            (open ? "Collapse " : "Expand ") + p.name,
            k,
            "toggle " + (open ? "opened" : ""),
          )
        : '<span class="space"></span>'
      : "") +
    btn(
      "profile",
      avatar(p) +
        '<span class="identity"><strong>' +
        h(p.name) +
        "</strong>" +
        birthLabel(p) +
        "<small>" +
        years(p) +
        (p.native ? " <i>·</i> " + h(p.native) : "") +
        "</small>" +
        (role ? '<small class="role">' + h(role) + "</small>" : "") +
        "</span>" +
        (mate && !(tree && ascending) && !(tree && open && relatives.length)
          ? '<span class="mate">' +
            I("Heart") +
            "<span>" +
            h(P(other(mate, k)).name) +
            birthLabel(P(other(mate, k))) +
            "</span>" +
            "</span>"
          : "") +
        (tree && relatives.length
          ? '<span class="count">' +
            I("Users") +
            (lineage(k).size - 1) +
            "</span>"
          : "") +
        I("ChevronRight"),
      "person",
      k,
    ) +
    "</div>" +
    (tree && open && relatives.length
      ? (ascending ? ancestorRows : familyGroups)(k, relatives, depth)
      : "") +
    "</div>"
  );
}
let centre,
  starting,
  preference,
  familyTrail = [];
const uniqueIds = (values) => [...new Set(values)].filter((id) => P(id));
function startFamily() {
  disposeAtlas();
  mapState = null;
  familyTrail = [];
  preference = "family.start." + (demo ? "demo" : d.preferenceKey);
  let saved;
  try {
    saved = localStorage.getItem(preference);
  } catch {}
  starting =
    P(saved)?.id ||
    (saved === "@browse" ? saved : demo ? "1" : P(d.startPerson)?.id);
  centre = P(starting)?.id || defaultCentre();
}
function defaultCentre() {
  // Prefer a connected generation rather than an unfamiliar root.
  return (
    d.people.find((p) => parents(p.id).length && kids(p.id).length)?.id ||
    roots()[0]?.id ||
    d.people[0]?.id
  );
}
function setStart(id) {
  starting = id;
  try {
    localStorage.setItem(preference, id);
  } catch {
    toast("Starting point saved for this visit only.");
  }
  if (isMap()) {
    centre = P(id)?.id || centre || defaultCentre();
    dialog.close();
    disposeAtlas();
    mapState = null;
    results();
    return;
  }
  centreOn(P(id)?.id || centre || defaultCentre());
}
// Use the actual tapped card, since one person can appear in several groups.
function visibleRelative(id) {
  return [...document.querySelectorAll(".family-map .fc-card")].find((card) => {
    if (card.dataset.id !== id) return false;
    const a = card.querySelector(".avatar").getBoundingClientRect();
    const row = card.closest(".fc-rail").getBoundingClientRect();
    return (
      a.left >= row.left - 1 &&
      a.right <= row.right + 1 &&
      a.bottom > 0 &&
      a.top < innerHeight
    );
  });
}
function markRelative(card, name) {
  if (!card) return;
  card.querySelector(".avatar").style.viewTransitionName = name;
  card.querySelector(".fc-name").style.viewTransitionName = name + "-name";
}
let familyMotion;
function panFamily(source, previous) {
  const root = document.documentElement;
  const from = source?.querySelector(".avatar").getBoundingClientRect();
  const moving =
    from && !matchMedia("(prefers-reduced-motion: reduce)").matches;
  const keyboard = document.activeElement?.matches(":focus-visible");
  function update() {
    results();
    const card = $(".fc-pair .selected");
    if (!card) return;
    const bounds = card.getBoundingClientRect();
    if (bounds.top < 10 || bounds.bottom > innerHeight - 10)
      window.scrollBy(
        0,
        bounds.top + Math.min(bounds.height, innerHeight) / 2 - innerHeight / 2,
      );
    if (keyboard) card.focus({ preventScroll: true });
    if (!moving) return;
    const dest = card.querySelector(".avatar").getBoundingClientRect();
    const dx = from.x + from.width / 2 - dest.x - dest.width / 2;
    const dy = from.y + from.height / 2 - dest.y - dest.height / 2;
    if (!document.startViewTransition) {
      $(".fc-body").animate(
        [
          { transform: "translate(" + dx + "px," + dy + "px)", opacity: 0.6 },
          { transform: "none", opacity: 1 },
        ],
        { duration: 360, easing: "ease-out" },
      );
      return;
    }
    root.style.setProperty("--family-x", dx + "px");
    root.style.setProperty("--family-y", dy + "px");
    markRelative(card, "next-person");
    markRelative(visibleRelative(previous), "prior-person");
  }
  if (!moving || !document.startViewTransition) return update();
  root.classList.add("panning-family");
  markRelative(source, "next-person");
  markRelative(visibleRelative(previous), "prior-person");
  const transition = document.startViewTransition(update);
  familyMotion = transition;
  transition.ready.catch(() => {
    /* A second navigation can skip the animation. */
  });
  const clear = () => {
    if (familyMotion !== transition) return;
    familyMotion = null;
    root.classList.remove("panning-family");
    root.style.removeProperty("--family-x");
    root.style.removeProperty("--family-y");
    for (const node of document.querySelectorAll(
      ".fc-card .avatar, .fc-card .fc-name",
    ))
      node.style.removeProperty("view-transition-name");
  };
  transition.finished.then(clear, clear);
  return transition.updateCallbackDone;
}
async function centreOn(id, remember = true, tapped) {
  if (!P(id)) return;
  if (familyMotion) {
    familyMotion.skipTransition();
    await familyMotion.finished;
  }
  const previous = centre;
  const inTree =
    view === "family" && !dialog.open && $(".family-map") && starting;
  const source =
    tapped?.isConnected && tapped.matches(".fc-card")
      ? tapped
      : visibleRelative(id);
  if (remember && P(centre) && centre !== id) familyTrail.push(centre);
  centre = id;
  if (inTree && previous !== id) return panFamily(source, previous);
  query = "";
  view = "family";
  branchRoot = null;
  ascending = false;
  dialog.close();
  render();
  window.scrollTo(0, 0);
}
function startOptions(text) {
  return (
    (text.trim()
      ? matchPeople(text)
      : [...d.people].sort((a, b) => a.name.localeCompare(b.name))
    )
      .map((p) =>
        btn(
          "setStart",
          avatar(p) +
            "<span>" +
            h(p.name) +
            "<small>" +
            h(p.native || "") +
            " " +
            years(p) +
            "</small></span>",
          "relative",
          p.id,
        ),
      )
      .join("") || "<p>No matching names</p>"
  );
}
function pickStart() {
  return (
    '<section class="start-picker"><h2>Who are you in the family?</h2><p>Choose where your tree opens on this device. You can change it from any profile.</p>' +
    btn("setStart", "Just browsing", "plain", "@browse") +
    '<input id="startSearch" type="text" aria-label="Find your name" placeholder="Find your name" autocomplete="off"><div id="startOptions">' +
    startOptions("") +
    "</div></section>"
  );
}
function familyCard(id, role, selected = false) {
  const person = P(id);
  return btn(
    selected ? "profile" : "centre",
    avatar(person) +
      '<span class="fc-name">' +
      h(person.name) +
      '</span><span class="fc-role">' +
      h(role) +
      '</span><span class="fc-years">' +
      years(person) +
      "</span>" +
      (selected ? '<span class="fc-profile">View profile</span>' : ""),
    "fc-card" + (selected ? " selected" : ""),
    id,
  );
}
function familyGroupsFor(id) {
  const groups = new Map();
  function group(key, label) {
    if (!groups.has(key)) groups.set(key, { key, label, children: new Map() });
    return groups.get(key);
  }
  const priority = ["Spouse", "Partner", "Divorced", "Former partner"];
  for (const link of partners(id).sort(
    (a, b) => priority.indexOf(a.kind) - priority.indexOf(b.kind),
  )) {
    group(
      other(link, id),
      link.kind === "Divorced" ? "Former spouse" : link.kind,
    );
  }
  for (const link of kin(id, 0, 2)) {
    const others = uniqueIds(parents(link.b)).filter((k) => k !== id);
    for (const key of others.length ? others : [""]) {
      group(key, key ? "Co-parent" : "No other parent recorded").children.set(
        link.b,
        ["Child", "Adopted child", "Stepchild"][types.indexOf(link.kind)],
      );
    }
  }
  if (!groups.size) group("", "");
  return [...groups.values()];
}
function generationMembers(id) {
  const siblings = new Map();
  for (const parent of uniqueIds(parents(id))) {
    for (const child of kids(parent)) {
      if (child === id) continue;
      const kind = (k) => kin(parent, 0, 2).find((l) => l.b === k)?.kind;
      const step = [kind(id), kind(child)].includes("Stepparent");
      if (!step || !siblings.has(child))
        siblings.set(child, step ? "Stepsibling" : "Sibling");
    }
  }
  for (const l of [...kin(id, 7, 8), ...kin(id, 7, 8, true)])
    siblings.set(other(l, id), l.kind);
  siblings.set(id, "");
  // Sort known birth years first. Preserve record order for ties and missing dates.
  const year = (k) =>
    Number(C(k, "Birth date").match(/\b\d{4}\b/)?.[0] || Infinity);
  return [...siblings].sort(([a], [b]) => year(a) - year(b));
}

function generationRow(group, relatives, above, below) {
  const former = group.label.startsWith("Former");
  const pair =
    '<div class="fc-pair' +
    (former ? " former" : "") +
    '">' +
    familyCard(centre, centre === starting ? "You" : "Selected", true) +
    (group.key ? familyCard(group.key, group.label) : "") +
    "</div>";
  const cards = relatives.map(([id, role]) =>
    id === centre ? pair : familyCard(id, role),
  );
  const wire = (side) =>
    '<svg class="fc-wire ' + side + '" aria-hidden="true"><path/></svg>';
  return (
    (above ? wire("up") : "") +
    rail(
      cards,
      "fc-generation",
      cards.length > 1 ? "Selected family and siblings" : "Selected family",
    ) +
    (below ? wire("down") : "")
  );
}

// Keep the parent line on the selected portrait and the child line on the pair.
// Each row owns its observer so leaving the family view releases it.
customElements.define(
  "family-generation",
  class extends HTMLElement {
    connectedCallback() {
      const strip = this.querySelector(".fc-generation");
      const track = strip.firstElementChild;
      const pair = track.querySelector(".fc-pair");
      const selected = pair.querySelector(".selected");
      const up = this.querySelector(".up path"),
        down = this.querySelector(".down path");
      const draw = () => {
        const rect = strip.getBoundingClientRect();
        const mid = rect.width / 2;
        const anchor = (el) => {
          const box = el.getBoundingClientRect();
          return box.left - rect.left + box.width / 2;
        };
        up?.setAttribute("d", `M${mid} 0 V12 H${anchor(selected)} V24`);
        down?.setAttribute("d", `M${anchor(pair)} 0 V12 H${mid} V24`);
      };
      let width;
      const layout = () => {
        if (!this.isConnected || width === strip.clientWidth) return;
        width = strip.clientWidth;
        // Leave enough space to centre even the first or last sibling.
        const pad = Math.max(0, (width - pair.offsetWidth) / 2);
        track.style.paddingInline = pad + "px";
        strip.scrollLeft = pair.offsetLeft + (pair.offsetWidth - width) / 2;
        draw();
      };
      strip.onscroll = draw;
      this.observer = new ResizeObserver(layout);
      this.observer.observe(strip);
      layout();
    }
    disconnectedCallback() {
      this.observer.disconnect();
    }
  },
);
function rail(cards, kind, title) {
  if (!cards.length) return "";
  return (
    '<div class="fc-rail ' +
    kind +
    '" aria-label="' +
    title +
    '" role="group" tabindex="0"><div class="fc-track">' +
    cards.join("") +
    "</div></div>"
  );
}
function familyPage() {
  if (!d.people.length) return '<p class="empty">Add a person to begin.</p>';
  if (!starting && d.people.length > 1) return pickStart();
  if (!P(centre)) centre = defaultCentre();
  const up = uniqueIds(parents(centre)).map((id) =>
    familyCard(id, kin(id, 0, 2).find((l) => l.b === centre).kind),
  );
  const siblings = generationMembers(centre);
  const groups = familyGroupsFor(centre);
  const mine = P(starting);
  familyTrail = familyTrail.filter((id) => P(id));
  return (
    '<section class="family-map" aria-label="Family of ' +
    h(P(centre).name) +
    '">' +
    '<div class="fc-nav">' +
    (familyTrail.length
      ? btn("familyBack", I("ArrowLeft") + "Back", "plain")
      : "") +
    (mine && mine.id !== centre
      ? btn("homeCentre", "Return to me", "plain")
      : btn(
          "pickCentre",
          mine ? "Change starting person" : "Choose starting person",
          "plain",
        )) +
    "</div>" +
    '<div class="fc-body">' +
    rail(up, "fc-up", "Parents") +
    groups
      .map(({ key, children }, i) => {
        const cards = [...children].map(([id, role]) => familyCard(id, role));
        return (
          '<family-generation class="fc-group' +
          (key ? " paired" : "") +
          '">' +
          generationRow(
            groups[i],
            i === 0 ? siblings : [[centre, ""]],
            i === 0 && up.length,
            cards.length,
          ) +
          rail(cards, "fc-down", "Children") +
          "</family-generation>"
        );
      })
      .join("") +
    (groups.length === 1 &&
    !groups[0].key &&
    !groups[0].children.size &&
    siblings.length === 1 &&
    !up.length
      ? '<p class="empty">No immediate relatives recorded.</p>'
      : "") +
    "</div></section>"
  );
}

let atlas, mapState;
const isMap = () => view === "atlas";
function disposeAtlas() {
  if (atlas) {
    mapState = atlas.snapshot();
    atlas.destroy();
    atlas = null;
  }
}
function searchAtlas(text) {
  const matches = $("#mapMatches");
  matches.hidden = !text.trim();
  matches.innerHTML = matches.hidden
    ? ""
    : matchPeople(text)
        .map(
          (p) =>
            '<div class="map-result">' +
            btn(
              "locate",
              avatar(p) +
                "<span>" +
                h(p.name) +
                "<small>" +
                years(p) +
                "</small></span>",
              "person",
              p.id,
            ) +
            btn("profile", "Profile", "plain", p.id) +
            "</div>",
        )
        .join("") || "<p>No matching names</p>";
}
function results() {
  disposeAtlas();
  if (isMap() && d.people.length) {
    $("#expand").hidden = true;
    if (!starting && d.people.length > 1) {
      $("#results").innerHTML = pickStart();
      return;
    }
    if (!P(centre)) centre = defaultCentre();
    $("#results").innerHTML =
      '<div id="atlasHost"></div><div id="mapMatches" hidden></div>';
    atlas = mountPlanes($("#atlasHost"), {
      modal,
      dialog,
      preference,
      execute,
      savePlane: async (body) => {
        await api("plane", body);
        dialog.close();
        await refresh();
      },
      data: d,
      focus: centre,
      home: starting,
      avatar,
      h,
      years,
      icon: I,
      profile,
      state: mapState,
      choose: () => modal("Starting person", pickStart()),
      onSelect: (id) => (centre = id),
    });
    searchAtlas(query);
    return;
  }

  let q = query.toLowerCase().trim();
  let list = d.people.filter((p) =>
    [
      p.name,
      p.native,
      p.aliases,
      p.birthName,
      p.birthNative,
      ...(p.formerSurnames || []).map((s) => p.name.split(" ")[0] + " " + s),
    ].some((n) => n?.toLowerCase().includes(q)),
  );
  let tree = view === "tree" && !q;
  $("#results").innerHTML =
    view === "family" && !q && d.people.length
      ? familyPage()
      : view !== "gallery" && !d.people.length
        ? '<div class="empty"><h2>Start your family tree</h2><p>Add your first person or ask the administrator to import a tree.</p>' +
          btn("form", "Add first person", "primary", "new") +
          "</div>"
        : view === "gallery"
          ? galleryPage()
          : tree
            ? (branchRoot && P(branchRoot) ? [P(branchRoot)] : roots())
                .map((p) => row(p))
                .join("")
            : list
                .sort((a, b) => a.name.localeCompare(b.name))
                .map((p) => row(p, false))
                .join("") || '<p class="empty">No matching names</p>';
  if (view === "gallery" && d.admin) execute(() => usage());
  if ($("#expand")) $("#expand").hidden = !tree;
}
// A large gallery can exceed the shared API burst limit. Retry transient image failures.
document.addEventListener(
  "error",
  (e) => {
    const img = e.target;
    if (
      img.tagName !== "IMG" ||
      !img.getAttribute("src")?.startsWith("/api/image/")
    )
      return;
    const count = Number(img.dataset.tries || 0);
    if (count >= 3) return;
    img.dataset.tries = count + 1;
    setTimeout(
      () => {
        if (img.isConnected && d) img.src = img.src;
      },
      (750 + Math.random() * 1500) * 2 ** count,
    );
  },
  true,
);
const picURL = (id, part = "thumb") => "/api/image/" + id + "/" + part;
const album = () => d.photos || [];
const forPerson = (k) =>
  album().filter((m) => m.faces.some((f) => f.person === k));
customElements.define(
  "family-head",
  class extends HTMLElement {
    connectedCallback() {
      const [x, y, w, h] = this.dataset.crop.split(",").map(Number);
      const img = this.firstElementChild;
      Object.assign(img.style, {
        width: 100 / w + "%",
        height: 100 / h + "%",
        left: (-100 * x) / w + "%",
        top: (-100 * y) / h + "%",
      });
    }
  },
);
function headshot(m, f) {
  return (
    '<family-head class="avatar crop" data-crop="' +
    [f.x, f.y, f.w, f.h].join(",") +
    '"><img loading="lazy" alt="" src="' +
    picURL(m.id) +
    '"></family-head>'
  );
}
function photoTiles(items, person = "") {
  return items.length
    ? '<div class="grid prints">' +
        items
          .map((m) =>
            btn(
              "print",
              '<img loading="lazy" src="' +
                picURL(m.id) +
                '" alt=""><strong>' +
                h(m.title) +
                "</strong><small>" +
                h(
                  [m.taken, m.place].filter(Boolean).join(" · ") ||
                    m.faces.filter((f) => f.person).length + " tagged",
                ) +
                "</small>",
              "tile",
              m.id + ":" + person,
            ),
          )
          .join("") +
        "</div>"
    : "";
}
function galleryPage() {
  return (
    (d.admin ? '<div id="meter"></div>' : "") +
    '<label class="search">' +
    I("Search") +
    '<input id="filterPhotos" placeholder="Find a person, place, year or title" aria-label="Search photos"></label><div id="prints">' +
    (album().length
      ? photoTiles(album())
      : '<div class="empty"><h2>Family photographs</h2>Upload a photo to start your shared gallery. Everyone invited can tag people and download originals.</div>') +
    "</div>" +
    (d.media.length ? gallery(d.media) : "")
  );
}

async function usage(edit = false) {
  const s = await api("storage", {}),
    cost = s.used / 1e9,
    warning = cost >= s.limit * 0.8;
  const summary =
    '<div class="usage ' +
    (warning ? "warn" : "") +
    '"><strong>' +
    s.count +
    (s.count === 1 ? " photo · " : " photos · ") +
    (s.used / 1e9).toFixed(3) +
    ' GB</strong><progress max="' +
    s.limit +
    '" value="' +
    cost +
    '"></progress>Limit ' +
    s.limit +
    " GB" +
    (warning
      ? "<p>" +
        (cost >= s.limit ? "Uploads paused" : "Storage warning · 80% reached") +
        "</p>"
      : "") +
    "</div>";
  if (edit) {
    modal(
      "Photo storage",
      summary +
        "<p>Includes originals, previews and " +
        s.pending +
        ' unfinished uploads. Re-select interrupted files to finish them. Leave enough disk space for the database, backups and system files.</p><label>Photo storage limit in GB<input id="cap" type="number" min="1" max="1000" value="' +
        s.limit +
        '"></label><p>We warn at 80% and block new uploads that would exceed the limit.</p>' +
        btn("cap", "Save limit", "primary full"),
    );
  } else if ($("#meter"))
    $("#meter").innerHTML = summary + btn("storage", "Manage limit", "plain");
}
async function historyPage(cursor) {
  const page = await api("history", { cursor });
  modal(
    "Photo history",
    page
      .map((r) => {
        let v = JSON.parse(r.detail);
        const names = (a) => a.map(h).join(", ") || "None";
        return (
          '<article class="change"><small>' +
          h(new Date(r.time).toLocaleString()) +
          "</small><strong>" +
          h(r.actor) +
          " · " +
          h(r.event) +
          "</strong>" +
          (v.id
            ? btn("print", h(v.title), "plain", v.id)
            : "Limit set to " + v.limit + " GB") +
          (v.people
            ? "<div>" +
              v.boxes +
              " face areas · Tags " +
              names(v.previousPeople) +
              " → " +
              names(v.people) +
              "</div><div>Portraits " +
              names(v.previousPortraits) +
              " → " +
              names(v.portraits) +
              "</div>" +
              (v.cropChanged ? "Face areas or tags changed. " : "") +
              h(v.changed.join(", "))
            : "") +
          "</article>"
        );
      })
      .join("") +
      (page.length === 30
        ? btn("history", "Earlier changes", "full", page.at(-1).cursor)
        : "") || "<p>No activity yet.</p>",
  );
}
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
function square(img, x, y, size, person = "") {
  let W = img.naturalWidth,
    H = img.naturalHeight,
    l = clamp(size, 0.02, 1) * Math.min(W, H),
    w = l / W,
    h = l / H;
  return {
    x: clamp(x - w / 2, 0, 1 - w),
    y: clamp(y - h / 2, 0, 1 - h),
    w,
    h,
    person,
  };
}
let faceModel;
async function suggest(img) {
  if (!faceModel)
    faceModel = (async () => {
      const lib = await import("/detector.js");
      await lib.tf.setBackend("cpu");
      await lib.nets.tinyFaceDetector.loadFromUri(location.origin);
      return lib;
    })();
  const lib = await faceModel;
  const found = await lib.detectAllFaces(
    img,
    new lib.TinyFaceDetectorOptions({ inputSize: 608, scoreThreshold: 0.36 }),
  );
  let W = img.naturalWidth,
    H = img.naturalHeight;
  return found
    .slice(0, 150)
    .map(({ box: b }) =>
      square(
        img,
        (b.x + b.width / 2) / W,
        (b.y + b.height * 0.45) / H,
        (Math.max(b.width, b.height) * 1.45) / Math.min(W, H),
      ),
    );
}
const digest = async (buf) =>
  Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", buf)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
async function upload(file, status) {
  if (!file.size || file.size > 50000000) throw Error("Use files up to 50 MB");
  const sig = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (!(
    (sig[0] === 255 && sig[1] === 216) ||
    (sig[0] === 137 && sig[1] === 80) ||
    String.fromCharCode(...sig.slice(8)) === "WEBP"
  ))
    throw Error("Choose JPEG, PNG or WebP");
  let parts = [],
    hashes = [];
  for (let i = 0; i < file.size; i += 3000000) {
    const chunk = file.slice(i, i + 3000000);
    parts.push(chunk);
    hashes.push(await digest(await chunk.arrayBuffer()));
  }
  const r = await api("reserve", {
    bytes: file.size,
    digest: await digest(await file.arrayBuffer()),
    hashes,
  });
  if (r.duplicate) return r;
  for (let i = 0; i < parts.length; i++) {
    status("Uploading part " + (i + 1) + " of " + parts.length);
    const data = await read(parts[i]);
    await api("piece", { id: r.id, index: i, data: data.split(",").at(-1) });
  }
  const title =
    file.name
      .replace(/\.[^.]+$/, "")
      .trim()
      .slice(0, 180) || "Family photo";
  status("Creating preview…");
  await api("finish", { id: r.id, title });
  status("Finding faces on this device…");
  try {
    const img = new Image();
    img.src = picURL(r.id, "preview");
    await img.decode();
    const faces = await suggest(img);
    if (faces.length)
      await api("editPhoto", { id: r.id, title, revision: 0, faces });
  } catch {
    r.manual = true;
  }
  return r;
}
function uploader(person) {
  modal(
    "Upload photos",
    '<p>Everyone invited can view, edit and download originals, including any embedded location data.</p><label>JPEG, PNG or WebP · 50 MB each<input type="file" multiple accept="image/jpeg,image/png,image/webp" id="files"></label><p>Choose up to 50 photos. Exact duplicates are skipped.</p>' +
      btn("sendPhotos", "Upload to gallery", "primary full", person),
  );
}
async function sendPhotos(person) {
  const files = [...$("#files").files];
  if (!files.length || files.length > 50) throw Error("Choose 1 to 50 photos");
  modal(
    "Uploading",
    '<div id="transfer"></div><p>Keep this page open while the photos upload.</p>',
  );
  const el = $("#transfer"),
    done = [],
    failed = [];
  for (let f of files) {
    if (!dialog.open || !el.isConnected) break;
    const status = (s) => {
      el.textContent =
        done.length +
        failed.length +
        1 +
        " of " +
        files.length +
        " · " +
        f.name +
        " · " +
        s;
    };
    status("Checking file…");
    try {
      done.push(await upload(f, status));
    } catch (e) {
      failed.push(f.name + " — " + e.message);
    }
    if (!d) return;
  }
  if (!dialog.open || !el.isConnected) {
    if (d) await refresh();
    return;
  }
  view = "gallery";
  branchRoot = null;
  ascending = false;
  query = "";
  await refresh();
  if (!dialog.open || !el.isConnected) return;
  if (files.length === 1 && done.length) {
    const r = done[0];
    openPrint(
      r.id,
      person,
      true,
      r.duplicate
        ? "Already in your gallery."
        : r.manual
          ? "Automatic detection unavailable. Tap to add a face."
          : "",
    );
  } else
    modal(
      "Upload summary",
      "<p>" +
        done.filter((r) => !r.duplicate).length +
        " added · " +
        done.filter((r) => r.duplicate).length +
        " duplicates · " +
        failed.length +
        " failed</p>" +
        failed.map((f) => "<p>" + h(f) + "</p>").join("") +
        (done.some((r) => r.manual)
          ? "<p>Some photos need manual tagging.</p>"
          : "") +
        photoTiles(done.map((r) => album().find((m) => m.id === r.id))),
    );
}
async function original(m) {
  const chunks = [];
  for (let i = 0; i < m.parts; i++) {
    const r = await fetch(picURL(m.id, i));
    if (!r.ok) throw Error("Could not retrieve original");
    chunks.push(await r.arrayBuffer());
  }
  return new Blob(chunks, { type: m.mime });
}
// Only offer a new default on the first tag. An unchecked box is intentional.
function defaultPortrait(person, photo) {
  if (!person) return false;
  const selected = d.portraits.find((t) => t.person === person);
  if (selected) return selected.photo === photo;
  return !forPerson(person).length && !media(person).some((m) => m.portrait);
}
let editing;
function openPrint(id, person = "", edit = false, note = "") {
  const m = album().find((p) => p.id === id);
  if (!m) throw Error("Please refresh your gallery");
  const faces = m.faces.map((f) => ({
    ...f,
    portrait: d.portraits.some((t) => t.person === f.person && t.photo === id),
  }));
  editing = {
    m,
    faces,
    person,
    index: faces.findIndex((f) => person && f.person === person),
    edit,
  };
  const field = (label, key, len) =>
    "<label>" +
    label +
    '<input id="pic-' +
    key +
    '" maxlength="' +
    len +
    '" value="' +
    h(m[key]) +
    '"></label>';
  modal(
    edit ? "Tag & edit" : m.title,
    (note ? "<p>" + h(note) + "</p>" : "") +
      '<div class="stage"><img id="scene" alt="' +
      h(m.title) +
      '" src="' +
      picURL(id, "preview") +
      '"><div id="boxes"></div></div>' +
      (edit
        ? '<p class="hint">Tap a face to tag it. Tap elsewhere to ' +
          (faces.length ? "add or move a box." : "add a box.") +
          '</p><div id="picker"></div><div class="picActions">' +
          btn("addBox", "Add face") +
          btn("detect", "Find faces") +
          '</div><div class="fields">' +
          field("Title", "title", 200) +
          field("When · approximate dates welcome", "taken", 80) +
          field("Location", "place", 200) +
          '<label>Caption<textarea id="pic-caption" maxlength="1500">' +
          h(m.caption) +
          '</textarea></label></div><div class="picActions save">' +
          btn("print", "Cancel", "", id) +
          btn("savePrint", "Save changes", "primary") +
          "</div>"
        : "<p>" +
          h([m.taken, m.place].filter(Boolean).join(" · ")) +
          '</p><div class="picActions">' +
          btn("editPrint", "Tag & edit", "primary", id) +
          btn("original", "Download original", "", id) +
          "</div><p>" +
          h(m.caption) +
          "</p>" +
          faces
            .map((f, i) =>
              f.person
                ? btn(
                    "profile",
                    headshot(m, f) +
                      h(P(f.person).name) +
                      (f.portrait ? " · Portrait" : ""),
                    "relative",
                    f.person,
                  )
                : btn(
                    "editPrint",
                    "Identify face " + (i + 1),
                    "relative",
                    id + ":" + i,
                  ),
            )
            .join("")),
    edit ? () => openPrint(id, person) : null,
  );
  const img = $("#scene");
  img.onload = () => {
    if (img.isConnected) drawFaces();
  };
  if (edit)
    img.onclick = (e) => {
      const a = editing,
        index = a.index,
        old = faces[index],
        rect = img.getBoundingClientRect();
      const f = square(
        img,
        (e.clientX - rect.left) / rect.width,
        (e.clientY - rect.top) / rect.height,
        old ? Math.max(old.w, old.h) : 0.25,
        old?.person || a.person || "",
      );
      if (old) {
        f.person = old.person;
        Object.assign(old, f);
      } else {
        f.portrait = defaultPortrait(f.person, id);
        a.index = faces.push(f) - 1;
      }
      a.person = "";
      drawFaces();
    };
  drawFaces();
}
function drawFaces(boxOnly = false) {
  const { faces, index, edit, m, person } = editing;
  $("#boxes").innerHTML = faces
    .map(
      (f, i) =>
        '<button type="button" class="box ' +
        (i === index ? "selected" : "") +
        '" data-action="face" data-id="' +
        i +
        '" aria-label="' +
        h(f.person ? P(f.person).name : "Face " + (i + 1)) +
        '"><span>' +
        (i + 1) +
        "</span></button>",
    )
    .join("");
  document.querySelectorAll("#boxes .box").forEach((box, i) => {
    const f = faces[i];
    Object.assign(box.style, {
      left: f.x * 100 + "%",
      top: f.y * 100 + "%",
      width: f.w * 100 + "%",
      height: f.h * 100 + "%",
    });
  });
  if (!edit || boxOnly) return;
  let f = faces[index];
  if (!f) {
    $("#picker").innerHTML =
      "<small>" +
      (person
        ? "Choose the face of " + h(P(person).name)
        : "Select a box or tap the photo to add one.") +
      "</small>";
    return;
  }
  if (person && !f.person) {
    f.person = person;
    f.portrait = defaultPortrait(person, m.id);
    editing.person = "";
  }
  const options = (filter) =>
    '<option value="">Unidentified</option>' +
    d.people
      .filter((p) =>
        [p.name, p.native, p.aliases, p.birthName].some((n) =>
          n?.toLowerCase().includes(filter.toLowerCase()),
        ),
      )
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(
        (p) =>
          '<option value="' +
          h(p.id) +
          '" ' +
          (p.id === f.person ? "selected" : "") +
          ">" +
          h(p.name + " " + years(p)) +
          "</option>",
      )
      .join("");
  $("#picker").innerHTML =
    '<div class="faceRow"><span id="cropPreview">' +
    headshot(m, f) +
    "</span><label>Face " +
    (index + 1) +
    ' · crop size<input type="range" id="size" min="2" max="100" step=".1" value="' +
    100 * Math.max(f.w, f.h) +
    '"></label></div><input id="findName" placeholder="Filter by name" aria-label="Filter by name"><select id="tagName" aria-label="Identify person">' +
    options("") +
    '</select><div class="picActions"><label><input type="checkbox" id="portrait" ' +
    (f.portrait ? "checked" : "") +
    "> Use as portrait</label>" +
    btn("unbox", "Remove box", "plain") +
    "</div><small>Tap the image to reposition. Choose Add face for another person.</small>";
  $("#findName").oninput = (e) => {
    $("#tagName").innerHTML = options(e.target.value);
    $("#tagName").value = f.person;
  };
  $("#tagName").onchange = (e) => {
    f.person = e.target.value;
    f.portrait = defaultPortrait(f.person, m.id);
    $("#portrait").checked = f.portrait;
    drawFaces(true);
  };
  $("#portrait").onchange = (e) => (f.portrait = e.target.checked);
  $("#size").oninput = (e) => {
    const img = $("#scene");
    if (!img.naturalWidth) return;
    Object.assign(
      f,
      square(img, f.x + f.w / 2, f.y + f.h / 2, e.target.value / 100, f.person),
    );
    $("#cropPreview").innerHTML = headshot(m, f);
    drawFaces(true);
  };
}

function gallery(items) {
  return items.length
    ? '<div class="grid">' +
        items
          .map((m) =>
            btn(
              "photo",
              (m.mime === "application/pdf"
                ? I("FileText")
                : '<img loading="lazy" alt="" src="/api/file/' + m.id + '">') +
                h(m.title),
              "tile",
              m.id,
            ),
          )
          .join("") +
        "</div>"
    : '<p class="empty">No photos or documents yet. Open a profile to add one.</p>';
}
async function refresh() {
  d = demo ? demoFamily : await api("tree");
  if (
    first ||
    preference !== "family.start." + (demo ? "demo" : d.preferenceKey)
  ) {
    view = "atlas";
    startFamily();
    expanded = new Set([roots()[0]?.id]);
    first = false;
  }
  render();
}
function render() {
  disposeAtlas();
  main.className = isMap() ? "atlas-page" : "";
  header.innerHTML =
    '<div class="wrap">' +
    btn("atlas", logo, "home") +
    "<nav>" +
    [
      ["atlas", "Network", "Tree"],
      ["people", "Users", "People"],
      ...(demo ? [] : [["gallery", "Images", "Gallery"]]),
    ]
      .map(([v, n, t]) =>
        btn(
          v,
          I(n) + t,
          view === v ||
            (v === "atlas" && (view === "tree" || view === "family"))
            ? "active"
            : "",
        ),
      )
      .join("") +
    "</nav>" +
    (isMap()
      ? '<div class="phone-tools">' +
        icon("layouts", "Layers", "Tree layout") +
        icon("findPerson", "Search", "Search family") +
        (demo ? "" : icon("quickAdd", "Plus", d.admin ? "Add" : "Contribute")) +
        "</div>"
      : "") +
    (demo
      ? '<a href="/" class="exit-demo">' + I("ArrowLeft") + "Exit demo</a>"
      : btn(
          "menu",
          I(d.admin ? "ShieldCheck" : "UserRound") +
            "<span>" +
            (d.admin ? "Admin" : "Member") +
            "</span>" +
            I("ChevronDown") +
            '<span class="phone-menu">' +
            I("Menu") +
            "</span>",
          "account",
        )) +
    "</div>";
  if (isMap()) {
    toggleLayouts(false);
    header
      .querySelector(".account")
      ?.setAttribute("aria-label", d.admin ? "Admin menu" : "Member menu");
  }
  let title = {
    tree: ascending ? "Ancestors" : "Family tree",
    people: "People",
    gallery: "Gallery",
  }[view];
  main.innerHTML =
    (isMap() || view === "family" || view === "tree"
      ? '<div class="fc-switch">' +
        '<div role="group" aria-label="Tree layout">' +
        btn("atlas", "Tree", view === "atlas" ? "chosen" : "") +
        btn("family", "Family", view === "family" ? "chosen" : "") +
        btn("tree", "List", view === "tree" ? "chosen" : "") +
        "</div>" +
        (demo ? '<span class="demo-label">Demo</span>' : "") +
        "</div>"
      : "") +
    (view === "family" || isMap()
      ? ""
      : '<div class="hero"><h1>' +
        title +
        (demo && view !== "tree"
          ? '<span class="demo-label">Demo</span>'
          : "") +
        "</h1><div>" +
        (ascending
          ? I("Users") +
            (lineage(branchRoot).size - 1) +
            " recorded " +
            (lineage(branchRoot).size === 2 ? "ancestor" : "ancestors")
          : I("Users") +
            d.people.length +
            " people <b></b>" +
            I("Network") +
            roots().length +
            " branches") +
        "</div></div>") +
    '<div class="tools">' +
    (isMap()
      ? icon("stopSearch", "X", "Close search", "", "close-search")
      : "") +
    (view !== "gallery"
      ? '<label class="search">' +
        I("Search") +
        '<input type="search" aria-label="Search family" placeholder="Search by name" value="' +
        h(query) +
        '"></label><button aria-label="Expand or collapse all branches" id="expand" data-action="expand">' +
        I(expanded.size ? "ChevronsDownUp" : "ChevronsUpDown") +
        "<span>" +
        (expanded.size ? "Collapse all" : "Expand all") +
        "</span></button>"
      : "") +
    (demo
      ? ""
      : view === "gallery"
        ? '<div class="picActions">' +
          btn("upload", I("Plus") + "Upload photos", "primary") +
          btn("history", "History") +
          "</div>"
        : btn("add", I("Plus") + (d.admin ? "Add" : "Contribute"), "primary")) +
    "</div>" +
    (branchRoot
      ? btn("tree", I("ArrowLeft") + "All family branches", "back")
      : "") +
    (d.admin && d.storageWarning && view !== "gallery"
      ? btn(
          "storage",
          "Photo storage has reached 80% of the limit. Review usage",
          "full usage warn",
        )
      : "") +
    '<div id="results"></div><footer>' +
    (demo
      ? "Read-only demo · Fictional family"
      : I("LockKeyhole") + "Private family archive") +
    "</footer>";
  results();
}
function profile(k, openFact = "") {
  current = k;
  const p = P(k);
  function rel(lab, arr) {
    return arr.length ? "<h3>" + lab + "</h3>" + arr.join("") : "";
  }
  function related(key, kind) {
    let x = P(key);
    return btn(
      "profile",
      avatar(x) +
        "<span>" +
        h(x.name) +
        birthLabel(x) +
        "<small>" +
        h(kind) +
        "</small></span>" +
        I("ChevronRight"),
      "relative",
      key,
    );
  }
  const relatives =
    rel(
      "Parents",
      kin(k, 0, 2, true).map((l) => related(l.a, l.kind)),
    ) +
    rel(
      "Relationships",
      partners(k).map((l) =>
        related(other(l, k), [l.kind, l.detail].filter(Boolean).join(" · ")),
      ),
    ) +
    rel(
      "Children",
      kin(k, 0, 2).map((l) => related(l.b, l.kind === "Parent" ? "" : l.kind)),
    ) +
    rel(
      "Siblings",
      d.people
        .filter((x) => x.id !== k)
        .map((x) => {
          let shared = parents(k).filter((a) => parents(x.id).includes(a)),
            explicit = d.links.find(
              (l) =>
                types.indexOf(l.kind) > 6 &&
                other(l, k) === x.id &&
                [l.a, l.b].includes(k),
            );
          return explicit || shared.length
            ? related(
                x.id,
                explicit?.kind ||
                  (shared.length === 1 &&
                  parents(k).length > 1 &&
                  parents(x.id).length > 1
                    ? "Half-sibling"
                    : "Sibling"),
              )
            : "";
        })
        .filter(Boolean),
    );
  modal(
    "Profile",
    '<div class="bio">' +
      avatar(p) +
      "<h2>" +
      h(p.name) +
      "</h2>" +
      h(p.native) +
      nameDetails(p) +
      "<small>" +
      h(p.aliases) +
      "</small><small>" +
      h(p.status) +
      "</small></div>" +
      btn("centre", I("Network") + "Centre tree here", "full", k) +
      (starting !== k
        ? btn("setStart", "Set as my starting person", "full plain", k)
        : "") +
      (parents(k).length
        ? btn("ascend", I("Network") + "View ancestors", "full ancestors", k)
        : "") +
      (kids(k).length
        ? btn(
            "descend",
            I("Network") + "View descendants",
            "full descendants",
            k,
          )
        : "") +
      (demo
        ? ""
        : btn(
            "edit",
            I("Pencil") +
              (d.admin ? "Edit or add information" : "Suggest a change"),
            "primary full",
            k,
          )) +
      (demo
        ? ""
        : btn(
            "addRelative",
            I("Plus") + "Add relative",
            "full add-relative",
            k,
          )) +
      facts
        .map((f) => {
          let cs = d.claims.filter((c) => c.person === k && c.fact === f);
          return !cs.length
            ? ""
            : '<details data-fact="' +
                h(f) +
                '"' +
                (f === openFact ? " open" : "") +
                "><summary>" +
                f +
                "<strong>" +
                h(C(k, f)) +
                "</strong> · " +
                cs.length +
                " source" +
                (cs.length > 1 ? "s" : "") +
                "</summary>" +
                cs
                  .map(
                    (c) =>
                      '<div class="fact-row"><div>' +
                      h(c.value) +
                      (c.preferred
                        ? " ✓"
                        : d.admin
                          ? btn("prefer", "Make preferred", "plain", c.id)
                          : "") +
                      "<small>" +
                      h(c.source) +
                      " · " +
                      h(c.confidence) +
                      " confidence</small></div>" +
                      (d.admin
                        ? icon(
                            "removeClaim",
                            "X",
                            "Remove " + f + " · " + c.value + " · " + c.source,
                            c.id,
                            "remove-claim",
                          )
                        : "") +
                      "</div>",
                  )
                  .join("") +
                "</details>";
        })
        .join("") +
      (p.story
        ? '<h3>Life story</h3><p class="story">' + h(p.story) + "</p>"
        : "") +
      relatives +
      (demo
        ? ""
        : "<h3>Photos</h3>" +
          photoTiles(forPerson(k), k) +
          btn("upload", I("Plus") + "Upload photos", "relative", k)) +
      (media(k).length
        ? "<h3>Photos and documents</h3>" + gallery(media(k))
        : "") +
      (d.admin
        ? d.links
            .filter((l) => [l.a, l.b].includes(k))
            .map((l) =>
              btn(
                "unlink",
                "Remove " + h(l.kind) + " link with " + h(P(other(l, k)).name),
                "plain",
                l.id,
              ),
            )
            .join("")
        : ""),
  );
}
const input = (label, key, v = "", required = false) =>
  "<label>" +
  label +
  '<input name="' +
  key +
  '" value="' +
  h(v) +
  '" ' +
  (required ? "required" : "") +
  "></label>";
const select = (label, key, items, v, multi = false) =>
  "<label>" +
  label +
  '<select name="' +
  key +
  '" ' +
  (multi ? "multiple" : "") +
  ">" +
  items
    .map((x) => {
      let [id, name] = Array.isArray(x) ? x : [x, x];
      return (
        '<option value="' +
        h(id) +
        '" ' +
        ((multi ? v?.includes(id) : id === v) ? "selected" : "") +
        ">" +
        h(name) +
        "</option>"
      );
    })
    .join("") +
  "</select></label>";
const check = (text, key, v) =>
  '<label class="check"><input type="checkbox" name="' +
  key +
  '" ' +
  (v ? "checked" : "") +
  ">" +
  text +
  "</label>";
function relativeMenu(anchor) {
  current = anchor;
  modal(
    "Add relative",
    '<div class="kin-context">' +
      avatar(P(anchor)) +
      "<span><small>Related to</small><strong>" +
      h(P(anchor).name) +
      "</strong></span></div>" +
      ["child", "parent", "partner", "sibling", "other"]
        .map((key) => [key, roles[key]])
        .map(([key, role]) =>
          btn(
            "relation",
            role.label + I("ChevronRight"),
            "relative kin-choice",
            key,
          ),
        )
        .join(""),
    () => profile(anchor),
  );
}
function matchPeople(text, exclude) {
  const q = text.trim().toLowerCase();
  if (!q) return [];
  const score = (p) =>
    [
      p.name,
      p.native,
      p.birthName,
      p.birthNative,
      p.aliases,
      ...(p.formerSurnames || []).flatMap((n) => [
        n,
        p.name.split(" ")[0] + " " + n,
      ]),
    ].reduce((best, v) => {
      const s = v?.toLowerCase() || "";
      return Math.min(
        best,
        s === q ? 0 : s.startsWith(q) ? 1 : s.includes(q) ? 2 : 3,
      );
    }, 3);
  return d.people
    .filter((p) => p.id !== exclude && score(p) < 3)
    .sort((a, b) => score(a) - score(b) || a.name.localeCompare(b.name));
}
function relativeForm(role, anchor = "", draft = {}, review = null) {
  const standalone = role === "standalone",
    spec = roles[role],
    p = draft.profile || {};
  const title = standalone ? "New person" : "Add " + spec.label.toLowerCase();
  const candidates = relatedChoices(d.links, anchor, role);
  const currentPartners = partners(anchor).filter((l) =>
    ["Spouse", "Partner"].includes(l.kind),
  );
  const partnerIDs = [
    ...new Set(partners(anchor).map((l) => other(l, anchor))),
  ];
  const suggested =
    role === "child" && partnerIDs.length === 1 && currentPartners.length
      ? partnerIDs[0]
      : "";
  const second = draft.extra?.[0]?.person ?? (review ? "" : suggested);
  const otherOptions = d.people
    .filter((x) => x.id !== anchor)
    .sort(
      (a, b) =>
        Number(partnerIDs.includes(b.id)) - Number(partnerIDs.includes(a.id)) ||
        a.name.localeCompare(b.name),
    );
  const initialKind =
    draft.kind ?? (role === "other" ? "Former partner" : spec.kinds[0]);
  const roleHeading = {
    parent: "Parent role",
    child: "First parent’s role",
    partner: "Relationship",
    sibling: "Relationship",
    other: "Relationship to " + P(anchor)?.name,
  };
  const fieldLabel = {
    parent: "Also parent of these siblings",
    partner: "Also parent of these children",
    sibling: "Shared parents",
  };
  const more =
    role === "child"
      ? select(
          "Second parent",
          "second",
          [
            ["", "Unknown or not recorded"],
            ...otherOptions.map((person) => {
              const union = partners(anchor).find(
                (l) => other(l, anchor) === person.id,
              );
              return [
                person.id,
                person.name +
                  (union ? " · " + union.kind : "") +
                  (C(person.id, "Birth date")
                    ? " · " + C(person.id, "Birth date")
                    : ""),
              ];
            }),
          ],
          second,
        ) +
        '<details class="kin-roles" ' +
        (review ? "open" : "") +
        '><summary>Parent roles</summary><div class="kin-options">' +
        select(roleHeading[role], "kind", spec.kinds, initialKind) +
        '<div id="second-role">' +
        select(
          "Second parent’s role",
          "secondKind",
          parentKinds,
          draft.extra?.[0]?.kind,
        ) +
        "</div></div></details>"
      : candidates.length
        ? '<fieldset class="kin-extras"><legend>' +
          fieldLabel[role] +
          "</legend>" +
          candidates
            .map((o, i) => {
              const prior = draft.extra?.find((e) => e.person === o.person);
              const enabled = review
                ? !!prior
                : role === "sibling" && o.kind === "Parent";
              return (
                '<div class="kin-extra">' +
                check(
                  h(P(o.person).name) + " · " + years(P(o.person)),
                  "extra" + i,
                  enabled,
                ) +
                "<div " +
                (enabled ? "" : "hidden") +
                ">" +
                select(
                  "Parent role",
                  "role" + i,
                  parentKinds,
                  prior?.kind || o.kind,
                ) +
                "</div></div>"
              );
            })
            .join("") +
          "</fieldset>"
        : "";
  modal(
    review ? "Review · " + spec.label : title,
    '<form id="change" class="kin-form">' +
      (standalone
        ? ""
        : '<div class="kin-context">' +
          avatar(P(anchor)) +
          "<span><small>" +
          {
            child: "First parent",
            parent: "Child",
            partner: "Partner",
            sibling: "Sibling",
            other: "Related to",
          }[role] +
          "</small><strong>" +
          h(P(anchor).name) +
          "</strong></span></div>") +
      '<div id="kin-search">' +
      input(
        standalone ? "Full name" : "Name · find or add a person",
        "name",
        p.name,
        true,
      ) +
      '<div id="kin-matches" aria-live="polite"></div></div><div id="kin-existing" hidden></div>' +
      (standalone
        ? ""
        : '<section class="kin-options">' +
          (role === "child"
            ? ""
            : select(roleHeading[role], "kind", spec.kinds, initialKind)) +
          more +
          (role === "partner" || role === "other"
            ? input("Dates or notes (optional)", "detail", draft.detail)
            : "") +
          "</section>") +
      '<div id="kin-details">' +
      input("Birth date (optional)", "birthDate", p.birthDate) +
      "<small>A year or an approximate date is fine.</small>" +
      "<details " +
      (review ? "open" : "") +
      '><summary>More personal details</summary><div class="kin-options">' +
      input("Birthplace", "birthplace", p.birthplace) +
      input("Source for birth details", "source", p.source) +
      input("Birth name (full name)", "birthName", p.birthName) +
      input("Macedonian name", "native", p.native) +
      input("Birth name in Macedonian", "birthNative", p.birthNative) +
      input(
        "Former surnames (comma-separated)",
        "formerSurnames",
        (p.formerSurnames || []).join(", "),
      ) +
      input("Nicknames and other names", "aliases", p.aliases) +
      select("Status", "status", ["Unknown", "Living", "Deceased"], p.status) +
      '<label>Life story<textarea name="story">' +
      h(p.story) +
      "</textarea></label>" +
      check(
        "Show as a starting branch",
        "root",
        p.root ??
          (standalone ||
            role === "parent" ||
            (role === "sibling" && !candidates.length)),
      ) +
      "</div></details></div>" +
      '<div id="kin-summary" aria-live="polite"></div>' +
      '<div class="kin-buttons">' +
      (review ? btn("reject", "Reject", "plain", review) : "") +
      '<button class="primary"></button></div></form>',
    review ? admin : standalone ? () => choose() : () => relativeMenu(anchor),
  );
  const f = $("#change"),
    field = (name) => f.elements.namedItem(name);
  let existing = draft.existing || "",
    distinct = false;
  const name = field("name");
  const extra = () =>
    role === "child"
      ? field("second").value
        ? [{ person: field("second").value, kind: field("secondKind").value }]
        : []
      : candidates.flatMap((o, i) =>
          field("extra" + i).checked
            ? [{ person: o.person, kind: field("role" + i).value }]
            : [],
        );
  function payload() {
    const fields = Object.fromEntries(new FormData(f));
    return {
      type: "relative",
      role,
      anchor,
      existing,
      kind: fields.kind || "",
      detail: fields.detail || "",
      extra: extra(),
      profile: existing
        ? null
        : {
            name: fields.name.trim(),
            root: !!fields.root,
            native: fields.native,
            birthName: fields.birthName,
            birthNative: fields.birthNative,
            formerSurnames: fields.formerSurnames
              .split(",")
              .map((n) => n.trim())
              .filter(Boolean),
            aliases: fields.aliases,
            story: fields.story,
            status: fields.status,
            birthDate: fields.birthDate,
            birthplace: fields.birthplace,
            source: fields.source,
          },
    };
  }
  function summary() {
    if (role === "child") {
      $("#second-role").hidden = !field("second").value;
      for (const opt of field("second").options)
        opt.disabled = !!existing && opt.value === existing;
    }
    candidates.forEach((o, i) => {
      const box = field("extra" + i);
      box.disabled = existing === o.person;
      if (box.disabled) box.checked = false;
      box.closest(".kin-extra").lastElementChild.hidden = !box.checked;
    });
    const value = payload(),
      who = existing ? P(existing).name : name.value.trim() || "New person";
    const display = (k) => h(k ? P(k).name : who);
    const lines = relativeLinks(value, "").map(
      (l) =>
        display(l.a) +
        (l.kind === "Divorced"
          ? " · divorced from "
          : " · " + h(l.kind.toLowerCase()) + " of ") +
        display(l.b),
    );
    $("#kin-summary").innerHTML = lines.length
      ? "<strong>Connections</strong>" +
        lines.map((t) => "<div>" + t + "</div>").join("")
      : "";
    $("#change .primary").textContent = review
      ? "Approve and publish"
      : !d.admin
        ? "Submit for review"
        : existing
          ? "Link person"
          : standalone
            ? "Add person"
            : "Add " +
              (role === "other"
                ? "relative"
                : role === "partner"
                  ? "partner"
                  : role);
  }
  function matches() {
    name.required = !existing;
    $("#kin-search").hidden = !!existing;
    $("#kin-details").hidden = !!existing;
    const chosen = $("#kin-existing");
    chosen.hidden = !existing;
    const row = (p) =>
      avatar(p) +
      "<span>" +
      h(p.name) +
      "<small>" +
      years(p) +
      (p.native ? " · " + h(p.native) : "") +
      "</small></span>";
    if (existing) {
      chosen.innerHTML =
        '<div class="kin-context">' +
        row(P(existing)) +
        '<button type="button" class="plain">Change</button></div><small>Using this profile without changing its details.</small>';
      chosen.querySelector("button").onclick = () => {
        existing = "";
        distinct = false;
        matches();
        name.focus();
      };
    }
    const list = matchPeople(name.value, anchor),
      box = $("#kin-matches");
    box.innerHTML =
      existing || !list.length
        ? ""
        : distinct
          ? '<button type="button" class="plain" data-choice="show">Show possible matches</button>'
          : "<small>Possible matches · " +
            (standalone
              ? "open an existing profile"
              : "tap to link an existing person") +
            '</small><div class="kin-list">' +
            list
              .map(
                (p) =>
                  '<button type="button" class="relative" data-person="' +
                  h(p.id) +
                  '">' +
                  row(p) +
                  I("ChevronRight") +
                  "</button>",
              )
              .join("") +
            '</div><button type="button" class="plain" data-choice="create">Create a new person instead</button>';
    box.onclick = (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      if (b.dataset.person) {
        if (standalone) return profile(b.dataset.person);
        existing = b.dataset.person;
        if (role === "child" && field("second").value === existing)
          field("second").value = "";
      } else distinct = b.dataset.choice === "create";
      matches();
    };
    summary();
  }
  name.oninput = () => {
    distinct = false;
    matches();
  };
  f.onchange = (e) => {
    if (role === "sibling" && field("kind").value === "Half-sibling") {
      candidates.forEach((o, i) => {
        const box = field("extra" + i);
        if (
          e.target === field("kind") ||
          (e.target.name.startsWith("extra") && box !== e.target)
        )
          box.checked = false;
      });
    }
    summary();
  };
  f.saveRelative = async () => {
    if (!existing && !name.value.trim()) throw Error("Enter a name.");
    if (
      !existing &&
      !distinct &&
      matchPeople(name.value, anchor).some(
        (p) => p.name.toLowerCase() === name.value.trim().toLowerCase(),
      )
    ) {
      if (
        !confirm(
          "That name already exists. Create a separate person with the same name?",
        )
      )
        return;
    }
    const value = payload();
    const result = review
      ? await api("review", { id: review, approve: true, change: value })
      : await api("submit", value);
    dialog.close();
    if (anchor) expanded.add(anchor);
    await refresh();
    if (review) await admin();
    else if (result.personId) profile(result.personId);
    else if (anchor) profile(anchor);
    toast(
      d.admin
        ? "Changes published"
        : "Submitted together for administrator review",
    );
  };
  matches();
}

let choices = {
  profile: "Profile and life story",
  claim: "Fact or alternative claim",
  link: "Relationship",
  media: "Upload photos",
  new: "New person",
};
function choose(k) {
  current = k;
  modal(
    k ? P(k).name : d.admin ? "Add to archive" : "Contribute",
    Object.entries(choices)
      .filter(([a]) => !k || a !== "new")
      .map(([a, label]) =>
        a === "media"
          ? btn("upload", label + I("ChevronRight"), "relative", k)
          : btn("form", label + I("ChevronRight"), "relative", a),
      )
      .join(""),
    k ? () => profile(k) : null,
  );
}
function form(type, x = {}, review = null) {
  pending = review;
  let p = review
    ? { ...(type === "profile" ? P(x.person) : {}), ...x }
    : type === "profile" && current
      ? P(current)
      : x;
  let people = d.people.map((p) => [p.id, p.name]);
  let html =
    type === "new"
      ? ""
      : select(
          type === "link" ? "From person" : "Person",
          "person",
          people,
          x.person || current,
        );
  if (["profile", "new"].includes(type))
    html +=
      input("Full name", "name", p.name, true) +
      input("Macedonian name", "native", p.native) +
      input("Birth name (full name)", "birthName", p.birthName) +
      input("Birth name in Macedonian", "birthNative", p.birthNative) +
      input(
        "Former surnames (comma-separated)",
        "formerSurnames",
        (p.formerSurnames || []).join(", "),
      ) +
      input("Nicknames and other names", "aliases", p.aliases) +
      select("Status", "status", ["Unknown", "Living", "Deceased"], p.status) +
      '<label>Life story<textarea name="story">' +
      h(p.story) +
      "</textarea></label>" +
      check("Show as a starting branch", "root", p.root || !d.people.length);
  if (type === "claim")
    html +=
      select("Fact", "fact", facts, x.fact) +
      input("Value (can be approximate)", "value", x.value, true) +
      input("Source", "source", x.source, true) +
      select(
        "Confidence",
        "confidence",
        ["Medium", "High", "Low"],
        x.confidence,
      ) +
      check("Use as preferred value", "preferred", x.preferred);
  if (type === "link")
    html +=
      select("Relationship to next person", "kind", types, x.kind) +
      select(
        "To person",
        "b",
        people,
        x.b || people.find(([k]) => k !== (current || people[0][0]))?.[0],
      ) +
      input("Dates or details", "detail", x.detail);
  if (type === "media")
    html +=
      (review
        ? '<a target="_blank" rel="noopener" href="/api/file/' +
          x.file +
          '">Inspect attachment</a>'
        : '<label>JPEG, PNG or PDF up to 3 MB<input type="file" required accept="image/png,image/jpeg,application/pdf"></label>') +
      input("Caption", "title", x.title, true) +
      select("Also tag", "tags", people, x.tags, true) +
      check("Use as portrait for tagged people", "portrait", x.portrait);
  modal(
    choices[type],
    '<form id="change"><input name="type" type="hidden" value="' +
      type +
      '">' +
      html +
      '<button class="primary">' +
      (review
        ? "Approve and publish"
        : d.admin
          ? "Save"
          : "Submit for review") +
      "</button>" +
      (review ? btn("reject", "Reject submission", "plain", review) : "") +
      "</form>",
    review ? admin : () => choose(current),
  );
  if (type === "profile" && !review)
    $("select[name=person]").onchange = (e) => {
      current = e.target.value;
      form(type);
    };
}
function proposalTitle(x) {
  if (x.type !== "relative") return choices[x.type];
  return h(
    [
      roles[x.role].label,
      x.existing ? P(x.existing)?.name : x.profile.name,
      P(x.anchor)?.name,
    ]
      .filter(Boolean)
      .join(" · "),
  );
}
async function admin() {
  adminData = await api("admin");
  let { queue, tokens, audit, owner } = adminData;
  modal(
    "Administration",
    btn("storage", "Photo storage", "relative") +
      "<h3>Pending review (" +
      queue.length +
      ")</h3>" +
      queue
        .map((q) =>
          btn(
            "review",
            h(q.label) +
              " · " +
              proposalTitle(JSON.parse(q.body)) +
              I("ChevronRight"),
            "relative",
            q.id,
          ),
        )
        .join("") +
      (owner
        ? "<h3>Invitations</h3>" +
          tokens
            .map(
              (t) =>
                '<div class="bar"><span>' +
                h(t.label) +
                "<small>" +
                (t.admin ? "Admin · " : "Member · ") +
                (t.lastUsed
                  ? new Date(t.lastUsed).toLocaleString()
                  : "Unused") +
                "</small></span>" +
                (t.revoked ? "Revoked" : btn("revoke", "Revoke", "", t.id)) +
                "</div>",
            )
            .join("") +
          '<form id="invite">' +
          input("Person or household", "label", "", true) +
          select(
            "Starting person (optional)",
            "startPerson",
            [
              ["", "Let them choose"],
              ...[...d.people]
                .sort((a, b) => a.name.localeCompare(b.name))
                .map((p) => [
                  p.id,
                  p.name +
                    (C(p.id, "Birth date")
                      ? " · " + C(p.id, "Birth date")
                      : ""),
                ]),
            ],
            "",
          ) +
          check("Grant admin access", "admin", false) +
          "<small>Admins publish edits immediately, review suggestions, import and export records, and manage photo storage. Only the passkey owner manages invitations.</small>" +
          "<button>Issue token</button></form>"
        : "") +
      '<h3>Export and backup</h3><div class="bar">' +
      btn("json", "JSON") +
      btn("ged", "GEDCOM") +
      btn("archive", "Full ZIP") +
      '</div><h3>Import records</h3><form id="import"><input type="file" required accept=".json,.ged">' +
      check("Replace current people and relationships", "replace") +
      "<button>Import</button></form><details><summary>Recent activity</summary>" +
      audit
        .map(
          (a) =>
            "<p>" +
            h(a.event) +
            "<small>" +
            new Date(a.time).toLocaleString() +
            " · " +
            h(tokens.find((t) => t.id === a.actor)?.label || a.actor) +
            "</small>" +
            h(a.detail) +
            "</p>",
        )
        .join("") +
      "</details>",
  );
}
function download(data, name) {
  let a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data]));
  a.download = "family." + name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
function read(file) {
  return new Promise((ok, no) => {
    let r = new FileReader();
    r.onload = () => ok(r.result.split(",")[1]);
    r.onerror = no;
    r.readAsDataURL(file);
  });
}
async function execute(fn) {
  try {
    await fn();
  } catch (e) {
    if (dialog.open) {
      dialog.querySelector(".error")?.remove();
      let p = document.createElement("p");
      p.className = "error";
      p.textContent = e.message;
      dialog.append(p);
      p.scrollIntoView();
    } else toast(e.message);
  }
}
document.oninput = (e) => {
  if (e.target.id === "startSearch") {
    $("#startOptions").innerHTML = startOptions(e.target.value);
    return;
  }
  if (e.target.id === "filterPhotos") {
    const q = e.target.value.toLowerCase().trim();
    $("#prints").innerHTML =
      photoTiles(
        album().filter((m) =>
          [
            m.title,
            m.caption,
            m.taken,
            m.place,
            ...m.faces.flatMap((f) =>
              f.person
                ? [P(f.person).name, P(f.person).native, P(f.person).birthName]
                : [],
            ),
          ].some((x) => x?.toLowerCase().includes(q)),
        ),
      ) || '<p class="empty">No matching photos</p>';
    return;
  }
  if (e.target.type === "search") {
    query = e.target.value;
    if (atlas) return searchAtlas(query);
    if (isMap() && $("#startSearch")) {
      $("#startSearch").value = query;
      $("#startOptions").innerHTML = startOptions(query);
      return;
    }
    results();
  }
};
document.onsubmit = (e) => {
  e.preventDefault();
  let f = e.target,
    fields = new FormData(f),
    x = Object.fromEntries(fields);
  execute(async () => {
    let submit = f.querySelector("button:not([type=button])");
    submit.disabled = true;
    try {
      if (f.saveRelative) return await f.saveRelative();
      switch (f.id) {
        case "registration":
          if (!enrollment) throw Error("Open your private setup link.");
          await pass(enrollment);
          enrollment = null;
          history.replaceState(null, "", "/");
          document.title = "Our Family";
          toast("Passkey saved. Administrator setup is now closed.");
          break;
        case "login":
          await api("login", x);
          await refresh();
          break;

        case "invite": {
          x.admin = fields.has("admin");
          if (
            x.admin &&
            !confirm(
              "Grant admin access to " +
                x.label +
                "? Anyone with this token can edit the tree without review.",
            )
          )
            return;
          let v = await api("invite", x);
          modal(
            x.admin
              ? "Copy this admin token now"
              : "Copy this member token now",
            "<p>It will only be shown once.</p><textarea readonly>" +
              h(v.token) +
              "</textarea>" +
              btn("admin", "Done"),
          );
          break;
        }
        case "import":
          if (x.replace && !confirm("Replace all current family records?"))
            return;
          await api("import", {
            text: await f.querySelector("[type=file]").files[0].text(),
            replace: !!x.replace,
          });
          await refresh();
          await admin();
          break;
        case "change":
          if ("formerSurnames" in x)
            x.formerSurnames = x.formerSurnames
              .split(",")
              .map((n) => n.trim())
              .filter(Boolean);
          if (x.type === "media") {
            x.tags = fields.getAll("tags");
            if (!pending) {
              let file = f.querySelector("[type=file]").files[0];
              if (file.size > 3200000) throw Error("File too large");
              x.data = await read(file);
            }
          }
          if (pending)
            await api("review", { approve: true, id: pending, change: x });
          else await api("submit", x);
          dialog.close();
          await refresh();
          if (pending) await admin();
          toast(
            d.admin
              ? "Changes published"
              : "Submitted for administrator review",
          );
          break;
      }
    } finally {
      submit.disabled = false;
    }
  });
};
function closeTreeSearch() {
  if (!main.classList.contains("finding")) return;
  main.classList.remove("finding");
  $(".search input").value = query = "";
  if (atlas) searchAtlas("");
}
function toggleLayouts(open) {
  main.classList.toggle("layouts-open", open);
  header
    .querySelector("[data-action=layouts]")
    ?.setAttribute("aria-expanded", String(open));
}
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || dialog.open) return;
  if (main.classList.contains("finding")) {
    closeTreeSearch();
    header.querySelector("[data-action=findPerson]")?.focus();
  } else if (main.classList.contains("layouts-open")) {
    toggleLayouts(false);
    header.querySelector("[data-action=layouts]")?.focus();
  }
});
document.addEventListener("pointerdown", (e) => {
  if (
    main.classList.contains("layouts-open") &&
    !e.target.closest(".fc-switch,[data-action=layouts]")
  )
    toggleLayouts(false);
  if (
    main.classList.contains("finding") &&
    !e.target.closest(".tools,#mapMatches,dialog")
  )
    closeTreeSearch();
});
document.onclick = (e) => {
  let el = e.target.closest("[data-action]");
  if (!el) return;
  let { action: a, id: k } = el.dataset;
  execute(async () => {
    switch (a) {
      case "layouts":
        toggleLayouts(!main.classList.contains("layouts-open"));
        if (main.classList.contains("layouts-open"))
          $(".fc-switch .chosen").focus();
        return;
      case "findPerson":
        main.classList.add("finding");
        $(".search input").focus();
        return;
      case "stopSearch":
        closeTreeSearch();
        return;
      case "storage":
        return usage(true);
      case "cap":
        await api("budget", { limit: Number($("#cap").value) });
        dialog.close();
        await refresh();
        return;
      case "history":
        return historyPage(k);
      case "upload":
        return uploader(k);
      case "sendPhotos":
        return sendPhotos(k);
      case "print":
        return openPrint(...k.split(":"));
      case "editPrint": {
        const [id, i] = k.split(":");
        openPrint(id, "", true);
        if (i != null) {
          editing.index = Number(i);
          drawFaces();
        }
        return;
      }
      case "original": {
        const m = editing.m;
        el.disabled = true;
        try {
          const link = document.createElement("a");
          link.href = URL.createObjectURL(await original(m));
          link.download = m.title + "." + m.mime.split("/")[1];
          link.click();
          setTimeout(() => URL.revokeObjectURL(link.href), 60000);
        } finally {
          el.disabled = false;
        }
        return;
      }
      case "face": {
        const f = editing.faces[k];
        if (!editing.edit) {
          if (f.person) return profile(f.person);
          openPrint(editing.m.id, "", true);
        }
        editing.index = Number(k);
        drawFaces();
        return;
      }
      case "detect": {
        const a = editing,
          img = $("#scene");
        el.disabled = true;
        el.textContent = "Looking…";
        try {
          await img.decode();
          const found = await suggest(img);
          if (!el.isConnected) return;
          const before = a.faces.length;
          for (const f of found)
            if (
              !a.faces.some(
                (b) =>
                  Math.abs(b.x + b.w / 2 - f.x - f.w / 2) < b.w / 2 &&
                  Math.abs(b.y + b.h / 2 - f.y - f.h / 2) < b.h / 2,
              )
            )
              a.faces.push(f);
          drawFaces();
          $(".hint").textContent =
            a.faces.length -
            before +
            " new faces found. Tap the photo to tag manually.";
        } catch {
          throw Error("Detection unavailable. Tap the photo to add a face.");
        } finally {
          el.disabled = false;
          el.textContent = "Find faces";
        }
        return;
      }
      case "addBox":
        editing.index = -1;
        drawFaces();
        return;
      case "unbox":
        editing.faces.splice(editing.index, 1);
        editing.index = -1;
        drawFaces();
        return;
      case "savePrint": {
        const { m, faces } = editing;
        if (faces.some((f) => f.portrait && !f.person))
          throw Error("Choose a person for each portrait.");
        el.disabled = true;
        try {
          await api("editPhoto", {
            id: m.id,
            revision: m.revision,
            faces: faces.map((f) => ({
              ...f,
              expectedPortrait:
                d.portraits.find((t) => t.person === f.person)?.photo || null,
            })),
            ...Object.fromEntries(
              ["title", "caption", "taken", "place"].map((key) => [
                key,
                $("#pic-" + key).value,
              ]),
            ),
          });
          await refresh();
          openPrint(m.id);
        } finally {
          el.disabled = false;
        }
        return;
      }
      case "locate":
      case "centre":
        if (a === "centre" && view !== "family" && !isMap()) {
          dialog.close();
          view = "atlas";
          query = "";
          branchRoot = null;
          ascending = false;
          centre = k;
          mapState = null;
          if (!starting) starting = "@browse";
          render();
          window.scrollTo(0, 0);
          return atlas?.focus(k);
        }
        if (isMap() && atlas) {
          dialog.close();
          const input = $(".search input");
          input.value = query = "";
          input.blur();
          searchAtlas("");
          closeTreeSearch();
          return atlas.focus(k);
        }
        return centreOn(k, true, el);
      case "homeCentre":
        return centreOn(starting);
      case "familyBack":
        return centreOn(familyTrail.pop(), false);
      case "pickCentre":
        modal("Starting person", pickStart());
        return;
      case "setStart":
        return setStart(k);
      case "atlas":
      case "family":
        view = a;
        branchRoot = null;
        ascending = false;
        query = "";
        render();
        window.scrollTo(0, 0);
        return;
      case "ascend":
      case "descend":
        ascending = a === "ascend";
        dialog.close();
        branchRoot = k;
        expanded = new Set([k]);
        view = "tree";
        query = "";
        render();
        window.scrollTo(0, 0);
        break;
      case "tree":
      case "gallery":
      case "people":
        if (branchRoot) expanded = new Set([roots()[0]?.id]);
        ascending = false;
        branchRoot = null;
        view = a;
        query = "";
        render();
        break;
      case "expand":
        expanded = expanded.size
          ? new Set()
          : new Set(d.people.map((p) => p.id));
        render();
        break;
      case "toggle":
        if (expanded.has(k)) expanded.delete(k);
        else expanded.add(k);
        render();
        break;
      case "eye": {
        let inp = $(".entry input");
        inp.type = inp.type === "password" ? "text" : "password";
        el.innerHTML = I(inp.type === "text" ? "EyeOff" : "Eye");
        break;
      }
      case "profile":
        profile(k);
        break;
      case "photo": {
        let m = d.media.find((x) => x.id === k);
        modal(
          m.title,
          (m.mime === "application/pdf"
            ? ""
            : '<img alt="" class="photo" src="/api/file/' + k + '">') +
            '<a href="/api/file/' +
            k +
            '" download>Download</a>' +
            d.tags
              .filter((t) => t.media === k)
              .map((t) =>
                btn("profile", h(P(t.person).name), "plain", t.person),
              )
              .join(""),
        );
        break;
      }
      case "close":
        dialog.close();
        break;
      case "menu":
        modal(
          "Account",
          (d.admin
            ? btn("admin", I("Settings") + "Administration", "relative")
            : btn(
                "pass",
                I("KeyRound") + "Administrator sign in",
                "relative",
              )) + btn("logout", I("LogOut") + "Sign out", "relative"),
        );
        break;
      case "pass":
        await pass();
        dialog.close();
        break;
      case "logout":
        await api("logout", {});
        login();
        break;
      case "quickAdd":
      case "add":
        choose();
        break;
      case "edit":
        choose(k);
        break;
      case "addRelative":
        return relativeMenu(k);
      case "relation":
        return relativeForm(k, current);
      case "form":
        if (k === "new") return relativeForm("standalone");
        form(k);
        break;
      case "admin":
        await admin();
        break;
      case "review": {
        let x = JSON.parse(adminData.queue.find((q) => q.id === k).body);
        if (x.type === "relative") return relativeForm(x.role, x.anchor, x, k);
        form(x.type, x, k);
        break;
      }
      case "revoke":
      case "reject":
        if (
          confirm(
            a === "reject"
              ? "Reject this contribution?"
              : "Revoke access on every device?",
          )
        ) {
          await api(a === "reject" ? "review" : a, { id: k });
          await admin();
        }
        break;
      case "removeClaim":
      case "prefer": {
        const c = d.claims.find((t) => t.id === k);
        if (!c) return;
        if (a === "removeClaim") {
          const next =
            c.preferred &&
            d.claims.find(
              (t) => t.id !== k && t.person === c.person && t.fact === c.fact,
            );
          const message =
            "Remove " +
            c.fact +
            " “" +
            c.value +
            "” from " +
            P(c.person).name +
            "’s profile?" +
            (c.source ? "\nSource: " + c.source : "") +
            (next ? "\n\n“" + next.value + "” will become preferred." : "");
          if (!confirm(message)) return;
          await api(a, { ...c, replacement: next?.id ?? null });
        } else await api(a, { id: k });
        await refresh();
        profile(c.person, c.fact);
        dialog
          .querySelector("details[open]")
          ?.scrollIntoView({ block: "nearest" });
        break;
      }
      case "unlink":
        if (confirm("Remove this relationship?")) {
          await api(a, { id: k });
          await refresh();
          profile(current);
        }
        break;
      case "json":
      case "ged":
      case "archive": {
        let { admin, ...tree } = await api("tree"),
          json = JSON.stringify(tree, null, 2);
        if (a === "json") return download(json, "json");
        let { ged } = await api("ged");
        if (a === "ged") return download(ged, "ged");
        let files = {
          "family.json": strToU8(json),
          "family.ged": strToU8(ged),
        };
        if (tree.photos.reduce((n, m) => n + m.bytes, 0) > 250000000)
          throw Error(
            "Archive too large for one browser download. Download originals from Gallery.",
          );
        for (const m of tree.photos)
          files[m.id + "." + m.mime.split("/")[1]] = new Uint8Array(
            await (await original(m)).arrayBuffer(),
          );
        for (let m of tree.media) {
          let r = await fetch("/api/file/" + m.id);
          if (!r.ok) throw Error("Could not download archive");
          files[m.id + "." + m.mime.split("/")[1]] = new Uint8Array(
            await r.arrayBuffer(),
          );
        }
        download(zipSync(files, { level: 1 }), "zip");
        break;
      }
    }
  });
};
let enrollment;
async function adminSetup() {
  document.title = "Administrator setup · Our Family";
  main.className = "gate";
  enrollment = location.hash.match(/^#enroll=([a-zA-Z0-9_-]{32})$/)?.[1];
  if (location.hash) history.replaceState(null, "", location.pathname);
  const { available } = await api("setup-status");
  const content = !available
    ? "<p>Administrator setup is closed.</p>"
    : !enrollment
      ? "<p>Open your private setup link to create the administrator passkey.</p>"
      : '<p>Your device will ask where to save the passkey.</p><aside class="warning">' +
        I("LockKeyhole") +
        "<span><strong>Save your passkey securely.</strong> You can only create it once. Our Family cannot retrieve it for you.</span></aside>" +
        '<form id="registration" method="post"><button class="primary">' +
        I("KeyRound") +
        "Generate admin passkey</button></form>";
  main.innerHTML =
    '<section class="welcome"><div class="land"></div><div class="intro">' +
    logo +
    "<h2>Administrator setup</h2>" +
    content +
    '<a class="plain" href="/">Back to sign in</a></div></section>';
}
if (["/admin-setup", "/admin-setup/"].includes(location.pathname)) {
  window.addEventListener("hashchange", () => {
    if (location.hash) location.reload();
  });
  adminSetup().catch(() => {
    main.textContent = "Setup is temporarily unavailable. Please try again.";
  });
} else
  refresh().catch((e) => {
    login();
    if (e.message !== "Sign in to continue") toast(e.message);
  });
