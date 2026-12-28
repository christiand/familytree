import { types } from "./types.mjs";
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const unique = (a) => [...new Set(a)];

// Lay out the complete graph once, independently of the viewer and camera.
export function layout(people, links, spatial = false, immediate) {
  const step = spatial ? 160 : 142,
    gap = spatial ? 280 : 210;
  const nodes = new Map(
    people.map((p) => [
      p.id,
      { p, up: [], down: [], mates: [], edges: [], x: 0, y: 0 },
    ]),
  );
  const peers = [],
    vertical = [],
    lines = [];
  for (const l of links) {
    const a = nodes.get(l.a),
      b = nodes.get(l.b),
      k = types.indexOf(l.kind);
    if (!a || !b || k < 0) continue;
    const edge = { a, b, k };
    a.edges.push(edge);
    b.edges.push(edge);
    if (k < 3) {
      a.down.push(b);
      b.up.push(a);
      vertical.push(edge);
    } else {
      peers.push(edge);
      if (k < 7) {
        a.mates.push(b);
        b.mates.push(a);
      }
    }
  }
  const all = [...nodes.values()];
  for (const n of all) {
    n.band = [n];
    n.home = [n];
  }
  // Share generation ranks unless doing so would put an ancestor below a descendant.
  function reaches(from, to, seen = new Set()) {
    if (from === to) return true;
    if (seen.has(from)) return false;
    seen.add(from);
    return from.some((n) =>
      n.down.some((child) => reaches(child.band, to, seen)),
    );
  }
  function join(a, b, couple) {
    if (a.band !== b.band) {
      if (reaches(a.band, b.band) || reaches(b.band, a.band)) return;
      const band = a.band.concat(b.band);
      for (const n of band) n.band = band;
    }
    if (couple && a.home !== b.home) {
      const left = a.home.slice(),
        right = b.home.slice();
      if (left.indexOf(a) < left.length / 2) left.reverse();
      if (right.indexOf(b) >= right.length / 2) right.reverse();
      const home = left.concat(right);
      for (const n of home) n.home = home;
    }
  }
  for (const e of peers) if (e.k < 7) join(e.a, e.b, true);
  for (const n of all) for (const p of n.up.slice(1)) join(n.up[0], p, true);
  for (const e of peers) if (e.k >= 7) join(e.a, e.b, false);
  const ranks = new Map();
  function rank(band) {
    if (!ranks.has(band)) {
      ranks.set(band, 0);
      ranks.set(
        band,
        Math.max(0, ...band.flatMap((n) => n.up.map((p) => 1 + rank(p.band)))),
      );
    }
    return ranks.get(band);
  }
  const rows = [];
  for (const n of all) {
    const r = rank(n.band);
    n.y = r * gap;
    if (n.home[0] === n) (rows[r] ??= []).push(n.home);
  }
  // Place households together. Merge overlapping runs and distribute the shift
  // across the run, keeping each generation free of overlapping portraits.
  function arrange(row, side) {
    const blocks = row
      .map((home, i) => {
        const aims = home.flatMap((n, j) => n[side].map((p) => p.x - j * step));
        return { home, aim: aims.length ? mean(aims) : home[0].x };
      })
      .sort((a, b) => a.aim - b.aim);
    const runs = [];
    let offset = 0;
    for (const { home, aim } of blocks) {
      const run = { items: [{ home, offset }], x: aim - offset };
      offset += home.length * step + (spatial ? 12 : 26);
      while (runs.length && runs.at(-1).x > run.x) {
        const prev = runs.pop();
        run.x =
          (prev.x * prev.items.length + run.x * run.items.length) /
          (prev.items.length + run.items.length);
        run.items = prev.items.concat(run.items);
      }
      runs.push(run);
    }
    for (const run of runs)
      for (const { home, offset } of run.items)
        home.forEach((n, i) => (n.x = Math.round(run.x + offset + i * step)));
  }
  for (const row of rows) arrange(row, "up");
  for (let pass = 0; pass < 4; pass++) {
    for (const row of rows.slice().reverse()) arrange(row, "down");
    for (const row of rows) arrange(row, "up");
  }
  // Centre the starting household between siblings in the immediate view.
  const origin = nodes.get(immediate);
  if (origin) {
    const row = rows.find((r) => r.includes(origin.home)),
      others = row.filter((group) => group !== origin.home);
    const mid = Math.floor(others.length / 2);
    let x = mean(origin.home.map((n) => n.x));
    function center(group) {
      group.forEach((n, i) => (n.x = x + step * (i - (group.length - 1) / 2)));
    }
    for (const group of distinctHomes(origin.up.concat(origin.down))) {
      const r = rows.find((groups) => groups.includes(group));
      if (r.length === 1) center(group);
    }
    let left = origin.home[0].x,
      right = origin.home.at(-1).x;
    others.forEach((g, i) => {
      // Keep co-parents one step apart so children use a single junction.
      if (i < mid) {
        left -= 12;
        for (const n of g.slice().reverse()) n.x = left -= step;
      } else {
        right += 12;
        for (const n of g) n.x = right += step;
      }
    });
    // Re-align the child rows after siblings settle on either side of Home.
    for (const below of rows.slice(rows.indexOf(row) + 1)) arrange(below, "up");
    function distinctHomes(list) {
      return new Set(list.map((n) => n.home));
    }
  }
  // A pair shares a junction only for children whose records link both parents.
  function line(edges, path, kind = "", tone) {
    lines.push({ edges, path, kind, tone });
  }
  for (const e of peers) {
    const { a, b, k } = e;
    if (k >= 7 && a.up.some((n) => b.up.includes(n))) continue;
    const near = a.y === b.y && Math.abs(a.x - b.x) <= step;
    const path =
      near && k < 7
        ? "M" + a.x + " " + a.y + "H" + b.x
        : "M" + a.x + " " + a.y + "v-55H" + b.x + "V" + b.y;
    line([e], path, k >= 7 ? "sibling" : k >= 5 ? "former" : "partner");
  }
  // Children with the same junction share a horizontal run. Measure the full
  // span before routing so a distant sibling cannot extend into another run.
  const runsByRow = new Map();
  for (const n of all) {
    const parents = unique(n.up);
    if (!parents.length) continue;
    const pair =
      parents.length === 2 &&
      parents[0].y === parents[1].y &&
      Math.abs(parents[0].x - parents[1].x) <= step;
    const edges = vertical.filter((e) => e.b === n);
    if (pair && !parents[0].mates.includes(parents[1]))
      line(
        edges,
        "M" + parents[0].x + " " + parents[0].y + "H" + parents[1].x,
        "coparent",
      );
    for (const p of pair ? [parents[0]] : parents) {
      const x = pair ? mean(parents.map((p) => p.x)) : p.x;
      const group = pair ? edges : edges.filter((e) => e.a === p);
      const key = JSON.stringify(
        (pair ? parents : [p]).map((node) => node.p.id).sort(),
      );
      if (!runsByRow.has(n.y)) runsByRow.set(n.y, new Map());
      const row = runsByRow.get(n.y);
      if (!row.has(key))
        row.set(key, { x, top: p.y, left: x, right: x, children: [] });
      const run = row.get(key);
      run.left = Math.min(run.left, n.x);
      run.right = Math.max(run.right, n.x);
      run.children.push({ n, group });
    }
  }
  for (const [bottom, row] of runsByRow) {
    const runs = [...row.values()].sort((a, b) => a.left - b.left || a.x - b.x);
    // Reuse a height only after its last run has ended. Stagger neighbours
    // even when their spans are disjoint, keeping generation positions fixed.
    const ends = [];
    let previous = -1;
    for (const run of runs) {
      let lane = 0;
      while (lane === previous || ends[lane] >= run.left - 12) lane++;
      ends[lane] = run.right;
      previous = run.lane = lane;
    }
    const spacing = Math.min(
      20,
      (spatial ? 36 : 24) / Math.max(1, ends.length - 1),
    );
    for (const [index, run] of runs.entries()) {
      const y =
        bottom -
        (spatial ? 80 : 73) +
        (run.lane - (ends.length - 1) / 2) * spacing;
      for (const { n, group } of run.children) {
        line(
          group,
          "M" + run.x + " " + run.top + "V" + y + "H" + n.x + "V" + bottom,
          group.every((e) => e.k !== 0) ? "social" : "",
          index % 4,
        );
      }
    }
  }
  return { nodes, all, lines };
}
function other(e, n) {
  return e.a === n ? e.b : e.a;
}
function connection(start, end) {
  if (!start) return [];
  const queue = [start],
    via = new Map([[start, null]]);
  for (const n of queue) {
    if (n === end) {
      const path = [];
      for (let cur = n; via.get(cur); cur = other(via.get(cur), cur))
        path.unshift(via.get(cur));
      return path;
    }
    for (const e of n.edges) {
      const next = other(e, n);
      if (!via.has(next)) {
        queue.push(next);
        via.set(next, e);
      }
    }
  }
  return [];
}
function relation(e, n) {
  return e.k < 3 && e.a === n
    ? ["Child", "Adopted child", "Stepchild"][e.k]
    : e.k === 5
      ? "Former spouse"
      : types[e.k];
}
export function mountAtlas(
  host,
  {
    data,
    focus,
    home,
    avatar,
    h,
    years,
    icon,
    profile,
    choose,
    onSelect,
    state,
    spatial = false,
    decorate,
    extended,
  },
) {
  const { nodes, all, lines } = layout(
    data.people,
    data.links,
    spatial,
    spatial && !extended ? home : null,
  );
  const start = nodes.get(home);
  let selected = nodes.get(focus) || start || all[0],
    route = false,
    frame,
    observer;
  const history = [];
  const minX = Math.min(...all.map((n) => n.x)) - 78,
    maxX = Math.max(...all.map((n) => n.x)) + 78;
  const minY = -56,
    maxY = Math.max(...all.map((n) => n.y)) + 130;
  const control = (key, symbol, title) =>
    '<button type="button" aria-label="' +
    title +
    '" title="' +
    title +
    '" data-map="' +
    key +
    '">' +
    icon(symbol) +
    "</button>";
  host.innerHTML =
    '<div class="atlas ' +
    (spatial ? "planes" : "") +
    '" aria-label="Interactive family tree">' +
    '<div class="viewport" tabindex="0" role="region" aria-label="Drag to pan. Pinch or use plus and minus to zoom. Arrow keys move the tree."><div class="world">' +
    '<svg aria-hidden="true" width="1" height="1">' +
    lines
      .map((l) => '<path class="' + l.kind + '" d="' + l.path + '"/>')
      .join("") +
    "</svg>" +
    all
      .map(
        (n, i) =>
          '<button type="button" class="pin" data-node="' +
          i +
          '" aria-label="' +
          h(n.p.name) +
          '">' +
          avatar(n.p) +
          '<span class="pin-name">' +
          h(n.p.name) +
          '</span><span class="pin-short">' +
          h(n.p.name.split(" ")[0]) +
          '</span><span class="pin-years">' +
          years(n.p) +
          '</span><span class="pin-role"></span><span class="pin-extra">' +
          h(n.p.native || n.p.birthName || "") +
          "</span></button>",
      )
      .join("") +
    '</div></div><div class="map-history">' +
    control("back", "ArrowLeft", "Back to previous position") +
    '<button type="button" data-map="home">' +
    icon("House") +
    (start ? "Me" : "Start") +
    "</button></div>" +
    '<div class="map-scale">' +
    control("in", "Plus", "Zoom in") +
    control("out", "Minus", "Zoom out") +
    '<button type="button" data-map="fit" aria-label="Fit all" title="Fit all"><span>Fit</span><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 5v14m18-14v14M6 12h12M9 9l-3 3 3 3m6-6 3 3-3 3"/></svg></button>' +
    control("expandMap", "Maximize", "Full screen") +
    "</div>" +
    '<div class="map-sheet" hidden aria-live="polite"></div></div>';
  const $ = (s) => host.querySelector(s),
    world = $(".world"),
    port = $(".viewport"),
    sheet = $(".map-sheet");
  host.querySelectorAll(".pin").forEach((el, i) => {
    all[i].el = el;
    el.style.left = all[i].x + "px";
    el.style.top = all[i].y + "px";
  });
  decorate?.(all, world);
  world.querySelectorAll(":scope > svg path").forEach((el, i) => {
    lines[i].el = el;
    if (lines[i].tone !== undefined) el.dataset.tone = lines[i].tone;
  });
  const w = () => port.clientWidth,
    height = () => port.clientHeight;
  const initial = () =>
    spatial
      ? Math.min(1, w() / 490, height() / 820) * (extended ? 0.87 : 1)
      : Math.min(1.06, w() / 425, height() / 590);
  const fit = () =>
    Math.min(
      1.25,
      (w() - 32) / (maxX - minX),
      (height() - 110) / (maxY - minY),
    );
  const aim = (n, z = initial()) => ({
    x: spatial && !extended && n === start ? mean(n.home.map((p) => p.x)) : n.x,
    y: spatial ? n.y : n.y + 38 + ((sheet.offsetHeight || 0) - 52) / (2 * z),
    z,
  });
  let camera = state?.id === selected.p.id ? state.camera : aim(selected);
  const snapshot = () => ({
    id: selected.p.id,
    camera: { ...camera },
    open: !sheet.hidden,
    route,
  });
  function remember() {
    history.push(snapshot());
    if (history.length > 60) history.shift();
    $("[data-map=back]").disabled = false;
  }
  $("[data-map=back]").disabled = true;
  function paint(next) {
    camera = next;
    const { x, y, z } = camera;
    world.style.transform =
      "translate(" +
      (w() / 2 - x * z) +
      "px," +
      (height() / 2 - y * z) +
      "px) scale(" +
      z +
      ")";
    world.dataset.level =
      z < 0.34
        ? "overview"
        : z < (spatial ? 0.61 : 0.76)
          ? "names"
          : z < 1.25
            ? "family"
            : "detail";
  }
  function travel(to) {
    cancelAnimationFrame(frame);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches)
      return paint(to);
    const from = camera,
      t0 = performance.now();
    const distance =
      Math.hypot(to.x - from.x, to.y - from.y) * Math.min(from.z, to.z);
    const duration = Math.min(800, 300 + distance * 0.35);
    const pull = Math.max(0, distance / Math.max(w(), height()) - 1);
    function tick(t) {
      const u = Math.max(0, Math.min(1, (t - t0) / duration)),
        f = u * u * (3 - 2 * u);
      const mix = (k) => from[k] + (to[k] - from[k]) * f;
      paint({
        x: mix("x"),
        y: mix("y"),
        z: mix("z") / (1 + pull * 4 * f * (1 - f)),
      });
      if (u < 1) frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
  }
  function show(open = true) {
    const path = route ? connection(start, selected) : [];
    const close = new Map([
      [selected, selected === start ? "You" : "Selected"],
    ]);
    const active = new Set(route ? path : selected.edges);
    // A sibling claim can be drawn through the common parent instead of a direct line.
    for (const e of active)
      if (e.k >= 7) {
        const common = e.a.up.find((p) => e.b.up.includes(p));
        if (common)
          for (const link of common.edges)
            if (link.k < 3 && (link.b === e.a || link.b === e.b))
              active.add(link);
      }
    if (route) {
      for (const e of path) {
        for (const n of [e.a, e.b])
          if (!close.has(n)) close.set(n, n === start ? "You" : "");
      }
    } else {
      for (const e of selected.edges)
        if (e.k < 3 && e.b === selected) {
          for (const link of e.a.edges)
            if (link.k < 3 && link.b !== selected) {
              const role =
                e.k === 2 || link.k === 2 ? "Stepsibling" : "Sibling";
              if (!close.has(link.b) || role === "Sibling")
                close.set(link.b, role);
              active.add(link);
            }
        }
      for (const e of selected.edges)
        close.set(other(e, selected), relation(e, selected));
    }
    if (!route && start && close.has(start) && selected !== start)
      close.set(start, close.get(start) ? close.get(start) + " · You" : "You");
    for (const n of all) {
      n.el.classList.toggle("current", n === selected);
      n.el.classList.toggle("near", close.has(n));
      n.el.classList.toggle("away", !close.has(n) && open);
      n.el.setAttribute("aria-pressed", String(n === selected));
      n.el.querySelector(".pin-role").textContent = close.get(n) || "";
    }
    for (const l of lines)
      l.el.classList.toggle(
        "lit",
        l.edges.some((e) => active.has(e)),
      );
    sheet.hidden = !open;
    if (!open) return;
    let trail = "";
    if (route) {
      let current = start;
      trail = path.length
        ? h(start.p.name) +
          path
            .map((e) => {
              const role = relation(e, current);
              current = other(e, current);
              return " → " + h(role.toLowerCase()) + " · " + h(current.p.name);
            })
            .join("")
        : "No recorded connection yet.";
    }
    sheet.innerHTML =
      '<div class="grip"></div><div class="map-bio"><button type="button" data-map="profile" title="View profile">' +
      avatar(selected.p) +
      "<span><strong>" +
      h(selected.p.name) +
      "</strong><small>" +
      years(selected.p) +
      '<span class="profile-hint"> · View profile</span></small></span>' +
      icon("ChevronRight") +
      "</button>" +
      (start && selected !== start
        ? control("details", "ChevronDown", "Connection options")
        : "") +
      control("close", "X", "Dismiss details") +
      "</div>" +
      (start && selected !== start
        ? '<button type="button" data-map="route">' +
          (route ? "Hide connection" : "Show connection to me") +
          "</button>"
        : "") +
      (route ? '<div class="map-path">' + trail + "</div>" : "");
    setDetails(route);
  }
  function setDetails(open) {
    sheet.classList.toggle("more", open);
    sheet
      .querySelector("[data-map=details]")
      ?.setAttribute("aria-expanded", String(open));
  }
  function select(n, zoom = false) {
    if (!n) return;
    if (n !== selected || zoom || sheet.hidden) remember();
    selected = n;
    onSelect(n.p.id);
    route = false;
    show();
    travel(
      aim(n, zoom ? Math.max(initial(), 1.1) : Math.max(camera.z, initial())),
    );
  }
  function bounds(list) {
    const xs = list.map((n) => n.x),
      ys = list.map((n) => n.y);
    const a = Math.min(...xs),
      b = Math.max(...xs),
      c = Math.min(...ys),
      d = Math.max(...ys);
    const bottom = sheet.offsetHeight || 0;
    const z = Math.min(
      1.1,
      (w() - 30) / (b - a + 156),
      Math.max(100, height() - bottom - 80) / (d - c + 180),
    );
    return { x: (a + b) / 2, y: (c + d) / 2 + 38 + (bottom - 52) / (2 * z), z };
  }
  function zoomAt(factor, x = w() / 2, y = height() / 2, oldX = x, oldY = y) {
    const z = Math.min(2.4, Math.max(fit() * 0.8, camera.z * factor));
    return {
      x: camera.x + (oldX - w() / 2) / camera.z - (x - w() / 2) / z,
      y: camera.y + (oldY - height() / 2) / camera.z - (y - height() / 2) / z,
      z,
    };
  }
  function command(key) {
    switch (key) {
      case "in":
      case "out":
        remember();
        travel(zoomAt(key === "in" ? 1.35 : 1 / 1.35));
        break;
      case "expandMap": {
        const expanded = $(".atlas").classList.toggle("expanded-map");
        const button = $("[data-map=expandMap]");
        button.innerHTML = icon(expanded ? "Minimize" : "Maximize");
        button.title = expanded ? "Exit full screen" : "Full screen";
        button.setAttribute("aria-label", button.title);
        break;
      }
      case "fit":
        remember();
        route = false;
        show(false);
        travel({
          x: (minX + maxX) / 2,
          y: (minY + maxY) / 2 - 24 / fit(),
          z: fit(),
        });
        break;
      case "home":
        if (start) {
          remember();
          selected = start;
          onSelect(start.p.id);
          route = false;
          show(false);
          travel(aim(start));
        } else choose();
        break;
      case "close":
        route = false;
        show(false);
        break;
      case "details":
        setDetails(!sheet.classList.contains("more"));
        break;
      case "profile":
        profile(selected.p.id);
        break;
      case "route": {
        remember();
        route = !route;
        show();
        const path = connection(start, selected);
        travel(
          route && path.length
            ? bounds(path.flatMap((e) => [e.a, e.b]))
            : aim(selected),
        );
        break;
      }
      case "back": {
        const prev = history.pop();
        if (!prev) break;
        selected = nodes.get(prev.id);
        onSelect(prev.id);
        route = prev.route;
        show(prev.open);
        travel(prev.camera);
        $("[data-map=back]").disabled = !history.length;
        break;
      }
    }
  }
  const points = new Map();
  let origin,
    dragging = false,
    lastTap = 0,
    lastNode,
    wheelTime = 0;
  function contact(e) {
    const r = port.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  function gesture() {
    const [a, b] = points.values();
    return b
      ? {
          x: (a.x + b.x) / 2,
          y: (a.y + b.y) / 2,
          d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
        }
      : { ...a, d: 1 };
  }
  function pan(next) {
    next.x = Math.max(minX, Math.min(maxX, next.x));
    next.y = Math.max(minY, Math.min(maxY, next.y));
    paint(next);
  }
  port.ondragstart = () => false;
  port.onpointerdown = (e) => {
    if (e.target.closest(".plane-action")) return;
    if (e.button !== 0) return;
    cancelAnimationFrame(frame);
    if (!points.size) {
      origin = contact(e);
      dragging = false;
    }
    points.set(e.pointerId, contact(e));
    if (points.size === 2 && !dragging) {
      remember();
      dragging = true;
    }
    (e.target.closest(".pin") || port).setPointerCapture(e.pointerId);
  };
  port.onpointermove = (e) => {
    if (!points.has(e.pointerId)) return;
    const old = gesture(),
      pos = contact(e);
    if (!dragging) {
      if (Math.hypot(pos.x - origin.x, pos.y - origin.y) < 5) return;
      remember();
      dragging = true;
    }
    points.set(e.pointerId, pos);
    const now = gesture();
    pan(zoomAt(now.d / old.d, now.x, now.y, old.x, old.y));
  };
  port.onpointerup =
    port.onpointercancel =
    port.onlostpointercapture =
      (e) => points.delete(e.pointerId);
  port.onwheel = (e) => {
    e.preventDefault();
    cancelAnimationFrame(frame);
    const now = performance.now();
    if (!wheelTime || now - wheelTime > 300) remember();
    wheelTime = now;
    const { x, y } = contact(e);
    pan(zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.008 : 0.002)), x, y));
  };
  port.onkeydown = (e) => {
    if (e.key === "Escape" && $(".expanded-map") && sheet.hidden)
      return command("expandMap");
    const move = {
      ArrowRight: [1, 0],
      ArrowLeft: [-1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    }[e.key];
    const op = {
      "+": "in",
      "=": "in",
      "-": "out",
      Home: "home",
      Escape: "close",
    }[e.key];
    if (move || op) e.preventDefault();
    if (op) command(op);
    if (move) {
      cancelAnimationFrame(frame);
      if (!e.repeat) remember();
      pan({
        ...camera,
        x: camera.x + (move[0] * 80) / camera.z,
        y: camera.y + (move[1] * 80) / camera.z,
      });
    }
  };
  port.onfocusin = (e) => {
    const pin = e.target.closest(".pin");
    if (pin && pin.matches(":focus-visible")) {
      port.scrollLeft = port.scrollTop = 0;
      select(all[pin.dataset.node]);
    }
  };
  host.onclick = (e) => {
    const action = e.target.closest("[data-map]");
    if (action) return command(action.dataset.map);
    if (!port.contains(e.target) || (dragging && e.detail)) return;
    const pin = e.target.closest(".pin");
    if (!pin) return command("close");
    const n = all[pin.dataset.node],
      now = performance.now();
    select(n, lastNode === n && now - lastTap < 400);
    lastNode = n;
    lastTap = now;
  };
  let swipe;
  const suppressSwipeClick = (ev) => ev.stopPropagation();
  sheet.onpointerdown = (e) => {
    // A fresh tap after a swipe must still activate the revealed action.
    sheet.removeEventListener("click", suppressSwipeClick, true);
    swipe = e.clientY;
    (e.target.closest("button") || sheet).setPointerCapture(e.pointerId);
  };
  sheet.onpointercancel = () => (swipe = undefined);
  sheet.onpointerup = (e) => {
    if (swipe === undefined || e.target.closest(".map-path")) return;
    if (Math.abs(e.clientY - swipe) > 36) {
      sheet.addEventListener("click", suppressSwipeClick, {
        capture: true,
        once: true,
        signal: AbortSignal.timeout(400),
      });
      if (e.clientY > swipe) command("close");
      else if (
        matchMedia("(max-width:760px)").matches &&
        sheet.querySelector("[data-map=details]") &&
        !sheet.classList.contains("more")
      )
        setDetails(true);
      else command("profile");
    }
    swipe = undefined;
  };
  observer = new ResizeObserver(() => paint(camera));
  observer.observe(port);
  show(false);
  paint(camera);
  return {
    snapshot,
    frameChildren(id, zoom) {
      const parent = nodes.get(id);
      const group = [parent, ...parent.down];
      const xs = group.map((n) => n.x);
      const span = Math.max(...xs) - Math.min(...xs) + 154;
      const z = Math.min(
        zoom,
        Math.max(initial() * 0.8, w() / span),
        height() / 530,
      );
      paint({
        x: (Math.max(...xs) + Math.min(...xs)) / 2,
        y: parent.y + 135,
        z,
      });
    },
    center(id) {
      cancelAnimationFrame(frame);
      paint(aim(nodes.get(id), camera.z));
    },
    focus: (id) => select(nodes.get(id)),
    destroy() {
      observer.disconnect();
      cancelAnimationFrame(frame);
      host.onclick = null;
    },
  };
}
