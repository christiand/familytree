import { types } from "./types.mjs";
import { mountAtlas } from "./atlas.mjs";

const colors = [
  "#87542c",
  "#336b99",
  "#955178",
  "#657730",
  "#327671",
  "#7058a2",
];
const distinct = (items) => [...new Set(items)];
const surname = (name) => name?.trim().split(/\s+/).slice(1).join(" ") || "";
const birth = (p) => surname(p.birthName) || surname(p.birthNative);

// Recompute from the accepted records on every refresh. Membership is a view,
// not a property of a person: the same ID may appear in multiple lineages.
export function familyPlanes(data, homeId) {
  const people = new Map(data.people.map((p) => [p.id, p]));
  const peopleList = [...people.keys()];
  const parents = new Map(),
    children = new Map(),
    mates = new Map(),
    siblings = new Map(),
    biological = new Map();
  function add(map, id, relative) {
    if (!map.has(id)) map.set(id, new Set());
    map.get(id).add(relative);
  }
  const get = (m, id) => [...(m.get(id) || [])];
  for (const { a, b, kind } of data.links) {
    const t = types.indexOf(kind);
    if (t < 0 || !people.has(a) || !people.has(b)) continue;
    if (t < 3) {
      add(children, a, b);
      add(parents, b, a);
      if (!t) add(biological, b, a);
    } else {
      const pairs = t < 7 ? mates : siblings;
      add(pairs, a, b);
      add(pairs, b, a);
    }
  }
  const up = (id) => get(parents, id),
    down = (id) => get(children, id);
  const partners = (id) =>
    distinct([...get(mates, id), ...down(id).flatMap(up)]).filter(
      (k) => k !== id,
    );
  const sibs = (id) =>
    distinct([...get(siblings, id), ...up(id).flatMap(down)]).filter(
      (k) => k !== id,
    );
  const fathers = new Set(
    data.claims
      .filter(
        (c) =>
          c.preferred &&
          c.fact === "Gender" &&
          /^(m|male|man|машки|маж)$/iu.test(c.value.trim()),
      )
      .map((c) => c.person),
  );
  function origin(id) {
    const seen = new Set();
    while (!seen.has(id)) {
      seen.add(id);
      const ps = get(biological, id);
      const options = ps.length ? ps : up(id);
      if (!options.length) return [id, ...get(siblings, id)].sort();
      const dads = options.filter((k) => fathers.has(k));
      if (options.length > 1 && dads.length !== 1) return options.sort();
      id = dads[0] || options[0];
    }
    return [id];
  }
  function relatives(roots) {
    const blood = new Set(roots);
    for (const id of blood) for (const child of down(id)) blood.add(child);
    const members = new Set(blood);
    for (const id of blood) for (const k of partners(id)) members.add(k);
    return { members, blood };
  }
  const home = {
    key: "home",
    title: "My family",
    anchor: homeId,
    color: "#235b47",
    members: new Set([
      homeId,
      ...up(homeId),
      ...sibs(homeId),
      ...partners(homeId),
      ...down(homeId),
    ]),
  };
  // On Home, reveal one generation at a time. Only bring in the other
  // parents of these children, not their unrelated households.
  const branches = new Map();
  const candidates = new Set([...sibs(homeId), ...down(homeId)]);
  for (const id of candidates) {
    const children = down(id).filter((k) => !home.members.has(k));
    if (!children.length) continue;
    branches.set(id, children);
    for (const child of children) candidates.add(child);
  }
  function household(open) {
    const members = new Set(home.members);
    for (const id of members) {
      if (!open.has(id)) continue;
      for (const child of branches.get(id) || []) {
        members.add(child);
        for (const parent of up(child)) members.add(parent);
      }
    }
    return members;
  }
  const planes = new Map([[home.key, home]]),
    byPerson = new Map();
  const overrides = new Map((data.planes || []).map((v) => [v.anchor, v]));
  const groups = new Map();
  for (const id of peopleList) {
    const roots = origin(id);
    const key = JSON.stringify(roots);
    if (!groups.has(key)) groups.set(key, { roots, seeds: [] });
    groups.get(key).seeds.push(id);
  }
  const signatures = new Map();
  function register(roots, seeds, custom) {
    const anchor = custom?.anchor || seeds[0];
    const founders = custom
      ? [custom.first, custom.second].filter(Boolean)
      : roots;
    const { members, blood } = relatives(founders);
    if (members.size < 2) return;
    const signature = JSON.stringify([...members].sort());
    let plane = signatures.get(signature);
    if (!plane) {
      const founder = people.get(founders[0]);
      const label =
        birth(founder) ||
        surname(founder.name) ||
        seeds.map((id) => birth(people.get(id))).find(Boolean);
      const title =
        custom?.name ||
        (label ? label + " family" : founder.name + "’s family");
      const key = custom ? "override:" + anchor : JSON.stringify(roots);
      plane = {
        key,
        title,
        anchor,
        founders,
        members,
        blood,
        custom,
        color: custom?.color || colors[signatures.size % colors.length],
      };
      signatures.set(signature, plane);
      planes.set(key, plane);
    }
    for (const id of seeds)
      if (members.has(id) && !byPerson.has(id)) byPerson.set(id, plane);
  }
  for (const v of overrides.values()) {
    const roots = origin(v.anchor);
    register(roots, groups.get(JSON.stringify(roots)).seeds, v);
  }
  // Prefer a couple's common family over duplicate single-founder entries.
  for (const { roots, seeds } of [...groups.values()].sort(
    (a, b) => b.roots.length - a.roots.length,
  )) {
    if (seeds.every((id) => byPerson.has(id))) continue;
    if (
      roots.length === 1 &&
      !down(roots[0]).length &&
      !get(siblings, roots[0]).length
    )
      continue;
    register(roots, seeds);
  }
  function gateway(id, plane) {
    const dest = byPerson.get(id);
    if (!dest || dest === plane || !dest.members.has(id)) return;
    if (![...dest.members].some((k) => !plane.members.has(k))) return;
    // A shared child alone is not evidence of a spouse's birth family.
    if (
      plane === home &&
      (id === homeId || down(homeId).includes(id) || sibs(homeId).includes(id))
    )
      return;
    if (
      !dest.custom &&
      !up(id).length &&
      !get(siblings, id).length &&
      !(plane === home && up(homeId).includes(id))
    )
      return;
    if (plane !== home && plane.blood.has(id) && !plane.founders.includes(id))
      return;
    return dest;
  }
  function visible(plane, folded) {
    if (plane === home) return household(folded);
    const hidden = new Set(
      [...folded]
        .filter((id) => plane.blood.has(id))
        .flatMap((id) => descendants(id, plane)),
    );
    const ids = new Set();
    for (const id of plane.blood)
      if (!hidden.has(id)) {
        ids.add(id);
        for (const mate of partners(id)) if (!hidden.has(mate)) ids.add(mate);
      }
    return ids;
  }
  function descendants(id, plane) {
    const ids = new Set(down(id));
    for (const k of ids) for (const child of down(k)) ids.add(child);
    return [...ids].filter((k) => plane.members.has(k));
  }
  return {
    people,
    home,
    branches,
    planes,
    byPerson,
    gateway,
    visible,
    descendants,
    up,
  };
}

