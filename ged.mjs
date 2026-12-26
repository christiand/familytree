import { id, types } from "./seed.mjs";
const events = {
  "Birth date": "BIRT",
  "Death date": "DEAT",
  Occupation: "OCCU",
  Residence: "RESI",
  Gender: "SEX",
};
export function exportGed({ people, links, claims }) {
  let lines = ["0 HEAD", "1 SOUR OURFAMILY", "1 GEDC", "2 VERS 7.0"];
  const add = (level, tag, v) => {
    if (v)
      lines.push(
        level +
          " " +
          tag +
          " " +
          String(v)
            .replace(/\r?\n/g, "\n" + (level + 1) + " CONT ")
            .replace(/^@/, "@@"),
      );
  };
  let ref = (k) => "@I" + (people.findIndex((p) => p.id === k) + 1) + "@";
  const families = links
    .filter((l) => types.indexOf(l.kind) >= 3 && types.indexOf(l.kind) < 7)
    .map((l) => ({ ...l, kids: [] }));
  for (let l of links.filter((l) => types.indexOf(l.kind) < 3)) {
    let couples = families.filter((f) => [f.a, f.b].includes(l.a));
    let f = couples.find((f) =>
      links.some(
        (m) =>
          m.b === l.b &&
          m.a !== l.a &&
          [f.a, f.b].includes(m.a) &&
          types.indexOf(m.kind) < 3,
      ),
    );
    if (!f) {
      f = { a: l.a, kids: [] };
      families.push(f);
    }
    if (!f.kids.some((k) => k.b === l.b)) f.kids.push(l);
  }
  families.forEach((f, i) => (f.ref = "@F" + (i + 1) + "@"));
  for (let p of people) {
    lines.push("0 " + ref(p.id) + " INDI");
    add(1, "NAME", p.name);
    add(1, "NAME", p.native);
    add(1, "NAME", p.aliases);
    for (const birth of [p.birthName, p.birthNative].filter(Boolean)) {
      add(1, "NAME", birth);
      add(2, "TYPE", "BIRTH");
    }
    for (const surname of p.formerSurnames || []) {
      add(1, "NAME", "/" + surname + "/");
      add(2, "TYPE", "OTHER");
      add(3, "PHRASE", "Former surname");
    }
    add(1, "NOTE", p.story);
    const cs = claims.filter((c) => c.person === p.id);
    for (let [fact, tag] of Object.entries(events)) {
      let c = cs.find((c) => c.preferred && c.fact === fact);
      if (["BIRT", "DEAT"].includes(tag)) {
        let place = cs.find(
          (c) =>
            c.preferred &&
            c.fact === (tag === "BIRT" ? "Birthplace" : "Place of death"),
        );
        if (c || place || (tag === "DEAT" && p.status === "Deceased")) {
          lines.push("1 " + tag + (!c && !place ? " Y" : ""));
          if (c) {
            let date = c.value
              .toUpperCase()
              .replace("ABOUT ", "ABT ")
              .replace("BEFORE ", "BEF ")
              .replace("AFTER ", "AFT ")
              .replace("BETWEEN ", "BET ")
              .replace(/[A-Z]{4,}/g, (m) => m.slice(0, 3));
            if (
              /^(?:(?:ABT|BEF|AFT|BET) )?(?:\d{1,2} )?(?:[A-Z]{3} )?\d{4}(?: AND \d{4})?$/.test(
                date,
              )
            )
              add(2, "DATE", date);
            else {
              lines.push("2 DATE");
              add(3, "PHRASE", c.value);
            }
          }
          add(2, "PLAC", place?.value);
        }
      } else if (tag === "RESI" && c) {
        lines.push("1 RESI");
        add(2, "PLAC", c.value);
      } else if (c)
        add(
          1,
          tag,
          tag === "SEX"
            ? ["M", "F", "X", "U"].includes(c.value)
              ? c.value
              : "U"
            : c.value,
        );
    }
    for (let c of cs)
      add(1, "NOTE", c.fact + " — " + c.value + " (" + c.source + ")");
    for (let f of families) {
      if ([f.a, f.b].includes(p.id)) lines.push("1 FAMS " + f.ref);
      let child = f.kids.find((k) => k.b === p.id);
      if (child) {
        lines.push("1 FAMC " + f.ref);
        if (child.kind === "Adoptive parent") lines.push("2 PEDI ADOPTED");
      }
    }
  }
  for (let f of families) {
    lines.push("0 " + f.ref + " FAM", "1 HUSB " + ref(f.a));
    if (f.b) lines.push("1 WIFE " + ref(f.b));
    if (["Spouse", "Divorced"].includes(f.kind)) lines.push("1 MARR Y");
    if (f.kind === "Divorced") lines.push("1 DIV Y");
    add(1, "NOTE", f.detail);
    for (let k of f.kids) lines.push("1 CHIL " + ref(k.b));
  }
  return [...lines, "0 TRLR", ""].join("\n");
}
export function parseGed(text) {
  const people = [],
    claims = [],
    links = [],
    refs = new Map(),
    families = [];
  const blocks = text.replaceAll("\r", "").split(/^0 /m);
  for (let block of blocks) {
    let [head, ...lines] = block.split("\n");
    let [ref, t] = head.split(" ");
    if (t === "FAM") families.push(lines);
    if (t !== "INDI") continue;
    const names = [],
      formerSurnames = [];
    let birthName = "",
      birthNative = "",
      firstName = "";
    for (let i = 0; i < lines.length; i++) {
      if (!lines[i].startsWith("1 NAME ")) continue;
      const value = lines[i].slice(7).replaceAll("/", "").trim();
      firstName ||= value;
      let j = i + 1;
      while (j < lines.length && !lines[j].startsWith("1 ")) j++;
      const meta = lines.slice(i + 1, j);
      if (meta.includes("2 TYPE BIRTH")) {
        if (/\p{Script=Cyrillic}/u.test(value) && !birthNative) {
          birthNative = value;
          continue;
        }
        if (!birthName) {
          birthName = value;
          continue;
        }
      }
      if (
        meta.includes("2 TYPE OTHER") &&
        meta.includes("3 PHRASE Former surname")
      ) {
        formerSurnames.push(value);
        continue;
      }
      names.push(value);
    }
    const name = names.shift() || firstName || "Unknown";
    const native = names.find((n) => /\p{Script=Cyrillic}/u.test(n)) || "";
    let p = {
      id: id(),
      name,
      native,
      birthName,
      birthNative,
      formerSurnames,
      aliases: names.filter((n) => n !== native).join(", "),
      status: "Unknown",
      story: "",
      root: 1,
    };
    refs.set(ref, p);
    people.push(p);
    let tag,
      seen = new Set();
    function claim(fact, value) {
      if (value)
        claims.push({
          id: id(),
          person: p.id,
          fact,
          value,
          source: "GEDCOM " + ref,
          confidence: "Medium",
          preferred: +!seen.has(fact),
        });
      seen.add(fact);
    }
    for (let l of lines) {
      let [level, k, ...words] = l.split(" "),
        v = words.join(" ");
      if (level === "1") {
        tag = k;
        if (k === "DEAT") p.status = "Deceased";
        if (k === "NOTE") p.story += (p.story ? "\n" : "") + v;
        if (["OCCU", "SEX"].includes(k))
          claim(k === "SEX" ? "Gender" : "Occupation", v);
      }
      if (level === "2" && k === "CONT" && tag === "NOTE") p.story += "\n" + v;
      if (
        ((level === "2" && k === "DATE") ||
          (level === "3" && k === "PHRASE")) &&
        ["BIRT", "DEAT"].includes(tag)
      )
        claim(tag === "BIRT" ? "Birth date" : "Death date", v);
      if (
        level === "2" &&
        k === "PLAC" &&
        ["BIRT", "DEAT", "RESI"].includes(tag)
      )
        claim(
          tag === "RESI"
            ? "Residence"
            : tag === "BIRT"
              ? "Birthplace"
              : "Place of death",
          v,
        );
    }
  }
  for (let lines of families) {
    const select = (k) =>
      lines
        .filter((l) => l.startsWith("1 " + k + " "))
        .map((l) => refs.get(l.split(" ")[2]))
        .filter(Boolean);
    let [a, b] = [...select("HUSB"), ...select("WIFE")];
    const add = (a, b, kind) =>
      links.push({ id: id(), a: a.id, b: b.id, kind, detail: "" });
    if (a && b)
      add(
        a,
        b,
        lines.some((l) => l.startsWith("1 DIV"))
          ? "Divorced"
          : lines.some((l) => l.startsWith("1 MARR"))
            ? "Spouse"
            : "Partner",
      );
    for (let c of select("CHIL"))
      for (let p of [a, b].filter(Boolean)) {
        c.root = 0;
        add(p, c, "Parent");
      }
  }
  return { version: 1, people, links, claims };
}
