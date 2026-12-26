export const types = [
  "Parent",
  "Adoptive parent",
  "Stepparent",
  "Partner",
  "Spouse",
  "Divorced",
  "Former partner",
  "Sibling",
  "Half-sibling",
];
export const facts = [
  "Birth date",
  "Birthplace",
  "Death date",
  "Place of death",
  "Occupation",
  "Residence",
  "Gender",
  "Other",
];

// The same role definitions drive suggestions and server-side validation.
export const parentKinds = types.slice(0, 3);
export const roles = {
  parent: { label: "Parent", kinds: parentKinds },
  partner: {
    label: "Spouse or partner",
    kinds: ["Spouse", "Partner", "Divorced", "Former partner"],
  },
  child: { label: "Child", kinds: parentKinds },
  sibling: { label: "Sibling", kinds: types.slice(7) },
  other: {
    label: "Other relationship",
    kinds: [...types, "Child", "Adopted child", "Stepchild"],
  },
  standalone: { label: "New person", kinds: [""] },
};
export function relatedChoices(links, anchor, role) {
  const incoming = links.filter(
    (l) => l.b === anchor && parentKinds.includes(l.kind),
  );
  const parents = new Set(incoming.map((l) => l.a));
  const options = new Map();
  function offer(person, kind = "Parent") {
    if (person !== anchor && !options.has(person))
      options.set(person, { person, kind });
  }
  if (role === "sibling") for (const l of incoming) offer(l.a, l.kind);
  if (role === "partner")
    for (const l of links)
      if (l.a === anchor && parentKinds.includes(l.kind)) offer(l.b);
  if (role === "parent")
    for (const l of links) {
      if (parents.has(l.a) && parentKinds.includes(l.kind)) offer(l.b);
      if (roles.sibling.kinds.includes(l.kind)) {
        if (l.a === anchor) offer(l.b);
        if (l.b === anchor) offer(l.a);
      }
    }
  return [...options.values()];
}
export function relativeLinks(x, target) {
  if (x.role === "standalone") return [];
  const childIndex = ["Child", "Adopted child", "Stepchild"].indexOf(x.kind);
  const reverse = x.role === "child" || childIndex !== -1;
  const kind = childIndex < 0 ? x.kind : parentKinds[childIndex];
  const main = {
    a: reverse ? x.anchor : target,
    b: reverse ? target : x.anchor,
    kind,
    detail: x.detail,
  };
  const incoming = x.role === "sibling" || x.role === "child";
  return [
    main,
    ...x.extra.map((e) => ({
      a: incoming ? e.person : target,
      b: incoming ? target : e.person,
      kind: e.kind,
      detail: "",
    })),
  ];
}
