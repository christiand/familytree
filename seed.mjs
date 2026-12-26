export { types, facts } from "./types.mjs";
export const id = () => crypto.randomUUID();
export function sample() {
  const people = [],
    links = [],
    claims = [];
  function claim(
    person,
    fact,
    value,
    source = "Petrov family notebook",
    preferred = 1,
    confidence = "Medium",
  ) {
    claims.push({
      id: id(),
      person,
      fact,
      value,
      source,
      preferred,
      confidence,
    });
  }
  const rows = [
    [
      "Aleksandar Petrov",
      "Александар Петров",
      "1932",
      "",
      "Bitola",
      "Sasho",
      "Aleksandar grew up near the old bazaar in Bitola. He spent forty years teaching mathematics and still keeps a notebook of puzzles for his grandchildren.",
    ],
    [
      "Elena Petrova",
      "Елена Петрова",
      "1936",
      "",
      "Ohrid",
      "Elena Naumova",
      "Elena learned to embroider from her mother. Her tablecloths, each with a different border of red flowers, have found homes across three generations.",
    ],
    ["Nikola Petrov", "Никола Петров", "1956", "", "Bitola", "Niko"],
    [
      "Marija Petrova",
      "Марија Петрова",
      "1959",
      "",
      "Skopje",
      "Marija Ilievska",
    ],
    [
      "Vesna Dimitrova",
      "Весна Димитрова",
      "1961",
      "",
      "Bitola",
      "Vesna Petrova",
    ],
    ["Goran Dimitrov", "Горан Димитров", "1960", "", "Prilep"],
    ["Stefan Petrov", "Стефан Петров", "1984", "", "Ohrid"],
    ["Ana Petrova", "Ана Петрова", "1987", "", "Skopje"],
    ["Luka Petrov", "Лука Петров", "2014"],
    ["Mila Petrova", "Мила Петрова", "2017"],
    [
      "Katerina Stojanovska",
      "Катерина Стојановска",
      "1935",
      "2019",
      "Bitola",
      "Katerina Petrova",
    ],
    ["Boris Stojanovski", "Борис Стојановски", "1932", "2011"],
    ["Petar Petrov", "Петар Петров", "1939", "", "Bitola"],
    ["Sofija Petrova", "Софија Петрова", "1942"],
    ["Andrej Stojanovski", "Андреј Стојановски", "1964"],
    ["Irena Petrova", "Ирена Петрова", "1969"],
    ["Martin Petrov", "Мартин Петров", "1973"],
    ["Damjan Petrov", "Дамјан Петров", "About 1904", "1976", "Bitola"],
    ["Zora Petrova", "Зора Петрова", "1909", "1996"],
    ["David Dimitrov", "Давид Димитров", "1990"],
    ["Biljana Nikolova", "Билјана Николова", "1963"],
    ["Filip Petrov", "Филип Петров", "1996"],
    ["Teodora Stojanovska", "Теодора Стојановска", "1994"],
    ["Sara Dimitrova", "Сара Димитрова", "1993"],
  ];
  rows.forEach(([name, native, b, d, place, aliases = "", story = ""], i) => {
    const key = String(i + 1);
    const maiden = {
      2: "Елена Наумова",
      4: "Марија Илиевска",
      5: "Весна Петрова",
      11: "Катерина Петрова",
    }[key];
    if (maiden) claim(key, "Gender", "F");
    people.push({
      id: key,
      name,
      native,
      aliases: maiden ? "" : aliases,
      birthName: maiden ? aliases : key === "3" ? name : "",
      birthNative: maiden || (key === "3" ? native : ""),
      formerSurnames: key === "4" ? ["Markovska", "Trajkovska"] : [],
      story,
      status: d ? "Deceased" : "Living",
      root: +[0, 10, 12].includes(i),
      avatar: i + 1,
    });
    if (i) claim(key, "Birth date", b);
    if (d) claim(key, "Death date", d);
    if (place) claim(key, "Birthplace", place);
  });
  claim(
    "1",
    "Birth date",
    "12 March 1932",
    "Birth certificate, Bitola",
    1,
    "High",
  );
  claim("1", "Birth date", "14 March 1932", "Parish register", 0);
  claim("1", "Birth date", "About 1931", "Interview with Katerina", 0, "Low");
  claim("1", "Occupation", "Mathematics teacher");
  function link(a, b, kind = "Parent", detail = "") {
    links.push({ id: id(), a: String(a), b: String(b), kind, detail });
  }
  for (let [a, b, children, kind, detail] of [
    [1, 2, [3, 5], "Spouse", "Married in 1954"],
    [3, 4, [7, 8], "Divorced"],
    [5, 6, [20], "Spouse"],
    [11, 12, [15], "Spouse"],
    [13, 14, [16, 17], "Spouse"],
    [18, 19, [1, 11, 13], "Spouse"],
    [3, 21, [22], "Partner"],
  ]) {
    link(a, b, kind, detail);
    for (const c of children) {
      link(a, c);
      link(b, c);
    }
  }
  link(7, 9);
  link(7, 10, "Adoptive parent");
  link(15, 23);
  link(6, 24);
  link(5, 24, "Stepparent");
  return { version: 1, people, links, claims, media: [], tags: [] };
}
