// Assign one display layer per person. No surnames, genders or inferred
// marriages are used. Only the layout changes, never the underlying links.
export function branches(all, anchor) {
  const groups = [];
  function seed(root) {
    if (root.plane) return;
    const plane = { root, members: [], index: groups.length };
    groups.push(plane);
    attach(root, plane);
    return plane;
  }
  function attach(n, plane) {
    n.plane = plane;
    plane.members.push(n);
  }
  const core = seed(anchor);
  const siblings = new Set(anchor.up.flatMap((p) => p.down));
  for (const edge of anchor.edges)
    if (edge.k >= 7) siblings.add(edge.a === anchor ? edge.b : edge.a);
  const partners = new Set([
    ...anchor.mates,
    ...anchor.down.flatMap((n) => n.up),
  ]);
  // Split where there is another family to explore. Keep an isolated spouse
  // or parent beside their partner instead of making a one-person layer.
  const extended = (n) => n.up.length || n.edges.some((e) => e.k >= 7);
  for (const n of new Set([...anchor.up, ...partners])) {
    if (n.plane) continue;
    if (extended(n)) seed(n);
    else attach(n, core);
  }
  for (const n of new Set([...siblings, ...anchor.down])) {
    if (n.plane) continue;
    if (n.down.length || n.mates.length) seed(n);
    else attach(n, core);
  }
  // Reach a parent's relatives through their own parents. A marriage alone
  // must not pull the other spouse's ancestors into that branch.
  function spread(queue) {
    for (const n of queue) {
      const kin = [...n.up, ...n.down];
      for (const edge of n.edges)
        if (edge.k >= 7) kin.push(edge.a === n ? edge.b : edge.a);
      for (const k of kin)
        if (!k.plane) {
          attach(k, n.plane);
          queue.push(k);
        }
    }
  }
  spread(groups.flatMap((g) => g.members));
  for (const n of all)
    if (!n.plane) {
      const mate = n.mates.find((m) => m.plane);
      if (mate && !n.up.length) attach(n, mate.plane);
      else seed(n);
      spread([n]);
    }
  // Keep alternate sides of the starting couple on either side of home.
  const ordered = [core];
  for (const g of groups.slice(1))
    if (g.index % 2) ordered.unshift(g);
    else ordered.push(g);
  return ordered;
}