export function mountPlanes(host, opts) {
  const { data, h, icon, modal, dialog, state, preference } = opts;
  const anchor = [opts.home, state?.anchor, opts.focus, data.people[0].id].find(
    (id) => data.people.some((p) => p.id === id),
  );
  const model = familyPlanes(data, anchor);
  const { people, home, planes } = model;
  const find = (k) => planes.get(k);
  let current = find(state?.key) || model.byPerson.get(state?.person) || home;
  let trail = (state?.trail || []).filter((item) => find(item.key)),
    map,
    visible,
    folded,
    busy = false,
    disposed = false;
  const $ = (s) => host.querySelector(s);
  const entry = () => ({ key: current.key, saved: map.snapshot() });
  const storageKey = () =>
    preference + ".branches." + JSON.stringify([anchor, current.key]);
  function draw(id, saved, reveal = false, toggled) {
    const expanded = !!$(".expanded-map");
    map?.destroy();
    folded = toggled || new Set();
    if (!toggled)
      try {
        folded = new Set(
          JSON.parse(localStorage.getItem(storageKey()) || "[]"),
        );
      } catch {}
    visible = model.visible(current, folded);
    if (
      current !== home &&
      reveal &&
      !visible.has(id) &&
      current.members.has(id)
    ) {
      for (const k of folded)
        if (model.descendants(k, current).includes(id)) folded.delete(k);
      visible = model.visible(current, folded);
    }
    if (!visible.has(id))
      id = visible.has(current.anchor) ? current.anchor : [...visible][0];
    opts.onSelect(id);
    map = mountAtlas(host, {
      ...opts,
      home: opts.home,
      focus: id,
      state: saved,
      spatial: true,
      extended: current !== home,
      decorate,
      data: {
        people: data.people.filter((p) => visible.has(p.id)),
        links: data.links.filter((l) => visible.has(l.a) && visible.has(l.b)),
      },
    });
    if (expanded) $("[data-map=expandMap]").click();
    const bar = document.createElement("div");
    bar.className = "plane-toolbar";
    bar.style.setProperty("--tone", current.color);
    bar.innerHTML =
      '<button class="plane-back" aria-label="Back">' +
      icon("ArrowLeft") +
      '<span>Back</span></button><button class="plane-menu" aria-label="Browse families"><span>' +
      h(current.title) +
      "</span>" +
      icon("ChevronDown") +
      '</button><button class="plane-home" aria-label="Home">' +
      icon("House") +
      "<span>Home</span></button>";
    $(".atlas").prepend(bar);
    $(".plane-menu").onclick = menu;
    $(".plane-back").disabled = !trail.length;
    $(".plane-back").onclick = () => back(trail.length - 1);
    $(".plane-home").onclick = () => turn(home, anchor);
  }
  function rememberBranches() {
    try {
      localStorage.setItem(storageKey(), JSON.stringify([...folded]));
    } catch {}
  }
  // Match people across layouts and hold the tapped portrait still.
  let elements;
  function redrawBranch(id) {
    const old = $(".world"),
      before = elements,
      camera = map.snapshot().camera;
    const parent = before.get("pin:" + id);
    const x = (el) => parseFloat(el.style.left),
      y = (el) => parseFloat(el.style.top);
    rememberBranches();
    draw(current === home ? anchor : id, null, false, folded);
    const next = elements.get("pin:" + id);
    const dx = x(next) - x(parent),
      dy = y(next) - y(parent);
    map.restoreView(camera, dx, dy);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || !old.animate)
      return;
    const world = $(".world");
    const animations = [];
    const play = (el, frames) =>
      animations.push(
        el.animate(frames, {
          duration: 280,
          easing: "cubic-bezier(.35,0,.2,1)",
        }),
      );
    // Show the direction of the branch without flying across distant rows.
    function tucked(el, root) {
      const vx = x(root) - x(el),
        vy = y(root) - y(el);
      const amount = Math.min(0.38, 112 / (Math.hypot(vx, vy) || 1));
      return {
        opacity: 0,
        translate: vx * amount + "px " + vy * amount + "px",
      };
    }
    const shown = { opacity: 1, translate: "0px 0px" };
    for (const [key, el] of elements) {
      const prev = before.get(key);
      if (!prev) {
        play(el, [tucked(el, next), shown]);
        continue;
      }
      const left = x(prev) + dx - x(el),
        top = y(prev) + dy - y(el);
      if (left || top)
        play(el, [
          { translate: left + "px " + top + "px" },
          { translate: "0px 0px" },
        ]);
      prev.remove();
    }
    for (const [key, el] of before)
      if (!elements.has(key)) play(el, [shown, tucked(el, parent)]);
    old.querySelector(".departing")?.remove();
    old.classList.add("departing");
    old.inert = true;
    old.style.transform = "translate(" + dx + "px," + dy + "px)";
    world.prepend(old);
    play(world.querySelector(":scope > svg"), [{ opacity: 0 }, { opacity: 1 }]);
    play(old.querySelector(":scope > svg"), [{ opacity: 1 }, { opacity: 0 }]);
    const port = world.parentElement;
    function finish() {
      old.remove();
      for (const animation of animations) animation.cancel();
      port.removeEventListener("pointerdown", finish, true);
      port.removeEventListener("wheel", finish, true);
    }
    port.addEventListener("pointerdown", finish, true);
    port.addEventListener("wheel", finish, true);
    animations.at(-1).onfinish = finish;
  }
  function decorate(nodes, world) {
    elements = new Map();
    const start = nodes.find((n) => n.p.id === anchor);
    for (const n of nodes) {
      const id = n.p.id,
        children = current === home && model.branches.get(id),
        dest =
          !children &&
          !(current === home && !home.members.has(id) && n.up.length) &&
          model.gateway(id, current);
      elements.set("pin:" + id, n.el);
      function button(cls, title, html, fn) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "plane-action " + cls;
        b.title = title;
        b.setAttribute("aria-label", title);
        b.style.left = n.x + "px";
        b.style.top = n.y + "px";
        b.innerHTML = html;
        b.onclick = (e) => {
          e.stopPropagation();
          if (!busy) fn();
        };
        elements.set(cls.split(" ")[0] + ":" + id, b);
        world.append(b);
        return b;
      }
      if (dest) {
        const count = dest.members.size - 1;
        const label = birth(n.p) || dest.title;
        const info = count + (count === 1 ? " relative" : " relatives");
        n.el.style.setProperty("--tone", dest.color);
        n.el.classList.add("bridge");
        button(
          "gateway",
          n.p.name + " · " + label + " · " + info,
          icon("Network") +
            "<span>" +
            h(label) +
            "<small>" +
            info +
            "</small></span>",
          () => turn(dest, id, true),
        ).style.setProperty("--tone", dest.color);
      } else if (birth(n.p)) {
        const name = document.createElement("span");
        name.className = "birth-label";
        name.textContent = "Born " + birth(n.p);
        n.el.append(name);
      }
      if (children) {
        // Home starts compact, so the stored IDs here are open branches.
        const open = folded.has(id);
        const toggle = button(
          n.x > start.x ? "child-toggle inward" : "child-toggle",
          (open ? "Hide" : "Show") + " children of " + n.p.name,
          icon(open ? "ChevronDown" : "ChevronRight") + children.length,
          () => {
            if (open) folded.delete(id);
            else folded.add(id);
            redrawBranch(id);
          },
        );
        toggle.setAttribute("aria-expanded", String(open));
        continue;
      }
      if (!current.blood?.has(id)) continue;
      const count = model.descendants(id, current).length;
      if (!count) continue;
      const closed = folded.has(id);
      button(
        "fold",
        (closed ? "Show" : "Hide") + " descendants of " + n.p.name,
        icon(closed ? "ChevronRight" : "ChevronDown") + (closed ? count : ""),
        () => {
          if (closed) folded.delete(id);
          else folded.add(id);
          redrawBranch(id);
        },
      );
    }
  }
  async function turn(dest, id, pivot = false, previous, open = false) {
    if (busy || disposed) return;
    busy = true;
    let portrait;
    try {
      if (!previous && current !== dest) trail = [...trail.slice(-39), entry()];
      const motion =
        !matchMedia("(prefers-reduced-motion: reduce)").matches &&
        current !== dest;
      const animate = async (el, frames, duration) =>
        el.animate(frames, {
          duration,
          easing: "ease-in-out",
          fill: "forwards",
        }).finished;
      const flat = "perspective(950px) rotateY(0deg)";
      const edge = (angle) => "perspective(950px) rotateY(" + angle + "deg)";
      const dir = previous ? -1 : 1;
      if (motion) {
        if (pivot) {
          const world = $(".world"),
            from = world.style.transform;
          map.center(id);
          await animate(
            world,
            [{ transform: from }, { transform: world.style.transform }],
            210,
          );
          if (disposed) return;
          // Keep the connecting face stationary while the two planes turn.
          portrait = document.createElement("div");
          portrait.className = "plane-pivot";
          portrait.setAttribute("aria-hidden", "true");
          portrait.innerHTML = opts.avatar(people.get(id));
          $(".atlas").append(portrait);
        }
        await animate(
          $(".viewport"),
          [{ transform: flat }, { transform: edge(-89 * dir), opacity: 0.25 }],
          175,
        );
        if (disposed) return;
      }
      current = dest;
      draw(id, previous?.saved, pivot || open);
      if (portrait) $(".atlas").append(portrait);
      if (open) map.focus(id);
      if (motion)
        await animate(
          $(".viewport"),
          [
            { transform: edge(89 * dir), opacity: 0.25 },
            { transform: flat, opacity: 1 },
          ],
          200,
        ).then(() =>
          $(".viewport")
            ?.getAnimations()
            .forEach((a) => a.cancel()),
        );
    } finally {
      portrait?.remove();
      busy = false;
    }
  }
  function back(index) {
    if (busy) return;
    const prev = trail[index];
    trail.length = index;
    return turn(find(prev.key), prev.saved.id, false, prev);
  }
  function menu() {
    const editable = data.admin && current !== home;
    modal(
      "Families",
      '<input id="familySearch" type="text" placeholder="Search families or founders" aria-label="Search families or founders">' +
        (editable ? '<button id="editFamily">Edit family</button>' : "") +
        '<div id="familyList"></div>',
    );
    const list = dialog.querySelector("#familyList"),
      input = dialog.querySelector("#familySearch");
    if (editable) dialog.querySelector("#editFamily").onclick = editor;
    function filter() {
      const needle = input.value.toLocaleLowerCase().trim();
      list.replaceChildren();
      function heading(text) {
        const el = document.createElement("h3");
        el.textContent = text;
        list.append(el);
      }
      function row(plane, go) {
        const founders = (plane.founders || [plane.anchor])
          .map((id) => people.get(id).name)
          .join(" & ");
        if (
          !(plane.title + " " + founders).toLocaleLowerCase().includes(needle)
        )
          return;
        const el = document.createElement("button");
        el.style.setProperty("--tone", plane.color);
        el.innerHTML =
          "<span>" +
          h(plane.title) +
          "<small>" +
          h(founders) +
          "</small></span>" +
          plane.members.size;
        el.onclick = () => {
          dialog.close();
          go();
        };
        list.append(el);
      }
      if (trail.length && !needle) {
        heading("History");
        for (let i = trail.length - 1; i >= 0; i--)
          row(find(trail[i].key), () => back(i));
      }
      heading("All families");
      for (const plane of planes.values())
        row(plane, () => turn(plane, plane.anchor));
      if (!list.querySelector("button")) list.append("No matching families");
    }
    input.oninput = filter;
    filter();
  }
  function editor() {
    const choices = (value) =>
      [...people.values()]
        .sort((a, b) => a.name.localeCompare(b.name))
        .map(
          (p) =>
            '<option value="' +
            h(p.id) +
            '" ' +
            (p.id === value ? "selected" : "") +
            ">" +
            h(p.name) +
            "</option>",
        )
        .join("");
    modal(
      "Edit family",
      '<form id="planeEditor"><label>Family name<input maxlength="80" name="name" placeholder="' +
        h(current.title) +
        '" value="' +
        h(current.custom?.name || "") +
        '"></label><label>Founder<select name="first">' +
        choices(current.founders[0]) +
        '</select></label><label>Second founder<select name="second"><option value="">None</option>' +
        choices(current.founders[1]) +
        "</select></label><p>Includes both founders’ descendants and their partners. Keep " +
        h(people.get(current.anchor).name) +
        ' in this family.</p><button class="primary">Save family</button>' +
        (current.custom
          ? '<button type="button" id="autoFamily">Use automatic grouping</button>'
          : "") +
        "</form>",
      menu,
    );
    const form = dialog.querySelector("#planeEditor");
    const save = (values) =>
      opts.execute(() => opts.savePlane({ anchor: current.anchor, ...values }));
    form.onsubmit = (e) => {
      e.preventDefault();
      e.stopPropagation();
      const values = Object.fromEntries(new FormData(form));
      const probe = familyPlanes(
        { ...data, planes: [{ ...values, anchor: current.anchor }] },
        anchor,
      );
      if (
        !probe.planes
          .get("override:" + current.anchor)
          ?.members.has(current.anchor)
      ) {
        form.querySelector("p").setAttribute("role", "alert");
        form.querySelector("p").textContent =
          "Choose founders whose family includes " +
          people.get(current.anchor).name +
          " and at least one relative.";
        return;
      }
      save(values);
    };
    if (current.custom)
      form.querySelector("#autoFamily").onclick = () => save({ reset: true });
  }
  draw(state?.saved.id || anchor, state?.saved);
  return {
    spatial: true,
    snapshot: () => ({
      ...entry(),
      person: current === home ? null : current.anchor,
      anchor,
      trail,
    }),
    focus(id) {
      if (visible.has(id)) return map.focus(id);
      const dest = current.members.has(id)
        ? current
        : model.byPerson.get(id) ||
          [...planes.values()].find((p) => p.members.has(id));
      if (dest) return turn(dest, id, false, null, true);
      opts.profile(id);
    },
    destroy() {
      disposed = true;
      map.destroy();
    },
  };
}
