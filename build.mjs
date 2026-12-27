import { build } from "esbuild";
import { createAvatar } from "@dicebear/core";
import * as style from "@dicebear/avataaars";
import { writeFileSync, copyFileSync } from "node:fs";
for (let [name, w] of [
  ["lora", 500],
  ["dm-sans", 400],
  ["dm-sans", 500],
  ["dm-sans", 600],
  ["dm-sans", 700],
])
  copyFileSync(
    "node_modules/@fontsource/" +
      name +
      "/files/" +
      name +
      "-latin-" +
      w +
      "-normal.woff2",
    "public/" + name + w + ".woff2",
  );
let tops =
  "sides bun shortWaved straight01 bob shortFlat shortCurly longButNotTooLong theCaesar straightAndStrand curvy shortRound theCaesarAndSidePart miaWallace frizzle bob shortWaved sides bun shortFlat curly shortRound straight02 bun".split(
    " ",
  );
const illustrations = {};
tops.forEach((top, i) => {
  const old = [0, 1, 10, 11, 12, 13, 17, 18].includes(i);
  let svg = createAvatar(style, {
    seed: String(i),
    top: [top],
    backgroundColor: [
      ["eddcbf", "e7cebf", "d1e0db", "e7d6ca", "dae1c2", "ccdeea"][i % 6],
    ],
    skinColor: [i % 3 ? "ffdbb4" : "edb98a"],
    hairColor: [old ? "c7c6bf" : i % 2 ? "724133" : "4a312c"],
    facialHairProbability: [0, 2, 5, 11, 17].includes(i) ? 100 : 0,
    facialHair: ["beardLight"],
    facialHairColor: [old ? "e5e3da" : "50352a"],
    accessoriesProbability: i % 4 === 0 ? 100 : 0,
    accessories: ["round"],
    clothing: ["shirtCrewNeck"],
    clothesColor: [["395d55", "984335", "507b90", "ae714a"][i % 4]],
    eyes: ["default"],
    eyebrows: ["defaultNatural"],
    mouth: ["smile"],
  }).toString();
  illustrations[i + 1] = svg;
  writeFileSync("public/a" + (i + 1) + ".svg", svg);
});
await build({
  entryPoints: ["app.mjs"],
  bundle: true,
  define: { FAMILY_ILLUSTRATIONS: JSON.stringify(illustrations) },
  external: ["/detector.js"],
  minify: true,
  outfile: "public/app.js",
});
const detector = "node_modules/@vladmandic/face-api/";
copyFileSync(detector + "dist/face-api.esm.js", "public/detector.js");
copyFileSync(detector + "LICENSE", "public/licenses/detector.txt");
for (const suffix of [".bin", "-weights_manifest.json"]) {
  const file = "tiny_face_detector_model" + suffix;
  copyFileSync(detector + "model/" + file, "public/" + file);
}