const palette = [
  "#22694e",
  "#a4512d",
  "#38649a",
  "#745392",
  "#08767a",
  "#925572",
];
const rad = Math.PI / 180;
export function orbitScene(all, lines, anchor, host, icon, h) {
  const groups = branches(all, anchor);
  const spacing = Math.min(42, 142 / Math.max(1, groups.length - 1));
  const radius = 210 / Math.sin(spacing * rad);
  const limit = groups.length === 1 ? 42 : ((groups.length - 1) * spacing) / 2;
  for (const [i, g] of groups.entries()) {
    g.angle = (i - (groups.length - 1) / 2) * spacing;
    g.color = palette[g.index % palette.length];
    // Preserve the order of the regular tree, removing the gaps left by
    // people in other layers. Give each generation room for upright labels.
    const rows = new Map();
    for (const n of g.members) {
      if (!rows.has(n.y)) rows.set(n.y, []);
      rows.get(n.y).push(n);
    }
    for (const row of rows.values()) {
      row.sort((a, b) => a.x - b.x);
      const pivot = row.includes(g.root)
        ? row.indexOf(g.root)
        : (row.length - 1) / 2;
      row.forEach((n, j) => {
        n.local = (j - pivot) * 155;
        n.el.style.setProperty("--tint", g.color);
        n.el.dataset.plane = String(i);
      });
    }
  }
  const panel = host.querySelector(".atlas");
  panel.classList.add("spatial");
  const dock = document.createElement("div");
  dock.className = "orbit-controls";
  const arrow = (dir, title) =>
    '<button type="button" aria-label="' +
    title +
    '">' +
    icon(dir) +
    "</button>";
  dock.innerHTML =
    arrow("ChevronLeft", "Previous branch") +
    '<div><select aria-label="Family branch">' +
    groups
      .map(
        (g, i) =>
          '<option value="' +
          i +
          '">' +
          h(g.root.p.name) +
          " · " +
          g.members.length +
          "</option>",
      )
      .join("") +
    "</select>" +
    '<input type="range" aria-label="Rotate family tree" min="' +
    -limit +
    '" max="' +
    limit +
    '" step="0.1"></div>' +
    arrow("ChevronRight", "Next branch");
  panel.append(dock);
  const range = dock.querySelector("input"),
    menu = dock.querySelector("select");
  const [prev, next] = dock.querySelectorAll("button");
  let lastIndex = -1,
    lastAngle;
  function indexAt(angle) {
    return Math.max(
      0,
      Math.min(groups.length - 1, Math.round((angle + limit) / spacing)),
    );
  }
  // Rotate each layer around the common vertical axis, then project to the
  // screen. Portraits are billboards: their text never tilts or mirrors.
  function project(angle) {
    if (angle === lastAngle) return;
    lastAngle = angle;
    const idx = indexAt(angle);
    range.value = angle;
    if (lastIndex !== idx) {
      lastIndex = idx;
      dock.style.setProperty("--tint", groups[idx].color);
      menu.selectedIndex = idx;
      prev.disabled = idx === 0;
      next.disabled = idx === groups.length - 1;
    }
    const horizon = anchor.y - 85;
    for (const [i, g] of groups.entries()) {
      const theta = (g.angle - angle) * rad;
      const turn = Math.sin(theta),
        cos = Math.cos(theta);
      const distance = Math.abs(g.angle - angle) / spacing;
      const size = 1 / (1 + distance * 0.35);
      const depth = radius * (1 - cos);
      const opacity = Math.max(0.18, 1 - distance * 0.38);
      for (const n of g.members) {
        const z = depth + Math.max(-120, Math.min(120, n.local * turn));
        const perspective = 1450 / (1450 + Math.max(-180, z));
        n.px = (radius * turn + n.local * Math.max(0.4, cos)) * perspective;
        n.py = horizon + (n.y - horizon) * perspective + z * 0.16;
        n.size = perspective * size;
        n.el.style.left = n.px + "px";
        n.el.style.top = n.py + "px";
        n.el.style.transform = "translate(-50%,-35px) scale(" + n.size + ")";
        n.el.style.zIndex = String(
          Math.round(5000 - distance * 100 - z * 0.02),
        );
        n.el.style.setProperty("--fade", opacity);
        n.el.classList.toggle("distant", distance > 1.25);
        n.el.classList.toggle("behind", i !== idx);
      }
    }
    // Fold a rear card to a small marker if it would cover a nearer face.
    const occupied = [];
    for (const n of [...all].sort((a, b) => b.size - a.size)) {
      const blocked =
        n.plane !== groups[idx] &&
        occupied.some(
          (m) =>
            Math.abs(m.px - n.px) < (m.size + n.size) * 59 &&
            Math.abs(m.py - n.py) < (m.size + n.size) * 76,
        );
      n.el.classList.toggle("occluded", blocked);
      if (!blocked) occupied.push(n);
    }
    for (const line of lines) {
      const e = line.edges[0],
        a = e.a,
        b = e.b;
      const cross = a.plane !== b.plane;
      const start = line.edges.length === 2 ? line.edges.map((e) => e.a) : [a];
      let x = a.px,
        y = a.py;
      if (start.length === 2) {
        const p = start[1];
        if (line.kind === "coparent") {
          line.el.setAttribute(
            "d",
            "M" + x + " " + y + "L" + p.px + " " + p.py,
          );
          continue;
        }
        x = (x + p.px) / 2;
        y = (y + p.py) / 2;
      }
      const end = b.px + " " + b.py;
      const mid = y + (b.py - y) * 0.65;
      const path =
        e.k < 3
          ? "C" + x + " " + mid + " " + b.px + " " + mid + " " + end
          : e.k >= 7 || (Math.abs(a.local - b.local) > 160 && !cross)
            ? "Q" + (x + b.px) / 2 + " " + (Math.min(y, b.py) - 110) + " " + end
            : "L" + end;
      line.el.setAttribute("d", "M" + x + " " + y + path);
      line.el.style.stroke = (a.plane === groups[idx] ? a : b).plane.color;
      line.el.style.opacity =
        a.plane === groups[idx] || b.plane === groups[idx] ? ".84" : ".29";
    }
  }
  function bind(begin, rotate, jump) {
    let changing = false;
    range.oninput = () => {
      if (!changing) begin();
      changing = true;
      rotate(range.valueAsNumber);
    };
    range.onchange = range.onblur = () => (changing = false);
    prev.onclick = () => jump(groups[lastIndex - 1]?.root);
    next.onclick = () => jump(groups[lastIndex + 1]?.root);
    menu.onchange = () => jump(groups[menu.selectedIndex].root);
  }
  return {
    bind,
    project,
    clamp: (a) => Math.max(-limit, Math.min(limit, a)),
    get angle() {
      return lastAngle;
    },
    groups,
  };
}
